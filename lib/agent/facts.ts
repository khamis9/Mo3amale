// Facts read from any document, compared across documents, and searched. Pure.
// The model proposes facts from a document's text; code keeps one as verified only if
// its quote is in that text and its value is in its quote. Matching values across
// documents show consistency, never authenticity (CLAUDE.md rule 5).

import { z } from "zod";
import { foldText, sameNameVariant } from "../checks/names.ts";
import { containsVerbatim } from "../law/library.ts";

export const FACT_CATEGORIES = ["party", "date", "amount", "identifier", "property", "obligation", "other"] as const;
export type FactCategory = (typeof FACT_CATEGORIES)[number];

/** Keys the model should reuse when they fit, so the same fact lines up across documents. */
export const SUGGESTED_FACT_KEYS = [
  "deceased_name", "applicant_name", "heir_name", "owner_name", "seller_name", "buyer_name", "principal_name", "attorney_name",
  "mother_name", "father_name", "spouse_name", "id_number", "registry_number", "place_of_registry", "religious_community",
  "date_of_death", "date_of_birth", "issue_date", "contract_date", "plot_number", "property_area", "property_location",
  "price", "amount", "share", "mortgage", "court", "case_number", "deadline",
] as const;

export const FactsAnswerSchema = z.object({
  facts: z
    .array(
      z.object({
        key: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/),
        category: z.enum(FACT_CATEGORIES),
        label: z.string().min(1).max(80),
        value: z.string().min(1).max(300),
        quote: z.string().min(1).max(500),
      }),
    )
    .max(60),
});
export type RawFact = z.infer<typeof FactsAnswerSchema>["facts"][number];

export interface DocFact extends RawFact {
  documentId: string;
  document: string;
  /** The quote is in the document's text and the value is in the quote. */
  verified: boolean;
}

/** Marks each proposed fact verified or not against the text it was read from. */
export function verifyFacts(raw: RawFact[], doc: { id: string; name: string; text: string }): DocFact[] {
  return raw.map((f) => ({
    ...f,
    documentId: doc.id,
    document: doc.name,
    verified: containsVerbatim(doc.text, f.quote) && containsVerbatim(f.quote, f.value),
  }));
}

export interface Comparison {
  key: string;
  label: string;
  outcome: "agree" | "spelling_variant" | "conflict";
  values: { value: string; documentIds: string[]; documents: string[] }[];
}

/** Compares each fact key across documents, using verified facts only. Keys seen in one document are not compared. */
export function compareFacts(facts: DocFact[]): Comparison[] {
  const byKey = new Map<string, DocFact[]>();
  for (const f of facts.filter((x) => x.verified)) byKey.set(f.key, [...(byKey.get(f.key) ?? []), f]);
  const out: Comparison[] = [];
  for (const [key, list] of byKey) {
    if (new Set(list.map((f) => f.documentId)).size < 2) continue;
    const groups = new Map<string, Comparison["values"][number]>();
    for (const f of list) {
      const norm = foldText(f.value);
      const g = groups.get(norm) ?? { value: f.value, documentIds: [], documents: [] };
      if (!g.documentIds.includes(f.documentId)) {
        g.documentIds.push(f.documentId);
        g.documents.push(f.document);
      }
      groups.set(norm, g);
    }
    const values = [...groups.values()];
    const names = list[0].category === "party";
    const outcome: Comparison["outcome"] =
      values.length === 1 ? "agree" : names && values.every((v) => sameNameVariant(v.value, values[0].value)) ? "spelling_variant" : "conflict";
    out.push({ key, label: list[0].label, outcome, values });
  }
  const rank = { conflict: 0, spelling_variant: 1, agree: 2 } as const;
  return out.sort((a, b) => rank[a.outcome] - rank[b.outcome] || a.key.localeCompare(b.key));
}

export interface SearchHit {
  documentId: string;
  document: string;
  line: number; // 1-based
  text: string; // the line as written
  matched: number; // how many query words it contains
}

/** Lines that contain the query's words, best first. Spelling-insensitive (Arabic variants, case, accents, digits). */
export function searchDocuments(docs: { id: string; name: string; text: string }[], query: string, limit = 12): SearchHit[] {
  const words = [...new Set(foldText(query).split(" ").filter((w) => w.length >= 2))];
  if (words.length === 0) return [];
  const hits: SearchHit[] = [];
  for (const d of docs) {
    d.text.split(/\r?\n/).forEach((line, i) => {
      const folded = ` ${foldText(line)} `;
      const matched = words.filter((w) => folded.includes(` ${w}`) || folded.includes(w)).length;
      if (matched > 0 && line.trim()) hits.push({ documentId: d.id, document: d.name, line: i + 1, text: line.trim(), matched });
    });
  }
  return hits.sort((a, b) => b.matched - a.matched || a.document.localeCompare(b.document) || a.line - b.line).slice(0, limit);
}
