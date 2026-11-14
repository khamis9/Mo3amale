import type { ReactNode } from "react"
import { cn } from "cn"

export interface EmptyStateProps {
  /** Icon or illustration (e.g. <BarryAvatar size="xl" />). */
  icon?: ReactNode
  /** "barry" puts the icon on Barry's green tint; use it only when Barry is the icon. */
  tone?: "neutral" | "barry"
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}

export function EmptyState({ icon, tone = "neutral", title, description, action, className }: EmptyStateProps) {
  return (
    <section
      className={cn(
        "flex flex-col items-center rounded-lg border border-line bg-surface px-6 py-16 text-center",
        className
      )}
    >
      {icon && (
        <div
          className={cn(
            "mb-6 flex size-28 items-center justify-center rounded-full",
            tone === "barry" ? "bg-barry-tint" : "bg-paper-deep text-ink-muted"
          )}
        >
          {icon}
        </div>
      )}
      <h2 className="text-xl font-semibold tracking-[-0.01em] text-ink">{title}</h2>
      {description && (
        <p dir="auto" className="mt-2 max-w-md text-[15px] text-ink-muted">
          {description}
        </p>
      )}
      {action && <div className="mt-6">{action}</div>}
    </section>
  )
}
