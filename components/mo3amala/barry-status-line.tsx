"use client"

import type { ReactNode } from "react"
import { cn } from "cn"
import { BarryAvatar } from "./barry-avatar"
import { useT } from "./i18n"

export interface BarryStatusLineProps {
  /** Live text, e.g. "Reading document 3 of 6..." (Arabic allowed). */
  children: ReactNode
  /** true while Barry is working: reading eyes + pulsing dot. */
  active?: boolean
  className?: string
}

/** Barry's live status. Announced politely to screen readers. */
export function BarryStatusLine({ children, active = true, className }: BarryStatusLineProps) {
  const { t } = useT()
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex h-9 max-w-full items-center gap-2.5 rounded-lg bg-barry-tint ps-2 pe-3.5 text-sm text-barry",
        className
      )}
    >
      <BarryAvatar size="sm" className="size-6" state={active ? "reading" : "idle"} decorative />
      <span className="font-bold">{t.barry}</span>
      <span dir="auto" className="min-w-0 truncate">
        {children}
      </span>
      {active && (
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-barry motion-safe:animate-barry-dot" />
      )}
    </div>
  )
}
