// What the pipeline needs from storage, as an interface. The Supabase
// implementation lives in lib/supabase/case-store.ts; tests use createMemoryStore().

import type { CaseStatus } from "../case-status.ts";
import { fail, ok, type Result } from "../result.ts";
import type { BriefRecord } from "./brief-record.ts";
import type { RunStatus, UsageStatus } from "./run-status.ts";
import type { CaseRecord, DocumentRecord, StageName } from "./stages/types.ts";

export interface StageResultRow {
  caseId: string;
  runId: string;
  stage: StageName;
  status: "done" | "stub" | "failed";
  data: unknown;
  error: string | null;
}

/** What a finished run writes to its runs row (CLAUDE.md rule 4). */
export interface RunTotals {
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  minutes: number;
  status: RunStatus;
  usageStatus: UsageStatus;
  configVersion: string | null; // "<playbook>@<version>" the run used, null with no category
  result: Record<string, unknown>; // outcome summary, or the error
}

export interface CaseStore {
  loadCase(caseId: string): Promise<Result<{ case: CaseRecord; documents: DocumentRecord[] }>>;
  loadDocumentBytes(doc: DocumentRecord): Promise<Result<Uint8Array>>;
  /** Inserts a runs row; returns its id. */
  startRun(caseId: string, modelLabel: string): Promise<Result<string>>;
  finishRun(runId: string, totals: RunTotals): Promise<Result<void>>;
  setCategory(caseId: string, slug: string | null): Promise<Result<void>>;
  /** Reversible status moves only (the DB refuses COMPLETED here). */
  advanceStatus(caseId: string, status: CaseStatus): Promise<Result<void>>;
  saveStageResult(row: StageResultRow): Promise<Result<void>>;
  /** Saves the next brief version and its citations together; returns the brief id. */
  saveBrief(caseId: string, runId: string, record: BriefRecord): Promise<Result<string>>;
  audit(caseId: string, eventType: string, detail: Record<string, unknown>): Promise<Result<void>>;
}

export interface MemoryStore extends CaseStore {
  runs: { id: string; modelLabel: string; totals: RunTotals | null }[];
  stageResults: StageResultRow[];
  briefs: { id: string; caseId: string; runId: string; record: BriefRecord }[];
  audits: { eventType: string; detail: Record<string, unknown> }[];
  statusChanges: CaseStatus[];
  current(): CaseRecord;
}

/** In-memory store for tests. Exposes everything that was written. */
export function createMemoryStore(seed: {
  case: CaseRecord;
  documents: DocumentRecord[];
  files?: Record<string, Uint8Array>;
}): MemoryStore {
  let record = { ...seed.case };
  const done = ok(undefined);
  const store: MemoryStore = {
    runs: [],
    stageResults: [],
    briefs: [],
    audits: [],
    statusChanges: [],
    current: () => record,
    async loadCase(caseId) {
      return caseId === record.id ? ok({ case: record, documents: seed.documents }) : fail(`case ${caseId} not found`);
    },
    async loadDocumentBytes(doc) {
      const bytes = doc.storagePath ? seed.files?.[doc.storagePath] : undefined;
      return bytes ? ok(bytes) : fail(`file ${doc.storagePath} not found`);
    },
    async startRun(_caseId, modelLabel) {
      const id = `run-${store.runs.length + 1}`;
      store.runs.push({ id, modelLabel, totals: null });
      return ok(id);
    },
    async finishRun(runId, totals) {
      const run = store.runs.find((r) => r.id === runId);
      if (!run) return fail(`run ${runId} not found`);
      run.totals = totals;
      return done;
    },
    async setCategory(_caseId, slug) {
      record = { ...record, mo3amleType: slug };
      return done;
    },
    async advanceStatus(_caseId, status) {
      if (status === "COMPLETED") return fail("COMPLETED requires an approved action");
      record = { ...record, status };
      store.statusChanges.push(status);
      return done;
    },
    async saveStageResult(row) {
      store.stageResults.push(row);
      return done;
    },
    async saveBrief(caseId, runId, record) {
      const id = `brief-${store.briefs.length + 1}`;
      store.briefs.push({ id, caseId, runId, record });
      return ok(id);
    },
    async audit(_caseId, eventType, detail) {
      store.audits.push({ eventType, detail });
      return done;
    },
  };
  return store;
}
