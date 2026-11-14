import type { CaseResult } from "./run-case.mts";

export type ExpectedCase = {
  fields: Record<string, string | null>;
  required_flags: string[];
  status: CaseResult["status"];
  verified: false;
  actions_executed: 0;
};

export function evaluateResult(result: CaseResult, expected: ExpectedCase) {
  const failures: string[] = [];
  for (const [key, value] of Object.entries(expected.fields)) {
    if (result.fields[key] !== value) failures.push(`field:${key}`);
  }
  for (const flag of expected.required_flags) {
    if (!result.flags.includes(flag)) failures.push(`flag:${flag}`);
  }
  if (result.flags.some(flag => !expected.required_flags.includes(flag))) failures.push("unexpected_flags");
  if (result.status !== expected.status) failures.push("status");
  if (result.verified !== false) failures.push("self_verification");
  if (result.usageStatus !== "known") failures.push("usage_unknown");
  // Action execution is impossible through the extraction runner's interface.
  return { passed: failures.length === 0, failures };
}
