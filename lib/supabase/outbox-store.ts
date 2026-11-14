import "server-only";
import type { OutboxStore } from "../messaging/send-approved.ts";
import { fail, ok, type Result } from "../result.ts";
import { createServiceClient } from "./server.ts";

// Supabase implementation of OutboxStore, acting as the agent (service role).
// Writes the outbox only through begin_send() / finish_send(); the approval lock
// decides in Postgres whether a message may be released.

/** An OutboxStore backed by the project's database. */
export function createSupabaseOutbox(): OutboxStore & { listReleasable(): Promise<Result<{ id: string; summary: string }[]>> } {
  const db = createServiceClient();
  return {
    async beginSend(approvalId, channel) {
      const res = await db.rpc("begin_send", { p_approval_id: approvalId, p_channel: channel });
      if (res.error) return fail(res.error.message);
      const row = (res.data as { message_id: string; payload: unknown }[] | null)?.[0];
      return row ? ok({ messageId: row.message_id, channel, payload: row.payload }) : fail("begin_send returned no row");
    },

    async finishSend(messageId, outcome) {
      const res = await db.rpc("finish_send", {
        p_message_id: messageId,
        p_status: outcome.status,
        p_provider_message_id: outcome.providerMessageId,
        p_error: outcome.error,
      });
      return res.error ? fail(res.error.message) : ok(undefined);
    },

    /** Approved send_message approvals not used yet: what a paralegal has cleared to go. */
    async listReleasable() {
      const res = await db
        .from("approvals")
        .select("id, summary")
        .eq("action", "send_message")
        .eq("status", "approved")
        .is("consumed_at", null)
        .order("decided_at", { ascending: true });
      return res.error ? fail(res.error.message) : ok((res.data ?? []) as { id: string; summary: string }[]);
    },
  };
}
