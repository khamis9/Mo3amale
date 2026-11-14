import "server-only";
import { fail, ok, type Result } from "../result.ts";
import { createServiceClient } from "./server.ts";

// Read-only view of one case for the local playground: the case, its documents,
// the latest run with its stage results, the latest brief, approvals and outbox.

export interface CaseView {
  case: { id: string; reference: string; status: string; mo3amle_type: string | null };
  documents: { id: string; kind: string; file_name: string | null }[];
  latestRun: {
    id: string;
    run_status: string;
    usage_status: string;
    config_version: string | null;
    tokens_in: number;
    tokens_out: number;
    cost_usd: number | null;
    result: unknown;
  } | null;
  stages: { stage: string; status: string; data: unknown; error: string | null }[];
  brief: { id: string; version: number; body: unknown } | null;
  approvals: { id: string; action: string; status: string; summary: string; payload: unknown; consumed_at: string | null }[];
  messages: { id: string; approval_id: string; status: string; channel: string; subject: string; body: string; error: string | null }[];
}

/** Everything the playground shows for a case. Reads only. */
export async function readCaseView(caseId: string): Promise<Result<CaseView>> {
  const db = createServiceClient();
  const c = await db.from("cases").select("id, reference, status, mo3amle_type").eq("id", caseId).maybeSingle();
  if (c.error) return fail(c.error.message);
  if (!c.data) return fail(`case ${caseId} not found`);

  const [documents, runs, briefs, approvals, messages] = await Promise.all([
    db.from("documents").select("id, kind, file_name").eq("case_id", caseId).order("created_at"),
    db
      .from("runs")
      .select("id, run_status, usage_status, config_version, tokens_in, tokens_out, cost_usd, result")
      .eq("case_id", caseId)
      .order("started_at", { ascending: false })
      .limit(1),
    db.from("briefs").select("id, version, body").eq("case_id", caseId).order("version", { ascending: false }).limit(1),
    db.from("approvals").select("id, action, status, summary, payload, consumed_at").eq("case_id", caseId).order("requested_at"),
    db.from("messages").select("id, approval_id, status, channel, subject, body, error").eq("case_id", caseId).order("created_at"),
  ]);
  for (const r of [documents, runs, briefs, approvals, messages]) if (r.error) return fail(r.error.message);

  const latestRun = (runs.data?.[0] as CaseView["latestRun"]) ?? null;
  let stages: CaseView["stages"] = [];
  if (latestRun) {
    const s = await db.from("stage_results").select("stage, status, data, error").eq("run_id", latestRun.id).order("created_at");
    if (s.error) return fail(s.error.message);
    stages = (s.data ?? []) as CaseView["stages"];
  }

  return ok({
    case: c.data as CaseView["case"],
    documents: (documents.data ?? []) as CaseView["documents"],
    latestRun,
    stages,
    brief: (briefs.data?.[0] as CaseView["brief"]) ?? null,
    approvals: (approvals.data ?? []) as CaseView["approvals"],
    messages: (messages.data ?? []) as CaseView["messages"],
  });
}
