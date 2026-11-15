// Loads eval runs for /eval from committed eval/results/*.json (written by `npm run eval:export`).
// Falls back to the SAMPLE fixture only when that folder has no results.

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { z } from "zod"
import { FIXTURE_EVAL_RUNS } from "./eval-fixture.ts"
import { EVAL_HUMAN } from "./eval-types.ts"
import type { EvalData, EvalRun } from "./eval-types.ts"

const RESULTS_DIR = join(process.cwd(), "eval", "results")

const runSchema = z.object({
  label: z.string(),
  ranAt: z.string(),
  model: z.string(),
  cases: z.array(z.object({
    caseId: z.string(),
    category: z.string(),
    passed: z.boolean(),
    human: z.enum(EVAL_HUMAN),
    costUsd: z.number().nullable(),
    durationSec: z.number().nullable(),
    failures: z.array(z.string()),
    isFake: z.boolean(),
  })),
})

function readRuns(): EvalRun[] {
  let files: string[]
  try { files = readdirSync(RESULTS_DIR).filter((f) => f.endsWith(".json")) } catch { return [] }
  const runs: EvalRun[] = []
  for (const f of files) {
    try {
      const parsed = runSchema.safeParse(JSON.parse(readFileSync(join(RESULTS_DIR, f), "utf8")))
      if (parsed.success) runs.push(parsed.data)
    } catch { /* unreadable file: skip, never crash the page */ }
  }
  return runs.sort((a, b) => Date.parse(a.ranAt) - Date.parse(b.ranAt))
}

/** Eval runs oldest to newest, plus where they came from. */
export function loadEvalData(): EvalData {
  const runs = readRuns()
  return runs.length ? { source: "files", runs } : { source: "fixture", runs: FIXTURE_EVAL_RUNS }
}
