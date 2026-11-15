// Reads Barry's runs for one case through the caller's client (RLS: paralegals only).
// Used by the case page (live progress) and by the Run Barry server action (one run at a time).

import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, ok, type Result } from "../result.ts";
import { isMissingTable } from "./cases.ts";
import { deriveProgress, RUN_EVENT_TYPES, type RunEventRow, type RunProgress, type RunRow, type StageResultRow } from "./run-progress.ts";

/** Far more than one run's events: a run is capped well below this many steps by config. */
const MAX_RUN_EVENTS = 200;

/**
 * A run with no ended_at older than this is treated as abandoned (the server stopped
 * mid-run and could not close it), so it does not block the button forever.
 */
export const RUN_STALE_MINUTES = 30;

const RUN_COLUMNS = "id, case_id, started_at, ended_at";

/** The open (not ended, not stale) run of a case, or null. */
export async function findOpenRun(supabase: SupabaseClient, caseId: string, now: Date = new Date()): Promise<Result<RunRow | null>> {
  const since = new Date(now.getTime() - RUN_STALE_MINUTES * 60_000).toISOString();
  const { data, error } = await supabase
    .from("runs")
    .select(RUN_COLUMNS)
    .eq("case_id", caseId)
    .is("ended_at", null)
    .gte("started_at", since)
    .order("started_at", { ascending: false })
    .limit(1);
  if (error) return isMissingTable(error) ? ok(null) : fail(error.message, error.code);
  return ok(((data ?? []) as RunRow[])[0] ?? null);
}

/** Progress of the latest run of a case (null when Barry never ran on it). */
export async function getLatestRunProgress(supabase: SupabaseClient, caseId: string, now: Date = new Date()): Promise<Result<RunProgress | null>> {
  const runs = await supabase.from("runs").select(RUN_COLUMNS).eq("case_id", caseId).order("started_at", { ascending: false }).limit(1);
  if (runs.error) return isMissingTable(runs.error) ? ok(null) : fail(runs.error.message, runs.error.code);
  const run = ((runs.data ?? []) as RunRow[])[0];
  if (!run) return ok(null);

  const [results, audit] = await Promise.all([
    supabase
      .from("stage_results")
      .select("id, run_id, stage, status, data, error, created_at")
      .eq("run_id", run.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("audit_events")
      .select("event_type, detail")
      .eq("case_id", caseId)
      .in("event_type", [...RUN_EVENT_TYPES])
      .eq("detail->>runId", run.id)
      .order("created_at", { ascending: true })
      .limit(MAX_RUN_EVENTS),
  ]);
  if (results.error && !isMissingTable(results.error)) return fail(results.error.message, results.error.code);
  if (audit.error) return fail(audit.error.message, audit.error.code);

  // An abandoned open run is shown as stopped, not as working forever.
  const stale = run.ended_at === null && now.getTime() - new Date(run.started_at).getTime() > RUN_STALE_MINUTES * 60_000;
  const shown: RunRow = stale ? { ...run, ended_at: run.started_at } : run;
  const events = (audit.data ?? []) as RunEventRow[];
  const progress = deriveProgress(shown, (results.data ?? []) as StageResultRow[], events, stale ? "The run never finished (the server may have stopped)." : null);
  return ok(progress);
}
