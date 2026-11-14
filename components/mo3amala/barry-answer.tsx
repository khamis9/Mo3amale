"use client"

import { CircleCheck, FilePen, FileText, Scale } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { AskSummary } from "@/lib/agent/loop"
import { BarryChecklist } from "./barry-checklist"
import { UnverifiedNote } from "./unverified-note"

type Citation = AskSummary["citations"][number]

function CitationRow({ c }: { c: Citation }) {
  const Icon = c.kind === "document" ? FileText : Scale
  return (
    <li className="flex flex-col gap-1.5 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <Icon aria-hidden className="size-4 text-ink-muted" />
        <span dir="auto" className="font-medium text-ink">{c.source}</span>
        {c.verified && (
          <span className="inline-flex items-center gap-1 text-ok">
            <CircleCheck aria-hidden className="size-3.5" />
            Quote found word for word
          </span>
        )}
      </div>
      <q dir="auto" className="text-sm text-ink">{c.quote}</q>
      {!c.verified && <UnverifiedNote>I couldn&apos;t verify this citation{c.reason ? `: ${c.reason}` : ""}.</UnverifiedNote>}
    </li>
  )
}

/** Barry's reply: his answer, the evidence it rests on (as checked by code), and any draft he made. */
export function BarryAnswer({ summary, onOpenDraft }: { summary: AskSummary; onOpenDraft: () => void }) {
  const unverified = summary.citations.filter((c) => !c.verified).length
  const checklist = summary.artifacts.find((a) => a.kind === "checklist")
  const drafts = summary.artifacts.filter((a) => a.kind !== "checklist").length
  return (
    <div className="flex flex-col gap-5 text-sm text-ink">
      {summary.stopped === "step_limit" && <UnverifiedNote>Barry ran out of steps before finishing. Narrow the request and ask again.</UnverifiedNote>}
      <p dir="auto" className="text-[15px] whitespace-pre-wrap">{summary.answer}</p>

      {summary.citations.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">What this rests on</h3>
          {unverified > 0 && (
            <p className="text-[13px] text-warn">
              {unverified} of {summary.citations.length} citations could not be checked. Don&apos;t rely on those statements without checking them yourself.
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {summary.citations.map((c, i) => <CitationRow key={i} c={c} />)}
          </ul>
        </section>
      )}

      {checklist?.kind === "checklist" && <BarryChecklist checklist={checklist.checklist} />}

      {drafts > 0 && (
        <div>
          <Button variant="secondary" onClick={onOpenDraft}>
            <FilePen aria-hidden />
            Review the draft{drafts > 1 ? "s" : ""}
          </Button>
        </div>
      )}
    </div>
  )
}
