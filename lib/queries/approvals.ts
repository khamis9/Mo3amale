// Approvals: reads and the paralegal's decisions, through the caller's Supabase client
// (in the browser: the anon-key client carrying the signed-in paralegal's session).
// The lock lives in Postgres (approvals_guard trigger, RLS, execute_approved_action);
// these helpers only call it and return what the database says, never a guessed result.

import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, ok, type Result } from "../result.ts";
import { isMissingTable } from "./cases.ts";
import type { ApprovalListItem, ApprovalRow } from "./approval-view.ts";

const APPROVAL_COLUMNS =
  "id, case_id, action, summary, payload, status, requested_by, requested_at, decided_by, decided_at, decision_note, consumed_at";

type DbApproval = ApprovalRow & { cases: { reference: string; client_name: string | null } | { reference: string; client_name: string | null }[] | null };

function toItem(row: DbApproval): ApprovalListItem {
  const c = Array.isArray(row.cases) ? (row.cases[0] ?? null) : row.cases;
  const { cases: _cases, ...rest } = row;
  void _cases;
  return { ...rest, caseRef: c?.reference ?? null, clientName: c?.client_name ?? null };
}

/** Approvals visible to the user (RLS: paralegals only), newest first; optionally one case only. */
export async function listApprovals(supabase: SupabaseClient, opts: { caseId?: string } = {}): Promise<Result<ApprovalListItem[]>> {
  let query = supabase
    .from("approvals")
    .select(`${APPROVAL_COLUMNS}, cases(reference, client_name)`)
    .order("requested_at", { ascending: false });
  if (opts.caseId) query = query.eq("case_id", opts.caseId);
  const { data, error } = await query;
  if (error) return isMissingTable(error) ? ok([]) : fail(error.message, error.code);
  return ok(((data ?? []) as unknown as DbApproval[]).map(toItem));
}

/** One approval with its case; null when it does not exist or is not visible. */
export async function getApproval(supabase: SupabaseClient, id: string): Promise<Result<ApprovalListItem | null>> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return ok(null);
  const { data, error } = await supabase
    .from("approvals")
    .select(`${APPROVAL_COLUMNS}, cases(reference, client_name)`)
    .eq("id", id)
    .maybeSingle();
  if (error) return isMissingTable(error) ? ok(null) : fail(error.message, error.code);
  return ok(data ? toItem(data as unknown as DbApproval) : null);
}

/** Number of approvals still waiting for a decision on one case. */
export async function countPendingApprovals(supabase: SupabaseClient, caseId: string): Promise<Result<number>> {
  const { count, error } = await supabase
    .from("approvals")
    .select("id", { count: "exact", head: true })
    .eq("case_id", caseId)
    .eq("status", "pending");
  if (error) return isMissingTable(error) ? ok(0) : fail(error.message, error.code);
  return ok(count ?? 0);
}

/** The payment requirement a record_payment payload points to (null when not visible). */
export async function getPaymentRequirement(
  supabase: SupabaseClient,
  paymentId: string
): Promise<Result<{ required_amount: number | string; currency: string } | null>> {
  if (!/^[0-9a-f-]{36}$/i.test(paymentId)) return ok(null);
  const { data, error } = await supabase.from("payments").select("required_amount, currency").eq("id", paymentId).maybeSingle();
  if (error) return isMissingTable(error) ? ok(null) : fail(error.message, error.code);
  return ok((data as { required_amount: number | string; currency: string } | null) ?? null);
}

/** When RLS filters the row out, PostgREST updates nothing and returns no error; say so plainly. */
export const NO_ROW_UPDATED =
  "The database updated no row: this approval is no longer pending, or the signed-in account is not a paralegal.";

async function decide(
  supabase: SupabaseClient,
  id: string,
  status: "approved" | "rejected",
  note: string | null
): Promise<Result<ApprovalRow>> {
  // One UPDATE. The approvals_guard trigger checks the paralegal and stamps decided_by/decided_at.
  const { data, error } = await supabase
    .from("approvals")
    .update({ status, decision_note: note && note.trim() ? note.trim() : null })
    .eq("id", id)
    .eq("status", "pending")
    .select(APPROVAL_COLUMNS)
    .maybeSingle();
  if (error) return fail(error.message, error.code);
  if (!data) return fail(NO_ROW_UPDATED, "NO_ROW");
  return ok(data as unknown as ApprovalRow);
}

/** Approves a pending approval as the signed-in paralegal. Returns the row as the database stored it. */
export function approveApproval(supabase: SupabaseClient, id: string, note: string | null = null): Promise<Result<ApprovalRow>> {
  return decide(supabase, id, "approved", note);
}

/** Rejects a pending approval as the signed-in paralegal. Returns the row as the database stored it. */
export function rejectApproval(supabase: SupabaseClient, id: string, note: string | null = null): Promise<Result<ApprovalRow>> {
  return decide(supabase, id, "rejected", note);
}

/**
 * Calls execute_approved_action(approval_id): the ONLY way an irreversible action runs.
 * Returns the function's own JSON on success and the database's own error text on refusal.
 */
export async function executeApproval(supabase: SupabaseClient, id: string): Promise<Result<unknown>> {
  const { data, error } = await supabase.rpc("execute_approved_action", { p_approval_id: id });
  if (error) return fail(error.message, error.code);
  return ok(data as unknown);
}
