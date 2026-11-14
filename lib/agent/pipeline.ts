// Runs one case through every stage in order (PLAN.md section 4). Knows no
// transaction type: categories, models and thresholds all come from config.
// Writes one runs row per run (CLAUDE.md rule 4) and never completes a case.

import { UNKNOWN_CATEGORY, type LoadedConfig } from "../config/schema.ts";
import { createLlmClient } from "../llm/client.ts";
import type { LlmProvider } from "../llm/types.ts";
import { fail, ok, type Result } from "../result.ts";
import { decideOutcome, type Outcome } from "./outcome.ts";
import { classifyStage } from "./stages/classify.ts";
import { readStage } from "./stages/read.ts";
import { briefStage, checkStage, draftStage, extractStage, investigateStage } from "./stages/stubs.ts";
import type { CaseState, RunContext, Stage, StageName, StageResults } from "./stages/types.ts";
import type { CaseStore } from "./store.ts";

export const RUNNABLE_STATUSES = ["QUEUED", "REVIEWING", "NEEDS_CLARIFICATION"] as const;

/** Every stage, in order. The only list of stages in the pipeline. */
const STAGES = [readStage, classifyStage, extractStage, checkStage, investigateStage, briefStage, draftStage] as const;

/** With no category there is nothing to check or draft: only the brief runs after classify. */
const RUN_WITHOUT_CATEGORY: readonly StageName[] = ["read", "classify", "brief"];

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

  const usage = { tokensIn: 0, tokensOut: 0, costUsd: 0 };
  const client = createLlmClient(config.pipeline, providers, (u) => {
    usage.tokensIn += u.tokensIn;
    usage.tokensOut += u.tokensOut;
    usage.costUsd += u.costUsd;
  });
  if (!client.ok) return client;

  const started = await store.startRun(caseId, client.value.modelLabel());
  if (!started.ok) return started;
  const runId = started.value;
  const startedAt = Date.now();

  try {
    if (record.status !== "REVIEWING") {
      const moved = await store.advanceStatus(caseId, "REVIEWING");
      if (!moved.ok) return moved;
    }

    const ctx: RunContext = { config, llm: client.value, loadDocumentBytes: (d) => store.loadDocumentBytes(d) };
    const state: CaseState = { case: record, documents, results: {} };
    const stages: PipelineSummary["stages"] = [];
    let category: string = UNKNOWN_CATEGORY;

    for (const stage of STAGES as readonly Stage<StageName>[]) {
      if (category === UNKNOWN_CATEGORY && !RUN_WITHOUT_CATEGORY.includes(stage.name)) {
        stages.push({ name: stage.name, status: "skipped" });
        continue;
      }

      const result = await stage.run(state, ctx);
      if (!result.ok) {
        await store.saveStageResult({ caseId, runId, stage: stage.name, status: "failed", data: {}, error: result.error });
        await store.audit(caseId, "pipeline_failed", { runId, stage: stage.name, error: result.error });
        return fail(`stage ${stage.name} failed: ${result.error}`);
      }
      (state.results as Record<string, unknown>)[stage.name] = result.value;
      stages.push({ name: stage.name, status: result.value.status });
      const saved = await store.saveStageResult({
        caseId, runId, stage: stage.name, status: result.value.status, data: result.value.data, error: null,
      });
      if (!saved.ok) return saved;

      if (stage.name === "classify") {
        category = (state.results as StageResults).classify?.data.category ?? UNKNOWN_CATEGORY;
        const set = await store.setCategory(caseId, category === UNKNOWN_CATEGORY ? null : category);
        if (!set.ok) return set;
      }
    }

    const outcome = decideOutcome(state.results);
    const next = outcome === "READY" ? "READY_TO_DRAFT" : outcome === "BLOCKED" ? "NEEDS_CLARIFICATION" : null;
    if (next) {
      const moved = await store.advanceStatus(caseId, next);
      if (!moved.ok) return moved;
    }
    await store.audit(caseId, "pipeline_finished", { runId, outcome, category });
    return ok({ runId, outcome, category, stages, usage: { ...usage } });
  } finally {
    await store.finishRun(runId, { ...usage, minutes: (Date.now() - startedAt) / 60000 });
  }
}
