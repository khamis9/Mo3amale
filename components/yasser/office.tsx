"use client"

import { useCallback, useEffect, useMemo, useState, useTransition } from "react"
import { FolderOpen, Moon, Sunrise } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { assignBarryAction, getAskThreadAction, listAskCasesAction } from "@/app/ask/actions"
import type { CaseStatus } from "@/lib/case-status.ts"
import type { CaseListItem } from "@/lib/queries/types.ts"
import type { Thread } from "@/lib/queries/thread.ts"
import { BarryAvatar } from "@/components/mo3amala/barry-avatar"
import { useBarryProgress } from "@/components/mo3amala/use-barry-progress"
import { AssignmentDesk } from "./assignment-desk"
import { CaseWeb, type WebStep } from "./case-web"
import { DeliverableSheet, toWorkOrders, WorkOrders, type WorkOrder } from "./work-orders"
import s from "./yasser.module.css"

// Mirrors MAX_REQUEST_CHARS in lib/agent/loop.ts (the server action enforces it).
const MAX_REQUEST_CHARS = 4000
const SHIFT_KEY = "barry-on-shift"

const STATUS_WORDS: Record<CaseStatus, string> = {
  QUEUED: "In the queue",
  REVIEWING: "Under review",
  NEEDS_CLARIFICATION: "Waiting on clarification",
  READY_TO_DRAFT: "Ready to draft",
  AWAITING_APPROVAL: "Waiting for your approval",
  AWAITING_PAYMENT: "Waiting for payment",
  ARCHIVING: "Archiving",
  COMPLETED: "Completed",
  BLOCKED: "Blocked",
}

type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: T }

/** Loads through a server action whenever `load` changes; `reload` refreshes without the loading state. */
function useServerLoad<T>(load: (() => Promise<{ ok: true; value: T } | { ok: false; error: string }>) | null): { state: Load<T>; reload: () => void } {
  const [state, setState] = useState<Load<T>>({ status: "loading" })
  const run = useCallback(async () => {
    if (!load) return
    const r = await load()
    setState(r.ok ? { status: "ready", data: r.value } : { status: "error", message: r.error })
  }, [load])
  useEffect(() => {
    queueMicrotask(() => {
      setState({ status: "loading" })
      void run()
    })
  }, [run])
  return { state, reload: () => void run() }
}

/** Seconds since `running` became true. */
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

/** "Morning." / "Afternoon." / "Evening." by the viewer's clock. Read after mount: the server's clock
 *  and time zone are not the viewer's, and Next rejects a clock read during render. */
function useGreeting(): string {
  const [hello, setHello] = useState("Hello.")
  useEffect(() => {
    const hour = new Date().getHours()
    queueMicrotask(() => setHello(hour < 12 ? "Morning." : hour < 18 ? "Afternoon." : "Evening."))
  }, [])
  return hello
}

/** Whether Barry is on shift in this browser tab. Storage can be blocked: then he just starts asleep. */
function useShift(): [boolean, (on: boolean) => void] {
  const [awake, setAwake] = useState(false)
  useEffect(() => {
    queueMicrotask(() => {
      try {
        setAwake(sessionStorage.getItem(SHIFT_KEY) === "1")
      } catch {
        // Storage blocked: stay asleep until woken.
      }
    })
  }, [])
  const set = useCallback((on: boolean) => {
    setAwake(on)
    try {
      if (on) sessionStorage.setItem(SHIFT_KEY, "1")
      else sessionStorage.removeItem(SHIFT_KEY)
    } catch {
      // Not remembered; the page still works.
    }
  }, [])
  return [awake, set]
}

/** /yasser: Barry's office. Wake him, open a matter, give him assignments, watch him work, take his papers. */
export function Office() {
  const [awake, setAwake] = useShift()
  const cases = useServerLoad<CaseListItem[]>(listAskCasesAction)
  const list = useMemo(() => (cases.state.status === "ready" ? cases.state.data.filter((c) => !c.isFixture) : []), [cases.state])
  const [caseId, setCaseId] = useState("")
  const selectedCase = list.find((c) => c.id === caseId) ?? list[0] ?? null
  const matter = selectedCase ? { ref: selectedCase.ref, client: selectedCase.clientName } : null

  const loadThread = useMemo(() => (selectedCase ? () => getAskThreadAction(selectedCase.id) : null), [selectedCase])
  const thread = useServerLoad<Thread>(loadThread)
  const orders = useMemo(() => (thread.state.status === "ready" ? toWorkOrders(thread.state.data.messages) : []), [thread.state])

  const [request, setRequest] = useState("")
  const [asked, setAsked] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const elapsed = useElapsed(pending)
  const live = useBarryProgress(selectedCase?.id ?? "", pending)

  const [chosenOrder, setChosenOrder] = useState<string | null>(null)
  const [opened, setOpened] = useState<WorkOrder | null>(null)
  const [focus, setFocus] = useState<number | null>(null)
  const shownOrder = orders.find((o) => o.id === chosenOrder) ?? orders[0] ?? null

  const steps: WebStep[] = pending
    ? (live?.steps ?? []).map((st) => ({ tool: st.tool, title: st.title, why: st.why, ok: st.ok }))
    : (shownOrder?.answer?.steps ?? []).map((st) => ({ tool: st.tool, title: st.title, why: st.why, ok: st.ok }))

  const assign = () => {
    if (!selectedCase) return
    const text = request.trim()
    start(async () => {
      setError(null)
      setAsked(text)
      setChosenOrder(null)
      setFocus(null)
      const r = await assignBarryAction(selectedCase.id, text)
      setAsked(null)
      if (r.ok) setRequest("")
      else setError(r.error)
      thread.reload()
    })
  }

  const openMatter = (id: string) => {
    setCaseId(id)
    setChosenOrder(null)
    setFocus(null)
    setError(null)
  }

  return (
    <div className="flex flex-col gap-8">
      <Shift
        awake={awake}
        onWake={() => setAwake(true)}
        onSleep={() => setAwake(false)}
        working={pending}
        cases={list}
        matterRef={matter?.ref ?? null}
        lastStep={live?.steps.at(-1)?.title ?? null}
        stepCount={live?.steps.length ?? 0}
        elapsed={elapsed}
        delivered={orders.filter((o) => o.answer).length}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[230px_minmax(0,1fr)] xl:grid-cols-[230px_minmax(0,1fr)_340px]">
        <Matters state={cases.state} list={list} selected={selectedCase?.id ?? null} onOpen={openMatter} locked={pending} />

        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="web-title" className="rounded-xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="web-title" className="text-[20px] font-semibold tracking-[-0.01em] text-ink">Barry&apos;s web</h2>
              <p className="text-[13px] text-ink-muted">
                {pending ? "Live: the thread grows with each step." : steps.length ? "The path of the selected assignment." : "Each spoke is a phase of the work."}
              </p>
            </div>
            <div className="mt-2 grid items-center gap-4 2xl:grid-cols-[minmax(0,1fr)_220px]">
              <div className="flex justify-center">
                <CaseWeb matter={matter} steps={steps} live={pending} awake={awake} focus={focus} onFocus={setFocus} />
              </div>
              <Path steps={steps} focus={focus} onFocus={setFocus} working={pending} />
            </div>
          </section>

          {error && !pending && (
            <div role="alert" className="rounded-lg border border-danger/30 bg-danger-tint p-4">
              <p className="text-sm font-semibold text-danger">Barry stopped. The error, as reported:</p>
              <pre className="mt-1.5 font-mono text-[13px] break-words whitespace-pre-wrap text-ink">{error}</pre>
            </div>
          )}

          <AssignmentDesk
            value={request}
            onChange={setRequest}
            onAssign={assign}
            working={pending}
            awake={awake}
            matterRef={matter?.ref ?? null}
            maxChars={MAX_REQUEST_CHARS}
          />
        </div>

        <aside aria-labelledby="orders-title" className="flex flex-col gap-3 lg:col-start-2 xl:sticky xl:top-20 xl:col-start-auto">
          <h2 id="orders-title" className="text-[20px] font-semibold tracking-[-0.01em] text-ink">Work orders</h2>
          {thread.state.status === "loading" ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : thread.state.status === "error" ? (
            <p className="text-sm text-danger">Couldn&apos;t load this matter&apos;s assignments: {thread.state.message}</p>
          ) : (
            <WorkOrders
              orders={orders}
              working={asked !== null ? { request: asked, steps: live?.steps.length ?? 0 } : null}
              selected={pending ? null : (shownOrder?.id ?? null)}
              onSelect={(id) => {
                setChosenOrder(id)
                setFocus(null)
              }}
              onOpen={setOpened}
            />
          )}
        </aside>
      </div>

      <DeliverableSheet order={opened} matter={matter} onClose={() => setOpened(null)} />
    </div>
  )
}

interface ShiftProps {
  awake: boolean
  onWake: () => void
  onSleep: () => void
  working: boolean
  cases: CaseListItem[]
  matterRef: string | null
  lastStep: string | null
  stepCount: number
  elapsed: number
  delivered: number
}

/** Barry's shift: asleep, on shift, or at work, said the way a colleague would say it. */
function Shift({ awake, onWake, onSleep, working, cases, matterRef, lastStep, stepCount, elapsed, delivered }: ShiftProps) {
  const waiting = cases.filter((c) => c.status === "NEEDS_CLARIFICATION").length
  const hello = useGreeting()

  let title: string
  let line: string
  if (!awake) {
    title = "Barry is off shift."
    line = "Wake him up and he'll go through the queue with you."
  } else if (working) {
    title = lastStep ? `${lastStep}.` : "Looking at the case."
    line = `Working on ${matterRef ?? "the matter"}: step ${Math.max(stepCount, 1)}, ${elapsed}s in. You can watch the thread grow.`
  } else {
    title = `${hello} ${cases.length} matter${cases.length === 1 ? "" : "s"} on my desk${waiting ? `, ${waiting} waiting on clarification` : ""}.`
    line = delivered
      ? `I've delivered ${delivered} assignment${delivered === 1 ? "" : "s"} on ${matterRef ?? "this matter"}. What's next?`
      : "Open a matter and give me an assignment. I pick my own tools and leave every draft for you to check."
  }

  return (
    <section aria-label="Barry's shift" className="flex flex-wrap items-center gap-x-5 gap-y-3 sm:gap-x-7">
      <div className={cn("rounded-2xl p-2 transition-colors duration-700", awake ? "bg-barry-tint" : "bg-paper-deep")}>
        <BarryAvatar size="xl" state={!awake ? "asleep" : working ? "reading" : "idle"} />
      </div>
      <div key={`${awake}-${working}`} className={cn("min-w-[min(100%,16rem)] flex-1", s.wake)}>
        <h1 role="status" aria-live="polite" dir="auto" className="text-[24px] leading-tight font-semibold tracking-[-0.02em] text-balance text-ink sm:text-[30px]">
          {title}
        </h1>
        <p className="mt-1 max-w-[62ch] text-[15px] text-ink-muted">{line}</p>
      </div>
      {!awake ? (
        <Button size="lg" onClick={onWake}>
          <Sunrise aria-hidden />
          Wake Barry
        </Button>
      ) : (
        <Button size="lg" variant="ghost" onClick={onSleep} disabled={working}>
          <Moon aria-hidden />
          End his shift
        </Button>
      )}
    </section>
  )
}

/** The matters on Barry's desk, as case files. */
function Matters({ state, list, selected, onOpen, locked }: { state: Load<CaseListItem[]>; list: CaseListItem[]; selected: string | null; onOpen: (id: string) => void; locked: boolean }) {
  return (
    <nav aria-labelledby="matters-title" className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-20">
      <h2 id="matters-title" className="text-[20px] font-semibold tracking-[-0.01em] text-ink">Matters</h2>
      {state.status === "loading" ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : state.status === "error" ? (
        <p className="text-sm text-danger">Couldn&apos;t load the matters: {state.message}</p>
      ) : list.length === 0 ? (
        <p className="text-sm text-ink-muted">No matters on the desk yet. Add a case from the Cases page.</p>
      ) : (
        <ul className="flex gap-2 overflow-x-auto pb-1 lg:max-h-[calc(100dvh-10rem)] lg:flex-col lg:overflow-x-visible lg:overflow-y-auto lg:pt-1 lg:pe-1 lg:pb-0">
          {list.map((c) => {
            const isOpen = c.id === selected
            return (
              <li key={c.id} className="shrink-0 lg:shrink">
                <button
                  type="button"
                  onClick={() => onOpen(c.id)}
                  disabled={locked && !isOpen}
                  aria-current={isOpen ? "true" : undefined}
                  className={cn(
                    "relative flex w-56 flex-col gap-0.5 rounded-lg border px-3.5 py-3 text-start transition-colors lg:w-full disabled:opacity-50",
                    isOpen ? "border-ink bg-surface" : "border-line bg-surface/60 hover:border-line-strong"
                  )}
                >
                  {/* The open file's tab. */}
                  {isOpen && <span aria-hidden className="absolute -top-px start-3 h-1 w-10 rounded-b bg-ink" />}
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-ink tabular-nums">
                    {isOpen && <FolderOpen aria-hidden className="size-3.5" />}
                    {c.ref}
                  </span>
                  <span dir="auto" className="truncate text-[13px] text-ink">{c.clientName}</span>
                  <span className="text-xs text-ink-muted">{STATUS_WORDS[c.status] ?? c.status}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </nav>
  )
}

/** The same path as the web, as text: keyboard and screen readers get the whole story; hovering links the two. */
function Path({ steps, focus, onFocus, working }: { steps: WebStep[]; focus: number | null; onFocus: (i: number | null) => void; working: boolean }) {
  const shown = focus ?? (steps.length ? steps.length - 1 : null)
  if (steps.length === 0) {
    return <p className="text-[13px] text-ink-muted">{working ? "Barry is reading the case…" : "No steps to show yet. Give Barry an assignment and his path appears here."}</p>
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="text-[13px] font-semibold text-ink">His path, step by step</h3>
      <ol className="flex max-h-[420px] flex-col gap-0.5 overflow-y-auto" onMouseLeave={() => onFocus(null)}>
        {steps.map((st, i) => (
          <li key={i}>
            <button
              type="button"
              onMouseEnter={() => onFocus(i)}
              onFocus={() => onFocus(i)}
              onBlur={() => onFocus(null)}
              className={cn("flex w-full gap-2 rounded-md px-2 py-1.5 text-start text-[13px]", i === shown ? "bg-barry-tint text-ink" : "text-ink-muted hover:text-ink")}
            >
              <span className={cn("w-5 shrink-0 text-end font-semibold tabular-nums", i === shown ? "text-barry" : undefined)}>{i + 1}</span>
              <span className="min-w-0">
                <span className={cn(!st.ok && "line-through decoration-ink-muted/60")}>{st.title}</span>
                {!st.ok && <span className="block text-xs">Didn&apos;t work, Barry adjusted</span>}
                {i === shown && st.why && <span dir="auto" className="mt-0.5 block text-xs text-ink-muted">{st.why}</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}
