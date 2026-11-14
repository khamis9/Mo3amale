// Legal paper templates (config/papers/*.json) and filling one from a case. Pure.
// A slot is filled only from a consolidated playbook field (the documents) or the
// case record; anything else stays blank for the lawyer. Nothing here verifies:
// only the lawyer does, field by field (CLAUDE.md rule 5).

import { z } from "zod";
import { fail, ok, type Result } from "../result.ts";

/** Values a template may take from the case record itself. */
export const CASE_SLOTS = ["reference", "client_name"] as const;
type CaseSlot = (typeof CASE_SLOTS)[number];

const SLOT = /\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g;

export const PaperTemplateSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9_.]+$/),
    kind: z.literal("paper"),
    language: z.enum(["ar", "en", "fr"]),
    // "generated" = a placeholder written by the team, not one of the office's real forms.
    origin: z.enum(["generated", "office"]),
    title: z.string().min(1),
    title_en: z.string().min(1),
    lines: z.array(z.string().min(1)).min(1),
    signature: z.array(z.string().min(1)),
    lawyer_fields: z.array(z.object({ key: z.string().regex(/^[a-z][a-z0-9_]*$/), label: z.string().min(1), hint: z.string().nullable() }).strict()),
  })
  .strict();
export type PaperTemplate = z.infer<typeof PaperTemplateSchema>;

/** Slot names a template uses, in order of first use. */
export function slotsIn(template: PaperTemplate): string[] {
  return [...new Set(template.lines.flatMap((l) => [...l.matchAll(SLOT)].map((m) => m[1])))];
}

/** Fails if the template uses a slot that is neither a playbook field, a case value nor a lawyer field. */
export function checkPaperSlots(template: PaperTemplate, fieldKeys: string[]): Result<void> {
  const known = new Set<string>([...fieldKeys, ...CASE_SLOTS, ...template.lawyer_fields.map((f) => f.key)]);
  const unknown = slotsIn(template).filter((s) => !known.has(s));
  return unknown.length ? fail(`${template.id}: unknown slot(s) ${unknown.join(", ")}`) : ok(undefined);
}

export interface PaperSlot {
  key: string;
  label: string;
  value: string | null;
  from: "documents" | "case" | "lawyer";
  documentIds: string[];
  hint: string | null;
}

export type PaperSegment = { text: string } | { slot: string };

export interface Paper {
  templateId: string;
  /** generated/office: from a template; drafted: written by Barry from scratch. */
  origin: PaperTemplate["origin"] | "drafted";
  language: PaperTemplate["language"];
  title: string;
  titleEn: string;
  lines: PaperSegment[][];
  signature: string[];
  slots: PaperSlot[];
}

export interface PaperInputs {
  /** Consolidated playbook fields: value null when missing or when documents disagree. */
  fields: { key: string; value: string | null; documentIds: string[] }[];
  fieldLabels: Record<string, string>;
  caseValues: Record<CaseSlot, string>;
}

function segments(line: string): PaperSegment[] {
  return line.split(SLOT).map((part, i) => (i % 2 === 0 ? { text: part } : { slot: part })).filter((s) => !("text" in s) || s.text !== "");
}

/** The template filled for one case. */
export function fillPaper(template: PaperTemplate, inputs: PaperInputs): Paper {
  const lawyer = new Map(template.lawyer_fields.map((f) => [f.key, f]));
  const slots = slotsIn(template).map((key): PaperSlot => {
    const l = lawyer.get(key);
    if (l) return { key, label: l.label, value: null, from: "lawyer", documentIds: [], hint: l.hint };
    if ((CASE_SLOTS as readonly string[]).includes(key)) {
      return { key, label: key === "reference" ? "Case reference" : "Client", value: inputs.caseValues[key as CaseSlot], from: "case", documentIds: [], hint: null };
    }
    const f = inputs.fields.find((x) => x.key === key);
    return {
      key,
      label: inputs.fieldLabels[key] ?? key,
      value: f?.value ?? null,
      from: "documents",
      documentIds: f?.documentIds ?? [],
      hint: f?.value ? null : "Not found in the documents, or the documents disagree.",
    };
  });
  return {
    templateId: template.id,
    origin: template.origin,
    language: template.language,
    title: template.title,
    titleEn: template.title_en,
    lines: template.lines.map(segments),
    signature: template.signature,
    slots,
  };
}

/** The lawyer's work on a paper: key -> true (checked a filled value) or the text they typed. */
export type PaperReview = Record<string, true | string>;

/** What a slot shows: the lawyer's text wins; blank text is blank. */
export function slotValue(slot: PaperSlot, review: PaperReview): string | null {
  const r = review[slot.key];
  if (typeof r === "string") return r.trim() || null;
  return slot.value;
}

/** Done = a filled value the lawyer checked, or a value the lawyer typed. */
export function slotVerified(slot: PaperSlot, review: PaperReview): boolean {
  const r = review[slot.key];
  if (typeof r === "string") return r.trim().length > 0;
  return r === true && slot.value !== null;
}

/** Where the paper stands. Ready only when the lawyer has done every slot. */
export function paperStatus(paper: Paper, review: PaperReview) {
  const verified = paper.slots.filter((s) => slotVerified(s, review)).length;
  return {
    total: paper.slots.length,
    verified,
    blank: paper.slots.filter((s) => slotValue(s, review) === null).length,
    ready: paper.slots.length > 0 && verified === paper.slots.length,
  };
}
