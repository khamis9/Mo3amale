// ONE clearly labeled FAKE case for demos. Used only when NEXT_PUBLIC_DEMO_FIXTURES=1
// and the tables return nothing. Fictional family; no real people, fees or documents.

import type { CaseDetail, CaseListItem, CheckRow } from "./types.ts";

const CASE_ID = "00000000-0000-4000-8000-00000000fa4e";
const NOW = "2026-11-14T08:30:00.000Z";

const DOCS: [string, string, string, number][] = [
  ["Death certificate", "death_certificate", "2026-02-03", 1],
  ["Family civil status extract", "family_civil_status", "2026-09-20", 2],
  ["Individual civil status extract: A. Khoury", "individual_civil_status", "2026-09-20", 1],
  ["Property title deed, parcel 1042", "property_title", "2019-05-11", 4],
  ["Power of attorney", "power_of_attorney", "2026-03-01", 3],
  ["وكالة عامة · FAKE", "power_of_attorney", "2024-01-15", 2],
];

const PASSING = [
  "required_present",
  "recency",
  "names_match",
  "dates_consistent",
  "page_count",
  "signature_present",
  "stamp_present",
  "legible",
  "language",
];

const checks: CheckRow[] = [
  ...PASSING.map((k, i) => ({
    id: `fake-check-${i + 1}`,
    case_id: CASE_ID,
    check_key: `${k}_${i + 1}`,
    check_type: k,
    status: "pass" as const,
    evidence: { summary: "Consistent across the documents (demo data).", document_ids: [`fake-doc-${(i % 6) + 1}`] },
  })),
  {
    id: "fake-check-10",
    case_id: CASE_ID,
    check_key: "name_variant_10",
    check_type: "name_variant",
    status: "warn",
    evidence: { summary: "Khoury and Khouri are spelled differently; resolved by the name rules.", document_ids: ["fake-doc-2", "fake-doc-3"] },
  },
  {
    id: "fake-check-11",
    case_id: CASE_ID,
    check_key: "recency_poa_11",
    check_type: "recency",
    status: "fail",
    evidence: { summary: "The general power of attorney is older than the allowed window (demo data).", document_ids: ["fake-doc-6"] },
  },
  {
    id: "fake-check-12",
    case_id: CASE_ID,
    check_key: "required_present_12",
    check_type: "required_present",
    status: "warn",
    evidence: { summary: "One heir has no civil status extract in the file.", document_ids: [] },
  },
];

export const FIXTURE_DETAIL: CaseDetail = {
  id: CASE_ID,
  ref: "FAKE-KHOURY-001",
  clientName: "FAKE · Khoury family",
  subjectLine: "Inheritance deed: 6 documents (fictional demo file)",
  playbook: { name: "Inheritance deed", version: 1 },
  status: "NEEDS_CLARIFICATION",
  decision: "BLOCKED",
  updatedAt: NOW,
  isFixture: true,
  documents: DOCS.map(([normalized_name, doc_type, issue_date, page_count], i) => ({
    id: `fake-doc-${i + 1}`,
    case_id: CASE_ID,
    normalized_name,
    doc_type,
    issue_date,
    page_count,
    storage_path: null,
  })),
  checks,
  exceptions: [{ id: "fake-exc-1", case_id: CASE_ID, check_id: "fake-check-10", route: "auto", status: "resolved" }],
  latestEvent: { id: "fake-event-1", case_id: CASE_ID, state: "Waiting for the lawyer on 2 issues", tool: null, created_at: NOW },
};

export const FIXTURE_LIST_ITEM: CaseListItem = {
  id: FIXTURE_DETAIL.id,
  ref: FIXTURE_DETAIL.ref,
  clientName: FIXTURE_DETAIL.clientName,
  subjectLine: FIXTURE_DETAIL.subjectLine,
  playbook: FIXTURE_DETAIL.playbook,
  status: FIXTURE_DETAIL.status,
  decision: FIXTURE_DETAIL.decision,
  documentCount: FIXTURE_DETAIL.documents.length,
  openIssues: 2,
  updatedAt: NOW,
  isFixture: true,
};

export function fixturesEnabled(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_FIXTURES === "1";
}
