"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { ChevronRight, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { BarryAvatar } from "./barry-avatar"
import { EmptyState } from "./empty-state"
import { ApprovalStateBadge } from "./approval-state-badge"
import { formatUpdated } from "./case-list"
import { useApprovals } from "./use-approvals"
import { actionLabel, approvalStateOf, isOpenApproval, type ApprovalListItem } from "@/lib/queries/approval-view.ts"

type Tab = "pending" | "history"

/** Approvals inbox: Pending (needs a decision or a run) and History (rejected or executed), live. */
export function ApprovalsList() {
  // ?case=<id> narrows the list to one case (linked from the case header).
  const caseId = useSearchParams().get("case") ?? undefined
  const { state, retry } = useApprovals(caseId)
  const [tab, setTab] = useState<Tab>("pending")

  const items = useMemo(() => (state.status === "ready" ? state.data : []), [state])
  const open = useMemo(() => items.filter(isOpenApproval), [items])
  const history = useMemo(() => items.filter((a) => !isOpenApproval(a)), [items])
  const visible = tab === "pending" ? open : history

  if (state.status === "loading") return <ListSkeleton />

  if (state.status === "signed-out") {
    return (
      <EmptyState
        className="mt-8"
        tone="barry"
        icon={<BarryAvatar size="xl" />}
        title="Sign in to see approvals"
        description="Only a signed-in paralegal can approve or reject."
        action={
          <Button asChild>
            <Link href="/login">Sign in</Link>
          </Button>
        }
      />
    )
  }

  if (state.status === "error") {
    return (
      <EmptyState
        className="mt-8"
        icon={<TriangleAlert aria-hidden className="size-10" />}
        title="Approvals could not be loaded"
        description={state.message}
        action={<Button onClick={retry}>Try again</Button>}
      />
    )
  }

  const caseRef = caseId ? items[0]?.caseRef : null

  return (
    <div className="mt-6">
      {caseId && (
        <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-ink-muted">
          <span dir="auto">Showing one case{caseRef ? `: ${caseRef}` : ""}.</span>
          <Link href="/approvals" className="font-medium text-ink underline decoration-ink/30 hover:decoration-ink">
            Show all cases
          </Link>
        </p>
      )}
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList variant="line" aria-label="Approvals">
          <TabsTrigger value="pending">
            Pending
            <span className="text-[13px] text-ink-muted">{open.length}</span>
          </TabsTrigger>
          <TabsTrigger value="history">
            History
            <span className="text-[13px] text-ink-muted">{history.length}</span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {visible.length === 0 ? (
        <p className="mt-8 text-[15px] text-ink-muted">
          {tab === "pending" ? "Nothing is waiting for your approval." : "No decided approvals yet."}
        </p>
      ) : (
        <ul className="mt-5 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {visible.map((a) => (
            <li key={a.id}>
              <ApprovalRowLink item={a} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ApprovalRowLink({ item }: { item: ApprovalListItem }) {
  const when = isOpenApproval(item) ? item.requested_at : (item.consumed_at ?? item.decided_at ?? item.requested_at)
  return (
    <Link
      href={`/approvals/${item.id}`}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 px-5 py-4 transition-colors hover:bg-paper"
    >
      <div className="min-w-0">
        <p className="truncate text-[15px] font-semibold text-ink">{actionLabel(item.action)}</p>
        <p dir="auto" className="truncate text-sm text-ink-muted">
          {[item.caseRef ?? "Case not visible", item.clientName].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-1.5 text-[13px] text-ink-muted">
          {isOpenApproval(item) ? "Requested" : "Updated"} {formatUpdated(when)}
        </p>
      </div>
      <span className="flex items-center gap-3">
        <ApprovalStateBadge state={approvalStateOf(item)} />
        <ChevronRight aria-hidden className="size-4 text-ink-muted rtl:rotate-180" />
      </span>
    </Link>
  )
}

function ListSkeleton() {
  return (
    <div role="status" aria-label="Loading approvals" className="mt-6">
      <Skeleton className="h-10 w-56" />
      <div className="mt-5 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center justify-between gap-6 px-5 py-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3.5 w-64 max-w-full" />
            </div>
            <Skeleton className="h-6 w-28 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  )
}
