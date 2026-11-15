"use client"

// "Needs your approval": this case's open approvals. Pending ones are inline cards; approved
// ones (waiting to be run) are one line each. Approve and Reject use the same database calls
// as /approvals; running an approved action stays on its own page, through
// execute_approved_action (the lock in Postgres is untouched).

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowUpRight, Check, CircleCheck, CircleX, X } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { getBrowserSupabase } from "@/app/_lib/supabase-browser"
import { approveApproval, rejectApproval } from "@/lib/queries/approvals.ts"
import { actionLabel, approvalStateOf, describeApproval, isOpenApproval, type ApprovalListItem } from "@/lib/queries/approval-view.ts"
import { ApprovalStateBadge } from "../approval-state-badge"
import { BarryAvatar } from "../barry-avatar"
import { useT } from "../i18n"
import { useApprovals } from "../use-approvals"
import { MutedLine, Section } from "./shared"

// How long the success / rejected state shows before the card folds away, and the fold itself.
const SETTLE_MS = 700
const COLLAPSE_MS = 260

export function CaseApprovals({ caseId, isFixture }: { caseId: string; isFixture: boolean }) {
  const { t } = useT()
  const { state, refresh } = useApprovals(isFixture ? undefined : caseId)
  const open = state.status === "ready" ? state.data.filter((a) => a.case_id === caseId && isOpenApproval(a)) : []
  const pending = open.filter((a) => approvalStateOf(a) === "pending")
  const approved = open.filter((a) => approvalStateOf(a) === "approved")

  if (isFixture || (state.status === "ready" && open.length === 0)) return <MutedLine>{t.approvals.none}</MutedLine>
  return (
    <Section
      id="approvals-title"
      title={state.status === "ready" && pending.length === 0 ? t.approvals.approvedTitle : t.approvals.title}
      count={state.status === "ready" ? (pending.length || approved.length) : undefined}
    >
      {state.status === "loading" ? (
        <Skeleton className="h-24 w-full rounded-lg" />
      ) : state.status === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {t.approvals.loadError} {state.message}
        </p>
      ) : state.status === "signed-out" ? (
        <MutedLine>{t.approvals.signIn}</MutedLine>
      ) : (
        <div className="space-y-3">
          {pending.length > 0 && (
            <ul className="space-y-3">
              {pending.map((a) => (
                <li key={a.id}>
                  <ApprovalInline item={a} onChanged={refresh} />
                </li>
              ))}
            </ul>
          )}
          {approved.length > 0 && (
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {approved.map((a) => (
                <li key={a.id} className="ws-fade">
                  <ApprovedLine item={a} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Section>
  )
}

/** Approved, not yet run: running it is a separate, final step on its own page. */
function ApprovedLine({ item }: { item: ApprovalListItem }) {
  const { t } = useT()
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
      <CircleCheck aria-hidden className="size-4 shrink-0 text-ok" />
      <p className="min-w-0 flex-1 text-sm text-ink">
        <span className="font-medium">{actionLabel(item.action)}</span>
        <span className="text-ink-muted"> · {t.approvals.approvedLine}</span>
      </p>
      <Button asChild size="sm" variant="ghost">
        <Link href={`/approvals/${item.id}`}>
          {t.approvals.openToRun}
          <ArrowUpRight aria-hidden className="rtl:-scale-x-100" />
        </Link>
      </Button>
    </div>
  )
}

type Decision = "approve" | "reject"
type Outcome =
  | { kind: "idle" }
  | { kind: "busy"; what: Decision }
  | { kind: "error"; message: string }
  | { kind: "done"; what: Decision; collapsing: boolean }

function ApprovalInline({ item, onChanged }: { item: ApprovalListItem; onChanged: () => void }) {
  const { t, when } = useT()
  const [outcome, setOutcome] = useState<Outcome>({ kind: "idle" })
  const inFlight = useRef(false)
  const timers = useRef<number[]>([])
  const view = describeApproval(item.action, item.payload, { caseRef: item.caseRef })
  const headline = view.kind === "known" ? view.headline : item.summary
  const busy = outcome.kind === "busy" || outcome.kind === "done"

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])

  async function decide(what: Decision) {
    // One request per click, as on the approval page.
    if (inFlight.current) return
    inFlight.current = true
    setOutcome({ kind: "busy", what })
    try {
      const supabase = getBrowserSupabase()
      if (!supabase) throw new Error("Supabase is not configured for this environment.")
      const res = what === "approve" ? await approveApproval(supabase, item.id) : await rejectApproval(supabase, item.id)
      if (!res.ok) {
        setOutcome({ kind: "error", message: res.error })
        onChanged()
        return
      }
      // Show the result, fold the card away, then reload the list (it leaves the pending cards).
      setOutcome({ kind: "done", what, collapsing: false })
      timers.current.push(
        window.setTimeout(() => setOutcome({ kind: "done", what, collapsing: true }), SETTLE_MS),
        window.setTimeout(onChanged, SETTLE_MS + COLLAPSE_MS)
      )
    } catch (err) {
      setOutcome({ kind: "error", message: err instanceof Error ? err.message : String(err) })
      onChanged()
    } finally {
      inFlight.current = false
    }
  }

  const done = outcome.kind === "done" ? outcome : null
  return (
    // grid-rows 1fr -> 0fr folds the card to nothing without measuring its height.
    <div
      className={cn("grid transition-[grid-template-rows,opacity] duration-250 ease-out", done?.collapsing ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100")}
      aria-hidden={done?.collapsing || undefined}
    >
      <div className="min-h-0 overflow-hidden">
        <article
          className={cn(
            "rounded-lg border p-4 transition-colors duration-200 ease-out",
            done?.what === "approve" ? "border-ok/30 bg-ok-tint" : done?.what === "reject" ? "border-line bg-paper-deep" : "border-line bg-surface"
          )}
        >
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="text-[15px] font-semibold text-ink">{actionLabel(item.action)}</h3>
              <p className="mt-0.5 text-[13px] text-ink-muted tabular-nums">{t.approvals.preparedBy(when(item.requested_at))}</p>
            </div>
            {!done && <ApprovalStateBadge state={approvalStateOf(item)} />}
          </div>
          {headline && (
            <p dir="auto" className="mt-2 text-sm text-ink">
              {headline}
            </p>
          )}

          <div className="mt-3 flex min-h-8 flex-wrap items-center gap-2">
            {done ? (
              <p role="status" className="ws-fade flex items-center gap-2 text-sm font-semibold">
                {done.what === "approve" ? (
                  <>
                    {/* Barry hops: a small "well done" for a decision taken. */}
                    <BarryAvatar size="sm" decorative className="ws-hop size-6" />
                    <CircleCheck aria-hidden className="ws-check-draw ws-pop size-[18px] text-ok" />
                    <span className="text-ok">{t.approvals.approvedDone}</span>
                  </>
                ) : (
                  <>
                    <CircleX aria-hidden className="ws-pop size-[18px] text-ink-muted" />
                    <span className="text-ink">{t.approvals.rejectedDone}</span>
                  </>
                )}
              </p>
            ) : (
              <>
                {/* Ink, not crimson: the screen keeps one crimson button. Approving runs nothing yet. */}
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void decide("approve")}>
                  <Check aria-hidden />
                  {outcome.kind === "busy" && outcome.what === "approve" ? t.approvals.approving : t.approvals.approve}
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide("reject")}>
                  <X aria-hidden />
                  {outcome.kind === "busy" && outcome.what === "reject" ? t.approvals.rejecting : t.approvals.reject}
                </Button>
                <Button asChild size="sm" variant="ghost" className="ms-auto">
                  <Link href={`/approvals/${item.id}`}>
                    {t.approvals.details}
                    <ArrowUpRight aria-hidden className="rtl:-scale-x-100" />
                  </Link>
                </Button>
              </>
            )}
          </div>

          {outcome.kind === "error" && (
            <div role="alert" className="mt-3 rounded-lg border border-danger/30 bg-danger-tint p-3">
              <p className="text-sm font-semibold text-danger">{t.approvals.dbReturned}</p>
              <pre dir="auto" className="mt-1 font-mono text-[13px] break-words whitespace-pre-wrap text-ink">{outcome.message}</pre>
            </div>
          )}
        </article>
      </div>
    </div>
  )
}
