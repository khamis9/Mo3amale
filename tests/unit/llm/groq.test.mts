import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGroqBody, createGroqProvider, GROQ_CHAT_URL } from "../../../lib/llm/groq.ts";
import type { LlmRequest } from "../../../lib/llm/types.ts";

const KEY = "gsk_FAKE_secret_value";
const env = { GROQ_API_KEY: KEY, GROQ_FREE_TIER_CONFIRMED: "true" };
const png = { name: "p.png", mimeType: "image/png", data: new Uint8Array([137, 80, 78, 71]) };
const req = (o: Partial<LlmRequest> = {}): LlmRequest => ({
  task: "extract",
  system: "Answer in JSON.",
  prompt: "Extract the fields.",
  attachments: [png],
  ...o,
});

type Call = { url: string; init: RequestInit };

/** A fetch double that records calls and answers with `status` and `body`. */
function fakeFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

const completion = (o: { content?: string; finish?: string; usage?: unknown } = {}) => ({
  model: "qwen/qwen3.8-27b",
  choices: [{ message: { role: "assistant", content: o.content ?? '{"fields":{}}' }, finish_reason: o.finish ?? "stop" }],
  usage: "usage" in o ? o.usage : { prompt_tokens: 120, completion_tokens: 30 },
});

test("buildGroqBody: system message, inline images then the prompt, JSON object mode", () => {
  const body = buildGroqBody("m", 500, req());
  assert.deepEqual(body, {
    model: "m",
    max_tokens: 500,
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

test("a billed answer returns text, token counts and stop 'end'", async () => {
  const { fetcher, calls } = fakeFetch(200, completion({ content: '{"ok":1}' }));
  const r = await createGroqProvider({ fetcher, env }).generate("m", 500, req());
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.value, { text: '{"ok":1}', tokensIn: 120, tokensOut: 30, stop: "end" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, GROQ_CHAT_URL);
  assert.equal((calls[0].init.headers as Record<string, string>).Authorization, `Bearer ${KEY}`);
  assert.equal(calls[0].init.redirect, "error");
});

test("finish_reason 'length' is reported as truncated (usage still returned)", async () => {
  const { fetcher } = fakeFetch(200, completion({ finish: "length" }));
  const r = await createGroqProvider({ fetcher, env }).generate("m", 500, req());
  assert.ok(r.ok);
  assert.equal(r.value.stop, "truncated");
  assert.equal(r.value.tokensIn, 120);
});

test("finish_reason 'content_filter' is reported as a refusal", async () => {
  const { fetcher } = fakeFetch(200, completion({ finish: "content_filter" }));
  const r = await createGroqProvider({ fetcher, env }).generate("m", 500, req());
  assert.ok(r.ok);
  assert.equal(r.value.stop, "refusal");
});

test("no GROQ_API_KEY: fails naming the variable, never calls the network", async () => {
  const { fetcher, calls } = fakeFetch(200, completion());
  const r = await createGroqProvider({ fetcher, env: { GROQ_FREE_TIER_CONFIRMED: "true" } }).generate("m", 500, req());
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /GROQ_API_KEY/);
  assert.equal(calls.length, 0);
});

test("free tier not confirmed: refuses to call (no paid fallback)", async () => {
  const { fetcher, calls } = fakeFetch(200, completion());
  const r = await createGroqProvider({ fetcher, env: { GROQ_API_KEY: KEY } }).generate("m", 500, req());
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /GROQ_FREE_TIER_CONFIRMED/);
  assert.equal(calls.length, 0);
});

test("an attachment type Groq cannot read is rejected before any call", async () => {
  const { fetcher, calls } = fakeFetch(200, completion());
  const pdf = { name: "d.pdf", mimeType: "application/pdf", data: new Uint8Array([1]) };
  const r = await createGroqProvider({ fetcher, env }).generate("m", 500, req({ attachments: [pdf] }));
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "rejected_input");
  assert.equal(calls.length, 0);
});

test("HTTP 400 is a rejected input; the response body never reaches the error", async () => {
  const { fetcher } = fakeFetch(400, { error: { code: "invalid_image", message: "SECRET-DOC-TEXT" } });
  const r = await createGroqProvider({ fetcher, env }).generate("m", 500, req());
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.equal(r.code, "rejected_input");
    assert.match(r.error, /invalid_image/);
    assert.doesNotMatch(r.error, /SECRET-DOC-TEXT/);
  }
});

test("HTTP 400 json_validate_failed is a model failure, not a rejected input", async () => {
  const { fetcher } = fakeFetch(400, { error: { code: "json_validate_failed" } });
  const r = await createGroqProvider({ fetcher, env }).generate("m", 500, req());
  assert.equal(r.ok, false);
  if (!r.ok) assert.notEqual(r.code, "rejected_input");
});

test("HTTP 500 fails without a code", async () => {
  const { fetcher } = fakeFetch(500, {});
  const r = await createGroqProvider({ fetcher, env }).generate("m", 500, req());
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.equal(r.code, undefined);
    assert.match(r.error, /500/);
  }
});

test("a network failure fails as 'usage unknown' and never leaks the key", async () => {
  const fetcher = (async () => {
    throw new Error(`boom ${KEY}`);
  }) as unknown as typeof fetch;
  const r = await createGroqProvider({ fetcher, env }).generate("m", 500, req());
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.match(r.error, /usage unknown/);
    assert.doesNotMatch(r.error, new RegExp(KEY));
  }
});

test("an answer without usage fails: tokens must always be counted", async () => {
  const { fetcher } = fakeFetch(200, completion({ usage: undefined }));
  const r = await createGroqProvider({ fetcher, env }).generate("m", 500, req());
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /usage/);
});

test("a malformed answer fails", async () => {
  const { fetcher } = fakeFetch(200, { choices: [] });
  const r = await createGroqProvider({ fetcher, env }).generate("m", 500, req());
  assert.equal(r.ok, false);
});

test("failures after the request may have been billed carry code usage_unknown; HTTP errors do not", async () => {
  const thrower = (async () => {
    throw new Error("timeout");
  }) as unknown as typeof fetch;
  const notJson = (async () => new Response("not json", { status: 200 })) as unknown as typeof fetch;
  const cases: [string, typeof fetch][] = [
    ["network", thrower],
    ["not json", notJson],
    ["malformed", fakeFetch(200, { choices: [] }).fetcher],
    ["no usage", fakeFetch(200, completion({ usage: undefined })).fetcher],
  ];
  for (const [why, fetcher] of cases) {
    const r = await createGroqProvider({ fetcher, env }).generate("m", 500, req());
    assert.equal(r.ok, false, why);
    if (!r.ok) assert.equal(r.code, "usage_unknown", why);
  }
  const http = await createGroqProvider({ fetcher: fakeFetch(500, {}).fetcher, env }).generate("m", 500, req());
  assert.ok(!http.ok && http.code !== "usage_unknown");
});
