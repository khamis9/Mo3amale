"use client"

import { Ban, CircleAlert, CircleCheck, Clock, Loader2, Play } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import type { ApprovalState } from "@/lib/queries/approval-view.ts"
import { useT } from "./i18n"

/** Stored states plus the two that exist only on screen while (or right after) a request runs. */
export type ApprovalDisplayState = ApprovalState | "executing" | "failed"

const STATES: Record<ApprovalDisplayState, { icon: LucideIcon; variant: "neutral" | "warn" | "ok" | "danger" | "outline" | "lawyer" }> = {
  pending: { icon: Clock, variant: "warn" },
  approved: { icon: Play, variant: "lawyer" },
  executing: { icon: Loader2, variant: "neutral" },
  executed: { icon: CircleCheck, variant: "ok" },
  failed: { icon: CircleAlert, variant: "danger" },
  rejected: { icon: Ban, variant: "outline" },
}

export function ApprovalStateBadge({ state }: { state: ApprovalDisplayState }) {
  const { t } = useT()
  const { icon: Icon, variant } = STATES[state]
  return (
    <Badge variant={variant} data-state={state}>
      <Icon aria-hidden className={state === "executing" ? "animate-spin" : undefined} />
      {t.approvals.badge[state]}
    </Badge>
  )
}
