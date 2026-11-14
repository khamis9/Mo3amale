"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { getBrowserSupabase } from "@/app/_lib/supabase-browser"
import { createDocumentUrl } from "@/lib/queries/cases.ts"
import { humanize } from "@/lib/queries/derive.ts"
import type { CitationBbox } from "@/lib/queries/brief-types.ts"
import type { DocumentRow } from "@/lib/queries/types.ts"
import { UnverifiedNote } from "./unverified-note"

/** Where a citation points inside the document. */
export interface CitedRegion {
  page: number | null
  text: string | null
  bbox: CitationBbox | null
  verified: boolean
}

type Preview = { status: "loading" } | { status: "none" } | { status: "error"; message: string } | { status: "ready"; url: string }

function isPdf(doc: DocumentRow): boolean {
  return doc.mime_type === "application/pdf" || /\.pdf$/i.test(doc.storage_path ?? "")
}

/**
 * Preview of one document through a short-lived signed URL from the private bucket.
 * With `cited`, it opens at the cited page and marks the cited region when a bbox exists.
 */
export function DocumentPreviewSheet({ doc, cited, onClose }: { doc: DocumentRow | null; cited?: CitedRegion | null; onClose: () => void }) {
  const kind = doc?.doc_type ? humanize(doc.doc_type) : "Document"
  return (
    <Sheet open={doc !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle dir="auto">{doc?.normalized_name}</SheetTitle>
          <SheetDescription>{cited?.page ? `${kind} · page ${cited.page}` : kind}</SheetDescription>
        </SheetHeader>
        <SheetBody>
          {cited && (
            <div className="mb-4 space-y-3">
              {!cited.verified && <UnverifiedNote>I couldn&apos;t verify this citation against the document, please check it</UnverifiedNote>}
              {cited.text && (
                <figure>
                  <figcaption className="text-[13px] text-ink-muted">Cited by Barry{cited.page ? ` on page ${cited.page}` : ""}</figcaption>
                  <blockquote dir="auto" className="mt-1 border-s-2 border-line-strong ps-4 text-[15px] text-ink">
                    {cited.text}
                  </blockquote>
                </figure>
              )}
            </div>
          )}
          {doc && <PreviewBody key={`${doc.id}-${cited?.page ?? 0}`} doc={doc} cited={cited ?? null} />}
        </SheetBody>
        <SheetFooter>
          <SheetClose asChild>
            <Button variant="outline">Close</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function PreviewBody({ doc, cited }: { doc: DocumentRow; cited: CitedRegion | null }) {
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
    return (
      <p className="text-[15px] text-ink-muted">
        No preview is available for this document (demo data has no file).
        {cited?.page ? ` The citation points to page ${cited.page}.` : ""}
      </p>
    )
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
  if (isPdf(doc)) {
    // The browser's PDF viewer jumps to the page; it cannot draw a region, so the quote above stands in for it.
    const src = cited?.page ? `${preview.url}#page=${cited.page}` : preview.url
    return <iframe title={doc.normalized_name} src={src} className="h-[70vh] w-full rounded-lg border border-line bg-surface" />
  }
  // An image is a single page, so a bbox (fractions of the page) maps straight onto it.
  const box = cited?.bbox && (cited.page ?? 1) === 1 ? cited.bbox : null
  return (
    <div className="relative w-fit max-w-full overflow-hidden rounded-lg border border-line bg-surface">
      {/* A signed URL is short-lived and not optimisable by next/image. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview.url} alt={doc.normalized_name} className="block max-h-[70vh] max-w-full" />
      {box && (
        <span
          aria-hidden
          data-cited-region
          className="pointer-events-none absolute rounded-sm border-2 border-warn bg-warn-tint/40"
          style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
        />
      )}
    </div>
  )
}
