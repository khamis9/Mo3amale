// What Barry may say at each step of the loop, and the citation guard on his final
// answer. Pure. A citation counts only if code finds its quote word for word in what
// a tool returned: a document quote from extraction, or a reviewed article in force.

import { z } from "zod";
import type { LegalLibrary } from "../law/library.ts";
import { citableArticle, containsVerbatim } from "../law/library.ts";
import type { CaseState } from "./stages/types.ts";

export const CitationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("document"), document_id: z.string().min(1), quote: z.string().min(1).max(500) }).strict(),
  z.object({ kind: z.literal("article"), article_id: z.string().min(1), quote: z.string().min(1).max(1000) }).strict(),
]);
export type Citation = z.infer<typeof CitationSchema>;

/** One step: call a tool, or answer the lawyer. Anything else is rejected. */
export const DecisionSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("tool"),
      tool: z.string().min(1),
      input: z.record(z.string(), z.unknown()).default({}),
      why: z.string().max(300).default(""),
      plan_step: z.number().int().min(1).max(10).nullable().default(null), // which step of the plan this call serves
    })
    .strict(),
  z
    .object({
      type: z.literal("answer"),
      text: z.string().min(1).max(6000),
      citations: z.array(CitationSchema).max(30).default([]),
    })
    .strict(),
]);
export type Decision = z.infer<typeof DecisionSchema>;

/** A citation after the guard. source: what the lawyer reads ("death-record.png", "Art. 12, Sample Code"). */
export type CheckedCitation = Citation & { source: string; verified: boolean; reason: string | null };

function sourceOf(c: Citation, state: CaseState, library: LegalLibrary): string {
  if (c.kind === "document") return state.documents.find((d) => d.id === c.document_id)?.fileName ?? c.document_id;
  for (const s of library.sources) {
    const a = s.articles.find((x) => x.id === c.article_id);
    if (a) return `Art. ${a.number}, ${s.title}`;
  }
  return c.article_id;
}

/** Checks each citation against the run's evidence. Unverified ones are kept, marked, with the reason. */
export function checkCitations(
  citations: Citation[],
  state: CaseState,
  library: LegalLibrary,
  today: string,
  transcripts: ReadonlyMap<string, string> = new Map(),
): CheckedCitation[] {
  const observed = state.results.extract?.data.fields ?? [];
  return citations.map((raw) => {
    const c = { ...raw, source: sourceOf(raw, state, library) };
    if (c.kind === "document") {
      const texts = [
        ...(transcripts.has(c.document_id) ? [transcripts.get(c.document_id) as string] : []),
        ...observed.filter((o) => o.documentId === c.document_id && o.quote !== null).map((o) => o.quote as string),
      ];
      if (texts.length === 0) return { ...c, verified: false, reason: "this document was not read in this run" };
      // Only one direction: a cited quote that merely contains a real one could pad it with invented text.
      const found = texts.some((t) => containsVerbatim(t, c.quote));
      return { ...c, verified: found, reason: found ? null : "the quote is not in the document's text" };
    }
    const article = citableArticle(library, c.article_id, today);
    if (!article.ok) return { ...c, verified: false, reason: article.error };
    const found = containsVerbatim(article.value.article.text, c.quote);
    return { ...c, verified: found, reason: found ? null : "the quote is not in the article's text" };
  });
}
