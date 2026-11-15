"use client"

// The Desk (left, 260px): the department at a glance, New case, search and the case list,
// grouped by what each case needs (you, Barry, nothing). Each row says why, not just that it
// needs you. Below 1024px it collapses into CaseDropdown. Selecting a case only changes ?case.

import { Fragment, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Search } from "lucide-react"
import { cn } from "cn"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { caseStateOf, type CaseState } from "@/lib/queries/case-state.ts"
import type { CaseListItem } from "@/lib/queries/types.ts"
import { useT, type Dict } from "../i18n"
import { NewCaseSheet } from "../new-case-sheet"
import { useApprovals } from "../use-approvals"
import { useCountUp, useSlidingIndicator } from "./motion"
import { STATE_UI } from "./shared"

export function caseHref(id: string): string {
  return `/workspace?case=${encodeURIComponent(id)}`
}

// Display order of the groups; empty groups are not shown.
const GROUPS = ["needs", "working", "notRun", "ready", "noPlaybook"] as const
type Group = (typeof GROUPS)[number]

interface Row {
  item: CaseListItem
  state: CaseState
  group: Group
  reason: string
}

/** Case ids with an approval waiting for the paralegal. */
function usePendingApprovals(): Set<string> {
  const { state } = useApprovals()
  return useMemo(() => {
    const ids = new Set<string>()
    if (state.status === "ready") for (const a of state.data) if (a.status === "pending") ids.add(a.case_id)
    return ids
  }, [state])
}

/** Where a case sits on the desk and the one reason shown under its name. */
function rowOf(item: CaseListItem, state: CaseState, approval: boolean, t: Dict): Row {
  const r = t.desk.reason
  if (state === "RUNNING") return { item, state, group: "working", reason: r.working }
  if (state === "BLOCKED" || item.openIssues > 0 || approval) {
    const reason = item.openIssues > 0 ? r.issues(item.openIssues) : approval ? r.approval : r.blocked
    return { item, state, group: "needs", reason }
  }
  if (state === "NOT_RUN") return { item, state, group: "notRun", reason: r.notRun }
  if (state === "NO_PLAYBOOK") return { item, state, group: "noPlaybook", reason: r.noPlaybook }
  return { item, state, group: "ready", reason: r.ready }
}

function matches(c: CaseListItem, q: string): boolean {
  if (!q) return true
  return [c.clientName, c.ref, c.subjectLine, c.playbook?.name ?? ""].some((v) => v.toLowerCase().includes(q))
}

/**
 * The full desk: summary, New case, search, grouped list. `selectedState` is the open case's
 * live state (from its run and brief), so its row always agrees with the pill in the centre.
 */
export function Desk({ cases, selectedId, selectedState }: { cases: CaseListItem[]; selectedId: string | null; selectedState?: CaseState }) {
  const { t } = useT()
  const [query, setQuery] = useState("")
  const approvals = usePendingApprovals()
  const q = query.trim().toLowerCase()

  const rows = cases.map((c) =>
    rowOf(c, c.id === selectedId && selectedState ? selectedState : caseStateOf(c.decision, c.status, c.run), approvals.has(c.id), t)
  )
  const need = rows.filter((r) => r.group === "needs").length
  const shownNeed = useCountUp(need)
  const visible = rows.filter((r) => matches(r.item, q))
  const grouped = GROUPS.map((g) => ({ group: g, rows: visible.filter((r) => r.group === g) })).filter((g) => g.rows.length > 0)

  const { container: containerRef, indicator: indicatorRef } = useSlidingIndicator<HTMLDivElement, HTMLSpanElement>('[aria-current="page"]', "y", [
    selectedId,
    visible.map((r) => `${r.item.id}:${r.group}`).join(),
  ])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-3 p-4 pb-3">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">{t.desk.title}</h2>
          <p className="text-[13px] text-ink-muted tabular-nums">
            {t.desk.cases(cases.length)} ·{" "}
            {need > 0 ? (
              <span className="font-semibold text-ink">
                <span aria-hidden>{shownNeed}</span>
                <span className="sr-only">{need}</span> {t.desk.needYou}
              </span>
            ) : (
              t.desk.noneNeedYou
            )}
          </p>
        </div>
        <NewCaseSheet triggerVariant="outline" triggerClassName="w-full bg-surface" triggerLabel={t.desk.newCase} />
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
          <Input
            type="search"
            aria-label={t.desk.search}
            placeholder={t.desk.search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-9 bg-surface ps-8 text-sm"
          />
        </div>
      </div>

      <nav aria-label={t.desk.title} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3">
        {visible.length === 0 ? (
          <p className="px-2 py-4 text-sm text-ink-muted">{cases.length === 0 ? t.desk.empty : t.desk.noMatch}</p>
        ) : (
          <div ref={containerRef} className="relative">
            {/* The active case's highlight slides between rows (and groups) instead of jumping. */}
            <span
              ref={indicatorRef}
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 rounded-md bg-surface opacity-0 shadow-[inset_0_0_0_1px_var(--line)] transition-[transform,height] duration-250 ease-out"
            >
              <span className="absolute inset-y-2.5 start-0 w-0.5 rounded-full bg-ink" />
            </span>
            {grouped.map(({ group, rows: list }) => (
              <Fragment key={group}>
                <h3 className="relative flex items-center gap-2 px-2.5 pt-3 pb-1.5 text-[12px] font-semibold text-ink-muted">
                  {t.desk.groups[group]}
                  <span className="font-normal tabular-nums">{list.length}</span>
                </h3>
                <ul className="relative space-y-0.5">
                  {list.map((r) => (
                    <li key={r.item.id}>
                      <DeskRow row={r} selected={r.item.id === selectedId} />
                    </li>
                  ))}
                </ul>
              </Fragment>
            ))}
          </div>
        )}
      </nav>
    </div>
  )
}

function DeskRow({ row, selected }: { row: Row; selected: boolean }) {
  const { t, typeName } = useT()
  const { item, state, group, reason } = row
  // Needing the paralegal outranks the state colour: crimson.
  const dot = group === "needs" ? STATE_UI.BLOCKED.dot : STATE_UI[state].dot
  return (
    <Link
      href={caseHref(item.id)}
      scroll={false}
      aria-current={selected ? "page" : undefined}
      className={cn(
        "flex items-start gap-2.5 rounded-md px-2.5 py-2 transition-colors duration-150 ease-out",
        !selected && "hover:bg-surface/60 focus-visible:bg-surface/60"
      )}
    >
      <span aria-hidden className={cn("mt-[7px] size-2 shrink-0 rounded-full transition-colors duration-200", dot)} />
      <span className="sr-only">{t.state[state]}: </span>
      <span className="min-w-0 flex-1">
        <span dir="auto" className={cn("block truncate text-sm text-ink", selected ? "font-semibold" : "font-medium")}>
          {item.clientName || item.ref}
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px]">
          <span className={cn("shrink-0", group === "needs" ? "font-semibold text-ink" : "text-ink-muted")}>{reason}</span>
          <span aria-hidden className="text-ink-muted">
            ·
          </span>
          <span dir="auto" className="truncate text-ink-muted tabular-nums">
            {item.ref}
          </span>
        </span>
        {item.playbook?.name && (
          <span dir="auto" className="mt-1 inline-block max-w-full truncate rounded-full bg-ink/[0.06] px-2 text-[11px] leading-5 text-ink-muted">
            {typeName(item.playbook.name)}
          </span>
        )}
      </span>
    </Link>
  )
}

/** Below 1024px: the desk becomes a case picker plus New case. */
export function CaseDropdown({ cases, selectedId }: { cases: CaseListItem[]; selectedId: string | null }) {
  const router = useRouter()
  const { t } = useT()
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="ws-case" className="sr-only">
        {t.desk.caseLabel}
      </label>
      <select
        id="ws-case"
        value={selectedId ?? ""}
        onChange={(e) => router.push(caseHref(e.target.value), { scroll: false })}
        disabled={cases.length === 0}
        className="h-10 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink"
      >
        {cases.length === 0 && <option value="">{t.desk.noCasesOption}</option>}
        {cases.map((c) => (
          <option key={c.id} value={c.id}>
            {[c.clientName || c.ref, c.clientName ? c.ref : null, c.openIssues > 0 ? t.desk.reason.issues(c.openIssues) : null].filter(Boolean).join(" · ")}
          </option>
        ))}
      </select>
      <NewCaseSheet triggerVariant="outline" triggerLabel={t.desk.newCase} />
    </div>
  )
}

export function DeskSkeleton() {
  const { t } = useT()
  return (
    <div role="status" aria-label={t.common.loadingDesk} className="space-y-3 p-4">
      <Skeleton className="h-5 w-28" />
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-9 w-full" />
      <div className="space-y-2 pt-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    </div>
  )
}
