"use client"

// The one upload flow for case documents: each file goes to the private bucket with the
// paralegal's own session, then registerDocuments records them (FAKE, checked against storage).
// Used by the New case sheet and the workspace's "+ Add document".

import type { SupabaseClient } from "@supabase/supabase-js"
import { registerDocuments } from "@/app/cases/actions"
import { DOCS_BUCKET } from "@/lib/queries/cases.ts"
import { ACCEPTED_MIME_TYPES, documentStoragePath } from "@/lib/queries/new-case.ts"

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
}

/** Uploads and registers `files` on a case. Returns one message per file (or step) that did not go through. */
export async function uploadCaseDocuments(
  supabase: SupabaseClient,
  token: string,
  caseId: string,
  files: File[],
  onStep: (label: string) => void,
  /** Progress wording in the interface language; English by default. */
  words: { uploadingOf: (i: number, n: number) => string; recording: string } = {
    uploadingOf: (i, n) => `Uploading ${i} of ${n}…`,
    recording: "Recording the documents…",
  }
): Promise<{ failed: string[] }> {
  const uploaded: { id: string; fileName: string; mimeType: (typeof ACCEPTED_MIME_TYPES)[number]; sha256: string }[] = []
  const failed: string[] = []
  for (const [i, file] of files.entries()) {
    onStep(words.uploadingOf(i + 1, files.length))
    const id = crypto.randomUUID()
    const mimeType = file.type as (typeof ACCEPTED_MIME_TYPES)[number]
    const path = documentStoragePath(caseId, id, mimeType)
    // The user's own session: the storage policy lets paralegals upload to this private bucket.
    const { error } = await supabase.storage.from(DOCS_BUCKET).upload(path, file, { contentType: mimeType, upsert: false })
    if (error) failed.push(`${file.name}: ${error.message}`)
    else uploaded.push({ id, fileName: file.name, mimeType, sha256: await sha256Hex(file) })
  }
  if (uploaded.length > 0) {
    onStep(words.recording)
    const registered = await registerDocuments(token, { caseId, documents: uploaded })
    if (!registered.ok) failed.push(registered.error)
  }
  return { failed }
}
