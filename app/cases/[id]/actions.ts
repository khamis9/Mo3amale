"use server"

// "Run Barry" for one case. startRun returns as soon as the run is scheduled; progress
// is read live from runs + stage_results. Never two runs at once: refused while this
// process is running the case, or while the database shows an open run for it.

import { requireParalegal } from "@/app/_lib/paralegal-session"
import { getLaunch, isLaunchRunning, launchRun, type Launch } from "@/app/_lib/run-launcher"
import { findOpenRun } from "@/lib/queries/runs.ts"
import { fail, ok, type Result } from "@/lib/result"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Schedules runCase(caseId) on the server and returns immediately. */
export async function startRun(accessToken: string, caseId: string): Promise<Result<{ scheduled: true }>> {
  if (typeof caseId !== "string" || !UUID.test(caseId)) return fail("Invalid case id.")
  const session = await requireParalegal(accessToken)
  if (!session.ok) return session

  if (isLaunchRunning(caseId)) return fail("Barry is already working on this case.", "RUN_ACTIVE")
  const open = await findOpenRun(session.value.client, caseId)
  if (!open.ok) return open
  if (open.value) return fail("Barry is already working on this case.", "RUN_ACTIVE")
  // Re-check with no await before launchRun: two clicks racing in this process can't both pass.
  if (isLaunchRunning(caseId)) return fail("Barry is already working on this case.", "RUN_ACTIVE")

  launchRun(caseId)
  return ok({ scheduled: true })
}

/** How the last launch of this case went in this server process (null if none). */
export async function getRunLaunch(accessToken: string, caseId: string): Promise<Result<Launch | null>> {
  if (typeof caseId !== "string" || !UUID.test(caseId)) return fail("Invalid case id.")
  const session = await requireParalegal(accessToken)
  if (!session.ok) return session
  return ok(getLaunch(caseId))
}
