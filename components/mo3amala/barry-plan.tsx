"use client"

import { CircleCheck, CircleDashed, CircleMinus, LoaderCircle } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "cn"
import type { Plan, PlanStepStatus } from "@/lib/agent/plan"
import { useT } from "./i18n"

const STATUS: Record<PlanStepStatus, { icon: LucideIcon; className: string }> = {
  todo: { icon: CircleDashed, className: "text-ink-muted" },
  doing: { icon: LoaderCircle, className: "text-barry" },
  done: { icon: CircleCheck, className: "text-ok" },
  not_done: { icon: CircleMinus, className: "text-warn" },
}

/** Barry's plan for a big task, each step with where it stands. */
export function BarryPlan({ plan }: { plan: Plan }) {
  const { t } = useT()
  return (
    <section aria-label={t.chat.planLabel} className="flex flex-col gap-2 rounded-lg border border-line bg-paper p-3.5">
      <h3 dir="auto" className="text-[13px] font-semibold text-ink">{t.chat.plan(plan.goal)}</h3>
      <ol className="flex flex-col gap-1.5">
        {plan.steps.map((s, i) => {
          const st = STATUS[s.status]
          return (
            <li key={i} className="flex items-start gap-2 text-sm">
              <st.icon aria-label={t.chat.planStatus[s.status]} className={cn("mt-0.5 size-4 shrink-0", st.className, s.status === "doing" && "motion-safe:animate-spin")} />
              <span dir="auto" className={cn(s.status === "not_done" ? "text-ink-muted" : "text-ink")}>
                {i + 1}. {s.title}
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
