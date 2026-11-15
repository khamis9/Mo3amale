// SAMPLE eval data, invented for the demo UI. Not measured. Shown only under a "Sample data" banner.

import type { EvalCaseResult, EvalHuman, EvalRun } from "./eval-types.ts"

const CATEGORIES = ["general_judicial_poa", "special_poa", "company_formation", "inheritance_deed", "partition_contract"] as const

type Row = [passed: boolean, human: EvalHuman, costUsd: number, durationSec: number, failures: string[]]

function build(rows: Row[]): EvalCaseResult[] {
  return rows.map(([passed, human, costUsd, durationSec, failures], i) => ({
    caseId: `SAMPLE-${String(i + 1).padStart(4, "0")}`,
    category: CATEGORIES[Math.floor(i / 2)],
    passed, human, costUsd, durationSec, failures, isFake: true,
  }))
}

export const FIXTURE_EVAL_RUNS: EvalRun[] = [
  { label: "baseline", ranAt: "2026-11-12T09:00:00Z", model: "sample-model", cases: build([
    [true, "policy_approval", 0.0041, 6, []], [false, "agent_could_not", 0.0023, 9, ["field:registry_id"]],
    [true, "policy_approval", 0.0040, 5, []], [false, "agent_could_not", 0.0044, 11, ["status"]],
    [false, "agent_could_not", 0.0045, 12, ["usage_unknown"]], [true, "legal_escalation", 0.0042, 7, []],
    [true, "policy_approval", 0.0039, 6, []], [false, "agent_could_not", 0.0046, 10, ["field:date"]],
    [true, "legal_escalation", 0.0041, 8, []], [false, "agent_could_not", 0.0043, 9, ["flag:missing_document"]],
  ]) },
  { label: "v2-prompt", ranAt: "2026-11-13T09:00:00Z", model: "sample-model", cases: build([
    [true, "policy_approval", 0.0041, 6, []], [true, "legal_escalation", 0.0023, 5, []],
    [true, "policy_approval", 0.0040, 5, []], [false, "agent_could_not", 0.0044, 11, ["status"]],
    [true, "policy_approval", 0.0045, 7, []], [true, "legal_escalation", 0.0042, 7, []],
    [true, "policy_approval", 0.0039, 6, []], [false, "agent_could_not", 0.0046, 10, ["field:date"]],
    [true, "legal_escalation", 0.0041, 8, []], [true, "policy_approval", 0.0043, 6, []],
  ]) },
  { label: "v4-json", ranAt: "2026-11-14T09:00:00Z", model: "sample-model", cases: build([
    [true, "policy_approval", 0.0041, 6, []], [true, "legal_escalation", 0.0023, 5, []],
    [true, "policy_approval", 0.0040, 5, []], [true, "policy_approval", 0.0044, 6, []],
    [true, "policy_approval", 0.0045, 7, []], [true, "legal_escalation", 0.0042, 7, []],
    [true, "policy_approval", 0.0039, 6, []], [false, "agent_could_not", 0.0046, 10, ["field:date"]],
    [true, "legal_escalation", 0.0041, 8, []], [true, "policy_approval", 0.0043, 6, []],
  ]) },
]
