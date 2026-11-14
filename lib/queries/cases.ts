// Typed read helpers for the case workspace. They take the caller's Supabase client,
// which in the browser is the anon-key client carrying the signed-in paralegal's session
// (RLS decides what comes back). Nothing here reads a service-role key.
// Columns follow supabase/migrations as applied; tables not created yet (checks, exceptions,
// agent_events) are read separately and count as empty while they are missing.

import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, ok, type Result } from "../result.ts";
import { FIXTURE_DETAIL, FIXTURE_LIST_ITEM, fixturesEnabled } from "./fixture.ts";
import { humanize, summarizeChecks } from "./derive.ts";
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

/** Private storage bucket for case documents (created in the init migration); previews use short-lived signed URLs only. */
export const DOCS_BUCKET = "case-files";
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

const CASE_COLUMNS = "id, reference, client_name, mo3amle_type, summary, status, created_at, updated_at";

const DOCUMENT_COLUMNS = "id, case_id, kind, file_name, storage_path, mime_type";

interface DbDocument {
  id: string;
  case_id: string;
  kind: string;
  file_name: string | null;
  storage_path: string | null;
  mime_type: string | null;
}

// TODO(_schema): no version column yet; the case records only the playbook slug.
function playbookOf(row: CaseRow): PlaybookRef | null {
  return row.mo3amle_type ? { name: humanize(row.mo3amle_type), version: null } : null;
}

function toDocument(d: DbDocument): DocumentRow {
  return {
    id: d.id,
    case_id: d.case_id,
    normalized_name: d.file_name?.trim() || humanize(d.kind),
    doc_type: d.kind,
    issue_date: null,
    page_count: null,
    storage_path: d.storage_path,
    mime_type: d.mime_type,
  };
}

/** Rows of a table that may not exist yet: missing table -> [], other errors -> fail. */
async function optionalRows<T>(query: PromiseLike<{ data: unknown; error: DbError | null }>): Promise<Result<T[]>> {
  const { data, error } = await query;
  if (error) return isMissingTable(error) ? ok([]) : fail(error.message, error.code);
  return ok((data ?? []) as T[]);
}

/** All cases visible to the user, newest first, with document and open-issue counts. */
export async function listCases(supabase: SupabaseClient): Promise<Result<CaseListItem[]>> {
  const { data, error } = await supabase
    .from("cases")
    .select(`${CASE_COLUMNS}, documents(count)`)
    .order("updated_at", { ascending: false });

  if (error) {
    if (isMissingTable(error)) return ok(fixturesEnabled() ? [FIXTURE_LIST_ITEM] : []);
    return fail(error.message, error.code);
  }

  const rows = (data ?? []) as unknown as (CaseRow & { documents: { count: number }[] | null })[];
  if (rows.length === 0) return ok(fixturesEnabled() ? [FIXTURE_LIST_ITEM] : []);

  const [checks, exceptions] = await Promise.all([
    optionalRows<CheckRow>(supabase.from("checks").select("id, case_id, status")),
    optionalRows<ExceptionRow>(supabase.from("exceptions").select("case_id, check_id, route, status")),
  ]);
  if (!checks.ok) return checks;
  if (!exceptions.ok) return exceptions;

  return ok(
    rows.map((r) => {
      const summary = summarizeChecks(
        checks.value.filter((c) => c.case_id === r.id),
        exceptions.value.filter((e) => e.case_id === r.id)
      );
      return {
        id: r.id,
        ref: r.reference,
        clientName: r.client_name ?? "",
        subjectLine: r.summary ?? "",
        playbook: playbookOf(r),
        status: r.status,
        decision: null,
        documentCount: r.documents?.[0]?.count ?? 0,
        openIssues: summary.needAttention,
        updatedAt: r.updated_at,
      };
    })
  );
}

/** One case with its documents, checks, exceptions and latest agent event; null when not found or not visible. */
export async function getCaseDetail(supabase: SupabaseClient, id: string): Promise<Result<CaseDetail | null>> {
  const fixtureOrNull = (): Result<CaseDetail | null> =>
    ok(fixturesEnabled() && id === FIXTURE_DETAIL.id ? FIXTURE_DETAIL : null);

  // A non-uuid id (e.g. a typo in the URL) is "not found", not a database error.
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fixtureOrNull();

  const caseRes = await supabase.from("cases").select(CASE_COLUMNS).eq("id", id).maybeSingle();
  if (caseRes.error) {
    if (isMissingTable(caseRes.error)) return fixtureOrNull();
    return fail(caseRes.error.message, caseRes.error.code);
  }
  if (!caseRes.data) return fixtureOrNull();
  const row = caseRes.data as unknown as CaseRow;

  const [docs, checks, exceptions, events] = await Promise.all([
    optionalRows<DbDocument>(supabase.from("documents").select(DOCUMENT_COLUMNS).eq("case_id", id).order("created_at", { ascending: true })),
    optionalRows<CheckRow>(supabase.from("checks").select("id, case_id, check_key, check_type, status, evidence").eq("case_id", id)),
    optionalRows<ExceptionRow>(supabase.from("exceptions").select("id, case_id, check_id, route, status").eq("case_id", id)),
    optionalRows<AgentEventRow>(
      supabase.from("agent_events").select("id, case_id, state, tool, created_at").eq("case_id", id).order("created_at", { ascending: false }).limit(1)
    ),
  ]);
  if (!docs.ok) return docs;
  if (!checks.ok) return checks;
  if (!exceptions.ok) return exceptions;
  if (!events.ok) return events;

  return ok({
    id: row.id,
    ref: row.reference,
    clientName: row.client_name ?? "",
    subjectLine: row.summary ?? "",
    playbook: playbookOf(row),
    status: row.status,
    decision: null,
    updatedAt: row.updated_at,
    documents: docs.value.map(toDocument),
    checks: checks.value,
    exceptions: exceptions.value,
    latestEvent: one(events.value),
  });
}

/** Latest agent event for a case, or null (also while the table does not exist). */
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
