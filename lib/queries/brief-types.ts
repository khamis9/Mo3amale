// Shape of Barry's brief (briefs.body jsonb) and the rows it points at.
// The engine writes this shape; the UI validates it with zod before rendering (LLM output is untrusted).

import { z } from "zod";

export const BRIEF_SEVERITIES = ["blocking", "warning", "resolved"] as const;
export type BriefSeverity = (typeof BRIEF_SEVERITIES)[number];

export const BRIEF_ROUTES = ["auto", "client", "lawyer"] as const;
export type BriefRoute = (typeof BRIEF_ROUTES)[number];

export const BRIEF_DECISIONS = ["READY", "BLOCKED", "NO_PLAYBOOK"] as const;
export type BriefDecision = (typeof BRIEF_DECISIONS)[number];

const citationIds = z.array(z.string().min(1)).default([]);

export const briefFactSchema = z.object({
  id: z.string().min(1),
  /** One case fact. Shown only when backed by a verified document citation. */
  text: z.string().min(1),
  /** citations.id values (kind = document). */
  citations: citationIds,
});

export const briefIssueSchema = z.object({
  id: z.string().min(1),
  severity: z.enum(BRIEF_SEVERITIES),
  title: z.string().min(1),
  /** What Barry found in the file (always shown). */
  text: z.string().min(1),
  /** The legal statement for this issue. Shown only when every article citation is verified. */
  rule: z.string().min(1).optional(),
  route: z.enum(BRIEF_ROUTES),
  /** citations.id values (documents and articles). */
  citations: citationIds,
  /** For resolved issues: what was resolved and why. */
  resolution: z.string().min(1).optional(),
});

export const briefBodySchema = z.object({
  facts: z.array(briefFactSchema),
  issues: z.array(briefIssueSchema),
  next_steps: z.array(z.string().min(1)),
  decision: z.enum(BRIEF_DECISIONS),
});

export type BriefFact = z.infer<typeof briefFactSchema>;
export type BriefIssue = z.infer<typeof briefIssueSchema>;
export type BriefBody = z.infer<typeof briefBodySchema>;

export interface BriefRow {
  id: string;
  case_id: string;
  version: number;
  body: unknown;
  model: string | null;
  created_at?: string | null;
}

/** Cited region as fractions (0..1) of the page: left, top, width, height. */
export interface CitationBbox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CitationRow {
  id: string;
  owner_type: "brief" | "chat";
  owner_id: string;
  kind: "article" | "document";
  article_id: string | null;
  document_id: string | null;
  page: number | null;
  cited_text: string | null;
  verified: boolean;
  /** Optional column; either {x,y,w,h} or [x,y,w,h], fractions of the page. */
  bbox?: unknown;
}

export interface LegalSourceRow {
  title: string | null;
  number: string | number | null;
  year: number | null;
  source_url: string | null;
  retrieved_at: string | null;
  verified_at: string | null;
}

export interface LegalArticleRow {
  id: string;
  source_code: string;
  article_no: string | number;
  text_ar: string | null;
  text_fr: string | null;
  text_en: string | null;
  source?: LegalSourceRow | LegalSourceRow[] | null;
}

export interface BriefArticle extends Omit<LegalArticleRow, "source"> {
  source: LegalSourceRow | null;
}

/** One brief with everything its chips need, keyed by id. */
export interface BriefView {
  id: string;
  caseId: string;
  version: number;
  model: string | null;
  writtenAt: string | null;
  body: BriefBody;
  citations: Record<string, CitationRow>;
  articles: Record<string, BriefArticle>;
  isFixture?: boolean;
}
