"use server"

// Server actions for creating a FAKE case from the UI.
// Why server-side: the paralegal (authenticated role) has SELECT only on cases and
// documents; INSERT is granted to the agent identity alone (init migration). So each
// action first proves the caller is a signed-in paralegal with their own session, then
// writes as the agent. The service-role key stays in lib/supabase/server.ts, on the server.
// Files are uploaded by the browser with the user's session (storage policy allows it).

import { requireParalegal } from "@/app/_lib/paralegal-session"
import { createServiceClient } from "@/lib/supabase/server.ts"
import { DOCS_BUCKET } from "@/lib/queries/cases.ts"
import { NewCaseInput, NewDocumentsInput, documentStoragePath, newFakeReference, SELECTABLE_CATEGORIES } from "@/lib/queries/new-case.ts"
import { fail, ok, type Result } from "@/lib/result"

/** Creates one FAKE case (is_fake is enforced by a CHECK). Returns its id and reference. */
export async function createCase(accessToken: string, input: unknown): Promise<Result<{ id: string; reference: string }>> {
  const session = await requireParalegal(accessToken)
  if (!session.ok) return session
  const parsed = NewCaseInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid case details.")
  if (!SELECTABLE_CATEGORIES.includes(parsed.data.category)) return fail("This category has no verified playbook yet.")

  const agent = createServiceClient()
  // A reference collision is astronomically unlikely, but retry once rather than fail.
  for (let attempt = 0; attempt < 2; attempt++) {
    const reference = newFakeReference(new Date())
    const { data, error } = await agent
      .from("cases")
      .insert({
        reference,
        client_name: parsed.data.clientName,
        mo3amle_type: parsed.data.category,
        summary: parsed.data.note || null,
        is_fake: true,
      })
      .select("id, reference")
      .single()
    if (!error) {
      await agent.from("audit_events").insert({
        case_id: data.id,
        event_type: "case_created_from_ui",
        detail: { by_user: session.value.userId },
      })
      return ok({ id: data.id as string, reference: data.reference as string })
    }
    if (error.code !== "23505") return fail(error.message, error.code)
  }
  return fail("Could not create a unique case reference. Try again.")
}

/**
 * Records document rows for files the browser already uploaded. Every file must exist
 * in the private bucket under this case's folder; otherwise nothing is recorded.
 */
export async function registerDocuments(accessToken: string, input: unknown): Promise<Result<{ count: number }>> {
  const session = await requireParalegal(accessToken)
  if (!session.ok) return session
  const parsed = NewDocumentsInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid document list.")
  const { caseId, documents } = parsed.data

  // The case must be visible to this paralegal (RLS), read with their own session.
  const visible = await session.value.client.from("cases").select("id").eq("id", caseId).maybeSingle()
  if (visible.error) return fail(visible.error.message, visible.error.code)
  if (!visible.data) return fail("Case not found.")

  const listed = await session.value.client.storage.from(DOCS_BUCKET).list(caseId, { limit: 1000 })
  if (listed.error) return fail(listed.error.message)
  const present = new Set((listed.data ?? []).map((o) => `${caseId}/${o.name}`))
  const rows = documents.map((d) => ({
    id: d.id,
    case_id: caseId,
    kind: "unclassified",
    file_name: d.fileName,
    storage_path: documentStoragePath(caseId, d.id, d.mimeType),
    mime_type: d.mimeType,
    sha256: d.sha256,
    is_fake: true,
  }))
  const missing = rows.filter((r) => !present.has(r.storage_path))
  if (missing.length > 0) return fail(`${missing.length} file(s) were not found in storage: ${missing.map((m) => m.file_name).join(", ")}`)

  const { error } = await createServiceClient().from("documents").insert(rows)
  if (error) return fail(error.message, error.code)
  return ok({ count: rows.length })
}
