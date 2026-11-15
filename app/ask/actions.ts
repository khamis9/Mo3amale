"use server"

import { z } from "zod"
import { askCase } from "@/lib/agent/run-case"
import { MAX_REQUEST_CHARS, type AskSummary } from "@/lib/agent/loop"
import { listCases } from "@/lib/queries/cases.ts"
import { getThread, type Thread } from "@/lib/queries/thread.ts"
import type { CaseListItem } from "@/lib/queries/types.ts"
import { createServiceClient } from "@/lib/supabase/server"
import { fail, type Result } from "@/lib/result"

// /ask is open: no sign-in. Reads go through the service client because RLS only
// admits paralegals. Nothing here verifies, approves or sends anything (rule 1 and 5).

const AskInput = z.object({
  caseId: z.uuid(),
  request: z.string().trim().min(1, "Write what you need from Barry.").max(MAX_REQUEST_CHARS),
})

function serviceClient() {
  try {
    return { ok: true as const, value: createServiceClient() }
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err))
  }
}

/** The cases Barry can be asked about. */
export async function listAskCasesAction(): Promise<Result<CaseListItem[]>> {
  const sb = serviceClient()
  return sb.ok ? listCases(sb.value) : sb
}

/** One case's conversation with Barry and his memory. */
export async function getAskThreadAction(caseId: string): Promise<Result<Thread>> {
  const id = z.uuid().safeParse(caseId)
  if (!id.success) return fail("Invalid case.")
  const sb = serviceClient()
  return sb.ok ? getThread(sb.value, id.data) : sb
}

/** A staff question about a case (/ask): answered read-only by the Q&A model, so it can't change the case.
 *  Runs with no paralegal identity (askedBy null). */
export async function askBarryAction(caseId: string, request: string): Promise<Result<AskSummary>> {
  const input = AskInput.safeParse({ caseId, request })
  if (!input.success) return fail(input.error.issues[0]?.message ?? "Invalid request.")
  return askCase(input.data.caseId, input.data.request, null, "qa")
}

/** An assignment for Barry (/yasser): case work on the reasoning model, with his drafting tools.
 *  Drafts are only drafts: nothing is sent, approved or completed (rule 1). */
export async function assignBarryAction(caseId: string, request: string): Promise<Result<AskSummary>> {
  const input = AskInput.safeParse({ caseId, request })
  if (!input.success) return fail(input.error.issues[0]?.message ?? "Invalid request.")
  return askCase(input.data.caseId, input.data.request, null, "work")
}
