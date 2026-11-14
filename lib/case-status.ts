// Case statuses, mirroring the public.case_status enum in supabase/migrations.
// Pure module (no server-only import) so both the UI and the agent can use it.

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
