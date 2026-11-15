"use client"

// /workspace: the one page. Desk (cases) | the selected case | Under the hood.
// The selected case lives in ?case=<id>, so choosing a case never leaves the page.

import { useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { AppShell } from "../app-shell"
import { BarryAvatar } from "../barry-avatar"
import { BarryStatusLine } from "../barry-status-line"
import { EmptyState } from "../empty-state"
import hide from "@/config/demo-hide.json"
import { isHiddenCase } from "@/lib/queries/case-state.ts"
import { LangProvider, LangToggle, useT } from "../i18n"
import { useCaseList } from "../use-case-data"
import { CaseDropdown, Desk, DeskSkeleton } from "./desk"
import { SelectedCase } from "./selected-case"
import { CenterSkeleton, type TopStatus } from "./shared"

const IDLE: TopStatus = { line: "", active: false, progress: null }

/** The workspace, in the paralegal's chosen interface language (English or Arabic). */
export function WorkspacePage() {
  return (
    <LangProvider>
      <Workspace />
    </LangProvider>
  )
}

/** Reads the case list once, keeps ?case in sync, and shows Barry's live status in the top bar. */
function Workspace() {
  const { t } = useT()
  const wanted = useSearchParams().get("case")
  const { state, retry } = useCaseList()
  const [status, setStatus] = useState<TopStatus>(IDLE)

  const cases = state.status === "ready" ? state.data.filter((c) => !isHiddenCase(c, hide)) : []
  const selectedId = cases.find((c) => c.id === wanted)?.id ?? cases[0]?.id ?? null

  const topStatus = (
    <BarryStatusLine active={selectedId !== null && status.active} className="max-w-[min(560px,100%)]">
      {selectedId && status.line ? status.line : t.top.idle}
      {selectedId && status.note && <span className="text-ink-muted"> · {status.note}</span>}
    </BarryStatusLine>
  )

  if (state.status === "signed-out") {
    return (
      <AppShell width="full" actions={<LangToggle />}>
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            tone="barry"
            icon={<BarryAvatar size="xl" />}
            title={t.page.signInTitle}
            description={t.page.signInBody}
            action={
              <Button asChild>
                <Link href="/login">{t.page.signIn}</Link>
              </Button>
            }
          />
        </div>
      </AppShell>
    )
  }

  return (
    <AppShell width="full" status={topStatus} progress={selectedId ? status.progress : null} actions={<LangToggle />}>
      <div className="flex min-h-0 min-w-0 flex-1">
        <aside aria-label={t.desk.title} className="hidden w-[260px] shrink-0 flex-col border-e border-line bg-paper-deep lg:flex">
          {state.status === "loading" ? <DeskSkeleton /> : <Desk cases={cases} selectedId={selectedId} selectedState={selectedId ? status.caseState : undefined} />}
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="border-b border-line px-4 py-3 lg:hidden">
            {state.status === "loading" ? <Skeleton className="h-10 w-full" /> : <CaseDropdown cases={cases} selectedId={selectedId} />}
          </div>

          {state.status === "loading" && <CenterSkeleton />}
          {state.status === "error" && (
            <div className="p-6">
              <EmptyState
                icon={<TriangleAlert aria-hidden className="size-10" />}
                title={t.page.loadError}
                description={state.message}
                action={<Button onClick={retry}>{t.page.tryAgain}</Button>}
              />
            </div>
          )}
          {state.status === "ready" && !selectedId && (
            <div className="p-6">
              <EmptyState
                tone="barry"
                icon={<BarryAvatar size="xl" />}
                title={t.page.emptyTitle}
                description={t.page.emptyBody}
              />
            </div>
          )}
          {selectedId && <SelectedCase key={selectedId} caseId={selectedId} onStatus={setStatus} />}
        </div>
      </div>
    </AppShell>
  )
}

/** Shown while the route resolves ?case. */
export function WorkspaceFallback() {
  return (
    <AppShell width="full">
      <div className="flex min-h-0 flex-1">
        <aside aria-label="Desk" className="hidden w-[260px] shrink-0 border-e border-line bg-paper-deep lg:block">
          <DeskSkeleton />
        </aside>
        <CenterSkeleton />
      </div>
    </AppShell>
  )
}
