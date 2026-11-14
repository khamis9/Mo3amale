import type { ReactNode } from "react"
import { TriangleAlert } from "lucide-react"
import { cn } from "cn"

export const UNVERIFIED_TEXT = "I couldn't verify this, please check it"

/** Stands in for a statement whose citation is missing or not verified (the citation rule). */
export function UnverifiedNote({ children = UNVERIFIED_TEXT, className }: { children?: ReactNode; className?: string }) {
  return (
    <p
      data-unverified
      className={cn("flex w-fit max-w-full items-start gap-2 rounded-md border border-warn/30 bg-warn-tint px-2.5 py-1.5 text-sm font-medium text-warn", className)}
    >
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  )
}
