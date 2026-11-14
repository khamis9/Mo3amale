// The stage contract: every pipeline stage takes the case state and returns
// typed data marked "done" (real work) or "stub" (placeholder, never verified).

import type { CaseStatus } from "../../case-status.ts";
import type { CheckResult, ConsolidatedField } from "../../checks/fields.ts";
import type { LoadedConfig } from "../../config/schema.ts";
import type { LlmClient } from "../../llm/types.ts";
import type { Result } from "../../result.ts";

export interface CaseRecord {
  id: string;
  reference: string;
  clientName: string;
  summary: string | null; // the lawyer's note
  status: CaseStatus;
  mo3amleType: string | null;
}

export interface DocumentRecord {
  id: string;
  kind: string;
  fileName: string | null;
  storagePath: string | null;
  mimeType: string | null;
}

export const STAGE_NAMES = ["read", "classify", "extract", "check", "investigate", "brief", "draft"] as const;
export type StageName = (typeof STAGE_NAMES)[number];
export type StageStatus = "done" | "stub";

export interface ReadDocument {
  documentId: string;
  readable: boolean;
  reason: string | null; // why it is unreadable
  kindGuess: string | null;
  language: "ar" | "en" | "fr" | "other" | null;
  issueDate: string | null; // YYYY-MM-DD
  summary: string; // "" when unreadable
}

/** One field as seen on one document. value null = the model found nothing there.
 *  documentId is our own metadata, never model output. Never means "verified". */
export interface ExtractedField {
  key: string;
  value: string | null;
  documentId: string;
  page: number | null; // 1-based; null with value
  quote: string | null; // verbatim evidence; null with value
}

export interface StageDataMap {
  read: { documents: ReadDocument[] };
  classify: { category: string; rawCategory: string | null; confidence: number; reason: string };
  extract: { fields: ExtractedField[]; skipped: { documentId: string; reason: string }[] };
  check: { fields: ConsolidatedField[]; checks: CheckResult[] };
  investigate: { exceptions: { checkKey: string; route: "auto" | "client" | "lawyer" }[] };
  brief: { sections: { heading: string; body: string }[] };
  draft: { drafts: { kind: string; body: string }[] };
}

export type StageOutput<N extends StageName> = { status: StageStatus; data: StageDataMap[N] };
export type StageResults = { [N in StageName]?: StageOutput<N> };

export interface CaseState {
  case: CaseRecord;
  documents: DocumentRecord[];
  results: StageResults;
}

export interface RunContext {
  config: LoadedConfig;
  llm: LlmClient;
  loadDocumentBytes(doc: DocumentRecord): Promise<Result<Uint8Array>>;
}

export interface Stage<N extends StageName> {
  name: N;
  run(state: CaseState, ctx: RunContext): Promise<Result<StageOutput<N>>>;
}
