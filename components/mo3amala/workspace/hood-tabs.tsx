"use client"

// The four Under the hood tabs: Barry's pipeline as a timeline, every source he cited,
// the append-only activity trail, and tokens + cost per run (CLAUDE.md rule 4).

import { useState } from "react"
import { ChevronDown, CircleAlert, CircleCheck, CircleDashed, CircleMinus, Construction, LoaderCircle, Undo2 } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "cn"
import { Skeleton } from "@/components/ui/skeleton"
import type { BriefView, CitationRow } from "@/lib/queries/brief-types.ts"
import type { Hood } from "@/lib/queries/hood.ts"
import { stageOf, type RunProgress, type StepState } from "@/lib/queries/run-progress.ts"
import type { DocumentRow } from "@/lib/queries/types.ts"
import { BarryAvatar } from "../barry-avatar"
import { useCitationChips } from "../brief-pane"
import { useT } from "../i18n"
import type { BarryRun } from "../use-barry-run"
import type { Load } from "../use-case-data"

const STEP: Record<StepState, { icon: LucideIcon; className: string }> = {
  done: { icon: CircleCheck, className: "text-ok" },
  // A stub is placeholder work: neutral, never a pass (rule 5).
  stub: { icon: Construction, className: "text-ink-muted" },
  failed: { icon: CircleAlert, className: "text-danger" },
  working: { icon: LoaderCircle, className: "text-barry" },
  waiting: { icon: CircleDashed, className: "text-ink-muted" },
  skipped: { icon: CircleMinus, className: "text-ink-muted" },
  // A tool call that didn't work and Barry corrected: not a failure of the run.
  retried: { icon: Undo2, className: "text-ink-muted" },
}

function seconds(ms: number | null): string {
  if (ms === null) return ""
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}

function HoodSkeleton() {
  const { t } = useT()
  return (
    <div role="status" aria-label={t.common.loading} className="space-y-3 pt-1">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  )
}

function BarryEmpty({ children }: { children: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-barry-tint">
        <BarryAvatar size="lg" decorative className="size-10" />
      </span>
      <p className="max-w-60 text-[13px] text-ink-muted">{children}</p>
    </div>
  )
}

function HoodError({ message }: { message: string }) {
  const { t } = useT()
  return (
    <p role="alert" className="pt-1 text-[13px] text-danger">
      {t.hood.loadError} {message}
    </p>
  )
}

/** A finished run in which no step did real work (all skipped or stubs): worth one line, not seven. */
function nothingRan(progress: RunProgress): boolean {
  return !progress.active && progress.steps.every((s) => s.state === "skipped" || s.state === "stub")
}

/** Barry's steps on the latest run: state from the live run, duration from the recorded results. */
export function ThoughtTab({ run, hood }: { run: BarryRun; hood: Load<Hood> }) {
  const { t } = useT()
  const [expanded, setExpanded] = useState(false)
  if (!run.progress) {
    if (run.busy) return <HoodSkeleton />
    return <BarryEmpty>{t.hood.notRun}</BarryEmpty>
  }
  const summarise = nothingRan(run.progress)
  return (
    <div className="pt-1">
      {summarise && (
        <div className="mb-3 rounded-lg border border-line bg-surface p-3">
          <p className="text-[13px] text-ink">{t.hood.summaryNone(run.progress.steps.length)}</p>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="mt-1.5 inline-flex items-center gap-1 rounded-sm text-[13px] font-semibold text-ink hover:text-ink/75"
          >
            {expanded ? t.hood.hideSteps : t.hood.showSteps}
            <ChevronDown aria-hidden className={cn("size-3.5 transition-transform duration-200 ease-out", expanded && "rotate-180")} />
          </button>
        </div>
      )}
      {(!summarise || expanded) && <Steps progress={run.progress} hood={hood} />}
    </div>
  )
}

function Steps({ progress, hood }: { progress: RunProgress; hood: Load<Hood> }) {
  const { t } = useT()
  // While Barry runs, steps appear one by one as he reaches them; the rest wait off-screen.
  const all = progress.steps
  const steps = progress.active ? all.filter((s) => s.state !== "waiting") : all
  const waiting = all.length - steps.length
  const timeline = hood.status === "ready" ? hood.data.timeline : []
  return (
    <ol aria-label={t.hood.stepsLabel} className="relative">
      {steps.map((s, i) => {
        const { icon: Icon, className } = STEP[s.state]
        const stage = stageOf(s)
        const duration = stage ? (timeline.find((x) => x.stage === stage)?.durationMs ?? null) : null
        const last = i === steps.length - 1 && waiting === 0
        return (
          <li key={s.key} data-state={s.state} className="ws-enter relative flex gap-3 pb-4" style={{ animationDelay: `${i * 40}ms` }}>
            {!last && <span aria-hidden className="absolute start-[9px] top-6 bottom-0 w-px bg-line" />}
            {/* Keyed by state: a step turning done remounts its icon, so the tick draws in. */}
            <Icon
              key={s.state}
              aria-hidden
              className={cn("relative mt-0.5 size-[19px] shrink-0 bg-paper-deep", className, s.state === "working" && "motion-safe:animate-spin", s.state === "done" && "ws-check-draw")}
            />
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline gap-2 text-sm text-ink">
                <span dir="auto" className="font-medium">{stage ? t.stage[stage].title : s.title}</span>
                {duration !== null && s.state !== "working" && <span className="ms-auto text-[12px] text-ink-muted tabular-nums">{seconds(duration)}</span>}
              </p>
              <p className={cn("text-[12px]", s.state === "working" ? "text-barry" : "text-ink-muted")}>
                {s.state === "working" ? `${stage ? t.stage[stage].doing : t.step.working}…` : t.step[s.state]}
              </p>
              {s.error && (
                <p dir="auto" className="mt-1 font-mono text-[12px] break-words text-danger">
                  {s.error}
                </p>
              )}
            </div>
          </li>
        )
      })}
      {waiting > 0 && (
        <li className="flex gap-3 text-[12px] text-ink-muted">
          <CircleDashed aria-hidden className="mt-0.5 size-[19px] shrink-0" />
          {t.hood.more(waiting)}
        </li>
      )}
    </ol>
  )
}

/** One chip per cited document page and per cited article, each opening its sheet. */
export function SourcesTab({ brief, documents }: { brief: Load<BriefView | null>; documents: DocumentRow[] }) {
  const { t } = useT()
  if (brief.status === "loading") return <HoodSkeleton />
  if (brief.status !== "ready" || !brief.data) return <BarryEmpty>{t.hood.sourcesEmpty}</BarryEmpty>
  return <Sources brief={brief.data} documents={documents} />
}

function Sources({ brief, documents }: { brief: BriefView; documents: DocumentRow[] }) {
  const { t } = useT()
  const { chips, sheets } = useCitationChips(brief, documents)
  const unique = (kind: CitationRow["kind"], key: (c: CitationRow) => string) => {
    const seen = new Map<string, string>()
    for (const c of Object.values(brief.citations)) if (c.kind === kind && !seen.has(key(c))) seen.set(key(c), c.id)
    return [...seen.values()]
  }
  const docs = unique("document", (c) => `${c.document_id}:${c.page}`)
  const arts = unique("article", (c) => c.article_id ?? c.id)
  if (docs.length + arts.length === 0) return <BarryEmpty>{t.hood.noSources}</BarryEmpty>
  return (
    <div className="space-y-5 pt-1">
      <div>
        <h3 className="text-[13px] font-semibold text-ink">{t.hood.documents(docs.length)}</h3>
        <div className="mt-2 flex flex-col items-start gap-2">{chips(docs) ?? <p className="text-[13px] text-ink-muted">{t.hood.none}</p>}</div>
      </div>
      <div>
        <h3 className="text-[13px] font-semibold text-ink">{t.hood.articles(arts.length)}</h3>
        <div className="mt-2 flex flex-col items-start gap-2">{chips(arts) ?? <p className="text-[13px] text-ink-muted">{t.hood.none}</p>}</div>
      </div>
      {sheets}
    </div>
  )
}

/** The audit trail, newest first. Append-only in the database; read-only here. Event names stay as recorded. */
export function ActivityTab({ hood }: { hood: Load<Hood> }) {
  const { t, when, eventName } = useT()
  if (hood.status === "loading") return <HoodSkeleton />
  if (hood.status === "error") return <HoodError message={hood.message} />
  if (hood.status !== "ready" || hood.data.audit.length === 0) return <BarryEmpty>{t.hood.activityEmpty}</BarryEmpty>
  return (
    <ul className="divide-y divide-line pt-1">
      {hood.data.audit.map((e) => (
        <li key={e.id} className="py-2.5">
          <p dir="auto" className="text-sm text-ink">
            {eventName(e.event_type)}
          </p>
          <p className="text-[12px] text-ink-muted tabular-nums">
            <span dir="auto">{e.actor}</span> · {when(e.created_at)}
          </p>
        </li>
      ))}
    </ul>
  )
}

const usd = (n: number) => `$${n.toFixed(4)}`

/** Tokens and cost of every run on this case, as recorded in runs. */
export function CostTab({ hood }: { hood: Load<Hood> }) {
  const { t, when } = useT()
  if (hood.status === "loading") return <HoodSkeleton />
  if (hood.status === "error") return <HoodError message={hood.message} />
  if (hood.status !== "ready" || hood.data.runs.length === 0) return <BarryEmpty>{t.hood.costEmpty}</BarryEmpty>
  const runs = hood.data.runs
  const total = runs.reduce((sum, r) => sum + Number(r.cost_usd), 0)
  const tokens = runs.reduce((sum, r) => sum + r.tokens_in + r.tokens_out, 0)
  return (
    <div className="space-y-3 pt-1">
      <p className="text-sm text-ink tabular-nums">
        <span className="font-semibold">{usd(total)}</span>
        <span className="text-ink-muted">
          {" "}
          · {tokens.toLocaleString("en-GB")} {t.hood.tokens} · {t.hood.runs(runs.length)}
        </span>
      </p>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
        {runs.map((r) => (
          <li key={r.id} className="px-3 py-2.5">
            <p className="flex items-baseline gap-2 text-[13px] text-ink tabular-nums">
              <span className="min-w-0 flex-1 truncate font-medium">{when(r.started_at)}</span>
              <span>{usd(Number(r.cost_usd))}</span>
            </p>
            <p className="truncate text-[12px] text-ink-muted tabular-nums">
              {r.model} · {r.tokens_in.toLocaleString("en-GB")} {t.hood.tokensIn} · {r.tokens_out.toLocaleString("en-GB")} {t.hood.tokensOut} ·{" "}
              {Number(r.minutes).toFixed(1)} {t.hood.minutes}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}
