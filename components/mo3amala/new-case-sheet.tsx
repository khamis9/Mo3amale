"use client"

import { useRef, useState, type DragEvent, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { CircleAlert, FileText, LoaderCircle, Plus, Upload, X } from "lucide-react"
import { cn } from "cn"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { getBrowserSupabase } from "@/app/_lib/supabase-browser"
import { createCase, registerDocuments } from "@/app/cases/actions"
import { DOCS_BUCKET } from "@/lib/queries/cases.ts"
import {
  ACCEPTED_MIME_TYPES,
  MAX_FILES,
  NEW_CASE_CATEGORIES,
  SELECTABLE_CATEGORIES,
  documentStoragePath,
  rejectFileReason,
  type NewCaseCategory,
} from "@/lib/queries/new-case.ts"

type Phase = { step: "idle" } | { step: "working"; label: string } | { step: "error"; message: string; caseId?: string }

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
}

/** "New case" dialog: creates a FAKE case, uploads its files to the private bucket, then opens it. */
export function NewCaseSheet() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [clientName, setClientName] = useState("")
  const [category, setCategory] = useState<NewCaseCategory>("inheritance_deed")
  const [note, setNote] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const [fileErrors, setFileErrors] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const [phase, setPhase] = useState<Phase>({ step: "idle" })
  const inputRef = useRef<HTMLInputElement>(null)
  const working = phase.step === "working"

  function addFiles(list: FileList | null) {
    if (!list) return
    const accepted: File[] = []
    const errors: string[] = []
    for (const f of Array.from(list)) {
      const reason = rejectFileReason(f)
      if (reason) errors.push(`${f.name}: ${reason}`)
      else accepted.push(f)
    }
    setFiles((prev) => {
      const next = [...prev, ...accepted]
      if (next.length > MAX_FILES) errors.push(`At most ${MAX_FILES} files per case.`)
      return next.slice(0, MAX_FILES)
    })
    setFileErrors(errors)
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragging(false)
    if (!working) addFiles(e.dataTransfer.files)
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (working) return
    const supabase = getBrowserSupabase()
    if (!supabase) return setPhase({ step: "error", message: "Supabase is not configured for this environment." })
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) return setPhase({ step: "error", message: "Sign in again: no session." })
    if (files.length === 0) return setPhase({ step: "error", message: "Add at least one file." })

    setPhase({ step: "working", label: "Creating the case…" })
    const created = await createCase(token, { clientName, category, note: note || undefined })
    if (!created.ok) return setPhase({ step: "error", message: created.error })
    const caseId = created.value.id

    const uploaded: { id: string; fileName: string; mimeType: (typeof ACCEPTED_MIME_TYPES)[number]; sha256: string }[] = []
    const failed: string[] = []
    for (const [i, file] of files.entries()) {
      setPhase({ step: "working", label: `Uploading ${i + 1} of ${files.length}…` })
      const id = crypto.randomUUID()
      const mimeType = file.type as (typeof ACCEPTED_MIME_TYPES)[number]
      const path = documentStoragePath(caseId, id, mimeType)
      // The user's own session: the storage policy lets paralegals upload to this private bucket.
      const { error } = await supabase.storage.from(DOCS_BUCKET).upload(path, file, { contentType: mimeType, upsert: false })
      if (error) failed.push(`${file.name}: ${error.message}`)
      else uploaded.push({ id, fileName: file.name, mimeType, sha256: await sha256Hex(file) })
    }

    if (uploaded.length > 0) {
      setPhase({ step: "working", label: "Recording the documents…" })
      const registered = await registerDocuments(token, { caseId, documents: uploaded })
      if (!registered.ok) failed.push(registered.error)
    }
    if (failed.length > 0) {
      return setPhase({ step: "error", message: `The case was created, but some files did not go through:\n${failed.join("\n")}`, caseId })
    }
    setOpen(false)
    router.push(`/cases/${caseId}`)
  }

  function reset(nextOpen: boolean) {
    if (working) return
    setOpen(nextOpen)
    if (!nextOpen) {
      setClientName("")
      setNote("")
      setFiles([])
      setFileErrors([])
      setPhase({ step: "idle" })
    }
  }

  return (
    <Sheet open={open} onOpenChange={reset}>
      <SheetTrigger asChild>
        <Button>
          <Plus aria-hidden />
          New case
        </Button>
      </SheetTrigger>
      <SheetContent className="sm:max-w-lg">
        <form onSubmit={onSubmit} className="flex h-full flex-col">
          <SheetHeader>
            <SheetTitle>New case</SheetTitle>
            <SheetDescription>Demo only: use FAKE names and documents. The case is labeled FAKE.</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-6 py-5">
            <div className="flex flex-col gap-2">
              <Label htmlFor="client-name">Client name</Label>
              <Input id="client-name" value={clientName} onChange={(e) => setClientName(e.target.value)} required minLength={2} maxLength={200} disabled={working} />
            </div>

            <fieldset className="flex flex-col gap-2" disabled={working}>
              <legend className="mb-2 text-sm font-medium text-ink">Category</legend>
              {NEW_CASE_CATEGORIES.map((c) => {
                const selectable = SELECTABLE_CATEGORIES.includes(c.slug)
                return (
                  <label
                    key={c.slug}
                    className={cn(
                      "flex items-center gap-3 rounded-lg border border-line px-3 py-2.5 text-sm",
                      selectable ? "cursor-pointer bg-surface has-checked:border-ink" : "cursor-not-allowed bg-paper text-ink-muted"
                    )}
                  >
                    <input type="radio" name="category" value={c.slug} checked={category === c.slug} disabled={!selectable} onChange={() => setCategory(c.slug)} className="accent-ink" />
                    <span className="min-w-0 flex-1">
                      {c.en} <span lang="ar" dir="rtl" className="text-ink-muted">· {c.ar}</span>
                    </span>
                    {!selectable && <span className="text-[13px] whitespace-nowrap">No verified playbook yet</span>}
                  </label>
                )
              })}
            </fieldset>

            <div className="flex flex-col gap-2">
              <Label htmlFor="case-note">Note (optional)</Label>
              <textarea
                id="case-note"
                dir="auto"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={2000}
                rows={3}
                disabled={working}
                className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-ink-muted disabled:opacity-60"
              />
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-ink">Files</span>
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center text-sm text-ink-muted",
                  dragging ? "border-ink bg-paper-deep" : "border-line-strong bg-paper"
                )}
              >
                <Upload aria-hidden className="size-5" />
                <span>Drop JPG or PNG photos here</span>
                <Button type="button" variant="outline" size="sm" disabled={working} onClick={() => inputRef.current?.click()}>
                  Choose files
                </Button>
                <input
                  ref={inputRef}
                  type="file"
                  multiple
                  accept={ACCEPTED_MIME_TYPES.join(",")}
                  className="sr-only"
                  tabIndex={-1}
                  aria-label="Choose files"
                  onChange={(e) => {
                    addFiles(e.target.files)
                    e.target.value = ""
                  }}
                />
              </div>
              <p className="text-[13px] text-ink-muted">Accepted: JPG, PNG (up to 20 MB each).</p>
              {fileErrors.length > 0 && (
                <ul className="text-[13px] text-danger">
                  {fileErrors.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              )}
              {files.length > 0 && (
                <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
                  {files.map((f, i) => (
                    <li key={`${f.name}-${i}`} className="flex items-center gap-2 px-3 py-2 text-sm">
                      <FileText aria-hidden className="size-4 shrink-0 text-ink-muted" />
                      <span dir="auto" className="min-w-0 flex-1 truncate">
                        {f.name}
                      </span>
                      <span className="text-[13px] text-ink-muted">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={working}
                        onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                      >
                        <X aria-hidden />
                        <span className="sr-only">Remove {f.name}</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {phase.step === "error" && (
              <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-danger/30 bg-danger-tint p-4">
                <p className="flex items-start gap-2 text-sm whitespace-pre-line text-danger">
                  <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  {phase.message}
                </p>
                {phase.caseId && (
                  <Button type="button" variant="outline" size="sm" onClick={() => router.push(`/cases/${phase.caseId}`)}>
                    Open the case
                  </Button>
                )}
              </div>
            )}
          </SheetBody>
          <SheetFooter className="items-center">
            {working && (
              <Badge variant="neutral" role="status">
                <LoaderCircle aria-hidden className="animate-spin" />
                {phase.label}
              </Badge>
            )}
            <Button type="submit" disabled={working || phase.step === "error" && Boolean(phase.caseId)}>
              Create case
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
