"use client"

import { useState } from "react"
import Link from "next/link"
import { MessageCircle, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { AppShell } from "./app-shell"
import { ApprovalsWaitingLink } from "./approvals-waiting-link"
import { BarryAvatar } from "./barry-avatar"
import { BarryRunPanel, RunBarryButton } from "./barry-run-panel"
import { BarryStatusLine } from "./barry-status-line"
import { BriefPane } from "./brief-pane"
import { ChatPane } from "./chat-pane"
import { ChecksPane } from "./checks-pane"
import { DocumentPreviewSheet } from "./document-preview-sheet"
import { DocumentsList } from "./documents-list"
import { EmptyState } from "./empty-state"
import { PageHeader } from "./page-header"
import { StatusPill } from "./status-pill"
import { useBarryRun } from "./use-barry-run"
import { useCaseDetail } from "./use-case-data"
import { humanize, readinessOf } from "@/lib/queries/derive.ts"
import type { AgentEventRow, CaseDetail, DocumentRow } from "@/lib/queries/types.ts"

/** Case workspace: header, Barry's live status, documents + checks, brief, chat. */
export function CasePage({ id }: { id: string }) {
  const { state, retry } = useCaseDetail(id)
  const crumbs = [{ label: "Cases", href: "/cases" }]

  if (state.status === "loading") {
    return (
      <AppShell width="wide" breadcrumbs={crumbs}>
        <CaseSkeleton />
      </AppShell>
    )
  }

  if (state.status === "signed-out") {
    return (
      <AppShell width="wide" breadcrumbs={crumbs}>
        <EmptyState
          tone="barry"
          icon={<BarryAvatar size="xl" />}
          title="Sign in to open this case"
          description="Cases are only visible to signed-in paralegals."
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
      <AppShell width="wide" breadcrumbs={crumbs}>
        <EmptyState
          icon={<TriangleAlert aria-hidden className="size-10" />}
          title="This case could not be loaded"
          description={state.message}
          action={<Button onClick={retry}>Try again</Button>}
        />
      </AppShell>
    )
  }

  if (!state.data) {
    return (
      <AppShell width="wide" breadcrumbs={crumbs}>
        <EmptyState
          tone="barry"
          icon={<BarryAvatar size="xl" />}
          title="Case not found"
          description="It may have been removed, or you may not have access to it."
          action={
            <Button asChild variant="outline">
              <Link href="/cases">Back to cases</Link>
            </Button>
          }
        />
      </AppShell>
    )
  }

  return <CaseWorkspace detail={state.data} />
}

function statusText(event: AgentEventRow | null): string {
  if (!event) return "Waiting for the next run."
  const state = /^[a-z0-9_ -]+$/.test(event.state) ? humanize(event.state) : event.state
  return event.tool ? `${state} · ${humanize(event.tool)}` : state
}

function CaseWorkspace({ detail }: { detail: CaseDetail }) {
  const [openDoc, setOpenDoc] = useState<DocumentRow | null>(null)
  const run = useBarryRun(detail.id)
  const readiness = readinessOf(detail.decision, detail.status)
  const description = (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <StatusPill status={readiness} />
      <span dir="auto">{[detail.ref, detail.subjectLine].filter(Boolean).join(" · ")}</span>
      {detail.playbook && (
        <span dir="auto" className="text-sm">
          {detail.playbook.name}
          {detail.playbook.version !== null && ` · v${detail.playbook.version}`}
        </span>
      )}
      {detail.isFixture && <span className="text-[13px] text-ink-muted">FAKE demo data</span>}
    </span>
  )

  return (
    <AppShell width="wide" breadcrumbs={[{ label: "Cases", href: "/cases" }, { label: detail.ref }]}>
      <PageHeader
        title={detail.clientName || detail.ref}
        description={description}
        actions={
          <>
            {/* Below 1280 the chat pane moves into a sheet. */}
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" className="xl:hidden">
                  <MessageCircle aria-hidden />
                  Ask Barry
                </Button>
              </SheetTrigger>
              <SheetContent>
                <SheetHeader>
                  <SheetTitle>Ask Barry</SheetTitle>
                  <SheetDescription>About this case.</SheetDescription>
                </SheetHeader>
                <SheetBody>
                  <ChatPane caseId={detail.id} isFixture={detail.isFixture} />
                </SheetBody>
              </SheetContent>
            </Sheet>
            {!detail.isFixture && <ApprovalsWaitingLink caseId={detail.id} />}
            {!detail.isFixture && <RunBarryButton run={run} />}
          </>
        }
      />

      <div className="mt-5">
        {detail.isFixture ? (
          <BarryStatusLine active={false}>{statusText(detail.latestEvent)}</BarryStatusLine>
        ) : (
          <BarryRunPanel run={run} caseId={detail.id} idleText={statusText(detail.latestEvent)} />
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-8">
          <DocumentsList documents={detail.documents} checks={detail.checks} onOpen={setOpenDoc} />
          <ChecksPane checks={detail.checks} exceptions={detail.exceptions} />
        </div>
        <div className="min-w-0">
          <BriefPane caseId={detail.id} documents={detail.documents} caseStatus={detail.status} />
        </div>
        <div className="hidden min-w-0 xl:block">
          <ChatPane caseId={detail.id} isFixture={detail.isFixture} />
        </div>
      </div>

      <DocumentPreviewSheet doc={openDoc} onClose={() => setOpenDoc(null)} />
    </AppShell>
  )
}

/** Shown while the route resolves the case id. */
export function CasePageFallback() {
  return (
    <AppShell width="wide" breadcrumbs={[{ label: "Cases", href: "/cases" }]}>
      <CaseSkeleton />
    </AppShell>
  )
}

function CaseSkeleton() {
  return (
    <div role="status" aria-label="Loading case">
      <Skeleton className="h-9 w-80 max-w-full" />
      <Skeleton className="mt-3 h-5 w-96 max-w-full" />
      <Skeleton className="mt-6 h-9 w-72 rounded-lg" />
      <div className="mt-6 grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)_360px]">
        <div className="space-y-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
        <Skeleton className="hidden h-64 w-full xl:block" />
      </div>
    </div>
  )
}
