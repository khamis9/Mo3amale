// Loads eval runs for /eval. No table holds eval results yet (they live in gitignored
// output/evals/*.json, EVALUATION.md and the runs/run_calls tables, which carry no label,
// category or pass/fail), so this returns the SAMPLE fixture.
// TODO(_eval): backend writes one eval_runs / eval_case_results row set per EvalRun (see eval-types.ts), then read it here.

import { FIXTURE_EVAL_RUNS } from "./eval-fixture.ts"
import type { EvalData } from "./eval-types.ts"

/** Eval runs oldest to newest, plus where they came from. */
export function loadEvalData(): EvalData {
  return { source: "fixture", runs: FIXTURE_EVAL_RUNS }
}
