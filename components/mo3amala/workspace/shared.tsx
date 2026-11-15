"use client"

// Small pieces shared by the workspace zones: the top-bar status type, the centre skeleton,
// the section heading every centre block uses, and the one case state (pill and desk dot).

import type { ReactNode } from "react"
import { BookX, CircleCheck, CircleDashed, LoaderCircle, OctagonX } from "lucide-react"
import { stageOf } from "@/lib/queries/run-progress.ts"
import type { LucideIcon } from "lucide-react"
import { cn } from "cn"
import { Skeleton } from "@/components/ui/skeleton"
import type { BriefView } from "@/lib/queries/brief-types.ts"
import { caseStateOf, type CaseState, type RunPhase } from "@/lib/queries/case-state.ts"
import type { CaseDetail } from "@/lib/queries/types.ts"
import type { BarryRun } from "../use-barry-run"
import type { Load } from "../use-case-data"
import { useT, type Dict } from "../i18n"

/** Barry's line in the top bar ("Barry" is printed by BarryStatusLine; `line` continues the sentence). */
export interface TopStatus {
  line: string
  active: boolean
  /** Muted trailing text, e.g. "2 steps not in this version". */
  note?: string
  /** Share of Barry's steps settled (0..1) while he runs; null when idle. Drives the bar under the top bar. */
  progress: number | null
  /** The selected case's live state, so its desk dot agrees with its pill. */
  caseState?: CaseState
}

export function CenterSkeleton() {
  const { t } = useT()
  return (
    <div role="status" aria-label={t.common.loadingCase} className="flex-1 space-y-6 overflow-hidden p-6 lg:p-8">
      <Skeleton className="h-9 w-72 max-w-full" />
      <Skeleton className="h-5 w-96 max-w-full" />
      <Skeleton className="h-24 w-full rounded-lg" />
      <Skeleton className="h-28 w-full rounded-lg" />
      <Skeleton className="h-28 w-full rounded-lg" />
    </div>
  )
}

/** A centre section: plain heading (+ optional count and trailing slot), then content. */
export function Section({ id, title, count, trailing, children }: { id: string; title: string; count?: number; trailing?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-3 flex items-center gap-3">
        <h2 id={id} className="text-base font-semibold text-ink">
          {title}
          {count !== undefined && <span className="ms-1.5 font-normal text-ink-muted tabular-nums">({count})</span>}
        </h2>
        {trailing && <div className="ms-auto">{trailing}</div>}
      </div>
      {children}
    </section>
  )
}

/** An empty section, collapsed to one muted line. */
export function MutedLine({ children }: { children: ReactNode }) {
  return <p className="text-sm text-ink-muted">{children}</p>
}

export const STATE_UI: Record<CaseState, { dot: string; pill: string; icon: LucideIcon }> = {
  // Dots: crimson = blocked or needs you, green = READY, amber = running, grey = not run.
  // No playbook is not a status colour: a darker grey ring, the pill says the rest.
  BLOCKED: { dot: "bg-crimson", pill: "bg-crimson text-white", icon: OctagonX },
  READY: { dot: "bg-ok", pill: "bg-ok-tint text-ok", icon: CircleCheck },
  RUNNING: { dot: "bg-warn motion-safe:animate-pulse", pill: "bg-warn-tint text-warn", icon: LoaderCircle },
  NO_PLAYBOOK: { dot: "border-2 border-ink/45 bg-transparent", pill: "bg-warn-tint text-warn", icon: BookX },
  NOT_RUN: { dot: "bg-ink/30", pill: "bg-ink/[0.07] text-ink", icon: CircleDashed },
}

/** The case's status pill: Ready / Blocked / No playbook / Running / Not run. */
export function CasePill({ state }: { state: CaseState }) {
  const { t } = useT()
  const { pill, icon: Icon } = STATE_UI[state]
  return (
    <span data-status={state} className={cn("inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full ps-2 pe-3 text-[13px] leading-none font-semibold whitespace-nowrap", pill)}>
      <Icon aria-hidden className={cn("size-3.5", state === "RUNNING" && "motion-safe:animate-spin")} strokeWidth={2.25} />
      {t.state[state]}
    </span>
  )
}

/** Where the latest run stands, from the live run hook. */
export function runPhase(run: BarryRun): RunPhase {
  if (run.busy) return "running"
  if (!run.progress) return run.error ? "stopped" : "none"
  return run.error ? "stopped" : "finished"
}

/** The case's one state: the brief's decision once there is one, else the case and its latest run. */
export function caseStateFor(detail: CaseDetail, brief: Load<BriefView | null>, run: BarryRun): CaseState {
  const decision = brief.status === "ready" && brief.data ? brief.data.body.decision : detail.decision
  return caseStateOf(decision, detail.status, runPhase(run))
}

/** What Barry is doing right now, in the interface language ("reading the documents"), or null. */
export function runStepDoing(run: BarryRun, t: Dict): string | null {
  if (!run.progress?.active) return null
  const working = run.progress.steps.find((s) => s.state === "working")
  if (!working) return null
  // A fixed stage reads in the interface language; Barry's own step by its title.
  const stage = stageOf(working)
  return stage ? t.stage[stage].doing : working.title
}
