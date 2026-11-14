import { test } from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import { buildAnthropicParams, createAnthropicProvider, mapStop, toFailure } from "../../../lib/llm/anthropic.ts";

const pdf = { name: "a.pdf", mimeType: "application/pdf", data: new Uint8Array([37, 80, 68, 70]) };
const png = { name: "b.png", mimeType: "image/png", data: new Uint8Array([137, 80, 78, 71]) };

type Block = { type: string; text?: string; source?: { type: string; media_type: string; data: string } };
type Params = { model: string; max_tokens: number; system: string; messages: { role: string; content: Block[] }[] };

test("puts system, model and max tokens in the params", () => {
  const p = buildAnthropicParams("claude-opus-5-5", 64, { task: "read", system: "sys", prompt: "hi" }) as unknown as Params;
  assert.equal(p.model, "claude-opus-5-5");
  assert.equal(p.max_tokens, 64);
  assert.equal(p.system, "sys");
});

test("sends one user message: attachments first, then the prompt text", () => {
  const p = buildAnthropicParams("m", 64, { task: "read", system: "s", prompt: "hi", attachments: [pdf] }) as unknown as Params;
  assert.equal(p.messages.length, 1);
  assert.equal(p.messages[0].role, "user");
  assert.deepEqual(
    p.messages[0].content.map((b) => b.type),
    ["document", "text"],
  );
  assert.equal(p.messages[0].content[1].text, "hi");
});

test("encodes a PDF as a document block and a PNG as an image block, base64", () => {
  const p = buildAnthropicParams("m", 64, { task: "read", system: "s", prompt: "x", attachments: [pdf, png] }) as unknown as Params;
  const [doc, img] = p.messages[0].content;
  assert.deepEqual(doc.source, { type: "base64", media_type: "application/pdf", data: Buffer.from(pdf.data).toString("base64") });
  assert.equal(img.type, "image");
  assert.deepEqual(img.source, { type: "base64", media_type: "image/png", data: Buffer.from(png.data).toString("base64") });
});

test("a 400 from the API is reported as rejected_input; other errors are not", () => {
  const bad = toFailure(new Anthropic.BadRequestError(400, undefined, "invalid pdf", new Headers()));
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.equal(bad.code, "rejected_input");
  const limited = toFailure(new Anthropic.RateLimitError(429, undefined, "slow down", new Headers()));
  if (!limited.ok) assert.equal(limited.code, undefined);
});

test("stop reasons map to our stop values", () => {
  assert.equal(mapStop("end_turn"), "end");
  assert.equal(mapStop("max_tokens"), "truncated");
  assert.equal(mapStop("refusal"), "refusal");
});

test("generate fails without throwing when ANTHROPIC_API_KEY is not set", async () => {
  const saved = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try {
    const r = await createAnthropicProvider().generate("claude-opus-5-5", 64, { task: "classify", system: "s", prompt: "p" });
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /ANTHROPIC_API_KEY/);
  } finally {
    if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
  }
});

test("a connection failure or timeout may have been billed: code usage_unknown", () => {
  const r = toFailure(new Anthropic.APIConnectionError({ message: "socket hang up" }));
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "usage_unknown");
});
