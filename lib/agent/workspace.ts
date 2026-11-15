// The case state one run builds up, and the single way a stage is run and saved.
// The fixed pipeline runs every stage through executeStage; Barry's tools ask the
// workspace to ensure a stage, which runs it (and what it depends on) at most once.

import { z } from "zod";
import { UNKNOWN_CATEGORY } from "../config/schema.ts";
import { generateJson } from "../llm/generate-json.ts";
import { fail, ok, type Result } from "../result.ts";
import type { Checklist } from "./checklist.ts";
import type { DocFact } from "./facts.ts";
import { buildTranscribePrompt, TRANSCRIBE_SYSTEM } from "./prompts.ts";
import type { MatterMemory, MemoryItem } from "./memory.ts";
import type { Plan } from "./plan.ts";
import { storeStageEffects } from "./stage-effects.ts";
import { briefStage } from "./stages/brief.ts";
import { checkStage } from "./stages/check.ts";
import { classifyStage } from "./stages/classify.ts";
import { draftStage } from "./stages/draft.ts";
import { extractStage } from "./stages/extract.ts";
import { investigateStage } from "./stages/investigate.ts";
import { readStage } from "./stages/read.ts";
import type { CaseState, RunContext, Stage, StageName, StageResults, StageStatus } from "./stages/types.ts";
import type { CaseStore } from "./store.ts";

/** Every stage, in order. The only list of stages: each depends only on the ones before it. */
export const STAGES = [readStage, classifyStage, extractStage, checkStage, investigateStage, briefStage, draftStage] as const;

/** With no category there is nothing to check or draft: only these stages run after classify. */
export const RUN_WITHOUT_CATEGORY: readonly StageName[] = ["read", "classify", "brief"];

export interface RunIds {
  caseId: string;
  runId: string;
}

/** Runs one stage and saves it: its stage_results row, its side records, and the category after classify. */
export async function executeStage(
  stage: Stage<StageName>,
  state: CaseState,
  ctx: RunContext,
  store: CaseStore,
  ids: RunIds,
): Promise<Result<StageStatus>> {
  const result = await stage.run(state, ctx);
  if (!result.ok) return result;
  (state.results as Record<string, unknown>)[stage.name] = result.value;
  const saved = await store.saveStageResult({ ...ids, stage: stage.name, status: result.value.status, data: result.value.data, error: null });
  if (!saved.ok) return saved;
  const effects = await storeStageEffects(stage.name, state.results as StageResults, ids, store);
  if (!effects.ok) return effects;
  if (stage.name === "classify") {
    const category = state.results.classify?.data.category ?? UNKNOWN_CATEGORY;
    const set = await store.setCategory(ids.caseId, category === UNKNOWN_CATEGORY ? null : category);
    if (!set.ok) return set;
  }
  return ok(result.value.status);
}

/** Longest transcript kept for one document. */
const MAX_TRANSCRIPT_CHARS = 20_000;
const TranscriptSchema = z.object({ text: z.string().max(MAX_TRANSCRIPT_CHARS) });

/** The category classify settled on, or "unknown" (also before classify has run). */
export function categoryOf(state: CaseState): string {
  return state.results.classify?.data.category ?? UNKNOWN_CATEGORY;
}

export interface Workspace {
  state: CaseState;
  /** The model and files of this run, for tools that call the model themselves. */
  ctx: RunContext;
  /** The case and run this workspace belongs to. */
  ids: RunIds;
  /** Full document texts read during this run, by document id. */
  transcripts: Map<string, string>;
  /** A document's full text, transcribed by the model at most once per run. */
  transcribe(documentId: string): Promise<Result<string>>;
  /** Facts read from each document during this run, by document id. */
  facts: Map<string, DocFact[]>;
  /** Barry's own checklist for this matter, once he has built one. */
  checklist: Checklist | null;
  /** Barry's plan for this request, if he made one. */
  plan: Plan | null;
  /** The matter's earlier conversation and remembered items (loaded before the run). */
  memory: MatterMemory;
  /** Saves one remembered item for this matter and adds it to memory. */
  remember(item: Omit<MemoryItem, "createdAt">): Promise<Result<void>>;
  /** Runs `name` and every earlier stage it still lacks. Fails if the stage can't run without a category. */
  ensure(name: StageName): Promise<Result<void>>;
  /** The stage currently running, for failure reports. */
  running(): StageName | null;
}

/** Transcripts already read, by document id and file: a document's file never changes, so a later request
 *  on the same case skips the vision call. Lives as long as the server process. */
const TRANSCRIPTS = new Map<string, string>();

/** A workspace over one case for one run. `transcriptCache` defaults to the process-wide one; tests pass their own. */
export function createWorkspace(
  state: CaseState,
  ctx: RunContext,
  store: CaseStore,
  ids: RunIds,
  memory: MatterMemory = { messages: [], items: [] },
  transcriptCache: Map<string, string> = TRANSCRIPTS,
): Workspace {
  let current: StageName | null = null;
  const ws: Workspace = {
    state,
    ctx,
    ids,
    transcripts: new Map(),
    facts: new Map(),
    checklist: null,
    plan: null,
    async transcribe(documentId) {
      const cached = ws.transcripts.get(documentId);
      if (cached !== undefined) return ok(cached);
      const doc = state.documents.find((d) => d.id === documentId);
      if (!doc) return fail(`no document "${documentId}" in this case. Ids: ${state.documents.map((d) => d.id).join(", ")}`);
      const key = `${doc.id} ${doc.storagePath ?? ""}`;
      const known = transcriptCache.get(key);
      if (known !== undefined) {
        ws.transcripts.set(doc.id, known);
        return ok(known);
      }
      if (!doc.storagePath || !doc.mimeType || !ctx.llm.supports("transcribe", doc.mimeType)) {
        return fail(`${doc.fileName ?? doc.id} can't be read: unsupported file type ${doc.mimeType ?? "unknown"}`);
      }
      const bytes = await ctx.loadDocumentBytes(doc);
      if (!bytes.ok) return fail(`${doc.fileName ?? doc.id} could not be loaded`);
      const answer = await generateJson(
        ctx.llm,
        {
          task: "transcribe",
          system: TRANSCRIBE_SYSTEM,
          prompt: buildTranscribePrompt(doc),
          attachments: [{ name: doc.fileName ?? doc.id, mimeType: doc.mimeType, data: bytes.value }],
        },
        TranscriptSchema,
      );
      if (!answer.ok) return answer;
      ws.transcripts.set(doc.id, answer.value.text);
      transcriptCache.set(key, answer.value.text);
      return ok(answer.value.text);
    },
    memory,
    async remember(item) {
      const saved = await store.saveMemory(ids.caseId, ids.runId, item);
      if (saved.ok) ws.memory = { ...ws.memory, items: [...ws.memory.items, { ...item, createdAt: new Date().toISOString() }] };
      return saved;
    },
    running: () => current,
    async ensure(name) {
      for (const stage of STAGES as readonly Stage<StageName>[]) {
        if (!state.results[stage.name]) {
          if (categoryOf(state) === UNKNOWN_CATEGORY && !RUN_WITHOUT_CATEGORY.includes(stage.name)) {
            if (stage.name === name) return fail(`${name} needs an office playbook, and this matter has none. Decide the requirements yourself with build_checklist.`);
            continue;
          }
          current = stage.name;
          const ran = await executeStage(stage, state, ctx, store, ids);
          if (!ran.ok) return ran;
          current = null;
        }
        if (stage.name === name) return ok(undefined);
      }
      return fail(`unknown stage ${name}`);
    },
  };
  return ws;
}
