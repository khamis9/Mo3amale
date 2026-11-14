import { test } from "node:test";
import assert from "node:assert/strict";
import { decideOutcome } from "../../../lib/agent/outcome.ts";
import type { StageResults, StageStatus } from "../../../lib/agent/stages/types.ts";

const classify = (category: string): StageResults["classify"] => ({
  status: "done",
  data: { category, rawCategory: category, confidence: 0.9, reason: "r" },
});
const extract = (status: StageStatus): StageResults["extract"] => ({ status, data: { fields: [], skipped: [] } });
const check = (status: StageStatus, statuses: ("pass" | "warn" | "fail")[] = []): StageResults["check"] => ({
  status,
  data: {
    fields: [],
    checks: statuses.map((s, i) => ({ key: `required_field:k${i}`, type: "required_field" as const, subject: `k${i}`, status: s, detail: "" })),
  },
});

test("unknown category -> NO_CATEGORY", () => {
  assert.equal(decideOutcome({ classify: classify("unknown") }), "NO_CATEGORY");
});

test("missing classify -> NO_CATEGORY", () => {
  assert.equal(decideOutcome({}), "NO_CATEGORY");
});

test("stub check -> UNDETERMINED, even if its list is empty", () => {
  assert.equal(decideOutcome({ classify: classify("alpha"), extract: extract("done"), check: check("stub") }), "UNDETERMINED");
});

test("stub extract with done check -> UNDETERMINED", () => {
  assert.equal(
    decideOutcome({ classify: classify("alpha"), extract: extract("stub"), check: check("done", ["pass"]) }),
    "UNDETERMINED",
  );
});

test("done check with one fail -> BLOCKED", () => {
  assert.equal(
    decideOutcome({ classify: classify("alpha"), extract: extract("done"), check: check("done", ["pass", "fail"]) }),
    "BLOCKED",
  );
});

test("done extract and done check with only pass/warn -> READY", () => {
  assert.equal(
    decideOutcome({ classify: classify("alpha"), extract: extract("done"), check: check("done", ["pass", "warn"]) }),
    "READY",
  );
});

test("a stub can never produce READY", () => {
  const statuses: StageStatus[] = ["done", "stub"];
  for (const e of statuses) {
    for (const c of statuses) {
      if (e === "done" && c === "done") continue;
      for (const checks of [[], ["pass"], ["warn"], ["fail"]] as ("pass" | "warn" | "fail")[][]) {
        const outcome = decideOutcome({ classify: classify("alpha"), extract: extract(e), check: check(c, checks) });
        assert.notEqual(outcome, "READY", `extract=${e} check=${c} checks=${checks.join(",")}`);
      }
    }
  }
});
