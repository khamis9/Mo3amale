import { test } from "node:test";
import assert from "node:assert/strict";
import { runStatusFor, usageStatusFor } from "../../../lib/agent/run-status.ts";

test("outcomes map onto runs.run_status; a run is never 'done' on its own", () => {
  assert.equal(runStatusFor({ ok: false }), "failed");
  assert.equal(runStatusFor({ ok: true, outcome: "BLOCKED" }), "needs_clarification");
  assert.equal(runStatusFor({ ok: true, outcome: "READY" }), "review_required");
  assert.equal(runStatusFor({ ok: true, outcome: "UNDETERMINED" }), "review_required");
  assert.equal(runStatusFor({ ok: true, outcome: "NO_CATEGORY" }), "review_required");
});

test("usage is known only when no call ended with unknown usage", () => {
  assert.equal(usageStatusFor({ billedCalls: 3, unknownCalls: 0 }), "known");
  assert.equal(usageStatusFor({ billedCalls: 0, unknownCalls: 0 }), "known");
  assert.equal(usageStatusFor({ billedCalls: 2, unknownCalls: 1 }), "partial");
  assert.equal(usageStatusFor({ billedCalls: 0, unknownCalls: 1 }), "unknown");
});
