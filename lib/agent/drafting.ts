// Drafting from scratch: papers, memos and redlines Barry writes himself. Pure.
// Barry writes the words; code supplies the facts. A drafted paper names facts by key
// ({{fact:plot_number}}) and code fills each from a verified source, or leaves it blank
// for the lawyer. Numbers typed straight into the text are flagged. A redline may only
// change text that is really in the document.

import { z } from "zod";
import { foldText } from "../checks/names.ts";
import type { Paper, PaperSlot } from "../drafts/paper.ts";
import { containsVerbatim } from "../law/library.ts";

export const DraftInputSchema = z
  .object({
    title: z.string().min(2).max(150),
    title_en: z.string().min(2).max(150),
    language: z.enum(["ar", "fr", "en"]),
    lines: z.array(z.string().min(1).max(1500)).min(1).max(80),
    signature: z.array(z.string().min(1).max(80)).max(6).default([]),
  })
  .strict();
export type DraftInput = z.infer<typeof DraftInputSchema>;

/** A value code may put into a draft, and where it comes from. */
export interface KnownFact {
  key: string;
  label: string;
  value: string | null; // null when the documents disagree
  documentIds: string[];
  from: "documents" | "case";
}

const SLOT = /\{\{\s*(fact|blank)\s*:\s*([^}]{1,80}?)\s*\}\}/g;
/** Two or more digits (Latin or Arabic-Indic) typed straight into the text: numbers belong in fact slots. */
const TYPED_NUMBER = /[0-9٠-٩]{2,}/;

function slotKey(kind: string, name: string): string {
  return kind === "fact" ? name.trim() : `blank_${foldText(name).replace(/ /g, "_") || "field"}`;
}

/** The draft as a Paper: facts filled by code, blanks left for the lawyer, typed numbers listed. */
export function resolveDraft(input: DraftInput, known: KnownFact[]): { paper: Paper; typedNumbers: string[]; unknownFacts: string[] } {
  const byKey = new Map(known.map((k) => [k.key, k]));
  const slots = new Map<string, PaperSlot>();
  const unknownFacts: string[] = [];
  const typedNumbers: string[] = [];

  const lines = input.lines.map((line) => {
    const parts = line.split(SLOT); // [text, kind, name, text, kind, name, ...]
    const segs: Paper["lines"][number] = [];
    for (let i = 0; i < parts.length; i += 3) {
      const text = parts[i];
      if (text) {
        segs.push({ text });
        if (TYPED_NUMBER.test(text)) typedNumbers.push(text.trim());
      }
      if (i + 2 >= parts.length) break;
      const [kind, name] = [parts[i + 1], parts[i + 2]];
      const key = slotKey(kind, name);
      if (!slots.has(key)) {
        const fact = kind === "fact" ? byKey.get(key) : undefined;
        if (kind === "fact" && !fact) unknownFacts.push(key);
        slots.set(
          key,
          fact
            ? {
                key,
                label: fact.label,
                value: fact.value,
                from: fact.from,
                documentIds: fact.documentIds,
                hint: fact.value === null ? "The documents disagree on this: decide which is right." : null,
              }
            : {
                key,
                label: kind === "blank" ? name.trim() : key,
                value: null,
                from: "lawyer",
                documentIds: [],
                hint: kind === "blank" ? "Left blank by Barry for you to write." : "Barry named a fact no document showed: write it yourself.",
              },
        );
      }
      segs.push({ slot: key });
    }
    return segs;
  });

  return {
    paper: { templateId: "drafted", origin: "drafted", language: input.language, title: input.title, titleEn: input.title_en, lines, signature: input.signature, slots: [...slots.values()] },
    typedNumbers,
    unknownFacts,
  };
}

export const RedlineInputSchema = z
  .object({
    document_id: z.string().min(1),
    edits: z
      .array(
        z
          .object({
            original: z.string().min(1).max(1500),
            replacement: z.string().max(1500), // "" deletes
            reason: z.string().min(3).max(600),
          })
          .strict(),
      )
      .min(1)
      .max(30),
  })
  .strict();
export type RedlineInput = z.infer<typeof RedlineInputSchema>;

export interface RedlineEdit {
  original: string;
  replacement: string;
  reason: string;
  /** The original passage is in the document word for word. Edits that aren't are kept, flagged. */
  found: boolean;
}

/** Checks each proposed edit against the document's text. */
export function checkRedlines(input: RedlineInput, text: string): RedlineEdit[] {
  return input.edits.map((e) => ({ ...e, found: containsVerbatim(text, e.original) }));
}
