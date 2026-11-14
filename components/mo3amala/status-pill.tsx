import { CircleCheck, CircleDashed, BookX, OctagonX } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "cn"

export type CaseReadiness = "READY" | "BLOCKED" | "NO_PLAYBOOK" | "IN_PROGRESS"

const STATUS: Record<CaseReadiness, { label: string; icon: LucideIcon; className: string }> = {
  READY: { label: "Ready", icon: CircleCheck, className: "bg-ok-tint text-ok" },
  // Crimson is reserved for primary actions and BLOCKED.
  BLOCKED: { label: "Blocked", icon: OctagonX, className: "bg-crimson text-white" },
  NO_PLAYBOOK: { label: "No playbook", icon: BookX, className: "bg-warn-tint text-warn" },
  IN_PROGRESS: { label: "In progress", icon: CircleDashed, className: "bg-paper-deep text-ink-muted" },
}

export function StatusPill({ status, className }: { status: CaseReadiness; className?: string }) {
  const { label, icon: Icon, className: tone } = STATUS[status]
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full ps-2 pe-2.5 text-[13px] leading-none font-medium whitespace-nowrap",
        tone,
        className
      )}
    >
      <Icon aria-hidden className="size-3.5" strokeWidth={2.25} />
      {label}
    </span>
  )
}
