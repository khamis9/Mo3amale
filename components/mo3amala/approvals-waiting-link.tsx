"use client"

import Link from "next/link"
import { Button } from "@/components/ui/button"
import { usePendingApprovalCount } from "./use-approvals"

/** Case header action: live count of approvals waiting on this case, linking to them. */
export function ApprovalsWaitingLink({ caseId }: { caseId: string }) {
  const { state } = usePendingApprovalCount(caseId)
  const count = state.status === "ready" ? state.data : null
  const label = count === null ? "Approvals waiting" : `Approvals waiting: ${count}`
  return (
    <Button asChild variant={count ? "default" : "outline"}>
      <Link href={`/approvals?case=${encodeURIComponent(caseId)}`} aria-live="polite">
        {label}
      </Link>
    </Button>
  )
}
