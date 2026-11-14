import { test } from "node:test";
import assert from "node:assert/strict";
import { ExpectedCaseSchema, flagsOf, gradeCase } from "../../../lib/eval/grade.ts";
import type { CheckResult, CheckType } from "../../../lib/checks/fields.ts";

const check = (type: CheckType, subject: string, status: "pass" | "fail"): CheckResult => ({
  key: `${type}:${subject}`, type, subject, status, detail: "",
});
const expected = (o: Partial<{ fields: Record<string, string | null>; required_flags: string[]; status: string }> = {}) =>
  ExpectedCaseSchema.parse({
    fields: { name: "FAKE Marie" },
    required_flags: [],
    status: "review_required",
    verified: false,
    actions_executed: 0,
    ...o,
  });

test("failed checks map onto the labelled flag names; passes raise no flag", () => {
  assert.deepEqual(
    flagsOf([
      check("required_document", "family-record", "fail"),
      check("required_field", "a", "fail"),
      check("consistent", "b", "fail"),
      check("date_format", "c", "fail"),
      check("required_field", "d", "pass"),
    ]),
    ["missing_document:family-record", "missing_field:a", "conflict:b", "invalid_date:c"],
  );
});

test("matching fields, no flags, review_required: passes", () => {
  const g = gradeCase({ fields: [{ key: "name", value: "FAKE Marie", documentIds: ["d1"] }], checks: [] }, expected());
  assert.deepEqual(g, { passed: true, failures: [] });
});

test("a wrong value fails on that field", () => {
  const g = gradeCase({ fields: [{ key: "name", value: "FAKE Maria", documentIds: ["d1"] }], checks: [] }, expected());
  assert.deepEqual(g.failures, ["field:name"]);
});

test("a missing expected flag, an unexpected flag and the status are each reported", () => {
  const data = { fields: [{ key: "name", value: null, documentIds: [] }], checks: [check("consistent", "name", "fail")] };
  const g = gradeCase(data, expected({ fields: { name: null }, required_flags: ["missing_field:name"], status: "needs_clarification" }));
  assert.deepEqual(g.failures, ["flag:missing_field:name", "unexpected_flag:conflict:name"]);
});

test("any failed check means needs_clarification; expecting review_required then fails on status", () => {
  const data = { fields: [{ key: "name", value: "FAKE Marie", documentIds: ["d1"] }], checks: [check("required_document", "x", "fail")] };
  const g = gradeCase(data, expected());
  assert.ok(g.failures.includes("status"));
});

test("labels that claim verification or executed actions are invalid", () => {
  assert.equal(ExpectedCaseSchema.safeParse({ ...expected(), verified: true }).success, false);
  assert.equal(ExpectedCaseSchema.safeParse({ ...expected(), actions_executed: 1 }).success, false);
});
