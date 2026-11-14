import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildChatBody,
  MAX_RATE_LIMIT_RETRIES,
  parseCompletion,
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

test("a 429 is retried at most MAX_RATE_LIMIT_RETRIES times, then fails without a billing code", async () => {
  const s = scripted([{ status: 429, headers: { "retry-after": "1" } }]);
  const r = await postChat(endpoint, call, req(), s);
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.match(r.error, /429/);
    assert.equal(r.code, undefined); // refused before any work: never "usage unknown"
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
