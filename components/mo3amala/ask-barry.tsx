"use client"

import { useEffect, useState, useTransition } from "react"
import Link from "next/link"
import { LoaderCircle, Send } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getBrowserSupabase } from "@/app/_lib/supabase-browser"
import { askBarryAction } from "@/app/ask/actions"
import type { AskSummary } from "@/lib/agent/loop"
import type { PaperReview } from "@/lib/drafts/paper.ts"
import { BarryAnswer } from "./barry-answer"
import { BarryAvatar } from "./barry-avatar"
import { BarryStatusLine } from "./barry-status-line"
import { BarrySteps, BarryStepsSkeleton } from "./barry-steps"
import { EmptyState } from "./empty-state"
import { LegalPaper } from "./legal-paper"
import { useCaseList } from "./use-case-data"

type Tab = "answer" | "work" | "draft"

const SUGGESTIONS = [
  "What documents are missing?",
  "Analyse this case",
  "Draft the legal paper",
  "Draft the message to the client",
  "What does the playbook require for this file?",
]

async function accessToken(): Promise<string> {
  const { data } = (await getBrowserSupabase()?.auth.getSession()) ?? { data: { session: null } }
  return data.session?.access_token ?? ""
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

function ClientMessage({ m }: { m: Extract<AskSummary["artifacts"][number], { kind: "client_message" }> }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-ink">Message to the client</h3>
      <p className={cn("text-[13px]", m.filedForApproval ? "text-lawyer" : "text-ink-muted")}>
        {m.filedForApproval ? "Filed for your approval. Nothing is sent until you approve it." : "Not filed for approval: the playbook isn't confirmed, so this draft is indicative only."}
      </p>
      <div className="rounded-lg border border-line bg-paper p-4 text-sm">
        <p className="text-ink-muted">To <span dir="auto" className="font-medium text-ink">{m.to}</span></p>
        <p dir="auto" className="mt-1 font-semibold text-ink">{m.subject}</p>
        <p dir="auto" className="mt-2 whitespace-pre-wrap text-ink">{m.body}</p>
      </div>
    </section>
  )
}

/** /ask: pick a case, tell Barry what you need, read his answer, how he got there, and his drafts. */
export function AskBarry() {
  const cases = useCaseList()
  const [caseId, setCaseId] = useState("")
  const [request, setRequest] = useState("")
  const [summary, setSummary] = useState<AskSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<Tab | null>(null)
  const [review, setReview] = useState<PaperReview>({})
  const [pending, start] = useTransition()
  const elapsed = useElapsed(pending)

  const list = cases.state.status === "ready" ? cases.state.data.filter((c) => !c.isFixture) : []
  const selected = caseId || list[0]?.id || ""
  const tab: Tab = picked ?? "answer"
  const paper = summary?.artifacts.find((a) => a.kind === "paper")
  const message = summary?.artifacts.find((a) => a.kind === "client_message")

  const ask = () =>
    start(async () => {
      setError(null)
      setPicked(null)
      setReview({})
      const r = await askBarryAction(await accessToken(), selected, request)
      if (r.ok) setSummary(r.value)
      else setError(r.error)
    })
  const onReview = (key: string, value: true | string | null) =>
    setReview((prev) => {
      const next = { ...prev }
      if (value === null) delete next[key]
      else next[key] = value
      return next
    })

  if (cases.state.status === "signed-out") {
    return (
      <EmptyState
        className="mt-8"
        tone="barry"
        icon={<BarryAvatar size="xl" decorative />}
        title="Sign in to ask Barry"
        description="Barry works only for the office's paralegals."
        action={<Button asChild><Link href="/login">Sign in</Link></Button>}
      />
    )
  }

  const line = pending
    ? `Working on it… ${elapsed}s. I read, check and draft; this can take a minute.`
    : error
      ? "That didn't work. The reason is below."
      : summary
        ? "Here's my answer. Everything I cite has been checked by code."
        : "Pick a case and tell me what you need."

  return (
    <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <section aria-label="Your request" className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5 lg:sticky lg:top-20">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ask-case" className="text-[13px] font-semibold text-ink">Case</label>
          {cases.state.status === "loading" ? (
            <Skeleton className="h-10 w-full" />
          ) : cases.state.status === "error" ? (
            <p className="text-sm text-danger">{cases.state.message}</p>
          ) : list.length === 0 ? (
            <p className="text-sm text-ink-muted">No cases in your queue yet.</p>
          ) : (
            <select
              id="ask-case"
              value={selected}
              onChange={(e) => setCaseId(e.target.value)}
              disabled={pending}
              className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink"
            >
              {list.map((c) => (
                <option key={c.id} value={c.id}>{c.ref} · {c.clientName}</option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="ask-request" className="text-[13px] font-semibold text-ink">What do you need?</label>
          <textarea
            id="ask-request"
            dir="auto"
            rows={4}
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            disabled={pending}
            placeholder="e.g. What's missing before we can file the حصر إرث?"
            className="resize-y rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted"
          />
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                disabled={pending}
                onClick={() => setRequest(s)}
                className="rounded-full border border-line px-2.5 py-1 text-xs text-ink-muted hover:border-ink/45 hover:text-ink disabled:opacity-50"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-line pt-4">
          <Button onClick={ask} disabled={pending || !selected || !request.trim()}>
            {pending ? <LoaderCircle aria-hidden className="motion-safe:animate-spin" /> : <Send aria-hidden />}
            {pending ? "Barry is working" : "Ask Barry"}
          </Button>
        </div>
      </section>

      <section aria-label="Barry" className="flex min-w-0 flex-col gap-4 rounded-lg border border-line bg-surface p-5">
        <div className="flex flex-col gap-3">
          <BarryStatusLine active={pending} className="w-fit max-w-full">{line}</BarryStatusLine>
          {pending && (
            <div role="progressbar" aria-label="Barry is working" className="h-1 overflow-hidden rounded-full bg-barry/15">
              <div className="h-full w-2/5 rounded-full bg-barry motion-safe:animate-progress-slide" />
            </div>
          )}
        </div>

        {error && !pending && (
          <div role="alert" className="rounded-lg border border-danger/30 bg-danger-tint p-4">
            <p className="text-sm font-semibold text-danger">Barry stopped. The error, as reported:</p>
            <pre className="mt-1.5 font-mono text-[13px] break-words whitespace-pre-wrap text-ink">{error}</pre>
          </div>
        )}

        {pending ? (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-9/12" />
              <Skeleton className="h-4 w-10/12" />
            </div>
            <BarryStepsSkeleton />
          </div>
        ) : summary ? (
          <Tabs value={tab} onValueChange={(v) => setPicked(v as Tab)}>
            <TabsList variant="line">
              <TabsTrigger value="answer">Answer</TabsTrigger>
              <TabsTrigger value="work">How I worked · {summary.steps.length}</TabsTrigger>
              <TabsTrigger value="draft" disabled={!paper && !message}>Drafts</TabsTrigger>
            </TabsList>
            <TabsContent value="answer" className="pt-3">
              <BarryAnswer summary={summary} onOpenDraft={() => setPicked("draft")} />
            </TabsContent>
            <TabsContent value="work" className="pt-3">
              <BarrySteps steps={summary.steps} />
              <p className="mt-5 text-xs text-ink-muted">
                {summary.usage.tokensIn.toLocaleString()} tokens in · {summary.usage.tokensOut.toLocaleString()} out · ${summary.usage.costUsd.toFixed(4)} · recorded on run {summary.runId.slice(0, 8)}
              </p>
            </TabsContent>
            <TabsContent value="draft" className="flex flex-col gap-8 pt-3">
              {message?.kind === "client_message" && <ClientMessage m={message} />}
              {paper?.kind === "paper" && <LegalPaper paper={paper.paper} review={review} onReview={onReview} />}
            </TabsContent>
          </Tabs>
        ) : (
          !error && (
            <EmptyState
              tone="barry"
              icon={<BarryAvatar size="xl" decorative />}
              title="What are you working on?"
              description="Ask me what's missing, to analyse the case, or to draft the paper. I'll pick my own tools, cite what I rely on, and leave every draft for you to verify."
              className="border-0 py-12"
            />
          )
        )}
      </section>
    </div>
  )
}
