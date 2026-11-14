"use server"

import { z } from "zod"
import { askCase } from "@/lib/agent/run-case"
import { MAX_REQUEST_CHARS, type AskSummary } from "@/lib/agent/loop"
import { verifyParalegal } from "@/lib/supabase/paralegal-auth"
import { fail, type Result } from "@/lib/result"

const AskInput = z.object({
  caseId: z.uuid(),
  request: z.string().trim().min(1, "Write what you need from Barry.").max(MAX_REQUEST_CHARS),
})

/**
 * Gives Barry one request about a case. Reachable by direct POST, so it checks the
 * caller is a signed-in paralegal before anything runs.
 */
export async function askBarryAction(accessToken: string, caseId: string, request: string): Promise<Result<AskSummary>> {
  const input = AskInput.safeParse({ caseId, request })
  if (!input.success) return fail(input.error.issues[0]?.message ?? "Invalid request.")
  const who = await verifyParalegal(accessToken)
  if (!who.ok) return who
  return askCase(input.data.caseId, input.data.request, who.value)
}
