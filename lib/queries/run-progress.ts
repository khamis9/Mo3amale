// Pure view logic for Barry's live progress on a case, derived only from what the
// database recorded. A Barry run (the agent loop) shows the steps he chose, from his
// barry_step audit events; a fixed-pipeline run (playground) shows its stages.
// A "stub" stage is shown as "Not built yet" and never as passed (CLAUDE.md rule 5).

import { OUTCOMES, type Outcome } from "../agent/outcome.ts";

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

/** One audit event of the run (oldest first). */
export interface RunEventRow {
  event_type: string;
  detail: Record<string, unknown>;
}

/** Audit events the panel reads: Barry's steps, how his run ended, and pipeline failures. */
export const RUN_EVENT_TYPES = ["barry_step", "barry_answered", "barry_failed", "pipeline_failed"] as const;

// "retried": a tool call that didn't work; the error went back to Barry, who carried on. Not a run failure.
export type StepState = "done" | "stub" | "failed" | "retried" | "working" | "waiting" | "skipped";

export const STEP_WORDS: Record<StepState, string> = {
  done: "Done",
  stub: "Not built yet",
  failed: "Failed",
  retried: "Didn't work, Barry adjusted",
  working: "Working…",
  waiting: "Waiting",
  skipped: "Skipped",
};

export interface RunStep {
  key: string;
  title: string;
  state: StepState;
  error: string | null;
}

export interface RunProgress {
  run: RunRow;
  active: boolean;
  steps: RunStep[];
  /** The run's real error: a failed stage's error, or the failure audit detail. */
  error: string | null;
  /** The case decision code made at the end of an intake run, if any. */
  outcome: Outcome | null;
  /** One line for BarryStatusLine. */
  line: string;
}

const OUTCOME_LINES: Record<Outcome, string> = {
  READY: "Run finished · the checks passed, ready to draft",
  BLOCKED: "Run finished · something is missing, see Barry's report",
  UNDETERMINED: "Run finished · for your review",
  NO_CATEGORY: "Run finished · for your review",
};

/** The fixed stage a step stands for (a fixed-pipeline run), or null for one of Barry's own steps.
 *  Lets a view use its own translated stage title where there is one, and Barry's title otherwise. */
export function stageOf(step: Pick<RunStep, "key">): RunStage | null {
  return isStage(step.key) ? step.key : null;
}

function isStage(s: string): s is RunStage {
  return (RUN_STAGES as readonly string[]).includes(s);
}

function isOutcome(s: unknown): s is Outcome {
  return typeof s === "string" && (OUTCOMES as readonly string[]).includes(s);
}

/** The run's failure message from its failure events, or null. */
function failureOf(events: RunEventRow[]): string | null {
  const failed = events.find((e) => e.event_type === "barry_failed" || e.event_type === "pipeline_failed");
  return typeof failed?.detail.error === "string" ? failed.detail.error : null;
}

/**
 * Progress of one run. `fallbackError` is used when the events carry none (e.g. a stale run).
 * A run with Barry's events, or with no stage results, is shown as Barry's steps.
 */
export function deriveProgress(run: RunRow, results: StageResultRow[], events: RunEventRow[], fallbackError: string | null = null): RunProgress {
  const barry = events.some((e) => e.event_type.startsWith("barry_")) || results.length === 0;
  return barry ? barrySteps(run, events, fallbackError) : pipelineStages(run, results, failureOf(events) ?? fallbackError);
}

/** Barry's run: one entry per step he took, plus "working" on the next while the run is open. */
function barrySteps(run: RunRow, events: RunEventRow[], fallbackError: string | null): RunProgress {
  const active = run.ended_at === null;
  const steps: RunStep[] = events
    .filter((e) => e.event_type === "barry_step")
    .map((e, i) => ({
      key: `step-${typeof e.detail.n === "number" ? e.detail.n : i + 1}`,
      title: String(e.detail.title ?? e.detail.tool ?? "Step"),
      state: e.detail.ok === true ? "done" : "retried",
      error: null,
    }));
  const error = failureOf(events) ?? fallbackError;
  const answered = events.find((e) => e.event_type === "barry_answered");
  const outcome = isOutcome(answered?.detail.outcome) ? answered.detail.outcome : null;

  if (active && !error) {
    steps.push({ key: "next", title: steps.length ? "Choosing the next step" : "Looking at the case", state: "working", error: null });
  }
  let line: string;
  if (error) line = "The run stopped with an error";
  else if (active) line = steps.length > 1 ? `${steps[steps.length - 2].title}. Choosing the next step…` : "Looking at the case…";
  else if (answered?.detail.stopped === "step_limit") line = "Run finished · Barry ran out of steps, see his report";
  else line = outcome ? OUTCOME_LINES[outcome] : "Run finished";
  return { run, active, steps, error, outcome, line };
}

/** A classify result saying "unknown" means the pipeline skips extract..investigate and draft. */
function categoryUnknown(results: StageResultRow[]): boolean {
  const c = results.find((r) => r.stage === "classify");
  const data = c?.data as { category?: unknown } | undefined;
  return data?.category === "unknown";
}

// Mirrors RUN_WITHOUT_CATEGORY in lib/agent/workspace.ts (display only; the pipeline decides).
const WITHOUT_CATEGORY: readonly RunStage[] = ["read", "classify", "brief"];

/**
 * A fixed-pipeline run: its stages from the recorded stage results. While the run is open,
 * the first stage without a result is "working"; once closed, stages without one are "skipped".
 */
function pipelineStages(run: RunRow, results: StageResultRow[], pipelineError: string | null): RunProgress {
  const byStage = new Map<RunStage, StageResultRow>();
  for (const r of results) if (isStage(r.stage)) byStage.set(r.stage, r);
  const active = run.ended_at === null;
  const unknown = categoryUnknown(results);
  const failedRow = results.find((r) => r.status === "failed") ?? null;

  let workingAssigned = false;
  const states = RUN_STAGES.map((stage): { stage: RunStage; state: StepState; error: string | null } => {
    const row = byStage.get(stage);
    if (row) return { stage, state: row.status, error: row.error };
    if (unknown && !WITHOUT_CATEGORY.includes(stage)) return { stage, state: "skipped", error: null };
    if (active && !failedRow && !workingAssigned) {
      workingAssigned = true;
      return { stage, state: "working", error: null };
    }
    return { stage, state: active ? "waiting" : "skipped", error: null };
  });

  const error = failedRow?.error ?? pipelineError;
  const working = states.find((s) => s.state === "working");
  const failedStep = states.find((s) => s.state === "failed");
  let line: string;
  if (failedStep) line = `${STAGE_LABELS[failedStep.stage].title}: failed`;
  else if (error) line = "The run stopped with an error";
  else if (working) line = `${STAGE_LABELS[working.stage].doing}…`;
  else if (active) line = "Finishing up…";
  else {
    const stubs = states.filter((s) => s.state === "stub").length;
    line = stubs > 0 ? `Run finished · ${stubs} ${stubs === 1 ? "step is" : "steps are"} not built yet` : "Run finished";
  }
  const steps = states.map((s) => ({ key: s.stage, title: STAGE_LABELS[s.stage].title, state: s.state, error: s.error }));
  return { run, active, steps, error, outcome: null, line };
}
