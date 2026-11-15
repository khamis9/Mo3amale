"use client"

import { useLive } from "./use-case-data"
import { countPendingApprovals, getApproval, listApprovals } from "@/lib/queries/approvals.ts"
import type { ApprovalListItem } from "@/lib/queries/approval-view.ts"

// Approvals are never faked: with no database there is nothing to show (offline -> null).
const noOffline = () => null

/** All approvals (optionally one case), refreshed live when an approval changes. */
export function useApprovals(caseId?: string) {
  return useLive<ApprovalListItem[]>(
    (sb) => listApprovals(sb, caseId ? { caseId } : {}),
    noOffline,
    [caseId ? { table: "approvals", filter: `case_id=eq.${caseId}` } : { table: "approvals" }],
    `approvals-${caseId ?? "all"}`
  )
}

/** One approval, refreshed live when it changes. */
export function useApproval(id: string) {
  return useLive<ApprovalListItem | null>(
    (sb) => getApproval(sb, id),
    noOffline,
    [{ table: "approvals", filter: `id=eq.${id}` }],
    `approval-${id}`
  )
}

/** Live count of approvals waiting for a decision on one case. */
export function usePendingApprovalCount(caseId: string) {
  return useLive<number>(
    (sb) => countPendingApprovals(sb, caseId),
    noOffline,
    [{ table: "approvals", filter: `case_id=eq.${caseId}` }],
    `approvals-count-${caseId}`
  )
}
