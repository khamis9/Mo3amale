"use client"

import Link from "next/link"
import { CircleAlert, CircleCheck, CircleDashed, CircleMinus, Construction, LoaderCircle, Play, RotateCcw, Undo2 } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { STEP_WORDS, type StepState } from "@/lib/queries/run-progress.ts"
import { BarryStatusLine } from "./barry-status-line"
import { usePendingApprovalCount } from "./use-approvals"
import type { BarryRun } from "./use-barry-run"

/** Header action: starts a run; disabled while one is active (one run at a time). */
export function RunBarryButton({ run }: { run: BarryRun }) {
  return (
    <Button onClick={run.start} disabled={run.busy} aria-describedby="barry-run-status">
      {run.busy ? <LoaderCircle aria-hidden className="animate-spin" /> : <Play aria-hidden />}
      {run.busy ? "Barry is working" : "Run Barry"}
    </Button>
  )
}

const STEP_STYLE: Record<StepState, { icon: LucideIcon; className: string }> = {
  done: { icon: CircleCheck, className: "text-ok" },
  // A stub is placeholder work: shown neutrally, never as a pass.
  stub: { icon: Construction, className: "text-ink-muted" },
  failed: { icon: CircleAlert, className: "text-danger" },
  // A tool call that didn't work and Barry corrected: not a failure of the run.
  retried: { icon: Undo2, className: "text-ink-muted" },
  working: { icon: LoaderCircle, className: "text-barry" },
  waiting: { icon: CircleDashed, className: "text-ink-muted" },
  skipped: { icon: CircleMinus, className: "text-ink-muted" },
}

/** Barry's live status line, the steps he took in the latest run, and its real error with a retry. */
export function BarryRunPanel({ run, caseId, idleText }: { run: BarryRun; caseId: string; idleText: string }) {
  const { progress, busy, error } = run
  const line = busy && !progress ? "Starting a run…" : (progress?.line ?? idleText)

  return (
    <div id="barry-run-status" className="flex flex-col gap-3">
      <BarryStatusLine active={busy}>{line}</BarryStatusLine>

      {progress && (
        <ol aria-label="Barry's steps in the latest run" className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
          {progress.steps.map((s) => {
            const { icon: Icon, className } = STEP_STYLE[s.state]
            return (
              <li key={s.key} data-state={s.state} className="inline-flex items-center gap-1.5 text-ink">
                <Icon aria-hidden className={cn("size-3.5", className, s.state === "working" && "animate-spin")} />
                <span>{s.title}</span>
                <span className="text-ink-muted">· {STEP_WORDS[s.state]}</span>
              </li>
            )
          })}
        </ol>
      )}

      {progress && !progress.active && !busy && !error && <NextSteps caseId={caseId} />}

      {error && !busy && (
        <div role="alert" className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-danger/30 bg-danger-tint p-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-danger">The run stopped. The error, as reported:</p>
            <pre className="mt-1.5 font-mono text-[13px] break-words whitespace-pre-wrap text-ink">{error}</pre>
          </div>
          <Button variant="outline" size="sm" onClick={run.start}>
            <RotateCcw aria-hidden />
            Retry
          </Button>
        </div>
      )}
    </div>
  )
}

/** After a finished run: where to go next. The brief is on this page; approvals have their own list. */
function NextSteps({ caseId }: { caseId: string }) {
  const { state } = usePendingApprovalCount(caseId)
  const count = state.status === "ready" ? state.data : 0
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild size="sm">
        <Link href={`/approvals?case=${encodeURIComponent(caseId)}`}>{count > 0 ? `Next: review approvals (${count})` : "Next: review approvals"}</Link>
      </Button>
      <Button asChild size="sm" variant="outline">
        <a href="#brief-title">View brief</a>
      </Button>
    </div>
  )
}
