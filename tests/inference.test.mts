import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createChatClient, createEmbeddingClient, createGuardClient,
  createTransport, createConfiguredChatClient, parseExtraction, parseDocumentExtraction, parseDocumentExtractionDetailed,
} from "../lib/tools/inference.mts";

const endpoint = "https://inference.example.test/v1/chat/completions";
const token = "FAKE-test-token";
const chat = (body: unknown) => createChatClient({
  endpoint, token, model: "FAKE-model",
  fetcher: async () => Response.json(body),
});
const input = { messages: [{ role: "user" as const, content: "FAKE case" }], maxOutputTokens: 100 };

test("chat sends inline image and strict schema without tools or streaming", async () => {
  let sent: Record<string, unknown> = {};
  const client = createChatClient({ endpoint, token, model: "FAKE-model", fetcher: async (_url, init) => {
    sent = JSON.parse(init?.body as string);
    assert.equal(init?.redirect, "error");
    return Response.json({ model: "FAKE-deployed-model", choices: [{
      message: { content: '{"fields":[]}' }, finish_reason: "stop",
    }], usage: { prompt_tokens: 12, completion_tokens: 5 } });
  } });
  const result = await client.complete({
    ...input,
    messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }] }],
    jsonSchema: { type: "object" },
  });
  assert.deepEqual(result.usage, { inputTokens: 12, outputTokens: 5 });
  assert.equal(result.model, "FAKE-deployed-model");
  assert.equal(sent.stream, false);
  assert.equal("tools" in sent, false);
  assert.equal((sent.response_format as { type: string }).type, "json_schema");
});

test("provider must be pinned and credentials cannot be embedded in URLs", () => {
  assert.throws(() => createChatClient({ endpoint: "https://router.huggingface.co/v1/chat/completions", token,
    model: "Qwen/Qwen3-32B" }), /PIN_HF_PROVIDER_SUFFIX/);
  assert.throws(() => createTransport({ endpoint: "https://secret@example.test", token }), /HTTPS_ENDPOINT_REQUIRED/);
  assert.throws(() => createTransport({ endpoint: "http://example.test", token }), /HTTPS_ENDPOINT_REQUIRED/);
});

test("JSON-object mode retains server validation without requesting hosted strict decoding", async () => {
  let sent: Record<string, unknown> = {};
  const client = createChatClient({ endpoint, token, model: "FAKE", fetcher: async (_url, init) => {
    sent = JSON.parse(init?.body as string);
    return Response.json({ model: "FAKE", choices: [{ message: { content: "{}" }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  } });
  await client.complete({ ...input, messages: [{ role: "user", content: "Return JSON for a FAKE case" }], jsonObject: true });
  assert.deepEqual(sent.response_format, { type: "json_object" });
  await assert.rejects(client.complete({ ...input, jsonObject: true, jsonSchema: {} }), /CHOOSE_ONE_JSON_FORMAT/);
  await assert.rejects(client.complete({ ...input, jsonObject: true }), /JSON_INSTRUCTION_REQUIRED/);
});

test("HF credentials are never reused for another hosting provider", () => {
  assert.throws(() => createConfiguredChatClient({
    INFERENCE_CHAT_ENDPOINT: endpoint, INFERENCE_CHAT_MODEL: "FAKE", HF_TOKEN: token,
  }), /MISSING_INFERENCE_TOKEN/);
  assert.throws(() => createConfiguredChatClient({}), /CHAT_DEPLOYMENT_NOT_CONFIGURED/);
});

test("remote image URLs are rejected before any request", async () => {
  let calls = 0;
  const client = createChatClient({ endpoint, token, model: "FAKE", fetcher: async () => {
    calls++; return Response.json({});
  } });
  await assert.rejects(client.complete({ ...input, messages: [{ role: "user", content: [
    { type: "image_url", image_url: { url: "https://document-supplied.example/secret" } },
  ] }] }), /INLINE_IMAGE_REQUIRED/);
  assert.equal(calls, 0);
});

test("truncation preserves billed usage and missing usage stays unknown", async () => {
  const result = await chat({ model: "FAKE", choices: [{ message: { content: "{" }, finish_reason: "length" }],
    usage: { prompt_tokens: 15, completion_tokens: 100 } }).complete(input);
  assert.equal(result.finishReason, "length");
  assert.equal(result.usage?.outputTokens, 100);
  const unknown = await chat({ model: "FAKE", choices: [{ message: { content: "FAKE" }, finish_reason: "stop" }] }).complete(input);
  assert.equal(unknown.usage, null);
});

test("refusals and unexpected tool requests preserve usage without executing anything", async () => {
  for (const [message, expected] of [
    [{ content: null, refusal: "FAKE refusal" }, "refusal"],
    [{ content: null, tool_calls: [{ type: "function", function: { name: "complete_case" } }] }, "tool_calls"],
  ] as const) {
    const result = await chat({ model: "FAKE", choices: [{ message, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 2 } }).complete(input);
    assert.equal(result.finishReason, expected);
    assert.equal(result.usage?.outputTokens, 2);
  }
});

test("upstream errors never leak response bodies or retry", async () => {
  let calls = 0;
  const post = createTransport({ endpoint, token, fetcher: async () => {
    calls++; return new Response("FAKE-sensitive-document-and-secret", { status: 429 });
  } });
  await assert.rejects(post({}), error => {
    assert.equal(String(error).includes("sensitive"), false);
    assert.match(String(error), /UPSTREAM_HTTP_ERROR/);
    return true;
  });
  assert.equal(calls, 1);
});

test("network ambiguity is not represented as zero usage", async () => {
  const post = createTransport({ endpoint, token, fetcher: async () => { throw new Error("secret"); } });
  await assert.rejects(post({}), /NETWORK_FAILURE_USAGE_UNKNOWN/);
});

test("safe HTTP diagnostics retain status and provider code, never generated text", async () => {
  const post = createTransport({ endpoint, token, fetcher: async () => Response.json({
    error: { code: "json_validate_failed", message: "FAKE private generation", failed_generation: "FAKE private output" },
  }, { status: 400 }) });
  await assert.rejects(post({}), error => {
    const detail = error as { httpStatus: number; providerCode: string };
    assert.equal(detail.httpStatus, 400);
    assert.equal(detail.providerCode, "json_validate_failed");
    assert.equal(JSON.stringify(error).includes("private"), false);
    return true;
  });
});

test("embeddings reject token vectors and inconsistent dimensions", async () => {
  for (const raw of [[[[1, 2]]], [[1, 2], [1]]]) {
    const client = createEmbeddingClient({ endpoint, token, fetcher: async () => Response.json(raw) });
    await assert.rejects(client.embed(raw.length === 1 ? ["FAKE"] : ["FAKE A", "FAKE B"]), /INVALID_EMBEDDINGS/);
  }
});

test("guard screens the last chunk and refuses incomplete tokenization coverage", async () => {
  let calls = 0;
  const base = { endpoint, token, maliciousLabel: "MALICIOUS", benignLabel: "BENIGN", threshold: 0.5,
    fetcher: async () => {
      calls++;
      const score = calls === 2 ? 0.99 : 0.01;
      return Response.json([{ label: "MALICIOUS", score }, { label: "BENIGN", score: 1 - score }]);
    } };
  const client = createGuardClient({ ...base, chunkText: async () => ({ chunks: ["FAKE beginning", "FAKE attack at end"], complete: true }) });
  assert.deepEqual(await client.screen("FAKE document"), { flagged: true, maxScore: 0.99, chunks: 2 });
  const incomplete = createGuardClient({ ...base, chunkText: async () => ({ chunks: ["partial"], complete: false }) });
  await assert.rejects(incomplete.screen("FAKE document"), /GUARD_COVERAGE_INCOMPLETE/);
  assert.equal(calls, 2);
});

test("guard does not interpret unknown class labels as benign", async () => {
  const client = createGuardClient({ endpoint, token, maliciousLabel: "MALICIOUS", benignLabel: "BENIGN", threshold: 0.5,
    chunkText: async () => ({ chunks: ["FAKE"], complete: true }),
    fetcher: async () => Response.json([{ label: "LABEL_0", score: 0.99 }, { label: "LABEL_1", score: 0.01 }]),
  });
  await assert.rejects(client.screen("FAKE"), /UNKNOWN_GUARD_LABELS/);
});

test("extraction accepts explicit abstention but rejects fabricated evidence and self-verification", () => {
  const docs = [{ id: "FAKE-doc", pages: 2 }];
  const field = { key: "name", value: "FAKE Name", documentId: "FAKE-doc", page: 1, quote: "FAKE Name" };
  const parse = (value: unknown) => parseExtraction(JSON.stringify({ fields: [value] }), ["name"], docs);
  assert.equal(parse(field)[0].value, "FAKE Name");
  assert.equal(parse({ key: "name", value: null, documentId: null, page: null, quote: null })[0].value, null);
  assert.throws(() => parse({ ...field, page: 3 }), /MISSING_FIELD_EVIDENCE/);
  assert.throws(() => parse({ ...field, documentId: "other-case" }), /MISSING_FIELD_EVIDENCE/);
  assert.throws(() => parse({ ...field, verified: true }), /INVALID_EXTRACTION_FIELD/);
  assert.throws(() => parseExtraction(JSON.stringify({ fields: [field, field] }), ["name", "date"], docs), /INVALID_EXTRACTION_FIELD/);
});

test("document extraction attaches server provenance and rejects invented metadata", () => {
  const parse = (field: unknown) => parseDocumentExtraction(JSON.stringify({ fields: { name: field } }), ["name"], { id: "FAKE-trusted-source", pages: 1 });
  assert.equal(parse({ value: "FAKE Name", page: 1, quote: "FAKE Name" })[0].documentId, "FAKE-trusted-source");
  assert.throws(() => parse({ value: "FAKE Name", page: 1, quote: "FAKE Name", documentId: "FAKE-invented" }), /INVALID_EXTRACTION_FIELD/);
  assert.throws(() => parse({ value: "FAKE Name", page: 2, quote: "FAKE Name" }), /PAGE_REFERENCE/);
});

test("illegible abstention: null value with page and quote only when the quote says unreadable", () => {
  const parse = (field: unknown) => parseDocumentExtractionDetailed(JSON.stringify({ fields: { date: field } }), ["date"], { id: "FAKE-src", pages: 1 });
  const ok = parse({ value: null, page: 1, quote: "Date of death: [ILLEGIBLE IN SOURCE]" });
  assert.equal(ok.observations[0].value, null);
  assert.deepEqual(ok.illegible, [{ key: "date", page: 1 }]);
  assert.deepEqual(parse({ value: null, page: null, quote: null }).illegible, []);
  assert.throws(() => parse({ value: null, page: 1, quote: "Date of death: 2026-01-01" }), /INVALID_ABSTENTION/);
  assert.throws(() => parse({ value: null, page: 1, quote: null }), /INVALID_ABSTENTION/);
  assert.throws(() => parse({ value: null, page: 2, quote: "illegible" }), /INVALID_ABSTENTION/);
});
