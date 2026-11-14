// Typed read helpers for the case workspace. They take the caller's Supabase client,
// which in the browser is the anon-key client carrying the signed-in paralegal's session
// (RLS decides what comes back). Nothing here reads a service-role key.

import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, ok, type Result } from "../result.ts";
import { FIXTURE_DETAIL, FIXTURE_LIST_ITEM, fixturesEnabled } from "./fixture.ts";
import { subjectLineOf, summarizeChecks } from "./derive.ts";
import type {
  AgentEventRow,
  CaseDetail,
  CaseListItem,
  CaseRow,
  CheckRow,
  DocumentRow,
  ExceptionRow,
  PlaybookRef,
} from "./types.ts";

/** Private storage bucket for case documents; previews use short-lived signed URLs only. */
export const DOCS_BUCKET = "case-docs";
export const SIGNED_URL_SECONDS = 60;

interface DbError {
  message: string;
  code?: string;
}

/** A table that does not exist yet counts as "nothing", not as a failure. */
export function isMissingTable(error: DbError): boolean {
  return error.code === "PGRST205" || error.code === "42P01" || /could not find the table|does not exist/i.test(error.message);
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

type Joined = CaseRow & {
  client: { name: string } | { name: string }[] | null;
  playbook: PlaybookRef | PlaybookRef[] | null;
};

const CASE_COLUMNS =
  "id, ref, client_id, playbook_id, status, decision, subject, created_at, updated_at, client:clients(name), playbook:playbooks(name, version)";

export async function listCases(supabase: SupabaseClient): Promise<Result<CaseListItem[]>> {
  const { data, error } = await supabase
    .from("cases")
    .select(`${CASE_COLUMNS}, documents(count), checks(id, status), exceptions(check_id, route, status)`)
    .order("updated_at", { ascending: false });

  if (error) {
    if (isMissingTable(error)) return ok(fixturesEnabled() ? [FIXTURE_LIST_ITEM] : []);
    return fail(error.message, error.code);
  }

  const rows = (data ?? []) as unknown as (Joined & {
    documents: { count: number }[] | null;
    checks: Pick<CheckRow, "id" | "status">[] | null;
    exceptions: Pick<ExceptionRow, "check_id" | "route" | "status">[] | null;
  })[];

  if (rows.length === 0) return ok(fixturesEnabled() ? [FIXTURE_LIST_ITEM] : []);

  return ok(
    rows.map((r) => {
      const summary = summarizeChecks((r.checks ?? []) as CheckRow[], (r.exceptions ?? []) as ExceptionRow[]);
      return {
        id: r.id,
        ref: r.ref,
        clientName: one(r.client)?.name ?? "",
        subjectLine: subjectLineOf(r.subject),
        playbook: one(r.playbook),
        status: r.status,
        decision: r.decision,
        documentCount: r.documents?.[0]?.count ?? 0,
        openIssues: summary.needAttention,
        updatedAt: r.updated_at,
      };
    })
  );
}

export async function getCaseDetail(supabase: SupabaseClient, id: string): Promise<Result<CaseDetail | null>> {
  const fixtureOrNull = (): Result<CaseDetail | null> =>
    ok(fixturesEnabled() && id === FIXTURE_DETAIL.id ? FIXTURE_DETAIL : null);

  const caseRes = await supabase.from("cases").select(CASE_COLUMNS).eq("id", id).maybeSingle();
  if (caseRes.error) {
    if (isMissingTable(caseRes.error)) return fixtureOrNull();
    return fail(caseRes.error.message, caseRes.error.code);
  }
  if (!caseRes.data) return fixtureOrNull();
  const row = caseRes.data as unknown as Joined;

  const [docs, checks, exceptions, events] = await Promise.all([
    supabase
      .from("documents")
      .select("id, case_id, normalized_name, doc_type, issue_date, page_count, storage_path, mime_type")
      .eq("case_id", id)
      .order("created_at", { ascending: true }),
    supabase.from("checks").select("id, case_id, check_key, check_type, status, evidence").eq("case_id", id).order("created_at", { ascending: true }),
    supabase.from("exceptions").select("id, case_id, check_id, route, status").eq("case_id", id),
    supabase.from("agent_events").select("id, case_id, state, tool, created_at").eq("case_id", id).order("created_at", { ascending: false }).limit(1),
  ]);

  for (const res of [docs, checks, exceptions, events]) {
    if (res.error && !isMissingTable(res.error)) return fail(res.error.message, res.error.code);
  }

  return ok({
    id: row.id,
    ref: row.ref,
    clientName: one(row.client)?.name ?? "",
    subjectLine: subjectLineOf(row.subject),
    playbook: one(row.playbook),
    status: row.status,
    decision: row.decision,
    updatedAt: row.updated_at,
    documents: (docs.data ?? []) as DocumentRow[],
    checks: (checks.data ?? []) as CheckRow[],
    exceptions: (exceptions.data ?? []) as ExceptionRow[],
    latestEvent: one((events.data ?? []) as AgentEventRow[]),
  });
}

export async function getLatestAgentEvent(supabase: SupabaseClient, caseId: string): Promise<AgentEventRow | null> {
  const { data } = await supabase
    .from("agent_events")
    .select("id, case_id, state, tool, created_at")
    .eq("case_id", caseId)
    .order("created_at", { ascending: false })
    .limit(1);
  return one((data ?? []) as AgentEventRow[]);
}

/** Short-lived signed URL from the private bucket, created with the user's session. Never a public URL. */
export async function createDocumentUrl(supabase: SupabaseClient, storagePath: string): Promise<Result<string>> {
  const { data, error } = await supabase.storage.from(DOCS_BUCKET).createSignedUrl(storagePath, SIGNED_URL_SECONDS);
  if (error || !data?.signedUrl) return fail(error?.message ?? "Could not create a preview link.");
  return ok(data.signedUrl);
}
