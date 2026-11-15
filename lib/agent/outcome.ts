// The case decision. Computed from check results and code-only playbook rules
// (the investigate stage), so no model output can talk a case into READY
// (PLAN.md section 10). Stubs always mean "not verified".

import type { CaseStatus } from "../case-status.ts";
import { UNKNOWN_CATEGORY } from "../config/schema.ts";
import type { Checklist } from "./checklist.ts";
import type { StageResults } from "./stages/types.ts";

export const OUTCOMES = ["NO_CATEGORY", "UNDETERMINED", "READY", "BLOCKED"] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** Check keys a decisive investigation resolved by a playbook rule. A stub investigation resolves nothing. */
export function resolvedChecks(results: StageResults): Set<string> {
  const inv = results.investigate;
  if (!inv || inv.status !== "done") return new Set();
  return new Set(inv.data.exceptions.filter((e) => e.route === "auto").map((e) => e.checkKey));
}

/** NO_CATEGORY > UNDETERMINED (anything stubbed) > BLOCKED (an unresolved failed check) > READY. */
export function decideOutcome(results: StageResults): Outcome {
  const { classify, extract, check } = results;
  if (!classify || classify.data.category === UNKNOWN_CATEGORY) return "NO_CATEGORY";
  if (!check || check.status === "stub" || !extract || extract.status === "stub") return "UNDETERMINED";
  const resolved = resolvedChecks(results);
  if (check.data.checks.some((c) => c.status === "fail" && !resolved.has(c.key))) return "BLOCKED";
  return "READY";
}

/** An intake run's outcome: the playbook decision, made stricter by Barry's own checklist. A missing item
 *  blocks the case; anything not met holds it back from READY. His judgment never makes a case READY (rule 5). */
export function intakeOutcome(results: StageResults, checklist: Checklist | null): Outcome {
  const base = decideOutcome(results);
  const items = checklist?.items ?? [];
  if (base === "BLOCKED" || items.some((i) => i.status === "missing")) return "BLOCKED";
  if (base === "READY" && items.some((i) => i.status !== "met")) return "UNDETERMINED";
  return base;
}

/** The case status an outcome moves a case to, or null to leave it in REVIEWING. */
export function statusAfter(outcome: Outcome): CaseStatus | null {
  return outcome === "READY" ? "READY_TO_DRAFT" : outcome === "BLOCKED" ? "NEEDS_CLARIFICATION" : null;
}
