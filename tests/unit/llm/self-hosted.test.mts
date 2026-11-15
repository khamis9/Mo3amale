import { test } from "node:test";
import assert from "node:assert/strict";
import { checkEndpoint, createSelfHostedProvider } from "../../../lib/llm/self-hosted.ts";
import type { LlmRequest, ModelCall } from "../../../lib/llm/types.ts";

const call: ModelCall = { model: "mo3amale-qwen", maxOutputTokens: 500, temperature: 0 };
const png = { name: "p.png", mimeType: "image/png", data: new Uint8Array([1]) };
const req = (o: Partial<LlmRequest> = {}): LlmRequest => ({ task: "classify", system: "s", prompt: "p", ...o });

function recordingFetch() {
  const urls: string[] = [];
  const fetcher = (async (url: string) => {
    urls.push(url);
    return new Response(
      JSON.stringify({ choices: [{ message: { content: "{}" }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
  return { fetcher, urls };
}

test("checkEndpoint: https anywhere, plain http only to this machine", () => {
  assert.ok(checkEndpoint("https://gpu.example.com/v1/chat/completions").ok);
  assert.ok(checkEndpoint("http://localhost:8000/v1/chat/completions").ok);
  assert.ok(checkEndpoint("http://127.0.0.1:11434/v1/chat/completions").ok);
  assert.equal(checkEndpoint("http://gpu.example.com/v1/chat/completions").ok, false);
  assert.equal(checkEndpoint("not a url").ok, false);
  const missing = checkEndpoint(undefined);
  assert.ok(!missing.ok && /SELF_HOSTED_LLM_URL/.test(missing.error));
});

test("calls the configured URL with the configured model", async () => {
  const { fetcher, urls } = recordingFetch();
  const url = "http://localhost:8000/v1/chat/completions";
  const r = await createSelfHostedProvider({ fetcher, env: { SELF_HOSTED_LLM_URL: url } }).generate(call, req());
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(urls, [url]);
});

test("refuses images unless SELF_HOSTED_LLM_VISION=true, before any call", async () => {
  const { fetcher, urls } = recordingFetch();
  const env = { SELF_HOSTED_LLM_URL: "http://localhost:8000/v1/chat/completions" };
  const blind = createSelfHostedProvider({ fetcher, env });
  assert.deepEqual(blind.supportedMimeTypes, []);
  const r = await blind.generate(call, req({ attachments: [png] }));
  assert.ok(!r.ok && r.code === "rejected_input");
  assert.equal(urls.length, 0);

  const seeing = createSelfHostedProvider({ fetcher, env: { ...env, SELF_HOSTED_LLM_VISION: "true" } });
  assert.ok((await seeing.generate(call, req({ attachments: [png] }))).ok);
});
