"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { SupabaseClient } from "@supabase/supabase-js"
import { getBrowserSupabase } from "@/app/_lib/supabase-browser"
import { getBrief } from "@/lib/queries/brief.ts"
import type { BriefView } from "@/lib/queries/brief-types.ts"
import { getCaseDetail, listCases } from "@/lib/queries/cases.ts"
import { getThread, type Thread } from "@/lib/queries/thread.ts"
import { FIXTURE_BRIEF, FIXTURE_DETAIL, FIXTURE_LIST_ITEM, fixturesEnabled } from "@/lib/queries/fixture.ts"
import type { CaseDetail, CaseListItem } from "@/lib/queries/types.ts"
import type { Result } from "@/lib/result"

export type Load<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "signed-out" }
  | { status: "ready"; data: T }

export interface Watch {
  table: string
  filter?: string
}

/**
 * Loads data with the browser (anon + user session) client and refetches silently
 * whenever one of the watched tables changes (Supabase Realtime).
 */
export function useLive<T>(
  load: (supabase: SupabaseClient) => Promise<Result<T>>,
  offline: () => T | null,
  watch: Watch[],
  key: string
): { state: Load<T>; retry: () => void; refresh: () => void } {
  const [state, setState] = useState<Load<T>>({ status: "loading" })
  const loadRef = useRef(load)
  const offlineRef = useRef(offline)
  const watchRef = useRef(watch)
  useEffect(() => {
    loadRef.current = load
    offlineRef.current = offline
    watchRef.current = watch
  })

  const run = useCallback(async (mode: "initial" | "retry" | "silent") => {
    const silent = mode === "silent"
    if (mode === "retry") setState({ status: "loading" })
    const supabase = getBrowserSupabase()
    const demo = offlineRef.current()
    if (!supabase) {
      setState(demo ? { status: "ready", data: demo } : { status: "error", message: "Supabase is not configured for this environment." })
      return
    }
    const { data: session } = await supabase.auth.getSession()
    if (!session.session && !demo) {
      setState({ status: "signed-out" })
      return
    }
    const res = await loadRef.current(supabase)
    if (!res.ok) {
      // On a silent refresh keep showing what we have; the next change retries.
      if (!silent) setState({ status: "error", message: res.error })
      return
    }
    setState({ status: "ready", data: res.value })
  }, [])

  useEffect(() => {
    queueMicrotask(() => void run("initial"))
    const supabase = getBrowserSupabase()
    if (!supabase) return
    const channel = supabase.channel(`live-${key}-${Math.random().toString(36).slice(2)}`)
    for (const w of watchRef.current) {
      channel.on("postgres_changes", { event: "*", schema: "public", table: w.table, ...(w.filter ? { filter: w.filter } : {}) }, () => {
        void run("silent")
      })
    }
    channel.subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [run, key])

  // refresh: refetch without a loading flash (e.g. right after the user's own write).
  return { state, retry: () => void run("retry"), refresh: () => void run("silent") }
}

export function useCaseList() {
  return useLive<CaseListItem[]>(
    (sb) => listCases(sb),
    () => (fixturesEnabled() ? [FIXTURE_LIST_ITEM] : null),
    [{ table: "cases" }, { table: "documents" }, { table: "checks" }, { table: "exceptions" }],
    "cases"
  )
}

export function useCaseDetail(id: string) {
  return useLive<CaseDetail | null>(
    (sb) => getCaseDetail(sb, id),
    () => (fixturesEnabled() && id === FIXTURE_DETAIL.id ? FIXTURE_DETAIL : null),
    [
      { table: "cases", filter: `id=eq.${id}` },
      { table: "documents", filter: `case_id=eq.${id}` },
      { table: "checks", filter: `case_id=eq.${id}` },
      { table: "exceptions", filter: `case_id=eq.${id}` },
      { table: "agent_events", filter: `case_id=eq.${id}` },
    ],
    `case-${id}`
  )
}

/** Latest brief of a case (null while Barry has not written one), refreshed when briefs or citations change. */
export function useBrief(caseId: string) {
  return useLive<BriefView | null>(
    (sb) => getBrief(sb, caseId),
    () => (fixturesEnabled() && caseId === FIXTURE_BRIEF.caseId ? FIXTURE_BRIEF : null),
    [{ table: "briefs", filter: `case_id=eq.${caseId}` }, { table: "citations" }],
    `brief-${caseId}`
  )
}

/** Barry's conversation and memory on a case, refreshed when either changes. */
export function useThread(caseId: string) {
  return useLive<Thread>(
    (sb) => getThread(sb, caseId),
    () => null,
    [
      { table: "barry_messages", filter: `case_id=eq.${caseId}` },
      { table: "case_memory", filter: `case_id=eq.${caseId}` },
    ],
    `thread-${caseId}`
  )
}
