"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { BookPlus, CircleCheck, Clock3, FileDiff, FilePen, ListChecks, Mail, NotebookPen, PackageCheck, Printer } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import type { AskSummary } from "@/lib/agent/loop"
import type { ThreadMessage } from "@/lib/queries/thread.ts"
import { BarryChecklist } from "@/components/mo3amala/barry-checklist"
import { MemoCard } from "@/components/mo3amala/barry-drafts"
import { BarryResult } from "@/components/mo3amala/barry-result"
import s from "./yasser.module.css"

/** One assignment: what the lawyer asked and what Barry delivered (null while he works or if he stopped). */
export interface WorkOrder {
  id: string
  request: string
  askedAt: string
  answer: AskSummary | null
}

type Artifact = AskSummary["artifacts"][number]
type DeliverableKind = Exclude<Artifact["kind"], "plan">

const DELIVERABLE: Record<DeliverableKind, { label: string; icon: LucideIcon }> = {
  template_document: { label: "PDF draft & JSON", icon: FilePen },
  memo: { label: "Memo", icon: NotebookPen },
  paper: { label: "Legal paper", icon: FilePen },
  checklist: { label: "Checklist", icon: ListChecks },
  client_message: { label: "Client message", icon: Mail },
  redline: { label: "Redline", icon: FileDiff },
  playbook_proposal: { label: "Proposed playbook", icon: BookPlus },
}

/** Pairs each request with the answer that followed it, newest first. */
export function toWorkOrders(messages: ThreadMessage[]): WorkOrder[] {
  const orders: WorkOrder[] = []
  messages.forEach((m, i) => {
    if (m.role !== "lawyer") return
    const next = messages[i + 1]
    orders.push({ id: m.id, request: m.body, askedAt: m.createdAt, answer: next?.role === "barry" ? next.answer : null })
  })
  return orders.reverse()
}

function deliverables(answer: AskSummary | null): DeliverableKind[] {
  return (answer?.artifacts ?? []).map((a) => a.kind).filter((k): k is DeliverableKind => k !== "plan")
}

function timeOf(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
}

export interface WorkOrdersProps {
  orders: WorkOrder[]
  /** The request Barry is working on now, if any. */
  working: { request: string; steps: number } | null
  selected: string | null
  onSelect: (id: string) => void
  onOpen: (order: WorkOrder) => void
}

/** The assignments on this matter: the one in progress first, then what Barry delivered. */
export function WorkOrders({ orders, working, selected, onSelect, onOpen }: WorkOrdersProps) {
  if (!working && orders.length === 0) {
    return <p className="text-sm text-ink-muted">No assignments on this matter yet. Give Barry the first one.</p>
  }
  return (
    <ol className="flex flex-col gap-2">
      {working && (
        <li className="rounded-lg border border-barry/40 bg-barry-tint p-3.5">
          <p dir="auto" className="line-clamp-2 text-sm font-medium text-ink">{working.request}</p>
          <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-barry">
            <Clock3 aria-hidden className="size-3.5" />
            Barry is on it · {working.steps} step{working.steps === 1 ? "" : "s"} so far
          </p>
        </li>
      )}
      {orders.map((o) => {
        const kinds = deliverables(o.answer)
        const isSelected = o.id === selected
        return (
          <li key={o.id}>
            <div
              className={cn(
                "flex flex-col gap-2 rounded-lg border p-3.5 transition-colors",
                isSelected ? "border-ink/60 bg-surface" : "border-line bg-surface/60 hover:border-line-strong"
              )}
            >
              <button type="button" onClick={() => onSelect(o.id)} aria-pressed={isSelected} className="flex flex-col gap-1 rounded-md text-start">
                <span dir="auto" className="line-clamp-2 text-sm font-medium text-ink">{o.request}</span>
                <span className="flex items-center gap-1.5 text-[13px] text-ink-muted">
                  {o.answer ? <CircleCheck aria-hidden className="size-3.5 text-barry" /> : <Clock3 aria-hidden className="size-3.5" />}
                  {o.answer
                    ? `${o.answer.stopped === "step_limit" ? "Ran out of steps" : "Delivered"} ${timeOf(o.askedAt)} · ${o.answer.steps.length} steps`
                    : `Asked ${timeOf(o.askedAt)} · no answer saved`}
                </span>
              </button>
              {o.answer && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {kinds.map((k) => {
                    const { label, icon: Icon } = DELIVERABLE[k]
                    return (
                      <span key={k} className="inline-flex items-center gap-1 rounded-full bg-paper-deep px-2 py-0.5 text-xs text-ink">
                        <Icon aria-hidden className="size-3" />
                        {label}
                      </span>
                    )
                  })}
                  <Button variant="outline" size="sm" className="ms-auto" onClick={() => onOpen(o)}>
                    <PackageCheck aria-hidden />
                    Open
                  </Button>
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** A delivered assignment in full, with "Save as PDF" for the report, memo and checklist. */
export function DeliverableSheet({ order, matter, onClose }: { order: WorkOrder | null; matter: { ref: string; client: string } | null; onClose: () => void }) {
  // The date the PDF is printed on, set by the click (never read during render).
  const [printing, setPrinting] = useState<string | null>(null)

  useEffect(() => {
    if (!printing) return
    const body = document.body
    body.classList.add(s.printing)
    const done = () => {
      body.classList.remove(s.printing)
      setPrinting(null)
    }
    window.addEventListener("afterprint", done, { once: true })
    // Print once the print document is in the page.
    const t = requestAnimationFrame(() => window.print())
    return () => {
      cancelAnimationFrame(t)
      window.removeEventListener("afterprint", done)
      body.classList.remove(s.printing)
    }
  }, [printing])

  const answer = order?.answer ?? null
  return (
    <Sheet open={order !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle dir="auto" className="pe-8">{order?.request ?? ""}</SheetTitle>
          <SheetDescription>
            What Barry delivered. Drafts are for you to check: nothing here is verified or sent.
          </SheetDescription>
          {answer && (
            <div>
              <Button size="sm" variant="secondary" onClick={() => setPrinting(new Date().toLocaleDateString())} disabled={printing !== null}>
                <Printer aria-hidden />
                Save as PDF
              </Button>
            </div>
          )}
        </SheetHeader>
        <SheetBody>{answer && <BarryResult summary={answer} />}</SheetBody>
      </SheetContent>
      {printing && order && answer && createPortal(<PrintDoc order={order} answer={answer} matter={matter} printedOn={printing} />, document.body)}
    </Sheet>
  )
}

/** The PDF: Barry's report and the drafts that can leave as paper. Legal papers print from their own
 *  view only, once the lawyer has verified every field. */
function PrintDoc({ order, answer, matter, printedOn }: { order: WorkOrder; answer: AskSummary; matter: { ref: string; client: string } | null; printedOn: string }) {
  const memos = answer.artifacts.filter((a): a is Extract<Artifact, { kind: "memo" }> => a.kind === "memo")
  const checklist = answer.artifacts.find((a): a is Extract<Artifact, { kind: "checklist" }> => a.kind === "checklist")
  const message = answer.artifacts.find((a): a is Extract<Artifact, { kind: "client_message" }> => a.kind === "client_message")
  const hasPaper = answer.artifacts.some((a) => a.kind === "paper")
  return (
    <div data-print-doc className={s.printDoc}>
      <header className="mb-6 border-b border-line pb-4">
        <p className="text-sm text-ink-muted">
          Mo3amala{matter ? `, matter ${matter.ref} (${matter.client})` : ""}. Prepared by Barry, AI paralegal, {printedOn}.
        </p>
        <h1 dir="auto" className="mt-2 text-2xl font-semibold text-ink">{memos[0]?.title ?? "Barry's report"}</h1>
        <p dir="auto" className="mt-1 text-sm text-ink">Assignment: {order.request}</p>
        <p className="mt-2 text-sm font-semibold text-ink">FAKE data. A draft for the lawyer&apos;s review: nothing in it is verified.</p>
      </header>
      <section className="mb-6">
        <h2 className="mb-1 text-base font-semibold">Barry&apos;s report</h2>
        <p dir="auto" className="whitespace-pre-wrap">{answer.answer}</p>
        {answer.citations.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1.5 text-sm">
            {answer.citations.map((c, i) => (
              <li key={i}>
                <q dir="auto">{c.quote}</q> <span className="text-ink-muted">({c.source}; {c.verified ? "found word for word" : "not verified"})</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {memos.map((m, i) => (
        <div key={i} className="mb-6">
          <MemoCard memo={m} />
        </div>
      ))}
      {checklist && (
        <div className="mb-6">
          <BarryChecklist checklist={checklist.checklist} />
        </div>
      )}
      {message && (
        <section className="mb-6">
          <h2 className="mb-1 text-base font-semibold">Draft message to the client</h2>
          <p className="text-sm">To <span dir="auto">{message.to}</span>: <span dir="auto" className="font-semibold">{message.subject}</span></p>
          <p dir="auto" className="mt-1 whitespace-pre-wrap">{message.body}</p>
          <p className="mt-1 text-sm text-ink-muted">Not sent. It leaves the office only after you approve it.</p>
        </section>
      )}
      {hasPaper && <p className="text-sm text-ink-muted">The legal paper prints from its own view once you have verified each of its fields.</p>}
    </div>
  )
}
