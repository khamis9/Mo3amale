import type { ReactNode } from "react"
import { cn } from "cn"
import { BarryAvatar } from "./barry-avatar"

export interface BarryStatusLineProps {
  /** Live text, e.g. "Reading document 3 of 6..." (Arabic allowed). */
  children: ReactNode
  /** true while Barry is working: reading eyes + pulsing dot. */
  active?: boolean
  className?: string
}

/** Barry's live status. Announced politely to screen readers. */
export function BarryStatusLine({ children, active = true, className }: BarryStatusLineProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex max-w-full items-center gap-2.5 rounded-lg bg-barry-tint py-1.5 ps-2 pe-3 text-sm text-barry",
        className
      )}
    >
      <BarryAvatar size="sm" state={active ? "reading" : "idle"} decorative />
      <span className="font-semibold">Barry</span>
      <span dir="auto" className="min-w-0 truncate">
        {children}
      </span>
      {active && (
        <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-barry-fill motion-safe:animate-barry-dot" />
      )}
    </div>
  )
}
