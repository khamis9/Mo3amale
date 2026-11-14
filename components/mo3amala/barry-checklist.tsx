"use client"

import { CircleCheck, CircleDashed, CircleHelp, CircleX, FileText } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "cn"
import type { Checklist, ItemStatus } from "@/lib/agent/checklist"
import { UnverifiedNote } from "./unverified-note"

const STATUS: Record<ItemStatus, { word: string; icon: LucideIcon; className: string }> = {
  met: { word: "Met", icon: CircleCheck, className: "text-ok" },
  missing: { word: "Missing", icon: CircleX, className: "text-danger" },
  unclear: { word: "Unclear", icon: CircleHelp, className: "text-warn" },
  not_assessed: { word: "Not checked yet", icon: CircleDashed, className: "text-ink-muted" },
}

/** Barry's own checklist for a matter with no office playbook, with the evidence code verified. */
export function BarryChecklist({ checklist }: { checklist: Checklist }) {
  return (
    <section aria-label="Barry's checklist" className="flex flex-col gap-3">
      <div>
        <h3 className="text-sm font-semibold text-ink">What this matter needs, in Barry&apos;s judgment</h3>
        <p dir="auto" className="text-[13px] text-ink-muted">{checklist.matter} · built by Barry, not office practice. A requirement counts as met only with a quote found in the documents.</p>
      </div>
      <ul className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
        {checklist.items.map((item) => {
          const s = STATUS[item.status]
          return (
            <li key={item.id} className="flex flex-col gap-1.5 p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span dir="auto" className="text-sm font-semibold text-ink">{item.requirement}</span>
                <span className={cn("inline-flex shrink-0 items-center gap-1 text-[13px] font-medium", s.className)}>
                  <s.icon aria-hidden className="size-4" />
                  {s.word}
                </span>
              </div>
              <p dir="auto" className="text-[13px] text-ink-muted">{item.why}</p>
              {item.legal && !item.legal.verified && (
                <UnverifiedNote>Barry cited {item.legal.source}, which is not a reviewed article: check the law yourself.</UnverifiedNote>
              )}
              {item.legal?.verified && <p className="text-[13px] text-ink">Legal basis: {item.legal.source}</p>}
              {item.evidence.map((e, i) => (
                <p key={i} className={cn("flex items-start gap-1.5 text-[13px]", e.verified ? "text-ink" : "text-warn")}>
                  <FileText aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    <span className="font-medium">{e.document}</span>: <q dir="auto">{e.quote}</q>
                    {!e.verified && " (not found in the document)"}
                  </span>
                </p>
              ))}
              {item.note && <p dir="auto" className="text-[13px] text-ink-muted">{item.note}</p>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
