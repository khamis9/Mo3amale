"use client"

import { useEffect, useState } from "react"
import type { Progress } from "@/lib/queries/progress.ts"

const POLL_MS = 1500

/** While `active`, polls Barry's steps and plan on this case every 1.5 s; null otherwise. */
export function useBarryProgress(caseId: string, active: boolean): Progress | null {
  const [progress, setProgress] = useState<Progress | null>(null)
  useEffect(() => {
    if (!active) {
      queueMicrotask(() => setProgress(null))
      return
    }
    // A little before now: the request is saved and the run starts a moment after the click.
    const since = new Date(Date.now() - 5000).toISOString()
    let stopped = false
    const poll = async () => {
      try {
        const res = await fetch(`/ask/progress?case=${encodeURIComponent(caseId)}&since=${encodeURIComponent(since)}`, { cache: "no-store" })
        if (res.ok && !stopped) setProgress((await res.json()) as Progress)
      } catch {
        // A missed poll is fine: the next one catches up.
      }
    }
    void poll()
    const t = setInterval(poll, POLL_MS)
    return () => {
      stopped = true
      clearInterval(t)
    }
  }, [caseId, active])
  return progress
}
