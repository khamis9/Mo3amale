// Message templates (config/templates/*.json) and their renderer. Pure.
// Only a fixed set of placeholders exists, and values are inserted once,
// literally: text from a value can never expand into another placeholder.

import { z } from "zod";
import { fail, ok, type Result } from "../result.ts";

export const TEMPLATE_PLACEHOLDERS = ["client_name", "reference", "items"] as const;
export type TemplatePlaceholder = (typeof TEMPLATE_PLACEHOLDERS)[number];

export const DRAFT_KINDS = ["client_request"] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];

export const TemplateSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9_.]+$/),
    kind: z.enum(DRAFT_KINDS),
    language: z.enum(["ar", "en", "fr"]),
    subject: z.string().min(1),
    body: z.string().min(1),
  })
  .strict();
export type Template = z.infer<typeof TemplateSchema>;

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/g;

/** The distinct placeholder names a template text uses, in order of first use. */
export function placeholdersIn(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]))];
}

/** Fills every placeholder in one pass. Fails on a name outside TEMPLATE_PLACEHOLDERS. */
export function renderTemplate(text: string, values: Record<TemplatePlaceholder, string>): Result<string> {
  const unknown = placeholdersIn(text).filter((p) => !(TEMPLATE_PLACEHOLDERS as readonly string[]).includes(p));
  if (unknown.length) return fail(`unknown template placeholder(s): ${unknown.join(", ")}`);
  return ok(text.replace(PLACEHOLDER, (_m, name: TemplatePlaceholder) => values[name]));
}
