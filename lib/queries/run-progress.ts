// Pure view logic for Barry's live progress on a case: friendly text per pipeline
// stage, derived only from what the database recorded (runs + stage_results).
// A "stub" stage is shown as "Not built yet" and never as passed (CLAUDE.md rule 5).

/** Mirrors STAGE_NAMES in lib/agent/stages/types.ts (the pipeline order). */
export const RUN_STAGES = ["read", "classify", "extract", "check", "investigate", "brief", "draft"] as const;
export type RunStage = (typeof RUN_STAGES)[number];

export const STAGE_LABELS: Record<RunStage, { doing: string; title: string }> = {
  read: { doing: "Reading the documents", title: "Read the documents" },
  classify: { doing: "Working out the transaction type", title: "Transaction type" },
  extract: { doing: "Pulling out names, dates and numbers", title: "Key details" },
  check: { doing: "Checking the file against the playbook", title: "Checks" },
  investigate: { doing: "Looking into what didn't add up", title: "Follow-ups" },
  brief: { doing: "Writing the brief", title: "Brief" },
  draft: { doing: "Drafting messages for your approval", title: "Drafts" },
};

export interface RunRow {
  id: string;
  case_id: string;
  started_at: string;
  ended_at: string | null;
}

export interface StageResultRow {
  id: string;
  run_id: string;
  stage: string;
  status: "done" | "stub" | "failed";
  data: unknown;
  error: string | null;
  created_at: string;
}

export type StepState = "done" | "stub" | "failed" | "working" | "waiting" | "skipped";

export const STEP_WORDS: Record<StepState, string> = {
  done: "Done",
  stub: "Not built yet",
  failed: "Failed",
  working: "Working…",
  waiting: "Waiting",
  skipped: "Skipped",
};

export interface RunProgress {
  run: RunRow;
  active: boolean;
  steps: { stage: RunStage; state: StepState; error: string | null }[];
  /** The run's real error: a failed stage's error, or the pipeline_failed audit detail. */
  error: string | null;
  /** One line for BarryStatusLine. */
  line: string;
}

function isStage(s: string): s is RunStage {
  return (RUN_STAGES as readonly string[]).includes(s);
}

/** A classify result saying "unknown" means the pipeline skips extract..investigate and draft. */
function categoryUnknown(results: StageResultRow[]): boolean {
  const c = results.find((r) => r.stage === "classify");
  const data = c?.data as { category?: unknown } | undefined;
  return data?.category === "unknown";
}

// Mirrors RUN_WITHOUT_CATEGORY in lib/agent/pipeline.ts (display only; the pipeline decides).
const WITHOUT_CATEGORY: readonly RunStage[] = ["read", "classify", "brief"];

/**
 * Steps of one run from its recorded stage results. While the run is open, the first
 * stage without a result is "working"; once it is closed, stages without a result are
 * "skipped" (never reached, or skipped by the pipeline).
 */
export function deriveProgress(run: RunRow, results: StageResultRow[], pipelineError: string | null): RunProgress {
  const byStage = new Map<RunStage, StageResultRow>();
  for (const r of results) if (isStage(r.stage)) byStage.set(r.stage, r);
  const active = run.ended_at === null;
  const unknown = categoryUnknown(results);
  const failedRow = results.find((r) => r.status === "failed") ?? null;

  let workingAssigned = false;
  const steps = RUN_STAGES.map((stage) => {
    const row = byStage.get(stage);
    if (row) return { stage, state: row.status as StepState, error: row.error };
    if (unknown && !WITHOUT_CATEGORY.includes(stage)) return { stage, state: "skipped" as StepState, error: null };
    if (active && !failedRow && !workingAssigned) {
      workingAssigned = true;
      return { stage, state: "working" as StepState, error: null };
    }
    return { stage, state: (active ? "waiting" : "skipped") as StepState, error: null };
  });

  const error = failedRow?.error ?? pipelineError;
  const working = steps.find((s) => s.state === "working");
  const failedStep = steps.find((s) => s.state === "failed");
  let line: string;
  if (failedStep) line = `${STAGE_LABELS[failedStep.stage].title}: failed`;
  else if (error) line = "The run stopped with an error";
  else if (working) line = `${STAGE_LABELS[working.stage].doing}…`;
  else if (active) line = "Finishing up…";
  else {
    const stubs = steps.filter((s) => s.state === "stub").length;
    line = stubs > 0 ? `Run finished · ${stubs} ${stubs === 1 ? "step is" : "steps are"} not built yet` : "Run finished";
  }
  return { run, active, steps, error, line };
}
