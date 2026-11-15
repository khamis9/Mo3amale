// Pure view logic for the approvals screens: the lifecycle state of one approval row and
// a readable "what will happen" for each action type, built from the PAYLOAD (what
// execute_approved_action() actually uses), never from the agent's free-text summary.

import { z } from "zod";

/** Mirrors public.approval_action in the init migration. */
export const APPROVAL_ACTIONS = ["send_message", "record_payment", "archive", "complete"] as const;
export type ApprovalAction = (typeof APPROVAL_ACTIONS)[number];

/** Mirrors public.approval_status in the init migration. */
export const APPROVAL_STATUSES = ["pending", "approved", "rejected"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/** public.approvals as created in the init migration. */
export interface ApprovalRow {
  id: string;
  case_id: string;
  /** Kept as string: an action this UI does not know falls back to raw JSON. */
  action: string;
  summary: string;
  payload: unknown;
  status: ApprovalStatus;
  requested_by: string;
  requested_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
  consumed_at: string | null;
}

/** An approval with the case it belongs to (null when the case is not visible). */
export interface ApprovalListItem extends ApprovalRow {
  caseRef: string | null;
  clientName: string | null;
}

/**
 * Lifecycle as stored in the database. "executed" = approved AND consumed by
 * execute_approved_action(). "executing" and "failed" exist only in the screen,
 * because a failed execution rolls back and leaves no trace in the row.
 */
export type ApprovalState = "pending" | "approved" | "executed" | "rejected";

/** Derives the stored lifecycle state from the row alone. */
export function approvalStateOf(row: Pick<ApprovalRow, "status" | "consumed_at">): ApprovalState {
  if (row.status === "approved") return row.consumed_at ? "executed" : "approved";
  return row.status;
}

/** True while the row still needs a paralegal (decide it, or run the approved action). */
export function isOpenApproval(row: Pick<ApprovalRow, "status" | "consumed_at">): boolean {
  const state = approvalStateOf(row);
  return state === "pending" || state === "approved";
}

export function isKnownAction(action: string): action is ApprovalAction {
  return (APPROVAL_ACTIONS as readonly string[]).includes(action);
}

export const ACTION_LABELS: Record<ApprovalAction, string> = {
  send_message: "Send message",
  record_payment: "Record payment",
  archive: "Archive case file",
  complete: "Complete case",
};

/** Human label for an action; unknown actions show their raw name. */
export function actionLabel(action: string): string {
  return isKnownAction(action) ? ACTION_LABELS[action] : action;
}

export interface ViewField {
  label: string;
  value: string;
  /** Hashes, ids, paths: shown monospaced and never re-flowed by direction. */
  mono?: boolean;
  /** Free text from the client or Barry (bidi-safe rendering). */
  userText?: boolean;
}

export type ApprovalView =
  | { kind: "known"; headline: string; fields: ViewField[]; effects: string[] }
  | { kind: "raw"; reason: string };

// Shapes follow the comments and checks in execute_approved_action().
const sendMessageSchema = z
  .object({
    channel: z.string().optional(),
    to: z.string().optional(),
    subject: z.string().optional(),
    body: z.string().optional(),
    text: z.string().optional(),
    message: z.string().optional(),
  })
  .refine((p) => [p.body, p.text, p.message].some((t) => typeof t === "string" && t.trim() !== ""), {
    message: "no message text (body, text or message)",
  });

const recordPaymentSchema = z.object({
  payment_id: z.string().min(1),
  paid_amount: z.union([z.number(), z.string().min(1)]),
  receipt_reference: z.string().min(1),
});

const archiveSchema = z.object({
  archive_path: z.string().min(1),
  sha256: z.string().min(1),
});

/** Extra context the detail screen may have loaded (all optional). */
export interface ViewContext {
  caseRef?: string | null;
  /** The payment requirement row, when the payload names one and it is visible. */
  payment?: { required_amount: number | string; currency: string } | null;
}

/**
 * Readable description of exactly what execute_approved_action() will do with this
 * payload. Returns kind "raw" when the action is unknown or the payload does not have
 * the shape the database expects; the screen then shows the JSON exactly as stored.
 */
export function describeApproval(action: string, payload: unknown, ctx: ViewContext = {}): ApprovalView {
  const caseName = ctx.caseRef ?? "this case";
  switch (action) {
    case "send_message": {
      const p = sendMessageSchema.safeParse(payload);
      if (!p.success) return { kind: "raw", reason: "The message payload does not have the expected fields." };
      const text = p.data.body ?? p.data.text ?? p.data.message ?? "";
      const fields: ViewField[] = [];
      if (p.data.to) fields.push({ label: "To", value: p.data.to, userText: true });
      if (p.data.channel) fields.push({ label: "Channel", value: p.data.channel });
      if (p.data.subject) fields.push({ label: "Subject", value: p.data.subject, userText: true });
      fields.push({ label: "Message", value: text, userText: true });
      return {
        kind: "known",
        headline: `Release this exact message for ${caseName}`,
        fields,
        effects: [
          "The database marks this approval as used and returns the message above, word for word.",
          "Sending happens outside this screen; nothing is sent from here.",
          "The approval can be used once. A changed message needs a new approval.",
        ],
      };
    }
    case "record_payment": {
      const p = recordPaymentSchema.safeParse(payload);
      if (!p.success) return { kind: "raw", reason: "The payment payload is missing payment_id, paid_amount or receipt_reference." };
      const currency = ctx.payment?.currency;
      const fields: ViewField[] = [
        { label: "Amount paid", value: currency ? `${p.data.paid_amount} ${currency}` : String(p.data.paid_amount) },
        { label: "Receipt reference", value: p.data.receipt_reference, mono: true },
        { label: "Payment", value: p.data.payment_id, mono: true },
      ];
      if (ctx.payment) {
        fields.push({ label: "Required amount", value: `${ctx.payment.required_amount} ${ctx.payment.currency}` });
      }
      return {
        kind: "known",
        headline: `Record a payment on ${caseName}`,
        fields,
        effects: [
          "The payment's status becomes recorded, with the amount and receipt above.",
          "Recorded is not verified: a paralegal still checks the receipt separately.",
          "The database refuses if the payment does not belong to this case.",
        ],
      };
    }
    case "archive": {
      const p = archiveSchema.safeParse(payload);
      if (!p.success) return { kind: "raw", reason: "The archive payload is missing archive_path or sha256." };
      return {
        kind: "known",
        headline: `Archive the file for ${caseName}`,
        fields: [
          { label: "Archive path", value: p.data.archive_path, mono: true },
          { label: "SHA-256", value: p.data.sha256, mono: true },
        ],
        effects: [
          "The case moves to ARCHIVING and the file write above is authorized.",
          "The archive counts only after the agent reads the file back and its hash matches this SHA-256.",
          "The write and the read-back are done by the agent, not by this screen.",
        ],
      };
    }
    case "complete":
      return {
        kind: "known",
        headline: `Mark ${caseName} as COMPLETED`,
        fields: [],
        effects: [
          "The case becomes COMPLETED and final: it can never be edited again.",
          "The database refuses unless a verified payment covers the required amount and an archive read-back is recorded.",
        ],
      };
    default:
      return { kind: "raw", reason: `This screen does not know the action "${action}".` };
  }
}

/** Payload as indented JSON, exactly as stored. */
export function rawPayload(payload: unknown): string {
  return JSON.stringify(payload ?? null, null, 2);
}
