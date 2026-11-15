// Turns the brief stage's output into what save_brief() stores: citations get
// database ids and the body is rewritten to point at them. Pure; ids are injected.

import { fail, ok, type Result } from "../result.ts";
import type { BriefBody, StageDataMap } from "./stages/types.ts";

/** One citations row, as save_brief() expects it. */
export interface CitationRecord {
  id: string;
  kind: "document" | "article";
  document_id: string | null;
  article_id: string | null;
  page: number | null;
  cited_text: string;
  verified: boolean;
}

/** The stored decision: the read side (lib/queries/brief-types.ts briefBodySchema) accepts only these. */
export type StoredBriefDecision = "READY" | "BLOCKED" | "NO_PLAYBOOK";

/** briefs.body as save_brief() stores it. */
export type StoredBriefBody = Omit<BriefBody, "decision"> & { decision: StoredBriefDecision };

/**
 * UNDETERMINED (playbook not confirmed by the lawyer) has no stored value of its own.
 * It maps to NO_PLAYBOOK: no verified playbook, so no Ready or Blocked decision. Never to READY (rule 5).
 * The brief's next steps already say the checks are not decisive.
 */
export function toStoredDecision(decision: BriefBody["decision"]): StoredBriefDecision {
  return decision === "UNDETERMINED" ? "NO_PLAYBOOK" : decision;
}

export interface BriefRecord {
  body: StoredBriefBody;
  citations: CitationRecord[];
}

/** New ids for every citation, body rewritten to match. Fails if the body cites a missing id. */
export function toBriefRecord(data: StageDataMap["brief"], newId: () => string): Result<BriefRecord> {
  const ids = new Map(data.citations.map((c) => [c.id, newId()]));
  const missing: string[] = [];
  const remap = (refs: string[]) =>
    refs.map((ref) => {
      const id = ids.get(ref);
      if (!id) missing.push(ref);
      return id ?? ref;
    });
  const body: StoredBriefBody = {
    ...data.body,
    decision: toStoredDecision(data.body.decision),
    facts: data.body.facts.map((f) => ({ ...f, citations: remap(f.citations) })),
    issues: data.body.issues.map((i) => ({ ...i, citations: remap(i.citations) })),
  };
  if (missing.length) return fail(`brief cites unknown citation ids: ${missing.join(", ")}`);
  return ok({
    body,
    citations: data.citations.map((c) => ({
      id: ids.get(c.id) as string,
      kind: c.kind,
      document_id: c.documentId,
      article_id: c.articleId,
      page: c.page,
      cited_text: c.citedText,
      verified: c.verified,
    })),
  });
}
