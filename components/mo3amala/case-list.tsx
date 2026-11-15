"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { FileText, TriangleAlert } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { BarryAvatar } from "./barry-avatar"
import { EmptyState } from "./empty-state"
import { StatusPill } from "./status-pill"
import { useCaseList } from "./use-case-data"
import { matchesFilter, readinessOf, type CaseFilter } from "@/lib/queries/derive.ts"
import type { CaseListItem } from "@/lib/queries/types.ts"

const FILTERS: { value: CaseFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "blocked", label: "Blocked" },
  { value: "ready", label: "Ready" },
  { value: "progress", label: "In progress" },
]

export function formatUpdated(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
}

/** Cases list: newest first, filterable, statuses update live. */
export function CaseList() {
  const { state, retry } = useCaseList()
  const [filter, setFilter] = useState<CaseFilter>("all")

  const items = useMemo(() => (state.status === "ready" ? state.data : []), [state])
  const visible = useMemo(() => items.filter((c) => matchesFilter(c, filter)), [items, filter])

  if (state.status === "loading") return <ListSkeleton />

  if (state.status === "signed-out") {
    return (
      <EmptyState
        className="mt-8"
        tone="barry"
        icon={<BarryAvatar size="xl" />}
        title="Sign in to see your cases"
        description="Your queue is only visible to signed-in paralegals."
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
        title="Cases could not be loaded"
        description={state.message}
        action={<Button onClick={retry}>Try again</Button>}
      />
    )
  }

  if (items.length === 0) {
    return (
      <EmptyState
        className="mt-8"
        tone="barry"
        icon={<BarryAvatar size="xl" />}
        title="No cases yet"
        description="When a client file is added to the morning queue, it appears here with Barry's findings."
      />
    )
  }

  return (
    <div className="mt-6">
      <Tabs value={filter} onValueChange={(v) => setFilter(v as CaseFilter)}>
        <TabsList variant="line" aria-label="Filter cases">
          {FILTERS.map((f) => (
            <TabsTrigger key={f.value} value={f.value}>
              {f.label}
              <span className="text-[13px] text-ink-muted">{items.filter((c) => matchesFilter(c, f.value)).length}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {visible.length === 0 ? (
        <p className="mt-8 text-[15px] text-ink-muted">No cases match this filter.</p>
      ) : (
        <ul className="mt-5 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {visible.map((c) => (
            <li key={c.id}>
              <CaseRow item={c} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function CaseRow({ item }: { item: CaseListItem }) {
  return (
    <Link
      href={`/workspace?case=${encodeURIComponent(item.id)}`}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 px-5 py-4 transition-colors hover:bg-paper md:grid-cols-[minmax(0,1fr)_minmax(0,200px)_auto]"
    >
      <div className="min-w-0">
        <p dir="auto" className="truncate text-[15px] font-semibold text-ink">
          {item.clientName || item.ref}
        </p>
        <p dir="auto" className="truncate text-sm text-ink-muted">
          {[item.clientName ? item.ref : null, item.subjectLine].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-muted">
          <span className="inline-flex items-center gap-1">
            <FileText aria-hidden className="size-3.5" />
            {item.documentCount} {item.documentCount === 1 ? "document" : "documents"}
          </span>
          <span>
            {item.openIssues} open {item.openIssues === 1 ? "issue" : "issues"}
          </span>
          <span>Updated {formatUpdated(item.updatedAt)}</span>
          {item.isFixture && <Badge variant="outline">FAKE demo data</Badge>}
        </p>
      </div>
      <p dir="auto" className="hidden truncate text-sm text-ink-muted md:block">
        {item.playbook ? [item.playbook.name, item.playbook.version !== null ? `v${item.playbook.version}` : null].filter(Boolean).join(" · ") : "No playbook"}
      </p>
      <StatusPill status={readinessOf(item.decision, item.status)} />
    </Link>
  )
}

function ListSkeleton() {
  return (
    <div role="status" aria-label="Loading cases" className="mt-6">
      <Skeleton className="h-10 w-72" />
      <div className="mt-5 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center justify-between gap-6 px-5 py-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-3.5 w-80 max-w-full" />
            </div>
            <Skeleton className="h-[26px] w-24 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  )
}
