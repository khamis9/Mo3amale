// What the pipeline needs from storage, as an interface. The Supabase
// implementation lives in lib/supabase/case-store.ts; tests use createMemoryStore().

import type { CaseStatus } from "../case-status.ts";
import { fail, ok, type Result } from "../result.ts";
import type { BriefRecord } from "./brief-record.ts";
import type { MatterMemory, MemoryItem, MessageRow } from "./memory.ts";
import type { RunStatus, UsageStatus } from "./run-status.ts";
import type { DocumentCache } from "./document-cache.ts";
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
  costUsd: number | null; // null = some call had no known price
  minutes: number;
  status: RunStatus;
  usageStatus: UsageStatus;
  configVersion: string | null; // "<playbook>@<version>" the run used, null with no category
  result: Record<string, unknown>; // outcome summary, or the error
}

export interface CaseStore {
  loadDocumentCache?(caseId: string, key: string): Promise<Result<DocumentCache | null>>;
  saveDocumentCache?(caseId: string, runId: string, entry: DocumentCache): Promise<Result<void>>;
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
  /** Files a PENDING approval for a human (CLAUDE.md rule 1), reusing an identical open one.
   *  Never approves or executes anything; returns the approval id. */
  requestApproval(caseId: string, request: ApprovalRequest): Promise<Result<string>>;
  audit(caseId: string, eventType: string, detail: Record<string, unknown>): Promise<Result<void>>;
  /** The matter's conversation (the latest `messages` turns) and everything Barry remembered, oldest first. */
  loadMemory(caseId: string, messages: number): Promise<Result<MatterMemory>>;
  /** Appends one turn of the conversation. */
  saveMessage(caseId: string, runId: string | null, message: Omit<MessageRow, "createdAt"> & { authorId: string | null }): Promise<Result<void>>;
  /** Appends one remembered item. Append-only: a correction is a new item. */
  saveMemory(caseId: string, runId: string, item: Omit<MemoryItem, "createdAt">): Promise<Result<void>>;
}

/** What a human is asked to approve. payload is exactly what will run if approved. */
export interface ApprovalRequest {
  action: "send_message";
  summary: string;
  payload: Record<string, unknown>;
}

export interface MemoryStore extends CaseStore {
  runs: { id: string; modelLabel: string; totals: RunTotals | null }[];
  stageResults: StageResultRow[];
  briefs: { id: string; caseId: string; runId: string; record: BriefRecord }[];
  approvals: (ApprovalRequest & { id: string; caseId: string; status: "pending" })[];
  audits: { eventType: string; detail: Record<string, unknown> }[];
  statusChanges: CaseStatus[];
  messages: (MessageRow & { runId: string | null; authorId: string | null })[];
  memory: MemoryItem[];
  current(): CaseRecord;
}

/** In-memory store for tests. Exposes everything that was written. */
export function createMemoryStore(seed: {
  case: CaseRecord;
  documents: DocumentRecord[];
  files?: Record<string, Uint8Array>;
  memory?: MatterMemory;
}): MemoryStore {
  let record = { ...seed.case };
  const done = ok(undefined);
  const store: MemoryStore = {
    runs: [],
    stageResults: [],
    briefs: [],
    approvals: [],
    audits: [],
    statusChanges: [],
    messages: (seed.memory?.messages ?? []).map((m) => ({ ...m, runId: null, authorId: null })),
    memory: [...(seed.memory?.items ?? [])],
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
    async requestApproval(caseId, request) {
      // Mirrors request_approval(): an identical open request is reused, not duplicated.
      const same = store.approvals.find(
        (a) => a.caseId === caseId && a.action === request.action && JSON.stringify(a.payload) === JSON.stringify(request.payload),
      );
      if (same) return ok(same.id);
      const id = `approval-${store.approvals.length + 1}`;
      store.approvals.push({ ...request, id, caseId, status: "pending" });
      return ok(id);
    },
    async audit(_caseId, eventType, detail) {
      store.audits.push({ eventType, detail });
      return done;
    },
    async loadMemory(_caseId, messages) {
      return ok({ messages: store.messages.slice(-messages).map(({ role, body, createdAt, detail }) => ({ role, body, createdAt, detail })), items: [...store.memory] });
    },
    async saveMessage(_caseId, runId, message) {
      store.messages.push({ ...message, runId, createdAt: new Date().toISOString() });
      return done;
    },
    async saveMemory(_caseId, _runId, item) {
      store.memory.push({ ...item, createdAt: new Date().toISOString() });
      return done;
    },
  };
  return store;
}
