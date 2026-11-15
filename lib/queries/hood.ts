// "Under the hood" for one case: Barry's pipeline timeline (latest run), every run's
// tokens and cost (rule 4), and the append-only audit trail. Read with the caller's client (RLS).

import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, ok, type Result } from "../result.ts";
import { isMissingTable } from "./cases.ts";
import { RUN_STAGES, type RunStage, type StageResultRow } from "./run-progress.ts";

export interface RunCostRow {
  id: string;
  model: string;
  tokens_in: number;
  tokens_out: number;
  /** numeric comes back as a string from PostgREST. */
  cost_usd: number | string;
  minutes: number | string;
  started_at: string;
  ended_at: string | null;
}

export interface AuditEventRow {
  id: number | string;
  actor: string;
  event_type: string;
  detail: Record<string, unknown> | null;
  created_at: string;
}

export interface TimelineStep {
  stage: RunStage;
  status: StageResultRow["status"] | null;
  error: string | null;
  /** Milliseconds since the previous recorded step (or the run start); null when not recorded. */
  durationMs: number | null;
}

export interface Hood {
  runs: RunCostRow[];
  timeline: TimelineStep[];
  audit: AuditEventRow[];
}

const AUDIT_LIMIT = 100;
const RUN_LIMIT = 20;

/** Pure: one row per pipeline stage, in pipeline order, timed from the recorded created_at values. */
export function toTimeline(runStartedAt: string | null, results: Pick<StageResultRow, "stage" | "status" | "error" | "created_at">[]): TimelineStep[] {
  const sorted = [...results].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const durations = new Map<string, number>();
  let prev = runStartedAt ? new Date(runStartedAt).getTime() : null;
  for (const r of sorted) {
    const at = new Date(r.created_at).getTime();
    if (prev !== null && Number.isFinite(at)) durations.set(r.stage, Math.max(0, at - prev));
    prev = at;
  }
  return RUN_STAGES.map((stage) => {
    const row = sorted.findLast((r) => r.stage === stage);
    return { stage, status: row?.status ?? null, error: row?.error ?? null, durationMs: row ? (durations.get(stage) ?? null) : null };
  });
}

/** Runs (newest first), the latest run's timeline and the newest audit events of one case. */
export async function getHood(supabase: SupabaseClient, caseId: string): Promise<Result<Hood>> {
  const [runs, audit] = await Promise.all([
    supabase
      .from("runs")
      .select("id, model, tokens_in, tokens_out, cost_usd, minutes, started_at, ended_at")
      .eq("case_id", caseId)
      .order("started_at", { ascending: false })
      .limit(RUN_LIMIT),
    supabase
      .from("audit_events")
      .select("id, actor, event_type, detail, created_at")
      .eq("case_id", caseId)
      .order("created_at", { ascending: false })
      .limit(AUDIT_LIMIT),
  ]);
  if (runs.error && !isMissingTable(runs.error)) return fail(runs.error.message, runs.error.code);
  if (audit.error && !isMissingTable(audit.error)) return fail(audit.error.message, audit.error.code);
  const runRows = (runs.data ?? []) as RunCostRow[];
  const latest = runRows[0] ?? null;

  let results: StageResultRow[] = [];
  if (latest) {
    const res = await supabase
      .from("stage_results")
      .select("id, run_id, stage, status, data, error, created_at")
      .eq("run_id", latest.id)
      .order("created_at", { ascending: true });
    if (res.error && !isMissingTable(res.error)) return fail(res.error.message, res.error.code);
    results = (res.data ?? []) as StageResultRow[];
  }

  return ok({
    runs: runRows,
    timeline: latest ? toTimeline(latest.started_at, results) : [],
    audit: (audit.data ?? []) as AuditEventRow[],
  });
}
