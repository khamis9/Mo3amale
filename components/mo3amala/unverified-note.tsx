"use client"

import type { ReactNode } from "react"
import { TriangleAlert } from "lucide-react"
import { cn } from "cn"
import { useT } from "./i18n"

export const UNVERIFIED_TEXT = "I couldn't verify this, please check it"

/** Stands in for a statement whose citation is missing or not verified (the citation rule). */
export function UnverifiedNote({ children, className }: { children?: ReactNode; className?: string }) {
  const { t } = useT()
  return (
    <p
      data-unverified
      className={cn("flex w-fit max-w-full items-start gap-2 rounded-md border border-warn/30 bg-warn-tint px-2.5 py-1.5 text-sm font-medium text-warn", className)}
    >
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children ?? t.citation.unverified}</span>
    </p>
  )
}
