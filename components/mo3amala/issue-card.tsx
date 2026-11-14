import type { ReactNode } from "react"
import { CircleCheck, OctagonAlert, TriangleAlert } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "cn"

export type IssueVariant = "blocking" | "warning" | "resolved"

const VARIANT: Record<IssueVariant, { label: string; icon: LucideIcon; tile: string; text: string }> = {
  blocking: { label: "Blocking", icon: OctagonAlert, tile: "bg-danger-tint text-danger", text: "text-danger" },
  warning: { label: "Warning", icon: TriangleAlert, tile: "bg-warn-tint text-warn", text: "text-warn" },
  resolved: { label: "Resolved", icon: CircleCheck, tile: "bg-ok-tint text-ok", text: "text-ok" },
}

export interface IssueCardProps {
  variant: IssueVariant
  title: ReactNode
  children?: ReactNode
  /** Slot for CitationChips. */
  chips?: ReactNode
  /** Optional trailing actions (e.g. buttons). */
  actions?: ReactNode
  /** Small meta text next to the variant label, e.g. "Found by Barry". */
  meta?: ReactNode
  className?: string
}

/** A problem Barry flagged, with its evidence. Title/body are dir="auto". */
export function IssueCard({ variant, title, children, chips, actions, meta, className }: IssueCardProps) {
  const v = VARIANT[variant]
  const Icon = v.icon
  return (
    <article
      data-variant={variant}
      className={cn(
        "flex gap-3 rounded-lg border bg-surface p-4",
        variant === "blocking" ? "border-danger/25" : "border-line",
        className
      )}
    >
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-md", v.tile)}>
        <Icon aria-hidden className="size-4" strokeWidth={2.25} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 text-[13px] leading-6">
          <span className={cn("font-semibold", v.text)}>{v.label}</span>
          {meta && <span className="text-ink-muted">{meta}</span>}
        </p>
        <h3
          dir="auto"
          className={cn("text-[15px] leading-snug font-semibold", variant === "resolved" ? "text-ink-muted" : "text-ink")}
        >
          {title}
        </h3>
        {children && (
          <div dir="auto" className="mt-1 text-sm text-ink-muted">
            {children}
          </div>
        )}
        {chips && <div className="mt-3 flex flex-wrap gap-2">{chips}</div>}
        {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </article>
  )
}
