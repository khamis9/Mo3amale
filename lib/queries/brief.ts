// Read helper for Barry's brief: the latest version for a case, its citations and the
// law articles they point at. Uses the caller's (anon + session) client; RLS decides what comes back.

import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, ok, type Result } from "../result.ts";
import { briefBodySchema } from "./brief-types.ts";
import type { BriefArticle, BriefRow, BriefView, CitationRow, LegalArticleRow } from "./brief-types.ts";
import { isMissingTable } from "./cases.ts";
import { FIXTURE_BRIEF, fixturesEnabled } from "./fixture.ts";

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

async function loadArticles(supabase: SupabaseClient, ids: string[]): Promise<Result<Record<string, BriefArticle>>> {
  if (ids.length === 0) return ok({});
  // The source join needs a foreign key; without one we still show the article text.
  let res = await supabase.from("legal_articles").select("*, source:legal_sources(*)").in("id", ids);
  if (res.error && !isMissingTable(res.error)) res = await supabase.from("legal_articles").select("*").in("id", ids);
  if (res.error) return isMissingTable(res.error) ? ok({}) : fail(res.error.message, res.error.code);

  const articles: Record<string, BriefArticle> = {};
  for (const row of (res.data ?? []) as unknown as LegalArticleRow[]) {
    articles[row.id] = { ...row, source: first(row.source) };
  }
  return ok(articles);
}

/** Message for a stored body that fails briefBodySchema; the UI shows a neutral "run Barry again" card for it. */
export const BRIEF_SHAPE_ERROR = "This brief is not in the expected format, so it is not shown.";

/** Latest brief for a case, or null when Barry has not written one. A body that fails validation is an error. */
export async function getBrief(supabase: SupabaseClient, caseId: string): Promise<Result<BriefView | null>> {
  const fixtureOrNull = (): Result<BriefView | null> =>
    ok(fixturesEnabled() && caseId === FIXTURE_BRIEF.caseId ? FIXTURE_BRIEF : null);

  const briefRes = await supabase.from("briefs").select("*").eq("case_id", caseId).order("version", { ascending: false }).limit(1);
  if (briefRes.error) {
    if (isMissingTable(briefRes.error)) return fixtureOrNull();
    return fail(briefRes.error.message, briefRes.error.code);
  }
  const row = first((briefRes.data ?? []) as BriefRow[]);
  if (!row) return fixtureOrNull();

  const body = briefBodySchema.safeParse(row.body);
  if (!body.success) return fail(BRIEF_SHAPE_ERROR, "BRIEF_SHAPE");

  const citeRes = await supabase.from("citations").select("*").eq("owner_type", "brief").eq("owner_id", row.id);
  if (citeRes.error && !isMissingTable(citeRes.error)) return fail(citeRes.error.message, citeRes.error.code);

  const citations: Record<string, CitationRow> = {};
  const articleIds = new Set<string>();
  for (const c of (citeRes.data ?? []) as CitationRow[]) {
    citations[c.id] = c;
    if (c.kind === "article" && c.article_id) articleIds.add(c.article_id);
  }

  const articles = await loadArticles(supabase, [...articleIds]);
  if (!articles.ok) return articles;

  return ok({
    id: row.id,
    caseId: row.case_id,
    version: row.version,
    model: row.model,
    writtenAt: row.created_at ?? null,
    body: body.data,
    citations,
    articles: articles.value,
  });
}
