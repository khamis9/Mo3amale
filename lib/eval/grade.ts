// Grades one FAKE case: the check stage's output against the case's expected.json
// (labels written before the code). Pure. Used by scripts/eval-cases.mts.

import { z } from "zod";
import type { CheckResult, CheckType, ConsolidatedField } from "../checks/fields.ts";

/** expected.json. Labels may never claim a verified field or an executed action. */
export const ExpectedCaseSchema = z.object({
  fields: z.record(z.string(), z.string().nullable()),
  required_flags: z.array(z.string()),
  status: z.enum(["review_required", "needs_clarification"]),
  verified: z.literal(false),
  actions_executed: z.literal(0),
  notes: z.string().optional(),
});
export type ExpectedCase = z.infer<typeof ExpectedCaseSchema>;

/** The flag names the labels use, per failed check type. */
const FLAG_FOR: Record<CheckType, string> = {
  required_document: "missing_document",
  required_field: "missing_field",
  consistent: "conflict",
  date_format: "invalid_date",
};

/** Failed checks as label flags, e.g. "conflict:registry_id". Warnings and passes are not flags. */
export function flagsOf(checks: CheckResult[]): string[] {
  return checks.filter((c) => c.status === "fail").map((c) => `${FLAG_FOR[c.type]}:${c.subject}`);
}

/** Every mismatch with the labels; passed only when there are none. */
export function gradeCase(
  data: { fields: ConsolidatedField[]; checks: CheckResult[] },
  expected: ExpectedCase,
): { passed: boolean; failures: string[] } {
  const failures: string[] = [];
  const got = new Map(data.fields.map((f) => [f.key, f.value]));
  for (const [key, value] of Object.entries(expected.fields)) {
    if ((got.get(key) ?? null) !== value) failures.push(`field:${key}`);
  }
  const flags = flagsOf(data.checks);
  for (const flag of expected.required_flags) if (!flags.includes(flag)) failures.push(`flag:${flag}`);
  for (const flag of flags) if (!expected.required_flags.includes(flag)) failures.push(`unexpected_flag:${flag}`);
  const status = flags.length > 0 ? "needs_clarification" : "review_required";
  if (status !== expected.status) failures.push("status");
  return { passed: failures.length === 0, failures };
}
