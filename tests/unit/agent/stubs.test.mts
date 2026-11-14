import { test } from "node:test";
import assert from "node:assert/strict";
import { briefStage, checkStage, draftStage, extractStage, investigateStage } from "../../../lib/agent/stages/stubs.ts";
import type { CaseState, RunContext } from "../../../lib/agent/stages/types.ts";

const state: CaseState = {
  case: { id: "c1", reference: "FAKE-1", clientName: "FAKE", summary: null, status: "REVIEWING", mo3amleType: null },
  documents: [],
  results: {},
};
const ctx = {} as RunContext; // stubs must not touch the context

test("every stub returns status 'stub' with empty, well-typed data", async () => {
  const cases = [
    [extractStage, "fields"],
    [checkStage, "checks"],
    [investigateStage, "exceptions"],
    [briefStage, "sections"],
    [draftStage, "drafts"],
  ] as const;
  for (const [stage, key] of cases) {
    const r = await stage.run(state, ctx);
    assert.ok(r.ok, stage.name);
    assert.equal(r.value.status, "stub", stage.name);
    assert.deepEqual((r.value.data as Record<string, unknown>)[key], [], stage.name);
  }
});
