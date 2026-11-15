// Step 10 (PLAN.md section 4): release one approved message. The database decides
// whether it may go (begin_send uses the approval through the lock); this code only
// delivers exactly the approved text and records how it ended.

import { fail, ok, type Result } from "../result.ts";
import { SendMessagePayloadSchema, type MessageChannel } from "./channel.ts";

/** The outbox as the sender needs it. lib/supabase/outbox-store.ts implements it. */
export interface OutboxStore {
  /** Uses an approved, unused send_message approval and records the message as sending. */
  beginSend(approvalId: string, channel: string): Promise<Result<{ messageId: string; channel: string; payload: unknown }>>;
  /** Settles a sending message once. */
  finishSend(
    messageId: string,
    outcome: { status: "sent" | "failed"; providerMessageId: string | null; error: string | null },
  ): Promise<Result<void>>;
}

/** Sends one approved message. Every failure after release is recorded as failed; the approval stays used. */
export async function sendApproved(
  approvalId: string,
  deps: { outbox: OutboxStore; channel: MessageChannel },
): Promise<Result<{ messageId: string; status: "sent" }>> {
  const begun = await deps.outbox.beginSend(approvalId, deps.channel.name);
  if (!begun.ok) return fail(`approval ${approvalId} was not released: ${begun.error}`);
  const { messageId } = begun.value;

  const failed = async (error: string): Promise<Result<never>> => {
    const settled = await deps.outbox.finishSend(messageId, { status: "failed", providerMessageId: null, error });
    const note = settled.ok ? "" : ` (and recording the failure failed: ${settled.error})`;
    return fail(`message ${messageId} failed: ${error}${note}`);
  };

  // The payload came back from the database: validate before anything leaves.
  const payload = SendMessagePayloadSchema.safeParse(begun.value.payload);
  if (!payload.success) return failed("the approved payload is not a valid message");
  const { recipient, subject, body, language } = payload.data;

  let sent;
  try {
    sent = await deps.channel.send({ recipient, subject, body, language });
  } catch (err) {
    return failed(`${deps.channel.name} threw: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!sent.ok) return failed(sent.error);

  const settled = await deps.outbox.finishSend(messageId, { status: "sent", providerMessageId: sent.value.providerMessageId, error: null });
  if (!settled.ok) return fail(`sent, but not recorded as sent (fix by hand): message ${messageId}: ${settled.error}`);
  return ok({ messageId, status: "sent" });
}
