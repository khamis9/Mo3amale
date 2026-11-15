"use client"

// The centre of the workspace: the case Barry is working on, laid out as one white sheet on
// the paper. Header with the one primary action, Barry's verdict (the only tinted block),
// what he found, approvals, documents, and Ask Barry folded into a bar below.

import { useState } from "react"
import { ChevronDown, CircleCheck, LoaderCircle, PanelRight, Play, RotateCcw } from "lucide-react"
import { cn } from "cn"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { BRIEF_SHAPE_ERROR } from "@/lib/queries/brief.ts"
import type { BriefView } from "@/lib/queries/brief-types.ts"
import type { DocumentRow } from "@/lib/queries/types.ts"
import { BarryAvatar } from "../barry-avatar"
import { BriefUnfinished, DECISION, IssueBody, useCitationChips } from "../brief-pane"
import { useT } from "../i18n"
import { IssueCard } from "../issue-card"
import type { BarryRun } from "../use-barry-run"
import { AskPanel } from "./ask-panel"
import { CaseApprovals } from "./case-approvals"
import { DocumentsStrip } from "./documents-strip"
import type { CaseData } from "./selected-case"
import { caseStateFor, CasePill, MutedLine, runStepDoing, Section } from "./shared"

export function CaseCenter({ data, onOpenHood }: { data: CaseData; onOpenHood: () => void }) {
  const { t, typeName } = useT()
  const { detail, brief, run } = data
  const type = detail.playbook?.name ? typeName(detail.playbook.name) : detail.subjectLine
  // Not read yet: the verdict card carries Run Barry, so the header does not repeat it.
  const notRunYet = !run.busy && run.progress === null && brief.status === "ready" && !brief.data
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 md:px-6 md:py-6">
        {/* The case as a sheet of paper. Keyed by case upstream, so sections fade up in turn on every switch. */}
        <article className="ws-stagger mx-auto flex max-w-[880px] flex-col gap-9 rounded-xl border border-line bg-surface px-5 py-7 md:px-10 md:py-9">
          <header className="flex flex-wrap items-start gap-4">
            <div className="min-w-0 flex-1">
              <h1 dir="auto" className="font-display text-[30px] leading-[1.15] font-medium tracking-[-0.01em] text-ink">
                {detail.clientName || detail.ref}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-sm text-ink-muted">
                <CasePill state={caseStateFor(detail, brief, run)} />
                {type && (
                  <span dir="auto" className="rounded-full bg-ink/[0.06] px-2.5 text-[13px] leading-[26px] text-ink">
                    {type}
                  </span>
                )}
                <span dir="auto" className="text-[13px] tabular-nums">
                  {detail.ref}
                </span>
                {detail.isFixture && <Badge variant="outline">{t.center.fakeBadge}</Badge>}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button variant="ghost" className="xl:hidden" onClick={onOpenHood}>
                <PanelRight aria-hidden />
                {t.center.underTheHood}
              </Button>
              {!detail.isFixture && !notRunYet && (run.busy || brief.status !== "loading") && <RunAction run={run} />}
            </div>
          </header>

          {run.error && !run.busy && <RunError run={run} />}

          <Section id="verdict-title" title={t.center.verdict}>
            <Verdict state={brief} run={run} canRun={!detail.isFixture} />
          </Section>

          {brief.status === "ready" && brief.data ? (
            <Issues brief={brief.data} documents={detail.documents} />
          ) : brief.status === "loading" ? (
            <Section id="issues-title" title={t.center.found}>
              <Skeleton className="h-24 w-full rounded-lg" />
            </Section>
          ) : (
            <MutedLine>{t.center.noIssues}</MutedLine>
          )}

          <CaseApprovals caseId={detail.id} isFixture={Boolean(detail.isFixture)} />
          <DocumentsStrip caseId={detail.id} documents={detail.documents} isFixture={Boolean(detail.isFixture)} />
        </article>
      </div>

      {/* Ask Barry folds into a bar; the case above gets the room until the paralegal opens it. */}
      <AskPanel caseId={detail.id} disabled={Boolean(detail.isFixture)} />
    </div>
  )
}

/** The one crimson button: Run Barry before any run; after one, an outline Run again. */
function RunAction({ run, className }: { run: BarryRun; className?: string }) {
  const { t } = useT()
  const ranBefore = run.progress !== null
  return (
    <Button variant={ranBefore ? "outline" : "default"} onClick={run.start} disabled={run.busy} className={className}>
      {run.busy ? <LoaderCircle aria-hidden className="motion-safe:animate-spin" /> : ranBefore ? <RotateCcw aria-hidden /> : <Play aria-hidden className="rtl:-scale-x-100" />}
      {run.busy ? t.center.working : ranBefore ? t.center.runAgain : t.center.run}
    </Button>
  )
}

function RunError({ run }: { run: BarryRun }) {
  const { t } = useT()
  return (
    <div role="alert" className="rounded-lg border border-danger/30 bg-danger-tint p-4">
      <p className="text-sm font-semibold text-danger">{t.center.runStopped}</p>
      <pre dir="auto" className="mt-1.5 font-mono text-[13px] break-words whitespace-pre-wrap text-ink">
        {run.error}
      </pre>
    </div>
  )
}

function capitalise(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

function Verdict({ state, run, canRun }: { state: CaseData["brief"]; run: BarryRun; canRun: boolean }) {
  const { t } = useT()
  // While Barry runs, the card is his: reading, with the step he is on. It replaces any older verdict.
  if (run.busy) return <VerdictRunning run={run} />
  if (state.status === "loading") return <Skeleton className="h-24 w-full rounded-lg" />
  if (state.status === "signed-out") return <MutedLine>{t.center.signInVerdict}</MutedLine>
  if (state.status === "error") {
    if (state.message === BRIEF_SHAPE_ERROR) return <BriefUnfinished />
    return (
      <p role="alert" className="rounded-lg border border-line bg-surface p-4 text-sm text-danger">
        {t.center.verdictError} {state.message}
      </p>
    )
  }
  if (!state.data) {
    if (run.progress === null) {
      return (
        <div className="ws-fade flex flex-col items-start gap-4 rounded-xl border border-line bg-barry-tint/40 p-5 sm:flex-row sm:items-center">
          <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-barry-tint">
            <BarryAvatar size="lg" decorative className="size-12" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl font-medium text-ink">{t.center.notReadTitle}</p>
            <p className="mt-1 text-sm text-ink-muted">{t.center.notReadBody}</p>
          </div>
          {canRun && <RunAction run={run} className="shrink-0" />}
        </div>
      )
    }
    return <MutedLine>{t.center.noVerdict}</MutedLine>
  }

  const body = state.data.body
  const d = DECISION[body.decision]
  const Icon = d.icon
  const blocking = body.issues.filter((i) => i.severity === "blocking").length
  // Barry's own first next step, as he wrote it in the brief. Never composed here.
  const take = body.next_steps[0]
  return (
    <div data-decision={body.decision} className={cn("ws-fade overflow-hidden rounded-xl border", d.card)}>
      <div className="flex gap-4 p-5">
        <span className={cn("ws-pop flex size-10 shrink-0 items-center justify-center rounded-lg", d.tile)}>
          <Icon aria-hidden className="size-5" strokeWidth={2.25} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[22px] leading-snug font-medium text-ink">{t.center.decision[body.decision]}</p>
          <p className="mt-1 text-[15px] text-ink/85">{t.center.sentence[body.decision](blocking)}</p>
          <p className="mt-2 text-[13px] text-ink/70">{t.center.disclaimer}</p>
        </div>
      </div>
      {take && (
        <div className="flex items-start gap-3 border-t border-ink/10 bg-surface/70 px-5 py-3.5">
          <BarryAvatar size="sm" decorative className="mt-0.5 size-6 shrink-0" />
          <p className="min-w-0 text-sm text-ink">
            <span className="font-semibold text-barry">{t.center.take}: </span>
            <span dir="auto">{take}</span>
          </p>
        </div>
      )}
    </div>
  )
}

/** Barry at work: the reading mascot and the step he is on, e.g. "Reading the documents…". */
function VerdictRunning({ run }: { run: BarryRun }) {
  const { t, lang } = useT()
  const doing = runStepDoing(run, t) ?? t.center.gettingReady
  const step = `${lang === "en" ? capitalise(doing) : doing}…`
  const steps = run.progress?.active ? run.progress.steps : []
  const settled = steps.filter((s) => s.state !== "working" && s.state !== "waiting").length
  return (
    <div className="ws-fade flex items-center gap-4 rounded-xl border border-line bg-barry-tint/40 p-5">
      <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-barry-tint">
        <BarryAvatar size="lg" state="reading" decorative className="size-11" />
      </span>
      <div className="min-w-0 flex-1">
        {/* Keyed by the step, so each new step fades in instead of swapping abruptly. */}
        <p key={step} className="ws-fade text-base font-semibold text-barry">
          {step}
        </p>
        <p className="mt-0.5 text-[13px] text-ink-muted tabular-nums">
          {steps.length > 0 ? `${t.center.stepOf(Math.min(settled + 1, steps.length), steps.length)} ` : ""}
          {t.center.appearsHere}
        </p>
      </div>
    </div>
  )
}

function Issues({ brief, documents }: { brief: BriefView; documents: DocumentRow[] }) {
  const { t } = useT()
  const [showResolved, setShowResolved] = useState(false)
  const { chips, sheets } = useCitationChips(brief, documents)
  const open = brief.body.issues.filter((i) => i.severity !== "resolved")
  const resolved = brief.body.issues.filter((i) => i.severity === "resolved")

  if (open.length === 0 && resolved.length === 0) return <MutedLine>{t.center.noIssues}</MutedLine>
  return (
    <Section id="issues-title" title={t.center.found} count={open.length}>
      {open.length === 0 ? (
        <MutedLine>{t.center.nothingNeedsYou}</MutedLine>
      ) : (
        <div className="space-y-3">
          {/* Cards slide in one after another when the brief arrives (keyed by brief, so a new brief replays it). */}
          {open.map((issue, i) => (
            <div key={`${brief.id}-${issue.id}`} className="ws-enter" style={{ animationDelay: `${120 + i * 70}ms` }}>
              <IssueCard
                variant={issue.severity}
                label={t.center.severity[issue.severity]}
                title={issue.title}
                meta={t.center.route[issue.route]}
                chips={chips(issue.citations)}
              >
                <IssueBody issue={issue} citations={brief.citations} />
              </IssueCard>
            </div>
          ))}
        </div>
      )}
      {resolved.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            aria-expanded={showResolved}
            aria-controls="ws-resolved"
            onClick={() => setShowResolved((v) => !v)}
            className="flex w-full items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-start text-sm font-semibold text-ink transition-colors duration-150 hover:bg-paper"
          >
            <CircleCheck aria-hidden className="size-4 shrink-0 text-ok" />
            <span className="flex-1">{t.center.resolvedBy(resolved.length)}</span>
            <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-ink-muted transition-transform duration-200 ease-out", showResolved && "rotate-180")} />
          </button>
          <div id="ws-resolved" hidden={!showResolved} className="mt-3 space-y-3">
            {resolved.map((issue) => (
              <IssueCard
                key={issue.id}
                variant="resolved"
                label={t.center.severity.resolved}
                title={issue.title}
                meta={t.center.route[issue.route]}
                chips={chips(issue.citations)}
              >
                <IssueBody issue={issue} citations={brief.citations} />
              </IssueCard>
            ))}
          </div>
        </div>
      )}
      {sheets}
    </Section>
  )
}
