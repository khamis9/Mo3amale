import "server-only"
import { after } from "next/server"
import { runCase } from "@/lib/agent/run-case.ts"

/**
 * Starts runCase() after the server action has responded, and remembers how the
 * launch went in this server process. Why: runCase can fail BEFORE it writes a runs
 * row (config, case status, provider setup); that error exists only here, so the
 * case page asks for it. Errors after the run starts are also in stage_results /
 * audit_events. Memory only: a restart forgets launches (the database does not).
 */
export type Launch =
  | { state: "running"; startedAt: number }
  | { state: "finished"; at: number }
  | { state: "failed"; at: number; error: string }

const launches = new Map<string, Launch>()

/** True while this process is running Barry on the case. */
export function isLaunchRunning(caseId: string): boolean {
  return launches.get(caseId)?.state === "running"
}

/** Last launch of the case in this process, or null. */
export function getLaunch(caseId: string): Launch | null {
  return launches.get(caseId) ?? null
}

/**
 * Marks the case as running synchronously (so a second click in this process is
 * refused at once), then runs the pipeline after the response is sent.
 */
export function launchRun(caseId: string): void {
  launches.set(caseId, { state: "running", startedAt: Date.now() })
  after(async () => {
    try {
      const res = await runCase(caseId)
      launches.set(caseId, res.ok ? { state: "finished", at: Date.now() } : { state: "failed", at: Date.now(), error: res.error })
    } catch (err) {
      launches.set(caseId, { state: "failed", at: Date.now(), error: err instanceof Error ? err.message : String(err) })
    }
  })
}
