"use client"

import { Briefcase, FilePen, ListChecks, LoaderCircle, Mail, NotebookPen, Scale, Send } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"

/** Standing orders: the assignments a lawyer gives Barry most. Each fills the desk; the lawyer can edit it first. */
const STANDING_ORDERS: { label: string; icon: LucideIcon; text: string }[] = [
  { label: "Brief me on this matter", icon: Briefcase, text: "Brief me on this matter: what it is, what the documents show, what is missing, and who has to act." },
  { label: "Research the law", icon: Scale, text: "Find the Lebanese law that governs this matter in the reviewed library and cite the articles. Tell me plainly what you couldn't verify." },
  { label: "Write it up as a memo", icon: NotebookPen, text: "Write a memo for the lawyer on this matter, with citations, that I can save as PDF." },
  { label: "What's missing?", icon: ListChecks, text: "What's missing before we can file? Check the file against what this matter requires." },
  { label: "Draft the client request", icon: Mail, text: "Draft the message asking the client for what's missing." },
  { label: "Prepare the paper", icon: FilePen, text: "Draft the legal paper for this matter." },
]

export interface AssignmentDeskProps {
  value: string
  onChange: (text: string) => void
  onAssign: () => void
  working: boolean
  awake: boolean
  matterRef: string | null
  maxChars: number
}

/** Where the lawyer hands Barry work: a written assignment, or one of the standing orders. */
export function AssignmentDesk({ value, onChange, onAssign, working, awake, matterRef, maxChars }: AssignmentDeskProps) {
  const ready = awake && !working && matterRef !== null && value.trim().length > 0
  const blocker = !awake ? "Wake Barry first." : !matterRef ? "Open a matter first." : null

  return (
    <section aria-labelledby="desk-title" className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5">
      <div>
        <h2 id="desk-title" className="text-[20px] font-semibold tracking-[-0.01em] text-ink">New assignment</h2>
        <p className="text-sm text-ink-muted">
          {matterRef ? <>On matter <span className="font-semibold text-ink tabular-nums">{matterRef}</span>. Barry plans the work, picks his tools and reports back.</> : "Pick a matter on the left."}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="desk-request" className="text-sm font-semibold text-ink">Barry, please…</label>
        <textarea
          id="desk-request"
          dir="auto"
          rows={3}
          maxLength={maxChars}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && ready) onAssign()
          }}
          disabled={working}
          placeholder="…give me the inheritance rules that apply here, then put them in a memo I can print."
          className="resize-y rounded-lg border border-line-strong bg-surface px-3 py-2.5 text-[15px] text-ink placeholder:text-ink-muted disabled:opacity-60"
        />
      </div>

      <div>
        <h3 className="mb-2 text-[13px] font-semibold text-ink">Standing orders</h3>
        <ul className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
          {STANDING_ORDERS.map(({ label, icon: Icon, text }) => (
            <li key={label}>
              <button
                type="button"
                disabled={working}
                onClick={() => onChange(text)}
                className="flex w-full items-center gap-2 rounded-lg border border-line px-3 py-2 text-start text-[13px] text-ink transition-colors hover:border-line-strong hover:bg-paper disabled:opacity-50"
              >
                <Icon aria-hidden className="size-4 shrink-0 text-ink-muted" />
                {label}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
        {blocker && <p className="text-[13px] text-ink-muted">{blocker}</p>}
        <p className="me-auto text-xs text-ink-muted max-sm:hidden">Ctrl + Enter to assign</p>
        <Button size="lg" onClick={onAssign} disabled={!ready}>
          {working ? <LoaderCircle aria-hidden className="motion-safe:animate-spin" /> : <Send aria-hidden />}
          {working ? "Barry is working" : "Assign to Barry"}
        </Button>
      </div>
    </section>
  )
}
