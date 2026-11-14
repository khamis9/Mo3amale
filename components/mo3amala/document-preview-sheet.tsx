"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { getBrowserSupabase } from "@/app/_lib/supabase-browser"
import { createDocumentUrl } from "@/lib/queries/cases.ts"
import { humanize } from "@/lib/queries/derive.ts"
import type { DocumentRow } from "@/lib/queries/types.ts"

type Preview = { status: "loading" } | { status: "none" } | { status: "error"; message: string } | { status: "ready"; url: string }

function isPdf(doc: DocumentRow): boolean {
  return doc.mime_type === "application/pdf" || /\.pdf$/i.test(doc.storage_path ?? "")
}

/** Preview of one document through a short-lived signed URL from the private bucket. */
export function DocumentPreviewSheet({ doc, onClose }: { doc: DocumentRow | null; onClose: () => void }) {
  return (
    <Sheet open={doc !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle dir="auto">{doc?.normalized_name}</SheetTitle>
          <SheetDescription>{doc?.doc_type ? humanize(doc.doc_type) : "Document"}</SheetDescription>
        </SheetHeader>
        <SheetBody>{doc && <PreviewBody key={doc.id} doc={doc} />}</SheetBody>
        <SheetFooter>
          <SheetClose asChild>
            <Button variant="outline">Close</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function PreviewBody({ doc }: { doc: DocumentRow }) {
  const [attempt, setAttempt] = useState(0)
  const [preview, setPreview] = useState<Preview>(doc.storage_path ? { status: "loading" } : { status: "none" })

  useEffect(() => {
    const path = doc.storage_path
    const supabase = getBrowserSupabase()
    if (!path) return
    if (!supabase) {
      queueMicrotask(() => setPreview({ status: "error", message: "Supabase is not configured for this environment." }))
      return
    }
    let cancelled = false
    void createDocumentUrl(supabase, path).then((res) => {
      if (cancelled) return
      setPreview(res.ok ? { status: "ready", url: res.value } : { status: "error", message: res.error })
    })
    return () => {
      cancelled = true
    }
  }, [doc.storage_path, attempt])

  if (preview.status === "loading") return <Skeleton role="status" aria-label="Loading preview" className="h-[60vh] w-full" />
  if (preview.status === "none") {
    return <p className="text-[15px] text-ink-muted">No preview is available for this document (demo data has no file).</p>
  }
  if (preview.status === "error") {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-[15px] text-danger">
          The preview could not be opened. {preview.message}
        </p>
        <Button
          variant="outline"
          onClick={() => {
            setPreview({ status: "loading" })
            setAttempt((n) => n + 1)
          }}
        >
          Try again
        </Button>
      </div>
    )
  }
  return isPdf(doc) ? (
    <iframe title={doc.normalized_name} src={preview.url} className="h-[70vh] w-full rounded-lg border border-line bg-surface" />
  ) : (
    // A signed URL is short-lived and not optimisable by next/image.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={preview.url} alt={doc.normalized_name} className="max-h-[70vh] w-full rounded-lg border border-line bg-surface object-contain" />
  )
}
