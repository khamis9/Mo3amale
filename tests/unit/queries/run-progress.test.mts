import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveProgress, type RunEventRow, type StageResultRow } from "../../../lib/queries/run-progress.ts";

const open = { id: "run-1", case_id: "case-1", started_at: "2026-11-15T08:00:00Z", ended_at: null };
const closed = { ...open, ended_at: "2026-11-15T08:05:00Z" };
const step = (n: number, title: string, ok = true): RunEventRow => ({ event_type: "barry_step", detail: { runId: "run-1", n, tool: "t", title, why: "FAKE", ok } });
const answered = (detail: Record<string, unknown>): RunEventRow => ({ event_type: "barry_answered", detail: { runId: "run-1", steps: 2, stopped: "answered", ...detail } });
const stage = (name: string, status: StageResultRow["status"] = "done"): StageResultRow => ({ id: name, run_id: "run-1", stage: name, status, data: {}, error: null, created_at: "2026-11-15T08:01:00Z" });

test("a Barry run lists the steps he chose, then 'working' on the next while it is open", () => {
  const p = deriveProgress(open, [stage("read")], [step(1, "Worked out the transaction type"), step(2, "Read a document in full")]);
  assert.deepEqual(p.steps.map((s) => `${s.title}:${s.state}`), ["Worked out the transaction type:done", "Read a document in full:done", "Choosing the next step:working"]);
  assert.equal(p.line, "Read a document in full. Choosing the next step…");
  // Stages Barry's tools ran are not listed as skipped pipeline stages.
  assert.ok(!p.steps.some((s) => s.state === "skipped"));
});

test("a run with no events yet shows Barry looking at the case", () => {
  const p = deriveProgress(open, [], []);
  assert.deepEqual(p.steps.map((s) => s.state), ["working"]);
  assert.equal(p.line, "Looking at the case…");
});

test("a tool call that didn't work is 'retried', not a failed run", () => {
  const p = deriveProgress(closed, [], [step(1, "Checked the file", false), step(2, "Checked the file"), answered({})]);
  assert.deepEqual(p.steps.map((s) => s.state), ["retried", "done"]);
  assert.equal(p.error, null);
  assert.equal(p.line, "Run finished");
});

test("a finished intake shows the outcome code decided", () => {
  const p = deriveProgress(closed, [], [step(1, "Checked the file"), answered({ outcome: "BLOCKED" })]);
  assert.equal(p.outcome, "BLOCKED");
  assert.match(p.line, /something is missing/);
  assert.equal(deriveProgress(closed, [], [answered({ outcome: "nonsense" })]).outcome, null);
});

test("the step limit and a failure are each shown for what they are", () => {
  assert.match(deriveProgress(closed, [], [step(1, "A"), answered({ stopped: "step_limit" })]).line, /ran out of steps/);
  const failed = deriveProgress(closed, [], [step(1, "A"), { event_type: "barry_failed", detail: { runId: "run-1", error: "FAKE outage" } }]);
  assert.equal(failed.error, "FAKE outage");
  assert.equal(failed.line, "The run stopped with an error");
  assert.ok(!failed.steps.some((s) => s.state === "working"));
});

test("a stale open run uses the fallback error and stops 'working'", () => {
  const p = deriveProgress(open, [], [step(1, "A")], "The run never finished (the server may have stopped).");
  assert.match(p.error ?? "", /never finished/);
  assert.ok(!p.steps.some((s) => s.state === "working"));
});

test("a fixed-pipeline run (no Barry events) still shows its stages; a stub is never a pass", () => {
  const p = deriveProgress(closed, [stage("read"), stage("classify"), stage("extract", "stub")], []);
  assert.deepEqual(p.steps.slice(0, 4).map((s) => `${s.key}:${s.state}`), ["read:done", "classify:done", "extract:stub", "check:skipped"]);
  assert.match(p.line, /not built yet/);
});
