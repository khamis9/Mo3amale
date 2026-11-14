import type { ReactNode } from "react"
import { cn } from "cn"

export interface PageHeaderProps {
  title: ReactNode
  /** One or two lines under the title. Case references go here, not above the title. */
  description?: ReactNode
  /** Right-aligned actions or status. */
  actions?: ReactNode
  className?: string
}

export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-wrap items-start justify-between gap-x-6 gap-y-4 border-b border-line pb-7", className)}>
      {/* Direction comes from the title, so title and description align together. */}
      <div dir="auto" className="min-w-0 flex-1">
        <h1 className="text-[32px] leading-[1.15] font-bold tracking-[-0.02em] text-ink">
          {title}
        </h1>
        {description && (
          <p dir="auto" className="mt-2 max-w-[65ch] text-base text-ink-muted">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 pt-1">{actions}</div>}
    </header>
  )
}
