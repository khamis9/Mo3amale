"use client"

import { useEffect, useState } from "react"
import { FileText } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { listCaseDocumentsAction, type AskDocument } from "@/app/ask/document-actions"

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; docs: AskDocument[] }

function isImage(d: AskDocument): boolean {
  return !!d.mimeType?.startsWith("image/")
}

/** The case's documents as thumbnails; one opens full size in a side sheet. */
export function CaseDocuments({ caseId }: { caseId: string }) {
  const [state, setState] = useState<Load>({ status: "loading" })
  const [open, setOpen] = useState<AskDocument | null>(null)

  useEffect(() => {
    let live = true
    void listCaseDocumentsAction(caseId).then((r) => {
      if (live) setState(r.ok ? { status: "ready", docs: r.value } : { status: "error", message: r.error })
    })
    return () => {
      live = false
    }
  }, [caseId])

  return (
    <section aria-label="Documents in this case" className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-ink">Documents in this case</h2>
      {state.status === "loading" ? (
        <div className="grid grid-cols-2 gap-2">
          <Skeleton className="aspect-[4/5] w-full" />
          <Skeleton className="aspect-[4/5] w-full" />
        </div>
      ) : state.status === "error" ? (
        <p className="text-[13px] text-danger">Couldn&apos;t load the documents: {state.message}</p>
      ) : state.docs.length === 0 ? (
        <p className="text-[13px] text-ink-muted">No documents attached. Barry will work from your request alone.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2">
          {state.docs.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => setOpen(d)}
                className="group flex w-full flex-col gap-1.5 rounded-lg border border-line bg-paper p-1.5 text-start hover:border-ink/45"
              >
                {d.url && isImage(d) ? (
                  // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not an optimisable asset
                  <img src={d.url} alt={`Preview of ${d.fileName}`} className="aspect-[4/5] w-full rounded-md border border-line bg-surface object-cover object-top" />
                ) : (
                  <span className="flex aspect-[4/5] w-full items-center justify-center rounded-md border border-line bg-surface">
                    <FileText aria-hidden className="size-8 text-ink-muted" />
                  </span>
                )}
                <span className="truncate px-0.5 text-xs font-medium text-ink">{d.fileName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle dir="auto">{open?.fileName}</SheetTitle>
            <SheetDescription>{open?.kind}</SheetDescription>
          </SheetHeader>
          <SheetBody>
            {open?.url && isImage(open) ? (
              // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
              <img src={open.url} alt={open.fileName} className="w-full rounded-md border border-line" />
            ) : open?.url ? (
              <a href={open.url} target="_blank" rel="noreferrer" className="text-sm text-ink underline">Open the document</a>
            ) : (
              <p className="text-sm text-ink-muted">This document has no file to show.</p>
            )}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </section>
  )
}
