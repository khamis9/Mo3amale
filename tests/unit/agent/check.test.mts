import { test } from "node:test";
import assert from "node:assert/strict";
import { checkStage } from "../../../lib/agent/stages/check.ts";
import type { Mo3amleConfig } from "../../../lib/config/schema.ts";
import type { CaseState, ExtractedField, StageStatus } from "../../../lib/agent/stages/types.ts";
import { doc, fakeCtx, state } from "./helpers.mts";

const ctx = () => fakeCtx(() => new Error("the check stage must not call a model")).ctx;

/** alpha playbook: needs a death-record, field `name` from death-record and family-record. */
function playbook(c: ReturnType<typeof ctx>, status: Mo3amleConfig["status"]) {
  const alpha = c.config.categories.alpha;
  alpha.status = status;
  alpha.required_documents = [{ kind: "death-record", label: "Death record", original_required: null, copies: null, conditions: null }];
  alpha.output_form.fields = [
    { key: "name", label: "Name", sources: ["death-record", "family-record"], required: true, format: "text" },
  ];
}

function extracted(fields: ExtractedField[], extractStatus: StageStatus = "done", kinds = ["death-record", "family-record"]): CaseState {
  const s = state(kinds.map((kind, i) => doc(`d${i + 1}`, { kind })));
  s.results.classify = { status: "done", data: { category: "alpha", rawCategory: "alpha", confidence: 0.9, reason: "" } };
  s.results.extract = { status: extractStatus, data: { fields, skipped: [] } };
  return s;
}

const seen = (value: string | null, documentId: string): ExtractedField => ({
  key: "name", value, documentId, page: value ? 1 : null, quote: value,
});

test("a playbook with no documents and no fields is a stub with no checks", async () => {
  const c = ctx();
  const r = await checkStage.run(extracted([]), c);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.status, "stub");
  assert.deepEqual(r.value.data, { fields: [], checks: [] });
});

test("an active playbook with real extraction: checks are done", async () => {
  const c = ctx();
  playbook(c, "active");
  const r = await checkStage.run(extracted([seen("FAKE Marie", "d1"), seen("FAKE Marie", "d2")]), c);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.status, "done");
  assert.deepEqual(r.value.data.fields, [{ key: "name", value: "FAKE Marie", documentIds: ["d1", "d2"] }]);
  assert.deepEqual(
    r.value.data.checks.map((x) => `${x.key}=${x.status}`),
    ["required_document:death-record=pass", "required_field:name=pass", "consistent:name=pass"],
  );
});

test("documents that disagree fail the consistency check", async () => {
  const c = ctx();
  playbook(c, "active");
  const r = await checkStage.run(extracted([seen("FAKE Marie", "d1"), seen("FAKE Maria", "d2")]), c);
  assert.ok(r.ok);
  assert.ok(r.value.data.checks.some((x) => x.key === "consistent:name" && x.status === "fail"));
});

test("a missing required document fails", async () => {
  const c = ctx();
  playbook(c, "active");
  const r = await checkStage.run(extracted([seen("FAKE Marie", "d1")], "done", ["family-record"]), c);
  assert.ok(r.ok);
  assert.ok(r.value.data.checks.some((x) => x.key === "required_document:death-record" && x.status === "fail"));
});

test("an unconfirmed (stub) playbook: checks are computed but marked stub, so they cannot move the case", async () => {
  const c = ctx();
  playbook(c, "stub");
  const r = await checkStage.run(extracted([seen("FAKE Marie", "d1")]), c);
  assert.ok(r.ok);
  assert.equal(r.value.status, "stub");
  assert.ok(r.value.data.checks.length > 0);
});

test("a stub extraction makes the checks a stub too, even on an active playbook", async () => {
  const c = ctx();
  playbook(c, "active");
  const r = await checkStage.run(extracted([], "stub"), c);
  assert.ok(r.ok);
  assert.equal(r.value.status, "stub");
});
