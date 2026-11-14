import type { ReactNode } from "react"
import { cn } from "cn"

export interface PageHeaderProps {
  title: ReactNode
  description?: ReactNode
  /** Small line above the title, e.g. a case reference. */
  eyebrow?: ReactNode
  /** Right-aligned actions or status. */
  actions?: ReactNode
  className?: string
}

export function PageHeader({ title, description, eyebrow, actions, className }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-wrap items-start justify-between gap-x-6 gap-y-4 border-b border-line pb-6", className)}>
      <div className="min-w-0 flex-1">
        {eyebrow && <p className="mb-1 text-[13px] font-medium text-ink-muted">{eyebrow}</p>}
        <h1 dir="auto" className="text-2xl leading-tight font-semibold tracking-tight text-ink">
          {title}
        </h1>
        {description && (
          <p dir="auto" className="mt-1.5 max-w-2xl text-[15px] text-ink-muted">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
