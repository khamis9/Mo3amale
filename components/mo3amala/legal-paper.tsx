"use client"

import { Fragment } from "react"
import { Check, Printer, Undo2 } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { paperStatus, slotValue, slotVerified, type Paper, type PaperReview, type PaperSlot } from "@/lib/drafts/paper.ts"
import { UnverifiedNote } from "./unverified-note"
import { useT } from "./i18n"

function SlotText({ slot, review }: { slot: PaperSlot; review: PaperReview }) {
  const { t } = useT()
  const value = slotValue(slot, review)
  if (value === null) {
    return (
      <span aria-label={t.paper.blank(slot.label)} className="mx-0.5 inline-block min-w-24 border-b border-dashed border-line-strong text-transparent print:border-ink">
        ………
      </span>
    )
  }
  // bdi keeps a Latin value (a date, an ID) in its own direction inside an Arabic line.
  return <bdi className={cn("rounded-sm px-0.5 print:bg-transparent", slotVerified(slot, review) ? "bg-ok-tint" : "bg-warn-tint")}>{value}</bdi>
}

/** The paper as it would print, fields highlighted until the lawyer verifies them. */
function Sheet({ paper, review }: { paper: Paper; review: PaperReview }) {
  const { t } = useT()
  const bySlot = new Map(paper.slots.map((s) => [s.key, s]))
  const rtl = paper.language === "ar"
  return (
    <article
      dir={rtl ? "rtl" : "ltr"}
      lang={paper.language}
      aria-label={t.paper.draft(rtl ? paper.title : paper.titleEn)}
      className="print-paper relative mx-auto flex aspect-[1/1.414] w-full max-w-[560px] flex-col gap-4 rounded-sm border border-line bg-surface px-10 py-12 text-[15px] leading-loose text-ink"
    >
      <p className="flex justify-between text-xs text-ink-muted">
        <span>{rtl ? "مكتب المحاماة" : "Law office"}</span>
        <span>{rtl ? "مسودة · FAKE" : "Draft · FAKE"}</span>
      </p>
      <h2 className="my-3 text-center text-xl font-semibold underline underline-offset-8">{paper.title}</h2>
      {paper.lines.map((line, i) => (
        <p key={i}>
          {line.map((seg, j) => {
            if ("text" in seg) return <Fragment key={j}>{seg.text}</Fragment>
            const slot = bySlot.get(seg.slot)
            return slot ? <SlotText key={j} slot={slot} review={review} /> : null
          })}
        </p>
      ))}
      <div className="mt-auto flex justify-between gap-6 pt-10 text-sm">
        {paper.signature.map((s) => <span key={s}>{s}: ..................</span>)}
      </div>
      <p className="border-t border-line pt-2 text-center text-[11px] text-ink-muted">
        {rtl ? "أعدّه Barry · لا يُعتمد قبل تحقّق المحامي" : "Drafted by Barry · not valid until the lawyer verifies it"}
      </p>
    </article>
  )
}

export interface LegalPaperProps {
  paper: Paper
  review: PaperReview
  onReview: (key: string, value: true | string | null) => void
}

/** The draft beside the fields the lawyer must verify or write. Printing unlocks when all are done. */
export function LegalPaper({ paper, review, onReview }: LegalPaperProps) {
  const { t } = useT()
  const status = paperStatus(paper, review)
  return (
    <div className="flex flex-col gap-4">
      {paper.origin === "generated" && (
        <UnverifiedNote>{t.paper.generated}</UnverifiedNote>
      )}
      {paper.origin === "drafted" && (
        <UnverifiedNote>{t.paper.drafted}</UnverifiedNote>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Sheet paper={paper} review={review} />

        <section aria-label={t.paper.fieldsLabel} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-ink">{t.paper.yourCheck}</h3>
              <p className="text-[13px] text-ink-muted tabular-nums">{t.paper.status(status.verified, status.total, status.blank)}</p>
            </div>
            <Button onClick={() => window.print()} disabled={!status.ready}>
              <Printer aria-hidden />
              {t.paper.print}
            </Button>
          </div>
          <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-ink/[0.07]">
            <div className="h-full rounded-full bg-ok transition-[width] duration-500" style={{ width: `${status.total ? (status.verified / status.total) * 100 : 0}%` }} />
          </div>

          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
            {paper.slots.map((slot) => {
              const verified = slotVerified(slot, review)
              return (
                <li key={slot.key} className="flex flex-col gap-2 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-ink">{slot.label}</span>
                    {verified ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-ok"><Check aria-hidden className="size-3.5" />{t.paper.verifiedByYou}</span>
                    ) : (
                      <span className="text-xs text-ink-muted">{t.paper.from[slot.from]}</span>
                    )}
                  </div>
                  {slot.value === null ? (
                    <>
                      <Input
                        id={`paper-${slot.key}`}
                        aria-label={slot.label}
                        placeholder={t.paper.writeHere}
                        value={typeof review[slot.key] === "string" ? (review[slot.key] as string) : ""}
                        onChange={(e) => onReview(slot.key, e.target.value)}
                      />
                      {slot.hint && <p className="text-xs text-ink-muted">{slot.hint}</p>}
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <span dir="auto" className="text-sm font-medium text-ink">{slot.value}</span>
                      <span className="ms-auto">
                        {verified ? (
                          <Button variant="ghost" size="sm" onClick={() => onReview(slot.key, null)}>
                            <Undo2 aria-hidden />
                            {t.paper.undo}
                          </Button>
                        ) : (
                          <Button variant="outline" size="sm" onClick={() => onReview(slot.key, true)}>
                            <Check aria-hidden />
                            {slot.from === "documents" ? t.paper.verifyScan : t.paper.confirm}
                          </Button>
                        )}
                      </span>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      </div>
    </div>
  )
}
