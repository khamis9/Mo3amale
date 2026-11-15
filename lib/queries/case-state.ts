// Pure: the one state a case shows on the desk and in its header, from the latest run and
// brief decision. Never "in progress" once a run has finished. No Supabase here.

import type { CaseStatus } from "../case-status.ts";
import type { CaseDecision, CaseListItem } from "./types.ts";

export type CaseState = "READY" | "BLOCKED" | "NO_PLAYBOOK" | "RUNNING" | "NOT_RUN";

/** Where the latest run stands: open, closed cleanly, closed by a stop or block, or none yet. */
export type RunPhase = "running" | "finished" | "stopped" | "none";

/**
 * An open run older than this is treated as abandoned (the server stopped mid-run and
 * could not close it), so it neither blocks the button nor shows as running forever.
 */
export const RUN_STALE_MINUTES = 30;

// runs.run_status values that mean the run ended without a clean result.
const STOPPED_RUN_STATUSES: readonly string[] = ["blocked", "needs_clarification", "failed"];

/** The latest run's phase from its row. A stale open run counts as stopped. */
export function runPhaseOf(
  run: { started_at: string; ended_at: string | null; run_status?: string | null } | null,
  now: Date = new Date()
): RunPhase {
  if (!run) return "none";
  if (run.ended_at === null) {
    const stale = now.getTime() - new Date(run.started_at).getTime() > RUN_STALE_MINUTES * 60_000;
    return stale ? "stopped" : "running";
  }
  return run.run_status && STOPPED_RUN_STATUSES.includes(run.run_status) ? "stopped" : "finished";
}

/**
 * Running wins, then the brief's decision, then a blocked status or stopped run. A finished
 * run without a decision needs the paralegal too, so it reads BLOCKED, never "running".
 * Without run information (`undefined`), a REVIEWING case is assumed to be running.
 */
export function caseStateOf(decision: CaseDecision | null, status: CaseStatus, run?: RunPhase): CaseState {
  if (run === "running") return "RUNNING";
  if (decision) return decision;
  if (status === "BLOCKED" || status === "NEEDS_CLARIFICATION") return "BLOCKED";
  if (run === "stopped" || run === "finished") return "BLOCKED";
  if (status === "REVIEWING" && run === undefined) return "RUNNING";
  return "NOT_RUN";
}

/** True when the paralegal has to act: blocked, or open issues. (Approvals are added by the caller.) */
export function needsYou(item: Pick<CaseListItem, "decision" | "status" | "openIssues" | "run">): boolean {
  return item.openIssues > 0 || caseStateOf(item.decision, item.status, item.run) === "BLOCKED";
}

export interface DemoHide {
  refPrefixes: readonly string[];
  clientNames: readonly string[];
}

/** Hides test artifacts from lists by config. Display only: nothing is deleted. */
export function isHiddenCase(item: Pick<CaseListItem, "ref" | "clientName">, hide: DemoHide): boolean {
  const client = item.clientName.trim().toLowerCase();
  return hide.refPrefixes.some((p) => item.ref.startsWith(p)) || hide.clientNames.some((n) => n.trim().toLowerCase() === client);
}
