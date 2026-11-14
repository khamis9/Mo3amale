// Runs one case through every stage in order (PLAN.md section 4). Knows no
// transaction type: categories, models and thresholds all come from config.
// Writes one runs row per run (CLAUDE.md rule 4) and never completes a case.

import { UNKNOWN_CATEGORY, type LoadedConfig } from "../config/schema.ts";
import { createLlmClient } from "../llm/client.ts";
import type { LlmProvider } from "../llm/types.ts";
import { fail, ok, type Result } from "../result.ts";
import { toBriefRecord } from "./brief-record.ts";
import { decideOutcome, type Outcome } from "./outcome.ts";
import { runStatusFor, usageStatusFor } from "./run-status.ts";
import { classifyStage } from "./stages/classify.ts";
import { readStage } from "./stages/read.ts";
import { extractStage } from "./stages/extract.ts";
import { checkStage } from "./stages/check.ts";
import { briefStage } from "./stages/brief.ts";
import { draftStage } from "./stages/draft.ts";
import { investigateStage } from "./stages/stubs.ts";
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
  const calls = { billedCalls: 0, unknownCalls: 0 };
  const client = createLlmClient(
    config.pipeline,
    providers,
    (u) => {
      calls.billedCalls++;
      usage.tokensIn += u.tokensIn;
      usage.tokensOut += u.tokensOut;
      usage.costUsd += u.costUsd;
    },
    () => calls.unknownCalls++,
  );
  if (!client.ok) return client;

  const started = await attempt(() => store.startRun(caseId, client.value.modelLabel()));
  if (!started.ok) return started;
  const runId = started.value;
  const startedAt = Date.now();
  const progress: Progress = { stage: null, category: null };

  // Everything after startRun: a failure (returned or thrown) is recorded, then the run is closed.
  let result = await attempt(() =>
    execute({ caseId, runId, record, documents, config, llm: client.value, store, usage, progress }),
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
      usageStatus: usageStatusFor(calls),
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
    const result = await stage.run(state, ctx);
    if (!result.ok) return result;
    (state.results as Record<string, unknown>)[stage.name] = result.value;
    stages.push({ name: stage.name, status: result.value.status });
    const saved = await store.saveStageResult({
      caseId, runId, stage: stage.name, status: result.value.status, data: result.value.data, error: null,
    });
    if (!saved.ok) return saved;

    if (stage.name === "brief") {
      const record = toBriefRecord((state.results as StageResults).brief!.data, () => crypto.randomUUID());
      if (!record.ok) return record;
      const stored = await store.saveBrief(caseId, runId, record.value);
      if (!stored.ok) return stored;
    }
    progress.stage = null;

    if (stage.name === "classify") {
      category = (state.results as StageResults).classify?.data.category ?? UNKNOWN_CATEGORY;
      const set = await store.setCategory(caseId, category === UNKNOWN_CATEGORY ? null : category);
      if (!set.ok) return set;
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

/** Runs fn and turns a thrown exception into a failed Result. */
async function attempt<T>(fn: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await fn();
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}
