// The legal library (config/legal-library.json) and the citation guard. Only
// human-reviewed texts in force on a date are citable; a cited span must appear
// word for word in its article. Barry never cites law from model memory (PLAN.md 7).

import { z } from "zod";
import { fail, ok, type Result } from "../result.ts";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD");

const ArticleSchema = z
  .object({
    id: z.string().min(1), // stable id, cited by playbooks and briefs
    number: z.string().min(1), // as printed in the source, e.g. "12" or "12 bis"
    text: z.string().min(1), // verbatim official text
  })
  .strict();

const SourceSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    official_url: z.string().startsWith("https://"),
    retrieved_on: isoDate,
    sha256: z.string().regex(/^[0-9a-f]{64}$/), // of the retrieved official text
    reviewed_by: z.string().min(1).nullable(), // null until a lawyer reviews it
    reviewed_on: isoDate.nullable(),
    effective_from: isoDate.nullable(),
    effective_until: isoDate.nullable(),
    articles: z.array(ArticleSchema),
  })
  .strict();

export const LegalLibrarySchema = z
  .object({
    schema_version: z.literal(2),
    sources: z.array(SourceSchema),
    notes: z.string().optional(),
  })
  .strict()
  .refine((lib) => {
    const ids = lib.sources.flatMap((s) => s.articles.map((a) => a.id));
    return new Set(ids).size === ids.length;
  }, "article ids must be unique across the library");

export type LegalLibrary = z.infer<typeof LegalLibrarySchema>;
export type LegalSource = LegalLibrary["sources"][number];
export type LegalArticle = LegalSource["articles"][number];

/** Every article id in the library, reviewed or not (for validating references at load time). */
export function articleIds(library: LegalLibrary): Set<string> {
  return new Set(library.sources.flatMap((s) => s.articles.map((a) => a.id)));
}

/** The article, if a lawyer has reviewed its source by `onDate` and it is in force on that date. */
export function citableArticle(
  library: LegalLibrary,
  articleId: string,
  onDate: string,
): Result<{ article: LegalArticle; source: LegalSource }> {
  for (const source of library.sources) {
    const article = source.articles.find((a) => a.id === articleId);
    if (!article) continue;
    if (!source.reviewed_by || !source.reviewed_on || source.reviewed_on > onDate) {
      return fail(`${articleId}: source ${source.id} is not reviewed`);
    }
    if (!source.effective_from || source.effective_from > onDate) return fail(`${articleId}: not in force on ${onDate}`);
    if (source.effective_until !== null && source.effective_until < onDate) return fail(`${articleId}: expired`);
    return ok({ article, source });
  }
  return fail(`${articleId}: not in the library`);
}

function canonical(s: string): string {
  return s.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** True only when `span` (non-blank) appears in `text`, ignoring Unicode form and whitespace runs. */
export function containsVerbatim(text: string, span: string): boolean {
  const needle = canonical(span);
  return needle.length > 0 && canonical(text).includes(needle);
}
