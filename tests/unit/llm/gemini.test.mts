import { test } from "node:test";
import assert from "node:assert/strict";
import { createGeminiProvider, GEMINI_CHAT_URL } from "../../../lib/llm/gemini.ts";
import type { LlmRequest, ModelCall } from "../../../lib/llm/types.ts";

const KEY = "FAKE_gemini_secret_value";
const env = { GEMINI_API_KEY: KEY };
const png = { name: "p.png", mimeType: "image/png", data: new Uint8Array([137, 80, 78, 71]) };
const req = (o: Partial<LlmRequest> = {}): LlmRequest => ({ task: "agent", system: "Answer in JSON.", prompt: "Next step.", ...o });

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}
const completion = { choices: [{ message: { role: "assistant", content: '{"type":"answer"}' }, finish_reason: "stop" }], usage: { prompt_tokens: 50, completion_tokens: 7 } };

test("posts to Google's OpenAI-compatible endpoint with the key as a bearer token and returns usage", async () => {
  const { fetcher, calls } = fakeFetch(200, completion);
  const call: ModelCall = { model: "gemini-flash-FAKE", maxOutputTokens: 500, temperature: 0 };
  const r = await createGeminiProvider({ fetcher, env }).generate(call, req({ attachments: [png] }));
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual([r.value.tokensIn, r.value.tokensOut, r.value.text], [50, 7, '{"type":"answer"}']);
  assert.equal(calls[0].url, GEMINI_CHAT_URL);
  assert.equal((calls[0].init.headers as Record<string, string>).Authorization, `Bearer ${KEY}`);
});

test("thinking off sends reasoning_effort none; thinking on sends nothing (Gemini's default)", async () => {
  const sent = async (thinking: ModelCall["thinking"]) => {
    const { fetcher, calls } = fakeFetch(200, completion);
    await createGeminiProvider({ fetcher, env }).generate({ model: "m", maxOutputTokens: 100, temperature: 0, thinking }, req());
    return JSON.parse(String(calls[0].init.body)) as Record<string, unknown>;
  };
  assert.equal((await sent(false)).reasoning_effort, "none");
  assert.equal((await sent("low")).reasoning_effort, "low");
  assert.equal("reasoning_effort" in (await sent(true)), false);
});

test("no key: fails before any request, and errors never carry the key", async () => {
  const { fetcher, calls } = fakeFetch(200, completion);
  const r = await createGeminiProvider({ fetcher, env: {} }).generate({ model: "m", maxOutputTokens: 1, temperature: 0 }, req());
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.error, /GEMINI_API_KEY is not set/);
  assert.equal(calls.length, 0);

  const bad = fakeFetch(401, { error: { message: `bad key ${KEY}` } });
  const r2 = await createGeminiProvider({ fetcher: bad.fetcher, env }).generate({ model: "m", maxOutputTokens: 1, temperature: 0 }, req());
  assert.equal(r2.ok, false);
  assert.doesNotMatch(r2.ok ? "" : r2.error, new RegExp(KEY));
});
