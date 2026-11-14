import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createTranscriptProvider } from "../../../lib/eval/transcript-provider.ts";
import type { LlmRequest } from "../../../lib/llm/types.ts";

const CASES = path.join(process.cwd(), "cases");
const png = (name: string) => [{ name, mimeType: "image/png", data: new Uint8Array([1]) }];
const req = (o: Partial<LlmRequest>): LlmRequest => ({ task: "read", system: "s", prompt: "p", ...o });

async function answer(reference: string, request: LlmRequest) {
  const r = await createTranscriptProvider(CASES, { reference, category: "inheritance_deed" }).generate({ model: "m", maxOutputTokens: 100, temperature: 0 }, request);
  assert.ok(r.ok, r.ok ? "" : r.error);
  return { ...r.value, json: JSON.parse(r.value.text) };
}

test("read reports the kind from the transcript", async () => {
  const a = await answer("FAKE-0001", req({ task: "read", attachments: png("death-record.png") }));
  assert.equal(a.json.kind_guess, "death-record");
  assert.equal(a.json.language, "en");
  assert.equal(a.json.issue_date, null);
  assert.match(a.json.summary, /FAKE Marie Haddad/);
});

test("classify answers the manifest category with confidence 1", async () => {
  const a = await answer("FAKE-0001", req({ task: "classify" }));
  assert.deepEqual(a.json, { category: "inheritance_deed", confidence: 1, reason: "scripted: category from the FAKE manifest" });
});

test("extract abstains on an illegible value", async () => {
  const prompt = `Copy these fields. Answer in JSON.\n${JSON.stringify({ fields: [{ key: "death_date", label: "Date of death" }, { key: "deceased_name", label: "Name" }] })}`;
  const a = await answer("FAKE-0004", req({ task: "extract", prompt, attachments: png("death-record.png") }));
  assert.deepEqual(a.json.fields.death_date, { value: null, page: null, quote: null });
  assert.equal(a.json.fields.deceased_name.value, "FAKE Rami Daher");
});

test("usage is always zero tokens", async () => {
  const a = await answer("FAKE-0001", req({ task: "classify" }));
  assert.deepEqual([a.tokensIn, a.tokensOut, a.stop], [0, 0, "end"]);
});

test("a missing transcript fails", async () => {
  const r = await createTranscriptProvider(CASES, { reference: "FAKE-0001", category: "x" })
    .generate({ model: "m", maxOutputTokens: 100, temperature: 0 }, req({ task: "read", attachments: png("no-such-document.png") }));
  assert.equal(r.ok, false);
});
