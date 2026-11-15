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
  sha256?: string | null;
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

/** A citation behind a brief statement. verified = the guard passed: for an article, the
 *  span is verbatim in a reviewed article in force; for a document, the value appears
 *  verbatim in the quote the extractor recorded for that page (not checked against the scan). */
export interface BriefCitation {
  id: string;
  kind: "document" | "article";
  documentId: string | null;
  articleId: string | null;
  page: number | null;
  citedText: string;
  verified: boolean;
}

/** Barry's brief, in the shape the workspace renders (lib/queries/brief-types.ts), plus
 *  UNDETERMINED for a playbook the lawyer has not confirmed yet. */
export interface BriefBody {
  facts: { id: string; text: string; citations: string[] }[];
  issues: {
    id: string;
    severity: "blocking" | "warning" | "resolved";
    title: string;
    text: string;
    rule?: string;
    resolution?: string; // for resolved issues: what settled it and why
    route: "auto" | "client" | "lawyer";
    citations: string[];
  }[];
  next_steps: string[];
  decision: "READY" | "BLOCKED" | "NO_PLAYBOOK" | "UNDETERMINED";
}

/** A message Barry prepared. Never sent by the pipeline: only an approved approval can release it. */
export interface Draft {
  kind: "client_request";
  templateId: string;
  language: "ar" | "en" | "fr";
  recipient: string; // the case's client name; the channel is chosen when sending
  subject: string;
  body: string;
  items: string[]; // what the client is asked for, built from playbook labels only
}

/** A failed check after investigation. route "auto" = resolved by a playbook rule (never "verified");
 *  otherwise who must act. value: the field value the resolution settles on. */
export interface Exception {
  checkKey: string;
  route: "auto" | "client" | "lawyer";
  resolution: string | null;
  value: string | null;
}

export interface StageDataMap {
  read: { documents: ReadDocument[] };
  classify: { category: string; rawCategory: string | null; confidence: number; reason: string };
  extract: { fields: ExtractedField[]; skipped: { documentId: string; reason: string }[] };
  check: { fields: ConsolidatedField[]; checks: CheckResult[] };
  investigate: { exceptions: Exception[] };
  brief: { body: BriefBody; citations: BriefCitation[] };
  draft: { drafts: Draft[] };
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
