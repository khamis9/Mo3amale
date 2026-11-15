// Barry's own checklist for a matter with no office playbook, and the check of a file
// against it. Pure. Barry decides what is required and whether it is met; code decides
// what counts as evidence: a quote found word for word in a document's text, or a
// reviewed article in force. Without verified evidence nothing is "met".

import { z } from "zod";
import { citableArticle, containsVerbatim, type LegalLibrary } from "../law/library.ts";

export const REQUIREMENT_KINDS = ["document", "fact", "step"] as const;

export const ChecklistInputSchema = z
  .object({
    matter: z.string().min(3).max(300),
    items: z
      .array(
        z
          .object({
            requirement: z.string().min(3).max(300),
            kind: z.enum(REQUIREMENT_KINDS),
            why: z.string().min(3).max(500),
            article_id: z.string().min(1).nullable().default(null),
          })
          .strict(),
      )
      .min(1)
      .max(30),
  })
  .strict();
export type ChecklistInput = z.infer<typeof ChecklistInputSchema>;

export const AssessmentInputSchema = z
  .object({
    results: z
      .array(
        z
          .object({
            item: z.string().regex(/^r\d+$/),
            status: z.enum(["met", "missing", "unclear"]),
            evidence: z.array(z.object({ document_id: z.string().min(1), quote: z.string().min(1).max(500) }).strict()).max(5).default([]),
            note: z.string().max(500).default(""),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();
export type AssessmentInput = z.infer<typeof AssessmentInputSchema>;

export type ItemStatus = "met" | "missing" | "unclear" | "not_assessed";

export interface ChecklistItem {
  id: string; // r1, r2, ...
  requirement: string;
  kind: (typeof REQUIREMENT_KINDS)[number];
  why: string;
  /** The article Barry relies on, if any. verified = a reviewed article in force; otherwise his judgment. */
  legal: { articleId: string; source: string; verified: boolean } | null;
  status: ItemStatus;
  evidence: { documentId: string; document: string; quote: string; verified: boolean }[];
  note: string;
}

/** Barry's checklist. basis "judgment": built by Barry, not approved by a lawyer as office practice. */
export interface Checklist {
  matter: string;
  basis: "judgment";
  items: ChecklistItem[];
}

/** Turns Barry's requirements into a checklist, checking each cited article against the library. */
export function buildChecklist(input: ChecklistInput, library: LegalLibrary, today: string): Checklist {
  return {
    matter: input.matter,
    basis: "judgment",
    items: input.items.map((it, i) => {
      let legal: ChecklistItem["legal"] = null;
      if (it.article_id) {
        const found = citableArticle(library, it.article_id, today);
        legal = found.ok
          ? { articleId: it.article_id, source: `Art. ${found.value.article.number}, ${found.value.source.title}`, verified: true }
          : { articleId: it.article_id, source: it.article_id, verified: false };
      }
      return { id: `r${i + 1}`, requirement: it.requirement, kind: it.kind, why: it.why, legal, status: "not_assessed", evidence: [], note: "" };
    }),
  };
}

export interface DocumentText {
  id: string;
  name: string;
  /** Texts a quote may be checked against: the full transcript and/or extracted quotes. */
  texts: string[];
}

/** Applies Barry's assessment. A "met" with no verified evidence becomes "unclear": he must show it. */
export function assessChecklist(checklist: Checklist, input: AssessmentInput, documents: DocumentText[]): { checklist: Checklist; unknownItems: string[] } {
  const byId = new Map(input.results.map((r) => [r.item, r]));
  const known = new Set(checklist.items.map((i) => i.id));
  const items = checklist.items.map((item): ChecklistItem => {
    const r = byId.get(item.id);
    if (!r) return item;
    const evidence = r.evidence.map((e) => {
      const doc = documents.find((d) => d.id === e.document_id);
      const verified = !!doc && doc.texts.some((t) => containsVerbatim(t, e.quote));
      return { documentId: e.document_id, document: doc?.name ?? e.document_id, quote: e.quote, verified };
    });
    const shown = evidence.some((e) => e.verified);
    const status: ItemStatus = r.status === "met" && !shown ? "unclear" : r.status;
    const note = r.status === "met" && !shown ? [r.note, "Barry said met, but none of his quotes was found in the documents."].filter(Boolean).join(" ") : r.note;
    return { ...item, status, evidence, note };
  });
  return { checklist: { ...checklist, items }, unknownItems: input.results.map((r) => r.item).filter((id) => !known.has(id)) };
}

/** Counts by status, for Barry and the lawyer. */
export function checklistSummary(checklist: Checklist) {
  const count = (s: ItemStatus) => checklist.items.filter((i) => i.status === s).length;
  return { total: checklist.items.length, met: count("met"), missing: count("missing"), unclear: count("unclear"), notAssessed: count("not_assessed") };
}
