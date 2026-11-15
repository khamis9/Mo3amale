// Row shapes for the case workspace, following the plan schema.
// TODO(_types): replace with the generated types/supabase.ts once Yasser adds it.

import type { CaseStatus } from "../case-status.ts";
import type { RunPhase } from "./case-state.ts";

export type CaseDecision = "READY" | "BLOCKED" | "NO_PLAYBOOK";
export type CheckStatus = "pass" | "warn" | "fail";
export type ExceptionRoute = "auto" | "client" | "lawyer";

/** public.cases as created in the init migration (only the columns the UI reads). */
export interface CaseRow {
  id: string;
  reference: string;
  client_name: string | null;
  mo3amle_type: string | null;
  summary: string | null;
  status: CaseStatus;
  created_at: string;
  updated_at: string;
}

export interface DocumentRow {
  id: string;
  case_id: string;
  normalized_name: string;
  doc_type: string | null;
  issue_date: string | null;
  page_count: number | null;
  storage_path: string | null;
  mime_type?: string | null;
}

export interface CheckRow {
  id: string;
  case_id: string;
  check_key: string;
  check_type: string;
  status: CheckStatus;
  /** One-line text is read from evidence.summary; evidence.document_ids links the check to documents. */
  evidence: Record<string, unknown> | null;
}

export interface ExceptionRow {
  id?: string;
  case_id: string;
  check_id: string | null;
  route: ExceptionRoute;
  status: string;
}

export interface AgentEventRow {
  id: string;
  case_id: string;
  state: string;
  tool: string | null;
  created_at: string;
}

export interface PlaybookRef {
  name: string;
  /** null until playbook versions are stored with the case. */
  version: string | number | null;
}

/** A case with everything the list needs, already joined and counted. */
export interface CaseListItem {
  id: string;
  ref: string;
  clientName: string;
  subjectLine: string;
  playbook: PlaybookRef | null;
  status: CaseStatus;
  decision: CaseDecision | null;
  /** The latest run's phase; absent when runs could not be read (e.g. the FAKE fixture). */
  run?: RunPhase;
  documentCount: number;
  openIssues: number;
  updatedAt: string;
  isFixture?: boolean;
}

export interface CaseDetail {
  id: string;
  ref: string;
  clientName: string;
  subjectLine: string;
  playbook: PlaybookRef | null;
  status: CaseStatus;
  decision: CaseDecision | null;
  updatedAt: string;
  documents: DocumentRow[];
  checks: CheckRow[];
  exceptions: ExceptionRow[];
  latestEvent: AgentEventRow | null;
  isFixture?: boolean;
}
