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
import { guardNote, screenText, type Screening } from "./guard.ts";
import type { Plan } from "./plan.ts";
import { storeStageEffects } from "./stage-effects.ts";
import { briefStage } from "./stages/brief.ts";
import { checkStage } from "./stages/check.ts";
import { classifyStage } from "./stages/classify.ts";
import { draftStage } from "./stages/draft.ts";
import { extractStage } from "./stages/extract.ts";
import { investigateStage } from "./stages/investigate.ts";
import { readStage } from "./stages/read.ts";
import type { CaseState, RunContext, Stage, StageName, StageOutput, StageResults, StageStatus } from "./stages/types.ts";
import type { CaseStore } from "./store.ts";
import { documentCacheKey } from "./document-cache.ts";
import { verifyFacts, type RawFact } from "./facts.ts";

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
  const saved = await recordStage(stage.name, result.value, state, store, ids);
  return saved.ok ? ok(result.value.status) : saved;
}

/** Saves one stage's output: into the run's state, its stage_results row, its side records, and the category after classify. */
export async function recordStage<N extends StageName>(name: N, output: StageOutput<N>, state: CaseState, store: CaseStore, ids: RunIds): Promise<Result<void>> {
  (state.results as Record<string, unknown>)[name] = output;
  const saved = await store.saveStageResult({ ...ids, stage: name, status: output.status, data: output.data, error: null });
  if (!saved.ok) return saved;
  const effects = await storeStageEffects(name, state.results as StageResults, ids, store);
  if (!effects.ok) return effects;
  if (name === "classify") {
    const category = state.results.classify?.data.category ?? UNKNOWN_CATEGORY;
    const set = await store.setCategory(ids.caseId, category === UNKNOWN_CATEGORY ? null : category);
    if (!set.ok) return set;
  }
  return ok(undefined);
}

/** Longest transcript kept for one document. */
const MAX_TRANSCRIPT_CHARS = 20_000;
const TranscriptSchema = z.object({ text: z.string().max(MAX_TRANSCRIPT_CHARS) });

/** The category classify settled on, or "unknown" (also before classify has run). */
export function categoryOf(state: CaseState): string {
  return state.results.classify?.data.category ?? UNKNOWN_CATEGORY;
}

export interface Workspace {
  cacheFacts(documentId: string, facts: RawFact[]): Promise<Result<void>>;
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
  /** Saves an output Barry's tools built for a stage (e.g. his brief) as if that stage had run. */
  record<N extends StageName>(name: N, output: StageOutput<N>): Promise<Result<void>>;
  /** What screening found in a document's text, for Barry to see beside it (null = screened, looks clean). */
  guardNote(documentId: string): string | null;
  /** Runs `name` and every earlier stage it still lacks. Fails if the stage can't run without a category. */
  ensure(name: StageName): Promise<Result<void>>;
  /** The stage currently running, for failure reports. */
  running(): StageName | null;
}

/** Transcripts already read, by document id and file: a document's file never changes, so a later request
 *  on the same case skips the vision call. Lives as long as the server process. */
const TRANSCRIPTS = new Map<string, string>();
/** Screening results, keyed like TRANSCRIPTS: the same text is never screened twice in this process. */
const SCREENINGS = new Map<string, Screening>();

/** A workspace over one case for one run. `transcriptCache` defaults to the process-wide one; tests pass their own. */
export function createWorkspace(
  state: CaseState,
  ctx: RunContext,
  store: CaseStore,
  ids: RunIds,
  memory: MatterMemory = { messages: [], items: [] },
  transcriptCache: Map<string, string> = TRANSCRIPTS,
  screeningCache: Map<string, Screening> = SCREENINGS,
): Workspace {
  let current: StageName | null = null;
  const screenings = new Map<string, Result<Screening>>(); // this run, by document id

  /** Screens a document's text once per run (once per process when it passes), and records a flag. */
  const screen = async (documentId: string, key: string, text: string): Promise<void> => {
    if (screenings.has(documentId)) return;
    const known = screeningCache.get(key);
    const g = ctx.config.pipeline.guard;
    const result = known ? ok(known) : await screenText(ctx.llm, text, { flagAt: g.flag_at, chunkChars: g.chunk_chars });
    screenings.set(documentId, result);
    if (result.ok) screeningCache.set(key, result.value);
    // Best effort, like Barry's other progress events: a failed audit write must not stop the run.
    if (!result.ok) {
      await store.audit(ids.caseId, "prompt_guard_unavailable", { runId: ids.runId, documentId, error: result.error }).catch(() => undefined);
    } else if (result.value.flagged) {
      await store.audit(ids.caseId, "prompt_injection_flagged", { runId: ids.runId, documentId, score: result.value.score, chunks: result.value.chunks }).catch(() => undefined);
    }
  };
  const ws: Workspace = {
    async cacheFacts(documentId, facts) {
      const doc = state.documents.find((d) => d.id === documentId);
      const text = ws.transcripts.get(documentId);
      if (!doc || text === undefined || !store.saveDocumentCache) return ok(undefined);
      return store.saveDocumentCache(ids.caseId, ids.runId, { key: documentCacheKey(doc, ctx.config.pipeline), documentId, text, facts });
    },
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
      const key = documentCacheKey(doc, ctx.config.pipeline);
      if (store.loadDocumentCache) {
        const saved = await store.loadDocumentCache(ids.caseId, key);
        if (!saved.ok) return saved;
        if (saved.value && saved.value.documentId === doc.id) {
          transcriptCache.set(key, saved.value.text);
          if (saved.value.facts) ws.facts.set(doc.id, verifyFacts(saved.value.facts, { id: doc.id, name: doc.fileName ?? doc.id, text: saved.value.text }));
        }
      }
      const known = transcriptCache.get(key);
      if (known !== undefined) {
        ws.transcripts.set(doc.id, known);
        await screen(doc.id, key, known);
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
      if (store.saveDocumentCache) {
        const saved = await store.saveDocumentCache(ids.caseId, ids.runId, { key, documentId: doc.id, text: answer.value.text });
        if (!saved.ok) return saved;
      }
      await screen(doc.id, key, answer.value.text);
      return ok(answer.value.text);
    },
    guardNote: (documentId) => guardNote(screenings.get(documentId)),
    memory,
    async remember(item) {
      const saved = await store.saveMemory(ids.caseId, ids.runId, item);
      if (saved.ok) ws.memory = { ...ws.memory, items: [...ws.memory.items, { ...item, createdAt: new Date().toISOString() }] };
      return saved;
    },
    running: () => current,
    record: (name, output) => recordStage(name, output, state, store, ids),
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
