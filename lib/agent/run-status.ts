// How a pipeline run is labelled in the runs table (run_status, usage_status).
// Pure. A run is never "done" by itself: at best a human has to review it.

import type { Outcome } from "./outcome.ts";

/** Values allowed by the runs.run_status check constraint that the pipeline writes. */
export type RunStatus = "review_required" | "needs_clarification" | "failed";
export type UsageStatus = "known" | "partial" | "unknown";

/** failed > needs_clarification (BLOCKED) > review_required (everything else). */
export function runStatusFor(run: { ok: false } | { ok: true; outcome: Outcome }): RunStatus {
  if (!run.ok) return "failed";
  return run.outcome === "BLOCKED" ? "needs_clarification" : "review_required";
}

/** known only when no call ended without token counts (CLAUDE.md rule 4: unknown is never zero). */
export function usageStatusFor(calls: { billedCalls: number; unknownCalls: number }): UsageStatus {
  if (calls.unknownCalls === 0) return "known";
  return calls.billedCalls > 0 ? "partial" : "unknown";
}
