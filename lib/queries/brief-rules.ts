// The citation display rule, as pure functions: a statement is shown only when its
// citation is verified. Missing, unknown or unverified citations all count as "not verified".

import type { BriefBody, BriefFact, BriefIssue, CitationBbox, CitationRow } from "./brief-types.ts";

type CitationMap = Record<string, CitationRow>;

function allVerified(ids: string[], citations: CitationMap, kind: CitationRow["kind"]): boolean {
  let seen = 0;
  for (const id of ids) {
    const c = citations[id];
    // An id with no row cannot be checked, so it fails the statement it was meant to support.
    if (!c) return false;
    if (c.kind !== kind) continue;
    if (c.verified !== true) return false;
    seen += 1;
  }
  return seen > 0;
}

/** A legal statement may be shown only when it has an article citation and all of them are verified. */
export function isRuleVerified(issue: Pick<BriefIssue, "citations">, citations: CitationMap): boolean {
  return allVerified(issue.citations, citations, "article");
}

/** A case fact may be shown only when it has a document citation and all of them are verified. */
export function isFactSupported(fact: Pick<BriefFact, "citations">, citations: CitationMap): boolean {
  return allVerified(fact.citations, citations, "document");
}

export interface BriefCounts {
  blocking: number;
  warning: number;
  resolved: number;
}

/** Issue counts for the decision banner. */
export function countIssues(body: Pick<BriefBody, "issues">): BriefCounts {
  const counts: BriefCounts = { blocking: 0, warning: 0, resolved: 0 };
  for (const issue of body.issues) counts[issue.severity] += 1;
  return counts;
}

function isFraction(n: unknown): n is number {
  return typeof n === "number" && n >= 0 && n <= 1;
}

/** Reads the optional bbox column; anything that is not four page fractions is ignored. */
export function parseBbox(raw: unknown): CitationBbox | null {
  let parts: unknown[] = [];
  if (Array.isArray(raw)) parts = raw;
  else if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    parts = [o.x, o.y, o.w, o.h];
  }
  const [x, y, w, h] = parts;
  if (parts.length !== 4 || !isFraction(x) || !isFraction(y) || !isFraction(w) || !isFraction(h)) return null;
  if (w === 0 || h === 0) return null;
  return { x, y, w, h };
}

/** Splits text around the first occurrence of the cited span, for highlighting. Null when it is not there. */
export function splitAtCitedText(text: string, cited: string | null): [string, string, string] | null {
  const needle = cited?.trim();
  if (!needle) return null;
  const at = text.indexOf(needle);
  if (at < 0) return null;
  return [text.slice(0, at), needle, text.slice(at + needle.length)];
}
