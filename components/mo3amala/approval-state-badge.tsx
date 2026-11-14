import { Ban, CircleAlert, CircleCheck, Clock, Loader2, Play } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import type { ApprovalState } from "@/lib/queries/approval-view.ts"

/** Stored states plus the two that exist only on screen while (or right after) a request runs. */
export type ApprovalDisplayState = ApprovalState | "executing" | "failed"

const STATES: Record<ApprovalDisplayState, { label: string; icon: LucideIcon; variant: "neutral" | "warn" | "ok" | "danger" | "outline" | "lawyer" }> = {
  pending: { label: "Waiting for you", icon: Clock, variant: "warn" },
  approved: { label: "Approved, not run", icon: Play, variant: "lawyer" },
  executing: { label: "Executing", icon: Loader2, variant: "neutral" },
  executed: { label: "Executed", icon: CircleCheck, variant: "ok" },
  failed: { label: "Failed", icon: CircleAlert, variant: "danger" },
  rejected: { label: "Rejected", icon: Ban, variant: "outline" },
}

export function ApprovalStateBadge({ state }: { state: ApprovalDisplayState }) {
  const { label, icon: Icon, variant } = STATES[state]
  return (
    <Badge variant={variant} data-state={state}>
      <Icon aria-hidden className={state === "executing" ? "animate-spin" : undefined} />
      {label}
    </Badge>
  )
}
