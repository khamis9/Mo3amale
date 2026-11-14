"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { getBrowserSupabase } from "@/app/_lib/supabase-browser"
import { getRunLaunch, startRun } from "@/app/cases/[id]/actions"
import { getLatestRunProgress } from "@/lib/queries/runs.ts"
import type { RunProgress } from "@/lib/queries/run-progress.ts"
import { useLive } from "./use-case-data"

// Realtime may not be enabled for these tables yet, so poll while something is running.
const POLL_MS = 2000
// Clock skew allowance when matching a new runs row to the click that started it.
const CLICK_SKEW_MS = 30_000

async function accessToken(): Promise<string | null> {
  const supabase = getBrowserSupabase()
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

export interface BarryRun {
  progress: RunProgress | null
  /** True from the click until the run is closed: the button stays disabled. */
  busy: boolean
  /** The real error to show: the launch's own error, or the run's recorded error. */
  error: string | null
  start: () => void
}

/** Starts Barry on a case and follows the latest run live (runs + stage_results). */
export function useBarryRun(caseId: string): BarryRun {
  const { state, refresh } = useLive<RunProgress | null>(
    (sb) => getLatestRunProgress(sb, caseId),
    () => null,
    [
      { table: "runs", filter: `case_id=eq.${caseId}` },
      { table: "stage_results", filter: `case_id=eq.${caseId}` },
      { table: "audit_events", filter: `case_id=eq.${caseId}` },
    ],
    `run-${caseId}`
  )
  const progress = state.status === "ready" ? state.data : null
  const [clickedAt, setClickedAt] = useState<number | null>(null)
  const [launchError, setLaunchError] = useState<string | null>(null)
  const sending = useRef(false)

  // The click is "picked up" once a runs row started after it appears.
  const pickedUp = clickedAt !== null && progress !== null && new Date(progress.run.started_at).getTime() >= clickedAt - CLICK_SKEW_MS
  const waitingForPickup = clickedAt !== null && !pickedUp && launchError === null
  const active = Boolean(progress?.active && (clickedAt === null || pickedUp))
  const busy = waitingForPickup || active

  useEffect(() => {
    if (!busy && clickedAt === null) return
    const timer = setInterval(async () => {
      refresh()
      if (clickedAt === null) return
      // The run this click started is closed: the database is the record from here on.
      if (pickedUp && progress && !progress.active) {
        setClickedAt(null)
        return
      }
      const token = await accessToken()
      if (!token) return
      const launch = await getRunLaunch(token, caseId)
      // runCase failed before (or while) writing its runs row: show its own error.
      if (launch.ok && launch.value?.state === "failed" && launch.value.at >= clickedAt) {
        setLaunchError(launch.value.error)
        setClickedAt(null)
      }
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [busy, clickedAt, caseId, refresh, pickedUp, progress])

  const start = useCallback(() => {
    if (sending.current) return
    sending.current = true
    setLaunchError(null)
    void (async () => {
      try {
        const token = await accessToken()
        if (!token) {
          setLaunchError("Sign in again: no session.")
          return
        }
        const res = await startRun(token, caseId)
        if (!res.ok) setLaunchError(res.error)
        else setClickedAt(Date.now())
      } catch (err) {
        setLaunchError(err instanceof Error ? err.message : String(err))
      } finally {
        sending.current = false
        refresh()
      }
    })()
  }, [caseId, refresh])

  const runError = progress && (clickedAt === null || pickedUp) ? progress.error : null
  return { progress: clickedAt !== null && !pickedUp ? null : progress, busy, error: launchError ?? runError, start }
}
