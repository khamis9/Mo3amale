import "server-only";
import { createServiceClient } from "./server";

export const CASE_STATUSES = [
  "QUEUED",
  "REVIEWING",
  "NEEDS_CLARIFICATION",
  "READY_TO_DRAFT",
  "AWAITING_APPROVAL",
  "AWAITING_PAYMENT",
  "ARCHIVING",
  "COMPLETED",
  "BLOCKED",
] as const;

export type CaseStatus = (typeof CASE_STATUSES)[number];

export interface QueueCase {
  id: string;
  reference: string;
  client_name: string;
  mo3amle_type: string | null;
  status: CaseStatus;
  created_at: string;
}

export type QueueResult = { ok: true; cases: QueueCase[] } | { ok: false; error: string };

export async function listQueue(): Promise<QueueResult> {
  try {
    const { data, error } = await createServiceClient()
      .from("cases")
      .select("id, reference, client_name, mo3amle_type, status, created_at")
      .order("created_at", { ascending: true })
      .order("reference", { ascending: true });
    if (error) return { ok: false, error: error.message };
    return { ok: true, cases: (data ?? []) as QueueCase[] };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Unknown error" };
  }
}
