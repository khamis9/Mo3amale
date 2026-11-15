import { test } from "node:test";
import assert from "node:assert/strict";
import { toBriefRecord } from "../../../lib/agent/brief-record.ts";
import type { StageDataMap } from "../../../lib/agent/stages/types.ts";

const brief = (factCitations = ["c1"], issueCitations = ["c2"]): StageDataMap["brief"] => ({
  body: {
    facts: [{ id: "fact:name", text: "Name: FAKE Marie", citations: factCitations }],
    issues: [{ id: "issue:x", severity: "blocking", title: "T", text: "X", route: "lawyer", citations: issueCitations }],
    next_steps: ["Decide: T."],
    decision: "BLOCKED",
  },
  citations: [
    { id: "c1", kind: "document", documentId: "doc-1", articleId: null, page: 1, citedText: "Name: FAKE Marie", verified: true },
    { id: "c2", kind: "article", documentId: null, articleId: "FAKE-src:7", page: null, citedText: "FAKE text", verified: true },
  ],
});

const counter = () => {
  let n = 0;
  return () => `id-${++n}`;
};

test("every citation gets a new id and the body points at the new ids", () => {
  const r = toBriefRecord(brief(), counter());
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.value.body.facts[0].citations, ["id-1"]);
  assert.deepEqual(r.value.body.issues[0].citations, ["id-2"]);
  assert.deepEqual(r.value.citations, [
    { id: "id-1", kind: "document", document_id: "doc-1", article_id: null, page: 1, cited_text: "Name: FAKE Marie", verified: true },
    { id: "id-2", kind: "article", document_id: null, article_id: "FAKE-src:7", page: null, cited_text: "FAKE text", verified: true },
  ]);
});

test("the stage's own data is not mutated", () => {
  const data = brief();
  toBriefRecord(data, counter());
  assert.deepEqual(data.body.facts[0].citations, ["c1"]);
});

test("a body citing an id that has no citation is a bug and fails", () => {
  const r = toBriefRecord(brief(["c9"]), counter());
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /c9/);
});

test("an UNDETERMINED decision is stored as NO_PLAYBOOK, never READY (the read schema has no UNDETERMINED)", () => {
  const data = brief();
  data.body.decision = "UNDETERMINED";
  const r = toBriefRecord(data, counter());
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.body.decision, "NO_PLAYBOOK");
});

test("the stored body passes the UI's briefBodySchema", async () => {
  const { briefBodySchema } = await import("../../../lib/queries/brief-types.ts");
  for (const decision of ["READY", "BLOCKED", "NO_PLAYBOOK", "UNDETERMINED"] as const) {
    const data = brief();
    data.body.decision = decision;
    const r = toBriefRecord(data, counter());
    assert.ok(r.ok);
    assert.ok(briefBodySchema.safeParse(r.value.body).success, decision);
  }
});
