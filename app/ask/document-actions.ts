"use server"

import { z } from "zod"
import { createServiceClient } from "@/lib/supabase/server"
import { fail, ok, type Result } from "@/lib/result"

// The documents of one case for /ask, each with a short-lived signed URL from the
// private bucket (never a public URL or a raw path). Same access as /ask's other actions.

const BUCKET = "case-files"
const SIGNED_URL_SECONDS = 600 // long enough to look at during a session

export interface AskDocument {
  id: string
  fileName: string
  kind: string
  mimeType: string | null
  url: string | null // null when the file can't be signed
}

/** The case's documents with preview URLs, oldest first. */
export async function listCaseDocumentsAction(caseId: string): Promise<Result<AskDocument[]>> {
  const id = z.uuid().safeParse(caseId)
  if (!id.success) return fail("Invalid case.")
  let db
  try {
    db = createServiceClient()
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err))
  }
  const docs = await db.from("documents").select("id, kind, file_name, storage_path, mime_type, created_at").eq("case_id", id.data).order("created_at")
  if (docs.error) return fail(docs.error.message)
  const out: AskDocument[] = []
  for (const d of docs.data ?? []) {
    let url: string | null = null
    if (d.storage_path) {
      const signed = await db.storage.from(BUCKET).createSignedUrl(d.storage_path as string, SIGNED_URL_SECONDS)
      url = signed.data?.signedUrl ?? null
    }
    out.push({ id: d.id as string, fileName: (d.file_name as string | null) ?? "document", kind: d.kind as string, mimeType: (d.mime_type as string | null) ?? null, url })
  }
  return ok(out)
}
