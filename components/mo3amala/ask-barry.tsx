"use client"

import { useCallback, useEffect, useRef, useState, useTransition } from "react"
import { useSearchParams } from "next/navigation"
import { CircleHelp, Gavel, LoaderCircle, Notebook, Pin, Send } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { askBarryAction, getAskThreadAction, listAskCasesAction } from "@/app/ask/actions"
import type { CaseListItem } from "@/lib/queries/types.ts"
import type { RememberedItem, Thread } from "@/lib/queries/thread.ts"
import { AppShell } from "./app-shell"
import { BarryAvatar } from "./barry-avatar"
import { BarryStatusLine } from "./barry-status-line"
import { BarryThread } from "./barry-thread"
import { CaseDocuments } from "./case-documents"
import { EmptyState } from "./empty-state"
import { useT } from "./i18n"
import { PageHeader } from "./page-header"
import { useBarryProgress } from "./use-barry-progress"

const MEMORY_ICON: Record<RememberedItem["kind"], LucideIcon> = { fact: Pin, decision: Gavel, question: CircleHelp, note: Notebook }

type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: T }

/** Loads through a server action; `retry` reloads without flashing the loading state. */
function useServerLoad<T>(load: () => Promise<{ ok: true; value: T } | { ok: false; error: string }>): { state: Load<T>; retry: () => void } {
  const [state, setState] = useState<Load<T>>({ status: "loading" })
  const run = useCallback(async () => {
    const r = await load()
    setState(r.ok ? { status: "ready", data: r.value } : { status: "error", message: r.error })
  }, [load])
  useEffect(() => {
    queueMicrotask(() => void run())
  }, [run])
  return { state, retry: () => void run() }
}

/** Seconds since `running` became true, ticking once a second. */
function useElapsed(running: boolean): number {
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (!running) return
    const start = Date.now()
    queueMicrotask(() => {
      setStartedAt(start)
      setNow(start)
    })
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [running])
  return running && startedAt ? Math.round((now - startedAt) / 1000) : 0
}

function Memory({ items }: { items: RememberedItem[] }) {
  if (items.length === 0) return <p className="text-[13px] text-ink-muted">Nothing yet. Tell Barry facts and decisions and he&apos;ll keep them.</p>
  return (
    <ul className="flex flex-col gap-2">
      {items.map((i) => {
        const Icon = MEMORY_ICON[i.kind]
        return (
          <li key={i.id} className="flex gap-2 text-[13px] text-ink">
            <Icon aria-label={i.kind} className="mt-0.5 size-3.5 shrink-0 text-ink-muted" />
            <span dir="auto">
              {i.eventDate && <span className="font-medium tabular-nums">{i.eventDate} · </span>}
              {i.text}
              {i.quoted && <span className="text-ink-muted"> · quoted</span>}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** One case's conversation with Barry: the thread, the request box and his memory. */
function CaseThread({
  caseId,
  compact = false,
  docked = false,
  onBusyChange,
}: {
  caseId: string
  compact?: boolean
  docked?: boolean
  onBusyChange?: (busy: boolean) => void
}) {
  const thread = useServerLoad<Thread>(useCallback(() => getAskThreadAction(caseId), [caseId]))
  // English outside the workspace (no LangProvider on /ask).
  const { t } = useT()
  const [request, setRequest] = useState("")
  const [asked, setAsked] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  useEffect(() => {
    onBusyChange?.(pending)
  }, [pending, onBusyChange])
  const elapsed = useElapsed(pending)
  const live = useBarryProgress(caseId, pending)

  const ask = () =>
    start(async () => {
      const text = request.trim()
      setError(null)
      setAsked(text)
      const r = await askBarryAction(caseId, text)
      setAsked(null)
      if (r.ok) setRequest("")
      else setError(r.error)
      thread.retry()
    })

  const data = thread.state.status === "ready" ? thread.state.data : null
  const last = data?.messages.at(-1)
  const unanswered = Boolean(last && (last.role === "lawyer" || !last.answer))
  const lastQuestion = data?.messages.findLast((m) => m.role === "lawyer")?.body ?? ""
  const requestRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const messageCount = data?.messages.length ?? 0

  // Docked, the thread scrolls in its own box: keep the newest turn in view.
  useEffect(() => {
    const box = scrollRef.current
    if (docked && box) box.scrollTop = box.scrollHeight
  }, [docked, messageCount, asked])

  const askAgain = () => {
    setRequest(lastQuestion)
    requestRef.current?.focus()
  }
  const line = pending ? t.ask.working(elapsed) : error ? t.ask.failed : data?.messages.length ? t.ask.again : t.ask.first

  return (
    <div className={docked ? "flex min-h-0 flex-1 flex-col" : compact ? "flex flex-col gap-4" : "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]"}>
      <section
        aria-label={t.common.conversation}
        className={`flex min-w-0 flex-col rounded-lg border border-line bg-surface ${docked ? "min-h-0 flex-1 gap-3 p-4" : compact ? "gap-5 p-4" : "gap-5 p-5"}`}
      >
        <div className="flex shrink-0 flex-col gap-3">
          <BarryStatusLine active={pending} className="w-fit max-w-full">{line}</BarryStatusLine>
          {pending && (
            <div role="progressbar" aria-label={t.ask.progress} className="h-1 overflow-hidden rounded-full bg-barry/15">
              <div className="h-full w-2/5 rounded-full bg-barry motion-safe:animate-progress-slide" />
            </div>
          )}
        </div>

        <div ref={scrollRef} className={docked ? "min-h-0 flex-1 overflow-y-auto overscroll-contain" : undefined}>
          {thread.state.status === "loading" ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="ms-auto h-10 w-2/3" />
              <Skeleton className="h-16 w-11/12" />
            </div>
          ) : thread.state.status === "error" ? (
            <p className="text-sm text-danger">
              {t.ask.loadError} {thread.state.message}
            </p>
          ) : data && (data.messages.length > 0 || asked !== null) ? (
            <div className="flex flex-col gap-3">
              <BarryThread messages={data.messages} pendingRequest={asked} live={live} />
              {!pending && asked === null && unanswered && (
                <p className="text-[13px] text-ink-muted">
                  {t.ask.unanswered}{" "}
                  <button type="button" onClick={askAgain} className="rounded-sm font-semibold text-ink underline underline-offset-2 hover:text-ink/80">
                    {t.ask.askAgain}
                  </button>
                  .
                </p>
              )}
            </div>
          ) : docked ? (
            // Docked, space is short: one line instead of the big welcome.
            <p className="text-[13px] text-ink-muted">{t.ask.dockedEmpty}</p>
          ) : (
            <EmptyState
              tone="barry"
              icon={<BarryAvatar size="xl" decorative />}
              title="What are you working on?"
              description="Ask what's missing, to analyse the case, or to draft the paper. I pick my own tools, cite what I rely on, remember what you tell me, and leave every draft for you to verify."
              className="border-0 py-10"
            />
          )}
        </div>

        {error && !pending && (
          <div role="alert" className="shrink-0 rounded-lg border border-danger/30 bg-danger-tint p-4">
            <p className="text-sm font-semibold text-danger">{t.ask.stopped}</p>
            <pre dir="auto" className="mt-1.5 font-mono text-[13px] break-words whitespace-pre-wrap text-ink">{error}</pre>
          </div>
        )}

        <div className={`flex shrink-0 flex-col gap-2 border-t border-line ${docked ? "pt-3" : "pt-4"}`}>
          <label htmlFor={compact ? `ask-request-${caseId}` : "ask-request"} className="sr-only">{t.ask.requestLabel}</label>
          <textarea
            ref={requestRef}
            id={compact ? `ask-request-${caseId}` : "ask-request"}
            dir="auto"
            rows={compact ? 2 : 3}
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && request.trim() && !pending) ask()
            }}
            disabled={pending}
            placeholder={t.ask.placeholder}
            className={`rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted ${docked ? "resize-none" : "resize-y"}`}
          />
          <div className="flex flex-wrap items-center gap-1.5">
            {(compact ? t.ask.suggestions.slice(0, 3) : t.ask.suggestions).map((s) => (
              <button
                key={s}
                type="button"
                disabled={pending}
                onClick={() => setRequest(s)}
                className="rounded-full border border-line px-2.5 py-1 text-xs text-ink-muted transition-colors duration-150 ease-out hover:border-ink/45 hover:bg-paper hover:text-ink disabled:opacity-50"
              >
                {s}
              </button>
            ))}
            {/* Docked in the workspace the send button is secondary: the screen keeps one crimson button. */}
            <Button className="ms-auto" variant={docked ? "secondary" : "default"} onClick={ask} disabled={pending || !request.trim()}>
              {pending ? <LoaderCircle aria-hidden className="motion-safe:animate-spin" /> : <Send aria-hidden className="rtl:-scale-x-100" />}
              {pending ? t.ask.sending : t.ask.send}
            </Button>
          </div>
        </div>
      </section>

      {!docked && <aside aria-label="The case" className={compact ? "flex flex-col gap-3 rounded-lg border border-line bg-surface p-4" : "flex flex-col gap-3 rounded-lg border border-line bg-surface p-5 lg:sticky lg:top-20"}>
        {!compact && (
          <>
            <CaseDocuments caseId={caseId} />
            <div className="border-t border-line" />
          </>
        )}
        <h2 className="text-sm font-semibold text-ink">What Barry remembers</h2>
        <p className="text-[13px] text-ink-muted">Facts, decisions and open questions he kept from your conversations. Context, not verified evidence.</p>
        {data ? <Memory items={data.memory} /> : <Skeleton className="h-16 w-full" />}
      </aside>}
    </div>
  )
}

/**
 * Barry's conversation scoped to one case. No case picker.
 * `docked`: the workspace's bottom composer (no memory aside, secondary send button).
 * `onBusyChange`: told when Barry starts and stops answering (the workspace's collapsed bar shows it).
 */
export function CaseAsk({ caseId, docked = false, onBusyChange }: { caseId: string; docked?: boolean; onBusyChange?: (busy: boolean) => void }) {
  return <CaseThread caseId={caseId} compact docked={docked} onBusyChange={onBusyChange} />
}

/** The /ask page: breadcrumbs follow the chosen case; ?case=<id> preselects it. */
export function AskBarryPage() {
  const preselected = useSearchParams().get("case") ?? ""
  const cases = useServerLoad<CaseListItem[]>(listAskCasesAction)
  const [picked, setPicked] = useState("")
  const list = cases.state.status === "ready" ? cases.state.data.filter((c) => !c.isFixture) : []
  const wanted = picked || preselected
  const selected = list.find((c) => c.id === wanted)?.id ?? list[0]?.id ?? ""
  const current = list.find((c) => c.id === selected)
  const crumbs = current
    ? [{ label: "Workspace", href: "/workspace" }, { label: current.ref, href: `/workspace?case=${encodeURIComponent(current.id)}` }, { label: "Ask Barry" }]
    : [{ label: "Workspace", href: "/workspace" }, { label: "Ask Barry" }]

  return (
    <AppShell breadcrumbs={crumbs} width="wide">
      <PageHeader
        title="Ask Barry"
        description="Your paralegal. Ask what's missing, to analyse a case, or to draft the paper: he picks his own tools, cites what he relies on, and leaves every draft for you to verify."
      />
      <div className="mt-8 flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="ask-case" className="text-sm font-semibold text-ink">Case</label>
          {cases.state.status === "loading" ? (
            <Skeleton className="h-10 w-72" />
          ) : cases.state.status === "error" ? (
            <p className="text-sm text-danger">{cases.state.message}</p>
          ) : list.length === 0 ? (
            <p className="text-sm text-ink-muted">No cases in your queue yet.</p>
          ) : (
            <select
              id="ask-case"
              value={selected}
              onChange={(e) => setPicked(e.target.value)}
              className="h-10 min-w-72 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink"
            >
              {list.map((c) => (
                <option key={c.id} value={c.id}>{c.ref} · {c.clientName}</option>
              ))}
            </select>
          )}
        </div>
        {/* Keyed by case: switching cases starts a fresh conversation view. */}
        {selected && <CaseThread key={selected} caseId={selected} />}
      </div>
    </AppShell>
  )
}
