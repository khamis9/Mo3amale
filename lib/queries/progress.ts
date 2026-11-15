// Barry's live progress on a case, for /ask while he works: the steps he has taken and
// his plan, read from the append-only audit events the loop writes after each step.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Plan } from "../agent/plan.ts";
import { fail, ok, type Result } from "../result.ts";
import { caseWording } from "./wording.ts";

export interface LiveStep {
  n: number;
  /** The tool's name (e.g. read_document), for views that place the step. */
  tool: string;
  title: string;
  why: string;
  ok: boolean;
  planStep: number | null;
}

export interface Progress {
  runId: string | null;
  steps: LiveStep[];
  plan: Plan | null;
}

/** Pure: the latest run's steps and plan from its audit events (oldest first). Other runs are ignored. */
export function toProgress(rows: { event_type: string; detail: Record<string, unknown> }[]): Progress {
  const runId = (rows.findLast((r) => typeof r.detail.runId === "string")?.detail.runId as string | undefined) ?? null;
  const mine = rows.filter((r) => r.detail.runId === runId);
  const steps = mine
    .filter((r) => r.event_type === "barry_step")
    .map((r) => ({
      n: Number(r.detail.n) || 0,
      tool: String(r.detail.tool ?? ""),
      title: caseWording(String(r.detail.title ?? r.detail.tool ?? "step")),
      why: String(r.detail.why ?? ""),
      ok: r.detail.ok === true,
      planStep: typeof r.detail.planStep === "number" ? r.detail.planStep : null,
    }));
  const plan = (mine.findLast((r) => r.event_type === "barry_plan")?.detail.plan as Plan | undefined) ?? null;
  return { runId, steps, plan };
}

/** Steps and plan of the run Barry started on this case since `since` (ISO time). */
export async function getProgress(sb: SupabaseClient, caseId: string, since: string): Promise<Result<Progress>> {
  const res = await sb
    .from("audit_events")
    .select("event_type, detail, created_at")
    .eq("case_id", caseId)
    .in("event_type", ["barry_step", "barry_plan"])
    .gte("created_at", since)
    .order("created_at")
    .limit(200);
  if (res.error) return fail(res.error.message);
  return ok(toProgress((res.data ?? []) as { event_type: string; detail: Record<string, unknown> }[]));
}
