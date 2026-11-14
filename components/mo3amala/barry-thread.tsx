"use client"

import { useState } from "react"
import { ChevronDown } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import type { ThreadMessage } from "@/lib/queries/thread.ts"
import { BarryAvatar } from "./barry-avatar"
import { BarryResult } from "./barry-result"
import { BarryStepsSkeleton } from "./barry-steps"

function time(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
}

function LawyerTurn({ body, at }: { body: string; at: string }) {
  return (
    <div className="flex flex-col items-end gap-1">
      <p dir="auto" className="max-w-[85%] rounded-lg rounded-ee-sm bg-paper-deep px-3.5 py-2.5 text-sm whitespace-pre-wrap text-ink">{body}</p>
      {at && <span className="text-[11px] text-ink-muted">{at}</span>}
    </div>
  )
}

function BarryTurn({ message, open: startOpen }: { message: ThreadMessage; open: boolean }) {
  const [open, setOpen] = useState(startOpen)
  if (!message.answer) return null
  return (
    <div className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3">
      <BarryAvatar size="md" decorative className="mt-0.5" />
      <div className="min-w-0">
        {open ? (
          <BarryResult summary={message.answer} />
        ) : (
          <button type="button" onClick={() => setOpen(true)} className="group w-full rounded-lg text-start">
            <p dir="auto" className="line-clamp-3 text-sm whitespace-pre-wrap text-ink">{message.body}</p>
            <span className="mt-1 inline-flex items-center gap-1 text-xs text-ink-muted group-hover:text-ink">
              {message.answer.steps.length} steps · {message.answer.citations.length} citations
              {message.answer.artifacts.length ? ` · ${message.answer.artifacts.length} drafts` : ""} · show
              <ChevronDown aria-hidden className="size-3.5" />
            </span>
          </button>
        )}
        <span className="mt-1 block text-[11px] text-ink-muted">{time(message.createdAt)}</span>
      </div>
    </div>
  )
}

/** The conversation on a case, oldest first. The newest answer is open; earlier ones open on click. */
export function BarryThread({ messages, pendingRequest }: { messages: ThreadMessage[]; pendingRequest: string | null }) {
  const lastBarry = messages.findLast((m) => m.role === "barry")?.id
  return (
    <ol className="flex flex-col gap-6">
      {messages.map((m) => (
        <li key={m.id}>
          {m.role === "lawyer" ? <LawyerTurn body={m.body} at={time(m.createdAt)} /> : <BarryTurn message={m} open={m.id === lastBarry && !pendingRequest} />}
        </li>
      ))}
      {pendingRequest !== null && (
        <>
          {/* The request is saved as soon as Barry starts; until the list refreshes, show it here. */}
          {messages.at(-1)?.body !== pendingRequest && (
            <li><LawyerTurn body={pendingRequest} at="" /></li>
          )}
          <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3" aria-label="Barry is working">
            <BarryAvatar size="md" state="reading" decorative className="mt-0.5" />
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-11/12" />
                <Skeleton className="h-4 w-8/12" />
              </div>
              <BarryStepsSkeleton />
            </div>
          </li>
        </>
      )}
    </ol>
  )
}
