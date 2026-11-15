"use client"

import { CircleAlert, CircleCheck } from "lucide-react"
import { cn } from "cn"
import { Skeleton } from "@/components/ui/skeleton"
import type { StepView } from "@/lib/agent/loop"

/** What Barry did for a request, in order: the tool, his reason, and whether it worked. */
export function BarrySteps({ steps }: { steps: StepView[] }) {
  if (steps.length === 0) return <p className="text-sm text-ink-muted">Barry answered without using any tool.</p>
  return (
    <ol className="flex flex-col">
      {steps.map((s, i) => {
        const Icon = s.ok ? CircleCheck : CircleAlert
        const last = i === steps.length - 1
        return (
          <li key={i} className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 pb-5 last:pb-0">
            {!last && <span aria-hidden className="absolute start-[13px] top-7 bottom-0 w-px bg-line" />}
            <span className={cn("flex size-7 items-center justify-center rounded-full", s.ok ? "bg-ok-tint text-ok" : "bg-warn-tint text-warn")}>
              <Icon aria-hidden className="size-4" />
            </span>
            <div className="min-w-0 pt-0.5">
              <h3 className="text-sm font-semibold text-ink">{s.title}</h3>
              {s.why && <p dir="auto" className="mt-0.5 text-sm text-ink-muted">{s.why}</p>}
              {s.error && (
                <p dir="auto" className="mt-1 text-[13px] break-words text-warn">
                  Didn&apos;t work: {s.error}. Barry was told and carried on.
                </p>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** Placeholder while Barry works: the server answers in one go, so the steps appear at the end. */
export function BarryStepsSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-5">
      {[0, 1, 2].map((i) => (
        <div key={i} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3">
          <Skeleton className="size-7 rounded-full" />
          <div className="flex flex-col gap-2 pt-1">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3.5 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  )
}
