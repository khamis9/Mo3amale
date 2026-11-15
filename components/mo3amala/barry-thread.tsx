"use client"

import { useState } from "react"
import { ChevronDown, CircleAlert, CircleCheck, LoaderCircle } from "lucide-react"
import { cn } from "cn"
import { Skeleton } from "@/components/ui/skeleton"
import type { Progress } from "@/lib/queries/progress.ts"
import type { ThreadMessage } from "@/lib/queries/thread.ts"
import { BarryAvatar } from "./barry-avatar"
import { BarryPlan } from "./barry-plan"
import { BarryResult } from "./barry-result"
import { BarryStepsSkeleton } from "./barry-steps"
import { useT } from "./i18n"

function time(iso: string, lang: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(lang === "ar" ? "ar-LB-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" })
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
  const { t, lang } = useT()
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
              {t.chat.show(message.answer.steps.length, message.answer.citations.length, message.answer.artifacts.length)}
              <ChevronDown aria-hidden className="size-3.5" />
            </span>
          </button>
        )}
        <span className="mt-1 block text-[11px] text-ink-muted tabular-nums">{time(message.createdAt, lang)}</span>
      </div>
    </div>
  )
}

/** What Barry has done so far on the current request, step by step, with his plan if he made one. */
function LiveWork({ progress }: { progress: Progress | null }) {
  const { t } = useT()
  const steps = progress?.steps ?? []
  if (!progress?.plan && steps.length === 0) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-8/12" />
        </div>
        <BarryStepsSkeleton />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      {progress?.plan && <BarryPlan plan={progress.plan} />}
      <ol aria-live="polite" className="flex flex-col gap-2">
        {steps.map((s) => (
          <li key={s.n} className="flex items-start gap-2 text-sm">
            {s.ok ? <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" /> : <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />}
            <span className="min-w-0">
              <span className="font-medium text-ink">{s.title}</span>
              {s.why && <span dir="auto" className="block text-[13px] text-ink-muted">{s.why}</span>}
            </span>
          </li>
        ))}
        <li className={cn("flex items-center gap-2 text-sm text-barry")}>
          <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
          {t.chat.thinking}
        </li>
      </ol>
    </div>
  )
}

/** The conversation on a case, oldest first. The newest answer is open; earlier ones open on click. */
export function BarryThread({ messages, pendingRequest, live = null }: { messages: ThreadMessage[]; pendingRequest: string | null; live?: Progress | null }) {
  const { t, lang } = useT()
  const lastBarry = messages.findLast((m) => m.role === "barry")?.id
  return (
    <ol className="flex flex-col gap-6">
      {messages.map((m) => (
        <li key={m.id}>
          {m.role === "lawyer" ? <LawyerTurn body={m.body} at={time(m.createdAt, lang)} /> : <BarryTurn message={m} open={m.id === lastBarry && !pendingRequest} />}
        </li>
      ))}
      {pendingRequest !== null && (
        <>
          {/* The request is saved as soon as Barry starts; until the list refreshes, show it here. */}
          {messages.at(-1)?.body !== pendingRequest && (
            <li><LawyerTurn body={pendingRequest} at="" /></li>
          )}
          <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3" aria-label={t.chat.working}>
            <BarryAvatar size="md" state="reading" decorative className="mt-0.5" />
            <LiveWork progress={live} />
          </li>
        </>
      )}
    </ol>
  )
}
