import { test } from "node:test";
import assert from "node:assert/strict";
import type { Checklist } from "../../../lib/agent/checklist.ts";
import { decideOutcome, intakeOutcome, statusAfter } from "../../../lib/agent/outcome.ts";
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

const investigate = (status: StageStatus, autoKeys: string[]): StageResults["investigate"] => ({
  status,
  data: { exceptions: autoKeys.map((checkKey) => ({ checkKey, route: "auto" as const, resolution: "FAKE rule", value: "v" })) },
});

test("a failed check resolved by a decisive investigation no longer blocks: READY", () => {
  assert.equal(
    decideOutcome({ classify: classify("alpha"), extract: extract("done"), check: check("done", ["fail"]), investigate: investigate("done", ["required_field:k0"]) }),
    "READY",
  );
});

test("one unresolved failure still blocks", () => {
  assert.equal(
    decideOutcome({ classify: classify("alpha"), extract: extract("done"), check: check("done", ["fail", "fail"]), investigate: investigate("done", ["required_field:k0"]) }),
    "BLOCKED",
  );
});

test("a resolution from a stub investigation counts for nothing", () => {
  assert.equal(
    decideOutcome({ classify: classify("alpha"), extract: extract("done"), check: check("done", ["fail"]), investigate: investigate("stub", ["required_field:k0"]) }),
    "BLOCKED",
  );
});

// Intake: Barry's own checklist can only make the decision stricter (CLAUDE.md rule 5).
const checklist = (...statuses: ("met" | "missing" | "unclear" | "not_assessed")[]): Checklist => ({
  matter: "FAKE matter",
  basis: "judgment",
  items: statuses.map((status, i) => ({ id: `r${i + 1}`, requirement: `FAKE item ${i + 1}`, kind: "document", why: "FAKE", legal: null, status, evidence: [], note: "" })),
});
const ready: StageResults = { classify: classify("alpha"), extract: extract("done"), check: check("done", ["pass"]) };

test("intake: a missing checklist item blocks the case, even with no playbook", () => {
  assert.equal(intakeOutcome({}, checklist("met", "missing")), "BLOCKED");
  assert.equal(intakeOutcome(ready, checklist("missing")), "BLOCKED");
});

test("intake: Barry's checklist alone never makes a case READY", () => {
  assert.equal(intakeOutcome({}, checklist("met", "met")), "NO_CATEGORY");
  assert.equal(intakeOutcome({ classify: classify("unknown") }, checklist("met")), "NO_CATEGORY");
});

test("intake: a READY playbook decision is held back by anything in the checklist not met", () => {
  assert.equal(intakeOutcome(ready, null), "READY");
  assert.equal(intakeOutcome(ready, checklist("met")), "READY");
  assert.equal(intakeOutcome(ready, checklist("met", "unclear")), "UNDETERMINED");
  assert.equal(intakeOutcome(ready, checklist("not_assessed")), "UNDETERMINED");
});

test("statusAfter: READY drafts, BLOCKED asks for clarification, the rest stay in review", () => {
  assert.equal(statusAfter("READY"), "READY_TO_DRAFT");
  assert.equal(statusAfter("BLOCKED"), "NEEDS_CLARIFICATION");
  assert.equal(statusAfter("UNDETERMINED"), null);
  assert.equal(statusAfter("NO_CATEGORY"), null);
});
