import type { ReactNode } from "react"
import { cn } from "cn"

export interface EmptyStateProps {
  /** Icon or illustration (e.g. <BarryAvatar size="lg" />). */
  icon?: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <section
      className={cn(
        "flex flex-col items-center rounded-lg border border-dashed border-line-strong/40 bg-surface px-6 py-14 text-center",
        className
      )}
    >
      {icon && <div className="mb-4 text-ink-muted">{icon}</div>}
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      {description && (
        <p dir="auto" className="mt-1.5 max-w-md text-sm text-ink-muted">
          {description}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </section>
  )
}
