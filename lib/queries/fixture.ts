// ONE clearly labeled FAKE case for demos. Used only when NEXT_PUBLIC_DEMO_FIXTURES=1
// and the tables return nothing. Fictional family; no real people, fees or documents.

import type { BriefArticle, BriefView, CitationRow } from "./brief-types.ts";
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

// ---- FAKE brief -------------------------------------------------------------------------
// Every article below is fictional ("Sample Code"). No real law text or article numbers here:
// real articles come only from the database.

const BRIEF_ID = "fake-brief-1";

const SAMPLE_SOURCE = {
  title: "Sample Code (fictional, demo only)",
  number: "00",
  year: 2000,
  source_url: "https://example.com/sample-code",
  retrieved_at: "2026-11-01T09:00:00.000Z",
  verified_at: null,
};

function sampleArticle(no: number, text_ar: string, text_en: string, text_fr: string | null = null): BriefArticle {
  return { id: `fake-art-${no}`, source_code: "SAMPLE", article_no: no, text_ar, text_en, text_fr, source: SAMPLE_SOURCE };
}

const ARTICLES: BriefArticle[] = [
  sampleArticle(
    12,
    "مادة نموذجية: يجب أن تكون الوكالة المستعملة في هذه المعاملة صادرة ضمن المهلة النموذجية. (نص تجريبي، ليس نصاً قانونياً حقيقياً.)",
    "Sample article: a power of attorney used in this transaction must be issued within the sample window. (Demo text, not real law.)",
    "Article modèle : la procuration utilisée pour cette démarche doit être délivrée dans le délai modèle. (Texte de démonstration, pas un texte de loi.)"
  ),
  sampleArticle(
    7,
    "مادة نموذجية: يُرفق بالملف مستند نموذجي عن كل شخص وارد اسمه فيه. (نص تجريبي، ليس نصاً قانونياً حقيقياً.)",
    "Sample article: the file includes one sample record for each person named in it. (Demo text, not real law.)"
  ),
  sampleArticle(
    15,
    "مادة نموذجية: يُقدَّم سند الملكية بنسخة حديثة عند توافرها. (نص تجريبي، ليس نصاً قانونياً حقيقياً.)",
    "Sample article: the title deed is provided in a recent copy when one exists. (Demo text, not real law.)"
  ),
];

function docCite(id: string, doc: number, page: number, cited_text: string, bbox?: [number, number, number, number]): CitationRow {
  return { id, owner_type: "brief", owner_id: BRIEF_ID, kind: "document", article_id: null, document_id: `fake-doc-${doc}`, page, cited_text, verified: true, bbox };
}

function artCite(id: string, no: number, cited_text: string, verified: boolean): CitationRow {
  return { id, owner_type: "brief", owner_id: BRIEF_ID, kind: "article", article_id: `fake-art-${no}`, document_id: null, page: null, cited_text, verified };
}

const CITATIONS: CitationRow[] = [
  docCite("fake-cite-1", 1, 1, "Date of death: 3 February 2026 (demo data)"),
  docCite("fake-cite-2", 2, 1, "Spouse and two children listed (demo data)"),
  docCite("fake-cite-3", 4, 2, "Parcel 1042 (demo data)", [0.12, 0.3, 0.6, 0.08]),
  docCite("fake-cite-4", 6, 1, "١٥ كانون الثاني ٢٠٢٤ (بيانات تجريبية)"),
  artCite("fake-cite-5", 12, "صادرة ضمن المهلة النموذجية", true),
  docCite("fake-cite-6", 2, 2, "Third heir listed without an individual extract (demo data)"),
  // Deliberately unverified: demonstrates the "couldn't verify" replacement.
  artCite("fake-cite-7", 7, "مستند نموذجي عن كل شخص", false),
  docCite("fake-cite-8", 4, 1, "Issued 11 May 2019 (demo data)"),
  artCite("fake-cite-9", 15, "بنسخة حديثة عند توافرها", true),
  docCite("fake-cite-10", 2, 1, "Khoury (demo data)"),
  docCite("fake-cite-11", 3, 1, "Khouri (demo data)"),
];

function byId<T extends { id: string }>(rows: T[]): Record<string, T> {
  return Object.fromEntries(rows.map((r) => [r.id, r]));
}

export const FIXTURE_BRIEF: BriefView = {
  id: BRIEF_ID,
  caseId: CASE_ID,
  version: 1,
  model: "demo-fixture",
  writtenAt: NOW,
  isFixture: true,
  citations: byId(CITATIONS),
  articles: byId(ARTICLES),
  body: {
    decision: "BLOCKED",
    facts: [
      { id: "fact-1", text: "The deceased (fictional) died on 3 February 2026.", citations: ["fake-cite-1"] },
      { id: "fact-2", text: "The family extract lists three heirs: a spouse and two children.", citations: ["fake-cite-2"] },
      { id: "fact-3", text: "The estate includes parcel 1042.", citations: ["fake-cite-3"] },
      // No document citation on purpose: the UI must not show this as a fact.
      { id: "fact-4", text: "One of the heirs lives abroad.", citations: [] },
    ],
    issues: [
      {
        id: "issue-1",
        severity: "blocking",
        title: "The general power of attorney is too old",
        text: "The power of attorney is dated 15 January 2024, outside the window this demo playbook allows.",
        rule: "Sample rule (fictional): a power of attorney used in this transaction must be issued within the sample window.",
        route: "client",
        citations: ["fake-cite-4", "fake-cite-5"],
      },
      {
        id: "issue-2",
        severity: "blocking",
        title: "One heir has no civil status extract",
        text: "The family extract names three heirs, but the file holds an individual extract for only one of them.",
        rule: "Sample rule (fictional): the file includes one sample record for each person named in it.",
        route: "lawyer",
        citations: ["fake-cite-6", "fake-cite-7"],
      },
      {
        id: "issue-3",
        severity: "warning",
        title: "The title deed is several years old",
        text: "The deed for parcel 1042 was issued on 11 May 2019. A newer copy may exist.",
        rule: "Sample rule (fictional): the title deed is provided in a recent copy when one exists.",
        route: "client",
        citations: ["fake-cite-8", "fake-cite-9"],
      },
      {
        id: "issue-4",
        severity: "resolved",
        title: "Surname spelled two ways: Khoury and Khouri",
        text: "The family extract spells the surname Khoury; the individual extract spells it Khouri.",
        route: "auto",
        citations: ["fake-cite-10", "fake-cite-11"],
        resolution:
          "Treated as one person: the register number, locality and mother's name are the same on both extracts. A paralegal still verifies the field.",
      },
    ],
    next_steps: [
      "Ask the client for a recent power of attorney.",
      "Lawyer to decide how to handle the heir with no individual extract.",
      "Ask the client whether a newer copy of the title deed exists.",
    ],
  },
};

export function fixturesEnabled(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_FIXTURES === "1";
}
