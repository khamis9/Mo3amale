// Runs one case through every stage in order (PLAN.md section 4). Knows no
// transaction type: categories, models and thresholds all come from config.
// Writes one runs row per run (CLAUDE.md rule 4) and never completes a case.

import { UNKNOWN_CATEGORY, type LoadedConfig } from "../config/schema.ts";
import type { LlmProvider } from "../llm/types.ts";
import { fail, ok, type Result } from "../result.ts";
import { attempt, createMeteredClient } from "./meter.ts";
import { decideOutcome, type Outcome } from "./outcome.ts";
import { runStatusFor } from "./run-status.ts";
import type { CaseState, RunContext, Stage, StageName } from "./stages/types.ts";
import type { CaseStore } from "./store.ts";
import { categoryOf, executeStage, RUN_WITHOUT_CATEGORY, STAGES } from "./workspace.ts";

export const RUNNABLE_STATUSES = ["QUEUED", "REVIEWING", "NEEDS_CLARIFICATION"] as const;

export interface PipelineSummary {
  runId: string;
  outcome: Outcome;
  category: string;
  stages: { name: StageName; status: "done" | "stub" | "skipped" }[];
  usage: { tokensIn: number; tokensOut: number; costUsd: number };
}

export interface PipelineDeps {
  config: LoadedConfig;
  providers: LlmProvider[];
  store: CaseStore;
}

/** Runs the pipeline on one case. Failures are recorded in the store and returned, never thrown. */
export async function runPipeline(caseId: string, deps: PipelineDeps): Promise<Result<PipelineSummary>> {
  const { config, providers, store } = deps;

  const loaded = await store.loadCase(caseId);
  if (!loaded.ok) return loaded;
  const { case: record, documents } = loaded.value;
  if (!(RUNNABLE_STATUSES as readonly string[]).includes(record.status)) {
    return fail(`case ${record.reference} is ${record.status}; the pipeline does not run on it`);
  }

  const metered = createMeteredClient(config.pipeline, providers);
  if (!metered.ok) return metered;
  const { client, meter } = metered.value;
  const usage = meter.usage;

  const started = await attempt(() => store.startRun(caseId, client.modelLabel()));
  if (!started.ok) return started;
  const runId = started.value;
  const startedAt = Date.now();
  const progress: Progress = { stage: null, category: null };

  // Everything after startRun: a failure (returned or thrown) is recorded, then the run is closed.
  let result = await attempt(() =>
    execute({ caseId, runId, record, documents, config, llm: client, store, usage, progress }),
  );
  if (!result.ok) {
    // Best effort: the original failure is what the caller needs to see.
    const { stage } = progress;
    const error = result.error;
    if (stage) {
      await attempt(() => store.saveStageResult({ caseId, runId, stage, status: "failed", data: {}, error }));
      result = fail(`stage ${stage} failed: ${error}`, result.code);
    }
    await attempt(() => store.audit(caseId, "pipeline_failed", { runId, stage: stage ?? "pipeline", error }));
  }

  // CLAUDE.md rule 4: a run whose cost could not be recorded is not a success.
  const playbook = progress.category ? config.categories[progress.category] : undefined;
  const finished = await attempt(() =>
    store.finishRun(runId, {
      ...usage,
      minutes: (Date.now() - startedAt) / 60000,
      status: runStatusFor(result.ok ? { ok: true, outcome: result.value.outcome } : { ok: false }),
      usageStatus: meter.usageStatus(),
      configVersion: playbook ? `${playbook.key}@${playbook.version}` : null,
      result: result.ok
        ? { outcome: result.value.outcome, category: result.value.category, stages: result.value.stages }
        : { error: result.error },
    }),
  );
  if (!finished.ok) {
    const prior = result.ok ? "" : `${result.error}; `;
    return fail(`${prior}run ${runId} could not be recorded in runs: ${finished.error}`);
  }
  return result;
}

interface Progress {
  stage: StageName | null; // the stage whose work is not yet saved
  category: string | null; // set once classify picks a configured category
}

interface ExecuteArgs {
  caseId: string;
  runId: string;
  record: CaseState["case"];
  documents: CaseState["documents"];
  config: LoadedConfig;
  llm: RunContext["llm"];
  store: CaseStore;
  usage: PipelineSummary["usage"];
  progress: Progress;
}

/** The stages and status moves of one run. Returns the first failure; never records it itself. */
async function execute(a: ExecuteArgs): Promise<Result<PipelineSummary>> {
  const { caseId, runId, store, progress } = a;
  if (a.record.status !== "REVIEWING") {
    const moved = await store.advanceStatus(caseId, "REVIEWING");
    if (!moved.ok) return moved;
  }

  const ctx: RunContext = { config: a.config, llm: a.llm, loadDocumentBytes: (d) => store.loadDocumentBytes(d) };
  const state: CaseState = { case: a.record, documents: a.documents, results: {} };
  const stages: PipelineSummary["stages"] = [];
  let category: string = UNKNOWN_CATEGORY;

  for (const stage of STAGES as readonly Stage<StageName>[]) {
    if (category === UNKNOWN_CATEGORY && !RUN_WITHOUT_CATEGORY.includes(stage.name)) {
      stages.push({ name: stage.name, status: "skipped" });
      continue;
    }

    progress.stage = stage.name;
    const status = await executeStage(stage, state, ctx, store, { caseId, runId });
    if (!status.ok) return status;
    stages.push({ name: stage.name, status: status.value });
    progress.stage = null;

    if (stage.name === "classify") {
      category = categoryOf(state);
      if (category !== UNKNOWN_CATEGORY) progress.category = category;
    }
  }

  const outcome = decideOutcome(state.results);
  const next = outcome === "READY" ? "READY_TO_DRAFT" : outcome === "BLOCKED" ? "NEEDS_CLARIFICATION" : null;
  if (next) {
    const moved = await store.advanceStatus(caseId, next);
    if (!moved.ok) return moved;
  }
  const audited = await store.audit(caseId, "pipeline_finished", { runId, outcome, category });
  if (!audited.ok) return audited;
  return ok({ runId, outcome, category, stages, usage: { ...a.usage } });
}
