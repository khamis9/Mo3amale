"use client"

import { CircleCheck, FileText, Scale } from "lucide-react"
import type { AskSummary } from "@/lib/agent/loop"
import { UnverifiedNote } from "./unverified-note"

type Artifact = AskSummary["artifacts"][number]
type Memo = Extract<Artifact, { kind: "memo" }>
type Redline = Extract<Artifact, { kind: "redline" }>

/** A memo Barry wrote, with each citation as checked by code. */
export function MemoCard({ memo }: { memo: Memo }) {
  return (
    <section aria-label="Memo" className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5">
      <div>
        <p className="text-xs text-ink-muted">Memo by Barry · for the lawyer</p>
        <h3 dir="auto" className="text-base font-semibold text-ink">{memo.title}</h3>
      </div>
      {memo.sections.map((s, i) => (
        <div key={i} className="flex flex-col gap-1">
          <h4 dir="auto" className="text-sm font-semibold text-ink">{s.heading}</h4>
          <p dir="auto" className="text-sm whitespace-pre-wrap text-ink">{s.text}</p>
        </div>
      ))}
      {memo.citations.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <h4 className="text-[13px] font-semibold text-ink">Sources</h4>
          <ul className="flex flex-col gap-2">
            {memo.citations.map((c, i) => {
              const Icon = c.kind === "document" ? FileText : Scale
              return (
                <li key={i} className="flex flex-col gap-1 text-[13px]">
                  <span className="flex items-center gap-1.5 text-ink">
                    <Icon aria-hidden className="size-3.5 text-ink-muted" />
                    <span dir="auto" className="font-medium">{c.source}</span>
                    {c.verified && <CircleCheck aria-label="Quote found word for word" className="size-3.5 text-ok" />}
                  </span>
                  <q dir="auto" className="text-ink">{c.quote}</q>
                  {!c.verified && <UnverifiedNote>Not verified{c.reason ? `: ${c.reason}` : ""}.</UnverifiedNote>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}

/** Barry's suggested edits to a document: what to change, to what, and why. */
export function RedlineCard({ redline }: { redline: Redline }) {
  return (
    <section aria-label="Suggested edits" className="flex flex-col gap-3">
      <div>
        <h3 className="text-sm font-semibold text-ink">Suggested edits to {redline.document}</h3>
        <p className="text-[13px] text-ink-muted">Each edit is a suggestion. Accepting it is your decision.</p>
      </div>
      <ol className="flex flex-col gap-3">
        {redline.edits.map((e, i) => (
          <li key={i} className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3.5 text-sm">
            <p dir="auto" className="rounded-md bg-danger-tint px-2.5 py-1.5 text-danger line-through decoration-danger/60">{e.original}</p>
            {e.replacement ? (
              <p dir="auto" className="rounded-md bg-ok-tint px-2.5 py-1.5 text-ok">{e.replacement}</p>
            ) : (
              <p className="text-[13px] text-ink-muted">Delete this passage.</p>
            )}
            <p dir="auto" className="text-[13px] text-ink-muted">{e.reason}</p>
            {!e.found && <UnverifiedNote>This passage is not in the document word for word: check before relying on this edit.</UnverifiedNote>}
          </li>
        ))}
      </ol>
    </section>
  )
}
