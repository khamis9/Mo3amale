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
import { createCase } from "@/app/cases/actions"
import {
  ACCEPTED_MIME_TYPES,
  MAX_FILES,
  NEW_CASE_CATEGORIES,
  SELECTABLE_CATEGORIES,
  fileRejection,
  type NewCaseCategory,
} from "@/lib/queries/new-case.ts"
import { uploadCaseDocuments } from "./upload-documents"
import { useT } from "./i18n"

type Phase = { step: "idle" } | { step: "working"; label: string } | { step: "error"; message: string; caseId?: string }

/**
 * "New case" dialog: creates a FAKE case, uploads its files to the private bucket, then opens it.
 * `triggerVariant` lets a screen that already has its crimson action show the trigger as outline.
 */
export function NewCaseSheet({
  triggerVariant = "default",
  triggerClassName,
  triggerLabel,
}: {
  triggerVariant?: "default" | "outline"
  triggerClassName?: string
  /** The trigger's text (the workspace passes it in the interface language). */
  triggerLabel?: string
}) {
  const router = useRouter()
  const { t, lang } = useT()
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
      const code = fileRejection(f)
      if (code) errors.push(`${f.name}: ${t.docs.reject[code]}`)
      else accepted.push(f)
    }
    setFiles((prev) => {
      const next = [...prev, ...accepted]
      if (next.length > MAX_FILES) errors.push(t.newCase.tooMany(MAX_FILES))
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
    if (!supabase) return setPhase({ step: "error", message: t.docs.noSupabase })
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) return setPhase({ step: "error", message: t.docs.noSession })
    if (files.length === 0) return setPhase({ step: "error", message: t.newCase.addOne })

    setPhase({ step: "working", label: t.newCase.creating })
    const created = await createCase(token, { clientName, category, note: note || undefined })
    if (!created.ok) return setPhase({ step: "error", message: created.error })
    const caseId = created.value.id

    const { failed } = await uploadCaseDocuments(supabase, token, caseId, files, (label) => setPhase({ step: "working", label }), t.docs)
    if (failed.length > 0) {
      return setPhase({ step: "error", message: t.newCase.partial(failed.join("\n")), caseId })
    }
    setOpen(false)
    router.push(`/workspace?case=${encodeURIComponent(caseId)}`)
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
        <Button variant={triggerVariant} className={triggerClassName}>
          <Plus aria-hidden />
          {triggerLabel ?? t.newCase.title}
        </Button>
      </SheetTrigger>
      <SheetContent className="sm:max-w-lg">
        <form onSubmit={onSubmit} className="flex h-full flex-col">
          <SheetHeader>
            <SheetTitle>{t.newCase.title}</SheetTitle>
            <SheetDescription>{t.newCase.description}</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-6 py-5">
            <div className="flex flex-col gap-2">
              <Label htmlFor="client-name">{t.newCase.client}</Label>
              <Input id="client-name" value={clientName} onChange={(e) => setClientName(e.target.value)} required minLength={2} maxLength={200} disabled={working} />
            </div>

            <fieldset className="flex flex-col gap-2" disabled={working}>
              <legend className="mb-2 text-sm font-medium text-ink">{t.newCase.category}</legend>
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
                    {/* The category's name in the interface language first, the other language after it. */}
                    <span className="min-w-0 flex-1">
                      {lang === "ar" ? (
                        <>
                          {c.ar} <span lang="en" dir="ltr" className="text-ink-muted">· {c.en}</span>
                        </>
                      ) : (
                        <>
                          {c.en} <span lang="ar" dir="rtl" className="text-ink-muted">· {c.ar}</span>
                        </>
                      )}
                    </span>
                    {!selectable && <span className="text-[13px] whitespace-nowrap">{t.newCase.noPlaybook}</span>}
                  </label>
                )
              })}
            </fieldset>

            <div className="flex flex-col gap-2">
              <Label htmlFor="case-note">{t.newCase.note}</Label>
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
              <span className="text-sm font-medium text-ink">{t.newCase.files}</span>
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
                <span>{t.newCase.drop}</span>
                <Button type="button" variant="outline" size="sm" disabled={working} onClick={() => inputRef.current?.click()}>
                  {t.newCase.choose}
                </Button>
                <input
                  ref={inputRef}
                  type="file"
                  multiple
                  accept={ACCEPTED_MIME_TYPES.join(",")}
                  className="sr-only"
                  tabIndex={-1}
                  aria-label={t.newCase.choose}
                  onChange={(e) => {
                    addFiles(e.target.files)
                    e.target.value = ""
                  }}
                />
              </div>
              <p className="text-[13px] text-ink-muted">{t.newCase.accepted}</p>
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
                      <span className="text-[13px] text-ink-muted tabular-nums">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={working}
                        onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                      >
                        <X aria-hidden />
                        <span className="sr-only">{t.newCase.remove(f.name)}</span>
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
                  <Button type="button" variant="outline" size="sm" onClick={() => router.push(`/workspace?case=${encodeURIComponent(phase.caseId ?? "")}`)}>
                    {t.newCase.open}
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
              {t.newCase.create}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
