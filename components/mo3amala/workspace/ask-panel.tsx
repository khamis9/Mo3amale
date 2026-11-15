"use client"

// Ask Barry, docked at the bottom of the case centre: a slim bar that opens into the chat
// panel and folds back. The chat stays mounted while folded, so a question Barry is still
// answering keeps going, and the bar says so.

import { useCallback, useEffect, useRef, useState } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { CaseAsk } from "../ask-barry"
import { BarryAvatar } from "../barry-avatar"
import { useT } from "../i18n"

// Must match the open/close transition below (duration-300).
const OPEN_MS = 300

/** The docked Ask Barry: closed by default, opened from the bar, closed with the chevron or Escape. */
export function AskPanel({ caseId, disabled }: { caseId: string; disabled: boolean }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  // Barry finished an answer while the panel was folded: the bar invites a look.
  const [unread, setUnread] = useState(false)
  const barRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const wasBusy = useRef(false)

  const onBusyChange = useCallback(
    (next: boolean) => {
      if (wasBusy.current && !next && !open) setUnread(true)
      wasBusy.current = next
      setBusy(next)
    },
    [open]
  )

  const show = () => {
    setOpen(true)
    setUnread(false)
  }
  const hide = () => {
    setOpen(false)
    barRef.current?.focus({ preventScroll: true })
  }

  // Once the panel has opened, put the cursor in the request box.
  useEffect(() => {
    if (!open) return
    const t = window.setTimeout(() => {
      panelRef.current?.querySelector<HTMLTextAreaElement>("textarea:not(:disabled)")?.focus({ preventScroll: true })
    }, OPEN_MS)
    return () => window.clearTimeout(t)
  }, [open])

  const fold = "grid transition-[grid-template-rows,opacity] duration-300 ease-out"
  const label = busy ? t.ask.barWorking : unread ? t.ask.barAnswered : t.ask.bar

  return (
    <div aria-label={t.ask.title} role="region" className="shrink-0 border-t border-line bg-paper-deep px-4 py-3 md:px-8">
      <div className="mx-auto w-full max-w-[880px]">
        {disabled ? (
          <p className="text-sm text-ink-muted">{t.ask.unavailable}</p>
        ) : (
          <>
            {/* Folded: a bar that reads like the request box. */}
            <div className={cn(fold, open ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100")} inert={open}>
              <div className="min-h-0 overflow-hidden">
                <button
                  ref={barRef}
                  type="button"
                  onClick={show}
                  aria-expanded={open}
                  aria-controls={`ask-panel-${caseId}`}
                  className="group flex w-full items-center gap-3 rounded-lg border border-line-strong bg-surface px-3 py-2 text-start text-sm transition-colors duration-150 ease-out hover:border-ink/60"
                >
                  <BarryAvatar size="sm" state={busy ? "reading" : "idle"} decorative className="size-6 shrink-0" />
                  <span dir="auto" className={cn("min-w-0 flex-1 truncate", busy || unread ? "font-medium text-barry" : "text-ink-muted")}>
                    {label}
                  </span>
                  {(busy || unread) && <span aria-hidden className={cn("size-2 shrink-0 rounded-full bg-barry", busy && "motion-safe:animate-barry-dot")} />}
                  <ChevronUp aria-hidden className="size-4 shrink-0 text-ink-muted transition-transform duration-200 ease-out group-hover:text-ink motion-safe:group-hover:-translate-y-0.5" />
                </button>
              </div>
            </div>

            {/* Open: the chat, capped so the case above stays readable. */}
            <div
              id={`ask-panel-${caseId}`}
              ref={panelRef}
              className={cn(fold, open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}
              inert={!open}
              onKeyDown={(e) => {
                if (e.key === "Escape") hide()
              }}
            >
              <div className="min-h-0 overflow-hidden">
                <div className="flex max-h-[min(60dvh,560px)] flex-col">
                  <div className="flex shrink-0 items-center justify-between pb-2">
                    <h2 className="text-sm font-semibold text-ink">{t.ask.title}</h2>
                    <Button variant="ghost" size="icon-sm" onClick={hide} aria-expanded={open} aria-label={t.ask.close}>
                      <ChevronDown aria-hidden />
                    </Button>
                  </div>
                  <CaseAsk caseId={caseId} docked onBusyChange={onBusyChange} />
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
