// What the pipeline stores after a stage, beyond its stage_results row: the brief
// (briefs + citations) and, for decisive drafts, PENDING approvals. Nothing here
// approves, sends or executes: that happens only via execute_approved_action().

import type { SendMessagePayload } from "../messaging/channel.ts";
import { ok, type Result } from "../result.ts";
import { toBriefRecord } from "./brief-record.ts";
import type { Draft, StageName, StageResults } from "./stages/types.ts";
import type { ApprovalRequest, CaseStore } from "./store.ts";

/** The exact message a human approves. Run-independent, so a re-run files the same request. */
export function approvalFor(draft: Draft): ApprovalRequest {
  return {
    action: "send_message",
    summary: `Send a ${draft.kind.replace("_", " ")} to ${draft.recipient} (${draft.items.length} item${draft.items.length === 1 ? "" : "s"})`,
    payload: {
      kind: draft.kind,
      template_id: draft.templateId,
      language: draft.language,
      recipient: draft.recipient,
      subject: draft.subject,
      body: draft.body,
    } satisfies SendMessagePayload, // what lib/messaging/send-approved.ts will release
  };
}

/** Persists the side records of one finished stage. A failure fails the run like any other write. */
export async function storeStageEffects(
  stage: StageName,
  results: StageResults,
  ids: { caseId: string; runId: string },
  store: CaseStore,
): Promise<Result<void>> {
  if (stage === "brief" && results.brief) {
    const record = toBriefRecord(results.brief.data, () => crypto.randomUUID());
    if (!record.ok) return record;
    const stored = await store.saveBrief(ids.caseId, ids.runId, record.value);
    if (!stored.ok) return stored;
  }
  // Only drafts from confirmed checks reach the lawyer's approval queue.
  if (stage === "draft" && results.draft?.status === "done") {
    for (const draft of results.draft.data.drafts) {
      const filed = await store.requestApproval(ids.caseId, approvalFor(draft));
      if (!filed.ok) return filed;
    }
  }
  return ok(undefined);
}
