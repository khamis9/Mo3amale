"use client"

// The selected case: loads it once (detail, Barry's run, brief) and lays out the centre
// and Under the hood. Keyed by case id, so switching cases starts clean (skeletons, no stale run).

import { useEffect, useState } from "react"
import { TriangleAlert } from "lucide-react"
import { stageOf } from "@/lib/queries/run-progress.ts"
import { Button } from "@/components/ui/button"
import type { BriefView } from "@/lib/queries/brief-types.ts"
import type { CaseDetail } from "@/lib/queries/types.ts"
import { EmptyState } from "../empty-state"
import type { Load } from "../use-case-data"
import { useBarryRun, type BarryRun } from "../use-barry-run"
import { useBrief, useCaseDetail } from "../use-case-data"
import { CaseCenter } from "./case-center"
import { HoodPanel, useHoodOpen } from "./under-the-hood"
import { useT, type Dict } from "../i18n"
import { caseStateFor, CenterSkeleton, runStepDoing, type TopStatus } from "./shared"

// A run that has just been clicked shows a sliver of progress before its first step lands.
const MIN_PROGRESS = 0.05

/** Share of steps settled in the live run (0..1), or null when Barry is not running. */
function progressOf(run: BarryRun): number | null {
  if (!run.busy) return null
  const steps = run.progress?.active ? run.progress.steps : []
  if (steps.length === 0) return MIN_PROGRESS
  const settled = steps.filter((s) => s.state !== "working" && s.state !== "waiting").length
  return Math.max(MIN_PROGRESS, settled / steps.length)
}

/** Barry's line for the top bar, in his voice and the interface language: "is reading the documents…", "· Done". */
function topStatusOf(run: BarryRun, t: Dict): Omit<TopStatus, "caseState"> {
  const progress = progressOf(run)
  if (run.busy) {
    const doing = runStepDoing(run, t)
    return { line: doing ? t.top.doing(doing) : t.top.starting, active: true, progress }
  }
  const failed = run.progress?.steps.find((s) => s.state === "failed")
  if (failed) {
    const stage = stageOf(failed)
    return { line: t.top.failed(stage ? t.stage[stage].title : failed.title), active: false, progress }
  }
  if (run.error) return { line: t.top.stopped, active: false, progress }
  if (run.progress) {
    const stubs = run.progress.steps.filter((s) => s.state === "stub").length
    return { line: t.top.done, active: false, progress, note: stubs > 0 ? t.top.stubs(stubs) : undefined }
  }
  return { line: t.top.notRun, active: false, progress }
}

export interface CaseData {
  detail: CaseDetail
  brief: Load<BriefView | null>
  run: BarryRun
}

/** One case, centre + Under the hood. */
export function SelectedCase({ caseId, onStatus }: { caseId: string; onStatus: (s: TopStatus) => void }) {
  const detail = useCaseDetail(caseId)
  const brief = useBrief(caseId)
  const run = useBarryRun(caseId)
  const [hoodOpen, setHoodOpen] = useHoodOpen()
  // Below 1280px Under the hood is a drawer, opened from the case header.
  const [drawerOpen, setDrawerOpen] = useState(false)

  const { t } = useT()
  const { line, active, note, progress } = topStatusOf(run, t)
  const caseState = detail.state.status === "ready" && detail.state.data ? caseStateFor(detail.state.data, brief.state, run) : undefined
  useEffect(() => {
    onStatus({ line, active, note, progress, caseState })
  }, [onStatus, line, active, note, progress, caseState])

  if (detail.state.status === "loading") return <CenterSkeleton />
  if (detail.state.status === "error" || detail.state.status === "signed-out") {
    return (
      <div className="p-6">
        <EmptyState
          icon={<TriangleAlert aria-hidden className="size-10" />}
          title={t.page.caseError}
          description={detail.state.status === "error" ? detail.state.message : t.page.signInAgain}
          action={<Button onClick={detail.retry}>{t.page.tryAgain}</Button>}
        />
      </div>
    )
  }
  if (!detail.state.data) {
    return (
      <div className="p-6">
        <EmptyState title={t.page.notFound} description={t.page.notFoundBody} />
      </div>
    )
  }

  const data: CaseData = { detail: detail.state.data, brief: brief.state, run }
  return (
    <div className="flex min-h-0 flex-1">
      <CaseCenter data={data} onOpenHood={() => setDrawerOpen(true)} />
      <HoodPanel data={data} open={hoodOpen} onOpenChange={setHoodOpen} drawerOpen={drawerOpen} onDrawerOpenChange={setDrawerOpen} />
    </div>
  )
}
