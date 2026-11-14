// Pure maths for the /eval page: pass rates, human counts, cost. No I/O.

import type { EvalCaseResult, EvalRun } from "./eval-types.ts"

export interface PassRate { passed: number; total: number }

/** Passed / total for a list of cases. */
export function passRate(cases: EvalCaseResult[]): PassRate {
  return { passed: cases.filter((c) => c.passed).length, total: cases.length }
}

/** Distinct categories across all runs, in first-seen order. */
export function categoriesOf(runs: EvalRun[]): string[] {
  return [...new Set(runs.flatMap((r) => r.cases.map((c) => c.category)))]
}

/** One chart series per category: a pass rate per run label (null when the run had no case of it). */
export function seriesByCategory(runs: EvalRun[]): { category: string; points: (PassRate | null)[] }[] {
  return categoriesOf(runs).map((category) => ({
    category,
    points: runs.map((r) => {
      const own = r.cases.filter((c) => c.category === category)
      return own.length ? passRate(own) : null
    }),
  }))
}

export interface HumanCounts { policyApprovals: number; legalEscalations: number; agentCouldNot: number }

/** The three human counts of one run. */
export function humanCounts(run: EvalRun): HumanCounts {
  const n = (h: string) => run.cases.filter((c) => c.human === h).length
  return { policyApprovals: n("policy_approval"), legalEscalations: n("legal_escalation"), agentCouldNot: n("agent_could_not") }
}

/** Mean measured AI cost per case; null when any case has unknown cost (never treated as 0). */
export function aiCostPerCase(run: EvalRun): number | null {
  if (run.cases.length === 0 || run.cases.some((c) => c.costUsd === null)) return null
  return run.cases.reduce((sum, c) => sum + (c.costUsd as number), 0) / run.cases.length
}

/** Human cost per file from config; null until both figures are confirmed by the lawyer. */
export function humanCostPerFile(minutes: number | null, hourlyRateUsd: number | null): number | null {
  return minutes === null || hourlyRateUsd === null ? null : (minutes / 60) * hourlyRateUsd
}

/** Real vs FAKE case counts of a run. */
export function realVsFake(run: EvalRun): { real: number; fake: number } {
  const fake = run.cases.filter((c) => c.isFake).length
  return { real: run.cases.length - fake, fake }
}
