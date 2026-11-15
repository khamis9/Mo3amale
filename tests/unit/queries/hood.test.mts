import { test } from "node:test";
import assert from "node:assert/strict";
import { toTimeline } from "../../../lib/queries/hood.ts";

test("timeline follows pipeline order and times each step from the previous one", () => {
  const t = toTimeline("2026-01-01T00:00:00.000Z", [
    { stage: "classify", status: "done", error: null, created_at: "2026-01-01T00:00:03.000Z" },
    { stage: "read", status: "done", error: null, created_at: "2026-01-01T00:00:01.000Z" },
    { stage: "draft", status: "stub", error: null, created_at: "2026-01-01T00:00:04.500Z" },
  ]);
  assert.deepEqual(t.map((s) => s.stage), ["read", "classify", "extract", "check", "investigate", "brief", "draft"]);
  assert.equal(t[0].durationMs, 1000);
  assert.equal(t[1].durationMs, 2000);
  assert.equal(t[2].status, null);
  assert.equal(t[2].durationMs, null);
  assert.equal(t[6].status, "stub");
  assert.equal(t[6].durationMs, 1500);
});
