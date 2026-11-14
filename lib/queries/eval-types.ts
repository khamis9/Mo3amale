// Shapes for the /eval proof page. One EvalRun = one labelled execution of the eval suite.
// Today no table holds these (see eval.ts); the backend must write this shape.

/** Why a human was (or was not) needed on a case. */
export const EVAL_HUMAN = ["none", "policy_approval", "legal_escalation", "agent_could_not"] as const
export type EvalHuman = (typeof EVAL_HUMAN)[number]

export interface EvalCaseResult {
  caseId: string
  category: string
  passed: boolean
  /** policy_approval = by design, legal_escalation = correct hand-off, agent_could_not = failure. */
  human: EvalHuman
  /** Measured from run_calls (sum of cost_usd for the run). null = usage unknown, never 0. */
  costUsd: number | null
  /** null = not recorded by the eval output. */
  durationSec: number | null
  /** Failed checks from evaluateResult, e.g. "field:deceased_name". Empty when passed. */
  failures: string[]
  /** true for synthetic FAKE cases (always true until real files are used). */
  isFake: boolean
}

export interface EvalRun {
  /** Run label, one chart point per label (e.g. "baseline", "v4-json"). */
  label: string
  ranAt: string
  model: string
  cases: EvalCaseResult[]
}

export interface EvalData {
  source: "fixture" | "files"
  runs: EvalRun[]
}
