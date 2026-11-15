// Shared helper for the approvals screen tests: inserts ONE FAKE pending approval the
// allowed way, as the agent (service_role has INSERT on approvals; the approvals_guard
// trigger forces status 'pending', stamps requested_by and writes the audit event).
// Approvals can never be deleted, so every call leaves one permanent FAKE row.

import type { SupabaseClient } from "@supabase/supabase-js";

/** The FAKE demo paralegal created by supabase/seed.sql. */
export const SEEDED_PARALEGAL_ID = "a11ce000-0000-4000-8000-000000000001";
export const SEEDED_PARALEGAL_EMAIL = "paralegal.demo@example.com";

/** Actions this helper may seed: both are safe to run against a FAKE case. */
export const SEEDABLE_ACTIONS = ["send_message", "complete"] as const;
export type SeedableAction = (typeof SEEDABLE_ACTIONS)[number];

export interface SeededApproval {
  id: string;
  caseId: string;
  caseRef: string;
  payload: Record<string, unknown>;
}

/** True when the seeded FAKE paralegal exists in public.paralegals. */
export async function seededParalegalExists(agent: SupabaseClient): Promise<{ ok: true; exists: boolean } | { ok: false; error: string }> {
  const { data, error } = await agent.from("paralegals").select("user_id").eq("user_id", SEEDED_PARALEGAL_ID).maybeSingle();
  if (error) return { ok: false, error: error.message };
  return { ok: true, exists: Boolean(data) };
}

/**
 * Inserts one FAKE pending approval on the FAKE case `caseRef`.
 * send_message: running it only releases the FAKE text (no side effect on the case).
 * complete: running it is refused by the cases trigger (no verified payment), which
 * shows the "failed" state with the database's real error.
 */
export async function insertFakeApproval(
  agent: SupabaseClient,
  caseRef: string,
  action: SeedableAction
): Promise<{ ok: true; value: SeededApproval } | { ok: false; error: string }> {
  const found = await agent.from("cases").select("id, reference, client_name, is_fake").eq("reference", caseRef).maybeSingle();
  if (found.error) return { ok: false, error: found.error.message };
  if (!found.data) return { ok: false, error: `No case with reference ${caseRef}. Run supabase/seed.sql first.` };
  if (found.data.is_fake !== true) return { ok: false, error: `Case ${caseRef} is not labeled FAKE; refusing to seed.` };

  const stamp = new Date().toISOString();
  const payload: Record<string, unknown> =
    action === "send_message"
      ? {
          channel: "whatsapp",
          to: `${found.data.client_name} (FAKE)`,
          body: `FAKE test message (${stamp}): please bring the original family civil status extract to the office.`,
        }
      : {};
  const summary =
    action === "send_message"
      ? `FAKE: send a test message to ${found.data.client_name}.`
      : `FAKE: mark ${caseRef} as completed (the database should refuse).`;

  const { data, error } = await agent
    .from("approvals")
    .insert({ case_id: found.data.id, action, summary, payload })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, value: { id: (data as { id: string }).id, caseId: found.data.id, caseRef, payload } };
}
