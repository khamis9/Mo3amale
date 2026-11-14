import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyStage } from "../../../lib/agent/stages/classify.ts";
import { buildClassifyPrompt, CLASSIFY_SYSTEM, UNTRUSTED_NOTICE } from "../../../lib/agent/prompts.ts";
import type { CaseState, ReadDocument } from "../../../lib/agent/stages/types.ts";
import { doc, fakeConfig, fakeCtx, state } from "./helpers.mts";

const readDoc = (id: string, summary: string, readable = true): ReadDocument => ({
  documentId: id,
  readable,
  reason: readable ? null : "no file",
  kindGuess: readable ? "deed" : null,
  language: readable ? "ar" : null,
  issueDate: null,
  summary: readable ? summary : "",
});

function withEvidence(summary: string | null = "transfer father's apartment"): CaseState {
  const s = state([doc("d1")], { summary });
  s.results.read = { status: "done", data: { documents: [readDoc("d1", "FAKE deed listing heirs")] } };
  return s;
}

const answer = (category: string, confidence: number) => JSON.stringify({ category, confidence, reason: "FAKE reason" });

async function classify(category: string, confidence: number, s: CaseState = withEvidence()) {
  const { ctx, calls } = fakeCtx(() => answer(category, confidence));
  return { r: await classifyStage.run(s, ctx), calls };
}

test("confident, configured answer is accepted", async () => {
  const { r } = await classify("alpha", 0.9);
  assert.ok(r.ok);
  assert.equal(r.value.status, "done");
  assert.equal(r.value.data.category, "alpha");
  assert.equal(r.value.data.reason, "FAKE reason");
});

test("confidence exactly at the threshold is accepted", async () => {
  const { r } = await classify("alpha", 0.7);
  assert.ok(r.ok);
  assert.equal(r.value.data.category, "alpha");
});

test("below the threshold -> unknown, raw answer kept", async () => {
  const { r } = await classify("alpha", 0.69);
  assert.ok(r.ok);
  assert.deepEqual(
    { category: r.value.data.category, raw: r.value.data.rawCategory, conf: r.value.data.confidence },
    { category: "unknown", raw: "alpha", conf: 0.69 },
  );
});

test("a category that is not configured -> unknown", async () => {
  const { r } = await classify("gamma", 0.99);
  assert.ok(r.ok);
  assert.equal(r.value.data.category, "unknown");
  assert.equal(r.value.data.rawCategory, "gamma");
});

test("the model may answer unknown itself", async () => {
  const { r } = await classify("unknown", 0.9);
  assert.ok(r.ok);
  assert.equal(r.value.data.category, "unknown");
});

test("no evidence -> unknown without a model call", async () => {
  const s = state([doc("d1", { storagePath: null })], { summary: "  " });
  s.results.read = { status: "done", data: { documents: [readDoc("d1", "", false)] } };
  const { r, calls } = await classify("alpha", 0.9, s);
  assert.ok(r.ok);
  assert.equal(calls.length, 0);
  assert.deepEqual(r.value.data, { category: "unknown", rawCategory: null, confidence: 0, reason: "no evidence" });
});

test("a lawyer's note alone counts as evidence", async () => {
  const s = state([], { summary: "inheritance file" });
  s.results.read = { status: "done", data: { documents: [] } };
  const { r, calls } = await classify("alpha", 0.9, s);
  assert.ok(r.ok);
  assert.equal(calls.length, 1);
});

test("confidence outside 0..1 fails the stage", async () => {
  const { r } = await classify("alpha", 1.4);
  assert.equal(r.ok, false);
});

test("the prompt lists every configured category from config", () => {
  const prompt = buildClassifyPrompt(fakeConfig(), withEvidence());
  for (const s of ["alpha", "beta", "عقد ألفا", "عقد بيتا", "The beta kind of paperwork."]) assert.ok(prompt.includes(s), s);
  assert.ok(prompt.includes("FAKE deed listing heirs"));
  assert.ok(prompt.includes("transfer father's apartment"));
});

test("the prompt contains no category that is not in config", () => {
  assert.equal(buildClassifyPrompt(fakeConfig(), withEvidence()).toLowerCase().includes("inheritance"), false);
});

test("the classify system prompt carries the notice and the unknown rule", () => {
  assert.ok(CLASSIFY_SYSTEM.includes(UNTRUSTED_NOTICE));
  assert.ok(CLASSIFY_SYSTEM.includes('If none of the categories clearly fits, answer "unknown".'));
});
