"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { getBrowserSupabase } from "@/app/_lib/supabase-browser"
import { getPaymentRequirement } from "@/lib/queries/approvals.ts"
import {
  actionLabel,
  describeApproval,
  rawPayload,
  type ApprovalListItem,
  type ViewContext,
  type ViewField,
} from "@/lib/queries/approval-view.ts"
import { cn } from "cn"
import { AppShell } from "./app-shell"
import { ApprovalActions, displayStateOf, type Outcome } from "./approval-actions"
import { ApprovalStateBadge } from "./approval-state-badge"
import { BarryAvatar } from "./barry-avatar"
import { formatUpdated } from "./case-list"
import { EmptyState } from "./empty-state"
import { PageHeader } from "./page-header"
import { useApproval } from "./use-approvals"

const CRUMBS = [{ label: "Approvals", href: "/approvals" }]

/** One approval: exactly what will happen, the raw payload, and the decision controls. */
export function ApprovalDetail({ id }: { id: string }) {
  const { state, retry, refresh } = useApproval(id)

  if (state.status === "loading") return <ApprovalDetailFallback />

  if (state.status === "signed-out") {
    return (
      <AppShell breadcrumbs={CRUMBS}>
        <EmptyState
          tone="barry"
          icon={<BarryAvatar size="xl" />}
          title="Sign in to open this approval"
          description="Only a signed-in paralegal can approve or reject."
          action={
            <Button asChild>
              <Link href="/login">Sign in</Link>
            </Button>
          }
        />
      </AppShell>
    )
  }

  if (state.status === "error") {
    return (
      <AppShell breadcrumbs={CRUMBS}>
        <EmptyState
          icon={<TriangleAlert aria-hidden className="size-10" />}
          title="This approval could not be loaded"
          description={state.message}
          action={<Button onClick={retry}>Try again</Button>}
        />
      </AppShell>
    )
  }

  if (!state.data) {
    return (
      <AppShell breadcrumbs={CRUMBS}>
        <EmptyState
          tone="barry"
          icon={<BarryAvatar size="xl" />}
          title="Approval not found"
          description="It may not exist, or this account is not a paralegal."
          action={
            <Button asChild variant="outline">
              <Link href="/approvals">Back to approvals</Link>
            </Button>
          }
        />
      </AppShell>
    )
  }

  return <ApprovalScreen item={state.data} onChanged={refresh} />
}

function usePaymentContext(item: ApprovalListItem): ViewContext["payment"] {
  const [payment, setPayment] = useState<ViewContext["payment"]>(null)
  const paymentId =
    item.action === "record_payment" && item.payload && typeof item.payload === "object" && "payment_id" in item.payload
      ? String((item.payload as { payment_id: unknown }).payment_id)
      : null

  useEffect(() => {
    const supabase = getBrowserSupabase()
    if (!paymentId || !supabase) return
    let cancelled = false
    void getPaymentRequirement(supabase, paymentId).then((res) => {
      if (!cancelled && res.ok) setPayment(res.value)
    })
    return () => {
      cancelled = true
    }
  }, [paymentId])
  return payment
}

function ApprovalScreen({ item, onChanged }: { item: ApprovalListItem; onChanged: () => void }) {
  const [outcome, setOutcome] = useState<Outcome>({ kind: "idle" })
  const payment = usePaymentContext(item)
  const view = describeApproval(item.action, item.payload, { caseRef: item.caseRef, payment })
  const shownState = displayStateOf(item, outcome)

  const description = (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <ApprovalStateBadge state={shownState} />
      <Link href={`/workspace?case=${encodeURIComponent(item.case_id)}`} dir="auto" className="underline decoration-ink/30 hover:decoration-ink">
        {[item.caseRef ?? "Case", item.clientName].filter(Boolean).join(" · ")}
      </Link>
      <span className="text-sm">Requested {formatUpdated(item.requested_at)}</span>
    </span>
  )

  return (
    <AppShell breadcrumbs={[...CRUMBS, { label: actionLabel(item.action) }]}>
      <PageHeader title={actionLabel(item.action)} description={description} />

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="effect-title" className="rounded-lg border border-line bg-surface p-5">
            <h2 id="effect-title" className="text-base font-semibold text-ink">
              What will happen
            </h2>
            {view.kind === "known" ? (
              <>
                <p dir="auto" className="mt-1 text-[15px] text-ink">
                  {view.headline}
                </p>
                {view.fields.length > 0 && (
                  <dl className="mt-4 divide-y divide-line rounded-lg border border-line">
                    {view.fields.map((f) => (
                      <FieldRow key={f.label} field={f} />
                    ))}
                  </dl>
                )}
                <ul className="mt-4 list-disc space-y-1.5 ps-5 text-sm text-ink-muted">
                  {view.effects.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <p className="mt-1 text-sm text-ink-muted">{view.reason} This is the payload exactly as stored:</p>
                <PayloadBlock payload={item.payload} />
              </>
            )}
          </section>

          {view.kind === "known" && (
            <details className="group rounded-lg border border-line bg-surface">
              <summary className="cursor-pointer rounded-lg px-5 py-3 text-sm font-semibold text-ink select-none">Raw payload</summary>
              <div className="px-5 pb-5">
                <PayloadBlock payload={item.payload} />
              </div>
            </details>
          )}

          <section aria-labelledby="summary-title">
            <h2 id="summary-title" className="text-sm font-semibold text-ink">
              Summary from the request
            </h2>
            <p dir="auto" className="mt-1 text-[15px] text-ink">
              {item.summary}
            </p>
            <p className="mt-1 text-[13px] text-ink-muted">Written by {item.requested_by}. What runs is the payload above, not this text.</p>
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-6">
          <ApprovalActions row={item} outcome={outcome} setOutcome={setOutcome} onChanged={onChanged} />
          <RecordFacts item={item} />
        </aside>
      </div>
    </AppShell>
  )
}

function FieldRow({ field }: { field: ViewField }) {
  return (
    <div className="grid gap-1 px-4 py-3 sm:grid-cols-[160px_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-ink-muted">{field.label}</dt>
      <dd
        dir={field.mono ? "ltr" : "auto"}
        className={cn("min-w-0 text-[15px] break-words whitespace-pre-wrap text-ink", field.mono && "font-mono text-[13px]")}
      >
        {field.value}
      </dd>
    </div>
  )
}

function PayloadBlock({ payload }: { payload: unknown }) {
  return (
    <pre dir="ltr" className="mt-3 max-h-96 overflow-auto rounded-lg bg-paper-deep p-4 font-mono text-[13px] whitespace-pre-wrap text-ink">
      {rawPayload(payload)}
    </pre>
  )
}

/** The row's own record of who asked and who decided, as stored. */
function RecordFacts({ item }: { item: ApprovalListItem }) {
  const facts: [string, string | null][] = [
    ["Requested by", item.requested_by],
    ["Requested", formatUpdated(item.requested_at)],
    ["Decided", item.decided_at ? formatUpdated(item.decided_at) : null],
    ["Decided by", item.decided_by],
    ["Decision note", item.decision_note],
    ["Executed", item.consumed_at ? formatUpdated(item.consumed_at) : null],
  ]
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      {facts
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-muted">{k}</dt>
            <dd dir="auto" className="min-w-0 break-words text-ink">
              {v}
            </dd>
          </div>
        ))}
    </dl>
  )
}

/** Shown while the route resolves the approval id or the row loads. */
export function ApprovalDetailFallback() {
  return (
    <AppShell breadcrumbs={CRUMBS}>
      <div role="status" aria-label="Loading approval">
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="mt-3 h-5 w-96 max-w-full" />
        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    </AppShell>
  )
}
