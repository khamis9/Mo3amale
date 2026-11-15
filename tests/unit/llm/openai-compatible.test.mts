import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildChatBody,
  MAX_RATE_LIMIT_RETRIES,
  parseCompletion,
  parseDuration,
  postChat,
  retryAfterMs,
  type ChatEndpoint,
} from "../../../lib/llm/openai-compatible.ts";
import type { LlmRequest, ModelCall } from "../../../lib/llm/types.ts";

const call: ModelCall = { model: "m", maxOutputTokens: 500, temperature: 0 };
const endpoint: ChatEndpoint = { name: "test", url: "https://llm.example/v1/chat/completions", apiKey: "k", timeoutMs: 1000 };
const png = { name: "p.png", mimeType: "image/png", data: new Uint8Array([137, 80, 78, 71]) };
const req = (o: Partial<LlmRequest> = {}): LlmRequest => ({
  task: "extract",
  system: "Answer in JSON.",
  prompt: "Extract the fields.",
  attachments: [png],
  ...o,
});
const completion = (content = '{"ok":1}') => ({
  choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }],
  usage: { prompt_tokens: 120, completion_tokens: 30 },
});

/** A fetch double answering with each response in turn (status, body, headers). */
function scripted(responses: { status: number; body?: unknown; headers?: Record<string, string> }[]) {
  let calls = 0;
  const fetcher = (async () => {
    const r = responses[Math.min(calls++, responses.length - 1)];
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status, headers: r.headers });
  }) as unknown as typeof fetch;
  const waits: number[] = [];
  const sleep = async (ms: number) => {
    waits.push(ms);
  };
  return { fetcher, sleep, waits, calls: () => calls };
}

test("buildChatBody: system message, inline images then the prompt, temperature, JSON object mode", () => {
  assert.deepEqual(buildChatBody({ model: "m", maxOutputTokens: 500, temperature: 0 }, req()), {
    model: "m",
    max_tokens: 500,
    temperature: 0,
    stream: false,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: "Answer in JSON." },
      {
        role: "user",
        content: [
          { type: "image_url", image_url: { url: "data:image/png;base64,iVBORw==" } },
          { type: "text", text: "Extract the fields." },
        ],
      },
    ],
  });
});

test("a 429 waits as long as retry-after says, then succeeds", async () => {
  const s = scripted([{ status: 429, headers: { "retry-after": "7" } }, { status: 200, body: completion() }]);
  const r = await postChat(endpoint, call, req(), s);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(s.waits, [7000]);
  assert.equal(s.calls(), 2);
});

test("interactive pacing fails before submitting a call when the budget reset exceeds its wait allowance", async () => {
  const s = scripted([{ status: 200, body: completion() }]);
  const budgets = new Map([["test https://llm.example/v1/chat/completions", { remaining: 1, resetAt: 45_000 }]]);
  const r = await postChat({ ...endpoint, maxRateLimitWaitMs: 10_000 }, call, req(), { ...s, budgets, now: () => 0 });
  assert.ok(!r.ok);
  assert.equal(r.code, "rate_limited");
  assert.match(r.error, /retry in 45 s/);
  assert.equal(s.calls(), 0);
  assert.deepEqual(s.waits, []);
  assert.equal(budgets.size, 1); // other calls must respect the same still-active limit
});

test("interactive retry allowance is cumulative across 429 responses", async () => {
  const s = scripted([{ status: 429, headers: { "retry-after": "6" } }]);
  const r = await postChat({ ...endpoint, maxRateLimitWaitMs: 10_000 }, call, req(), s);
  assert.ok(!r.ok);
  assert.equal(r.code, "rate_limited");
  assert.deepEqual(s.waits, [6000]);
  assert.equal(s.calls(), 2);
});

test("a 429 is retried at most MAX_RATE_LIMIT_RETRIES times, then fails without a billing code", async () => {
  const s = scripted([{ status: 429, headers: { "retry-after": "1" } }]);
  const r = await postChat(endpoint, call, req(), s);
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.match(r.error, /429/);
    assert.equal(r.code, "rate_limited"); // refused before any work: never "usage unknown"
  }
  assert.equal(s.calls(), MAX_RATE_LIMIT_RETRIES + 1);
});

test("a 429 asking for more than a minute fails at once instead of stalling the case", async () => {
  const s = scripted([{ status: 429, headers: { "retry-after": "3600" } }]);
  const r = await postChat(endpoint, call, req(), s);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /3600 s/);
  assert.equal(s.calls(), 1);
  assert.deepEqual(s.waits, []);
});

test("other HTTP errors and network failures are never retried", async () => {
  const s = scripted([{ status: 500 }, { status: 200, body: completion() }]);
  assert.equal((await postChat(endpoint, call, req(), s)).ok, false);
  assert.equal(s.calls(), 1);

  let calls = 0;
  const thrower = (async () => {
    calls++;
    throw new Error("timeout");
  }) as unknown as typeof fetch;
  const r = await postChat(endpoint, call, req(), { fetcher: thrower, sleep: async () => {} });
  assert.ok(!r.ok && r.code === "usage_unknown");
  assert.equal(calls, 1); // a timeout may have been billed
});

test("no API key: no Authorization header (a local model)", async () => {
  let headers: Record<string, string> = {};
  const fetcher = (async (_url: string, init: RequestInit) => {
    headers = init.headers as Record<string, string>;
    return new Response(JSON.stringify(completion()), { status: 200 });
  }) as unknown as typeof fetch;
  await postChat({ ...endpoint, apiKey: null }, call, req(), { fetcher });
  assert.equal(headers.Authorization, undefined);
});

test("parseDuration reads Groq's reset headers", () => {
  assert.equal(parseDuration("46.177s"), 46177);
  assert.equal(parseDuration("1m2.5s"), 62500);
  assert.equal(parseDuration("17m16.8s"), 1036800);
  assert.equal(parseDuration("250ms"), 250);
  assert.equal(parseDuration("soon"), null);
  assert.equal(parseDuration(null), null);
});

test("pacing: when the server says the next call won't fit its token budget, wait for the reset first", async () => {
  const budgets = new Map();
  let t = 0;
  const waits: number[] = [];
  const fetcher = (async () =>
    new Response(JSON.stringify(completion()), {
      status: 200,
      headers: { "x-ratelimit-remaining-tokens": "100", "x-ratelimit-reset-tokens": "20s" },
    })) as unknown as typeof fetch;
  const deps = { fetcher, budgets, now: () => t, sleep: async (ms: number) => { waits.push(ms); t += ms; } };
  await postChat(endpoint, call, req(), deps); // learns: 100 tokens left, reset in 20 s
  assert.deepEqual(waits, []);
  await postChat(endpoint, call, req(), deps); // needs far more than 100: waits ~20 s, then calls
  assert.deepEqual(waits, [20250]);
});

test("pacing never waits past the cap; a call that fits goes straight through", async () => {
  const budgets = new Map([["test https://llm.example/v1/chat/completions", { remaining: 10, resetAt: 600_000 }]]);
  const waits: number[] = [];
  const ok200 = (async () => new Response(JSON.stringify(completion()), { status: 200 })) as unknown as typeof fetch;
  await postChat(endpoint, call, req(), { fetcher: ok200, budgets, now: () => 0, sleep: async (ms: number) => { waits.push(ms); } });
  assert.equal(waits.length, 0); // a 10-minute wait is left to the server's own 429 handling
  const roomy = new Map([["test https://llm.example/v1/chat/completions", { remaining: 50_000, resetAt: 30_000 }]]);
  await postChat(endpoint, call, req(), { fetcher: ok200, budgets: roomy, now: () => 0, sleep: async (ms: number) => { waits.push(ms); } });
  assert.equal(waits.length, 0);
});

test("retryAfterMs: seconds form, else a 10 s default", () => {
  assert.equal(retryAfterMs("2.5"), 2500);
  assert.equal(retryAfterMs(null), 10_000);
  assert.equal(retryAfterMs("Wed, 21 Oct 2026 07:28:00 GMT"), 10_000);
});

test("parseCompletion drops Qwen's leading <think> block so reasoning is never parsed as the answer", () => {
  const r = parseCompletion("test", completion('<think>maybe {"category":"x"}</think>\n{"category":"y"}'));
  assert.ok(r.ok);
  assert.equal(r.value.text, '{"category":"y"}');
});

test("thinking switch: Groq's reasoning_effort or the chat template flag; nothing at all when unset", () => {
  const call = { model: "m", maxOutputTokens: 500, temperature: 0 };
  const body = (...args: Parameters<typeof buildChatBody>) => buildChatBody(...args) as Record<string, unknown>;
  assert.equal(body({ ...call, thinking: false }, req(), "reasoning_effort").reasoning_effort, "none");
  assert.equal(body({ ...call, thinking: true }, req(), "reasoning_effort").reasoning_effort, "default");
  assert.deepEqual(body({ ...call, thinking: false }, req(), "chat_template").chat_template_kwargs, { enable_thinking: false });
  // A model without the switch would reject it: unset sends nothing, and so does a server with no dialect.
  assert.equal("reasoning_effort" in buildChatBody(call, req(), "reasoning_effort"), false);
  assert.equal("chat_template_kwargs" in buildChatBody({ ...call, thinking: false }, req()), false);
});
