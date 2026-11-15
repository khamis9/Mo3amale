"use client"

import { useState } from "react"
import { cn } from "cn"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { AskSummary } from "@/lib/agent/loop"
import type { PaperReview } from "@/lib/drafts/paper.ts"
import { BarryAnswer } from "./barry-answer"
import { BarryPlan } from "./barry-plan"
import { MemoCard, PlaybookProposalCard, RedlineCard } from "./barry-drafts"
import { BarrySteps } from "./barry-steps"
import { LegalPaper } from "./legal-paper"

type Tab = "answer" | "work" | "draft"
type ClientMessage = Extract<AskSummary["artifacts"][number], { kind: "client_message" }>

function ClientMessageCard({ m }: { m: ClientMessage }) {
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

/** One answer from Barry in full: the answer, how he worked it out, and his drafts. */
export function BarryResult({ summary }: { summary: AskSummary }) {
  const [tab, setTab] = useState<Tab>("answer")
  const [review, setReview] = useState<PaperReview>({})
  const paper = summary.artifacts.find((a) => a.kind === "paper")
  const message = summary.artifacts.find((a) => a.kind === "client_message")
  const memo = summary.artifacts.find((a) => a.kind === "memo")
  const redline = summary.artifacts.find((a) => a.kind === "redline")
  const proposal = summary.artifacts.find((a) => a.kind === "playbook_proposal")
  const plan = summary.artifacts.find((a) => a.kind === "plan")
  const onReview = (key: string, value: true | string | null) =>
    setReview((prev) => {
      const next = { ...prev }
      if (value === null) delete next[key]
      else next[key] = value
      return next
    })

  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
      <TabsList variant="line">
        <TabsTrigger value="answer">Answer</TabsTrigger>
        <TabsTrigger value="work">How I worked · {summary.steps.length}</TabsTrigger>
        <TabsTrigger value="draft" disabled={!paper && !message && !memo && !redline && !proposal}>Drafts</TabsTrigger>
      </TabsList>
      <TabsContent value="answer" className="pt-3">
        <BarryAnswer summary={summary} onOpenDraft={() => setTab("draft")} />
      </TabsContent>
      <TabsContent value="work" className="flex flex-col gap-4 pt-3">
        {plan?.kind === "plan" && <BarryPlan plan={plan.plan} />}
        <BarrySteps steps={summary.steps} />
        <p className="mt-5 text-xs text-ink-muted">
          {summary.usage.tokensIn.toLocaleString()} tokens in · {summary.usage.tokensOut.toLocaleString()} out · {summary.usage.costUsd === null ? "cost unknown" : `$${summary.usage.costUsd.toFixed(4)}`} · run {summary.runId.slice(0, 8)}
        </p>
      </TabsContent>
      <TabsContent value="draft" className="flex flex-col gap-8 pt-3">
        {memo?.kind === "memo" && <MemoCard memo={memo} />}
        {redline?.kind === "redline" && <RedlineCard redline={redline} />}
        {message?.kind === "client_message" && <ClientMessageCard m={message} />}
        {proposal?.kind === "playbook_proposal" && <PlaybookProposalCard proposal={proposal} />}
        {paper?.kind === "paper" && <LegalPaper paper={paper.paper} review={review} onReview={onReview} />}
      </TabsContent>
    </Tabs>
  )
}
