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

type Proposal = Extract<Artifact, { kind: "playbook_proposal" }>

/** A playbook Barry proposes from his checklist. It becomes office practice only once a lawyer adds it to /config. */
export function PlaybookProposalCard({ proposal }: { proposal: Proposal }) {
  const json = JSON.stringify(proposal.playbook, null, 2)
  const copy = () => void navigator.clipboard?.writeText(json).catch(() => {})
  return (
    <section aria-label="Proposed playbook" className="flex flex-col gap-3">
      <div>
        <h3 className="text-sm font-semibold text-ink">
          Proposed office playbook: <span dir="auto">{proposal.playbook.display_name.en} ({proposal.playbook.display_name.ar})</span>
        </h3>
        <p className="text-[13px] text-ink-muted">
          Built from Barry&apos;s checklist. Nothing changes until a lawyer approves it and it is saved as <code className="font-mono">{proposal.file}</code>, with its slug added to pipeline.json.
        </p>
      </div>
      <ul className="flex list-disc flex-col gap-1 ps-5 text-sm text-ink">
        {proposal.playbook.required_documents.map((d) => <li key={d.kind} dir="auto">{d.label}</li>)}
      </ul>
      {proposal.leftOut.length > 0 && (
        <p className="text-[13px] text-ink-muted">Not in the playbook format yet: {proposal.leftOut.join("; ")}.</p>
      )}
      <details className="rounded-lg border border-line bg-paper">
        <summary className="cursor-pointer px-3 py-2 text-[13px] text-ink">Show the file</summary>
        <div className="flex flex-col gap-2 px-3 pb-3">
          <pre className="max-h-80 overflow-auto rounded-md bg-surface p-3 font-mono text-xs text-ink">{json}</pre>
          <button type="button" onClick={copy} className="w-fit rounded-md border border-line px-2.5 py-1 text-xs text-ink hover:border-ink/45">Copy</button>
        </div>
      </details>
    </section>
  )
}
