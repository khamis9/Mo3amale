"use client"

// Documents Barry read, as a strip of thumbnails. A click opens the existing preview sheet;
// "+ Add document" uploads through the same flow as New case. Thumbnails use short-lived
// signed URLs from the private bucket only.

import { useEffect, useRef, useState } from "react"
import { CircleAlert, FileText, LoaderCircle, Plus } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { getBrowserSupabase } from "@/app/_lib/supabase-browser"
import { createDocumentUrl } from "@/lib/queries/cases.ts"
import { ACCEPTED_MIME_TYPES, MAX_FILES, fileRejection } from "@/lib/queries/new-case.ts"
import type { DocumentRow } from "@/lib/queries/types.ts"
import { DocumentPreviewSheet } from "../document-preview-sheet"
import { useT } from "../i18n"
import { uploadCaseDocuments } from "../upload-documents"
import { Section } from "./shared"

type Upload = { step: "idle" } | { step: "working"; label: string } | { step: "error"; message: string }

export function DocumentsStrip({ caseId, documents, isFixture }: { caseId: string; documents: DocumentRow[]; isFixture: boolean }) {
  const { t, docKind } = useT()
  const [openDoc, setOpenDoc] = useState<DocumentRow | null>(null)
  const [upload, setUpload] = useState<Upload>({ step: "idle" })
  const inputRef = useRef<HTMLInputElement>(null)

  async function onFiles(list: FileList | null) {
    if (!list || list.length === 0) return
    const files = Array.from(list).slice(0, MAX_FILES)
    const rejected = files.flatMap((f) => {
      const code = fileRejection(f)
      return code ? [[f.name, t.docs.reject[code]] as const] : []
    })
    if (rejected.length > 0) return setUpload({ step: "error", message: rejected.map(([n, r]) => `${n}: ${r}`).join("\n") })
    const supabase = getBrowserSupabase()
    if (!supabase) return setUpload({ step: "error", message: t.docs.noSupabase })
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) return setUpload({ step: "error", message: t.docs.noSession })
    setUpload({ step: "working", label: t.docs.uploading })
    const { failed } = await uploadCaseDocuments(supabase, token, caseId, files, (label) => setUpload({ step: "working", label }), t.docs)
    setUpload(failed.length > 0 ? { step: "error", message: failed.join("\n") } : { step: "idle" })
  }

  return (
    <Section id="documents-title" title={t.docs.title} count={documents.length}>
      {/* pt-1 leaves room for the hover lift inside the horizontal scroller. */}
      <ul className="flex gap-3 overflow-x-auto pt-1 pb-2">
        {documents.map((d) => (
          <li key={d.id} className="shrink-0">
            <button
              type="button"
              onClick={() => setOpenDoc(d)}
              className="group flex w-32 flex-col gap-1.5 rounded-lg text-start"
            >
              <Thumbnail doc={d} />
              <span dir="auto" className="block truncate text-[13px] font-medium text-ink">
                {d.normalized_name}
              </span>
              <span className="block truncate text-[12px] text-ink-muted">{d.doc_type ? docKind(d.doc_type) : t.docs.notClassified}</span>
            </button>
          </li>
        ))}
        {!isFixture && (
          <li className="shrink-0">
            <button
              type="button"
              disabled={upload.step === "working"}
              onClick={() => inputRef.current?.click()}
              className="flex h-40 w-32 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong bg-paper text-sm text-ink-muted transition-colors duration-150 hover:border-ink hover:text-ink disabled:opacity-60"
            >
              {upload.step === "working" ? <LoaderCircle aria-hidden className="size-5 motion-safe:animate-spin" /> : <Plus aria-hidden className="size-5" />}
              <span role={upload.step === "working" ? "status" : undefined} className="px-2 text-center">
                {upload.step === "working" ? upload.label : t.docs.add}
              </span>
            </button>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={ACCEPTED_MIME_TYPES.join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-label={t.docs.add}
              onChange={(e) => {
                void onFiles(e.target.files)
                e.target.value = ""
              }}
            />
          </li>
        )}
      </ul>
      {documents.length === 0 && <p className="mt-1 text-sm text-ink-muted">{t.docs.empty}</p>}
      {upload.step === "error" && (
        <p role="alert" className="mt-2 flex items-start gap-2 text-sm whitespace-pre-line text-danger">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {upload.message}
        </p>
      )}
      <DocumentPreviewSheet doc={openDoc} onClose={() => setOpenDoc(null)} />
    </Section>
  )
}

function isImage(doc: DocumentRow): boolean {
  return Boolean(doc.mime_type?.startsWith("image/")) || /\.(png|jpe?g|webp)$/i.test(doc.storage_path ?? "")
}

type Thumb = { status: "loading" } | { status: "none" } | { status: "ready"; url: string }

function Thumbnail({ doc }: { doc: DocumentRow }) {
  const [thumb, setThumb] = useState<Thumb>(doc.storage_path && isImage(doc) ? { status: "loading" } : { status: "none" })
  useEffect(() => {
    if (!doc.storage_path || !isImage(doc)) return
    const supabase = getBrowserSupabase()
    if (!supabase) return queueMicrotask(() => setThumb({ status: "none" }))
    let live = true
    void createDocumentUrl(supabase, doc.storage_path).then((r) => {
      if (live) setThumb(r.ok ? { status: "ready", url: r.value } : { status: "none" })
    })
    return () => {
      live = false
    }
  }, [doc])

  // Lifts slightly on hover and keyboard focus (transform only when motion is allowed).
  const frame =
    "h-40 w-32 overflow-hidden rounded-lg border border-line bg-surface transition-[border-color,transform] duration-200 ease-out group-hover:border-ink/45 group-focus-visible:border-ink/45 motion-safe:group-hover:-translate-y-1 motion-safe:group-focus-visible:-translate-y-1"
  if (thumb.status === "loading") return <Skeleton className="h-40 w-32 rounded-lg" />
  if (thumb.status === "none") {
    return (
      <span className={`${frame} flex items-center justify-center text-ink-muted`}>
        <FileText aria-hidden className="size-7" />
      </span>
    )
  }
  return (
    <span className={`${frame} block`}>
      {/* Signed, short-lived URL: next/image would cache it past its expiry. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={thumb.url} alt="" className="size-full object-cover object-top" />
    </span>
  )
}
