// The case decision. Computed from check results only, so no model output can
// talk a case into READY (PLAN.md section 10). Stubs always mean "not verified".

import { UNKNOWN_CATEGORY } from "../config/schema.ts";
import type { StageResults } from "./stages/types.ts";

export const OUTCOMES = ["NO_CATEGORY", "UNDETERMINED", "READY", "BLOCKED"] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** NO_CATEGORY > UNDETERMINED (anything stubbed) > BLOCKED (a failed check) > READY. */
export function decideOutcome(results: StageResults): Outcome {
  const { classify, extract, check } = results;
  if (!classify || classify.data.category === UNKNOWN_CATEGORY) return "NO_CATEGORY";
  if (!check || check.status === "stub" || !extract || extract.status === "stub") return "UNDETERMINED";
  if (check.data.checks.some((c) => c.status === "fail")) return "BLOCKED";
  return "READY";
}
