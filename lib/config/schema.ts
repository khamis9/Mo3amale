// Zod schemas for /config. Everything category-specific lives in these files,
// never in code: adding a category = adding a slug + a mo3amle.<slug>.json.

import { z } from "zod";
import type { PaperTemplate } from "../drafts/paper.ts";
import type { Template } from "../drafts/template.ts";
import type { LegalLibrary } from "../law/library.ts";

export const LLM_TASKS = ["read", "classify", "extract", "transcribe", "agent"] as const;
export type LlmTask = (typeof LLM_TASKS)[number];

/** The classifier's answer when no configured category clearly fits. */
export const UNKNOWN_CATEGORY = "unknown";

const slug = z
  .string()
  .regex(/^[a-z0-9_]+$/, "must be snake_case (a-z, 0-9, _)")
  .refine((s) => s !== UNKNOWN_CATEGORY, `"${UNKNOWN_CATEGORY}" is reserved`);

const taskModel = z
  .object({
    provider: z.string().min(1),
    model: z.string().min(1),
    max_output_tokens: z.number().int().positive(),
    // Sampling randomness. Keep 0 for reading, classifying and extracting: a fact copied
    // from a scan must not depend on chance.
    temperature: z.number().min(0).max(1),
  })
  .strict();

const modelPrice = z
  .object({
    input_per_mtok_usd: z.number().nonnegative(),
    output_per_mtok_usd: z.number().nonnegative(),
  })
  .strict();

export const PipelineConfigSchema = z
  .object({
    version: z.number().int().positive(),
    categories: z
      .array(slug)
      .min(1)
      .refine((xs) => new Set(xs).size === xs.length, "categories must be unique"),
    classification: z.object({ min_confidence: z.number().min(0).max(1) }).strict(),
    // Barry's tool loop (lib/agent/loop.ts): how many tool calls one request may make.
    agent: z.object({ max_steps: z.number().int().min(1).max(20) }).strict(),
    llm: z
      .object({
        tasks: z.object({ read: taskModel, classify: taskModel, extract: taskModel, transcribe: taskModel, agent: taskModel }).strict(),
        pricing: z.record(z.string(), modelPrice),
      })
      .strict(),
  })
  .strict();

export const Mo3amleConfigSchema = z
  .object({
    key: z.string().min(1),
    version: z.number().int().positive(),
    status: z.enum(["stub", "active"]),
    display_name: z.object({ en: z.string().min(1), ar: z.string().min(1) }).strict(),
    description: z.string().min(1),
    authority: z.string().nullable(),
    required_documents: z.array(
      z
        .object({
          kind: z.string().min(1),
          label: z.string().min(1),
          original_required: z.boolean().nullable(),
          copies: z.number().int().nonnegative().nullable(),
          conditions: z.string().nullable(),
        })
        .strict(),
    ),
    fee_rules: z
      .object({
        currency: z.string().nullable(),
        source: z.string().nullable(),
        items: z.array(
          z
            .object({
              id: z.string().min(1),
              label: z.string().min(1),
              amount: z.number().nonnegative().nullable(), // null until sourced: never invent fees
              condition: z.string().nullable(),
            })
            .strict(),
        ),
      })
      .strict(),
    output_form: z
      .object({
        form_name: z.string().nullable(),
        fields: z
          .array(
            z
              .object({
                key: z.string().regex(/^[a-z][a-z0-9_]*$/, "must be snake_case"),
                label: z.string().min(1),
                // Document kinds this field is read from. More than one lets checks compare documents.
                sources: z.array(z.string().min(1)).min(1),
                required: z.boolean(),
                format: z.enum(["text", "date", "id_number", "amount"]),
                // Other fields that must be found and agree before two spellings of this one
                // count as the same person (PLAN.md: register number, locality, mother's name).
                variant_anchors: z.array(z.string().min(1)).min(1).optional(),
              })
              .strict(),
          )
          .refine((fs) => new Set(fs.map((f) => f.key)).size === fs.length, "field keys must be unique"),
      })
      .strict(),
    // Check key (e.g. "required_document:death-record") -> legal library article id.
    // The brief shows a rule for an issue only through this link. Never filled from memory.
    legal_basis: z.record(z.string().min(1), z.string().min(1)).default({}),
    // Which template (config/templates/<id>.json) each draft kind uses. No entry = not drafted.
    // paper: which config/papers/<id>.json Barry fills when the lawyer asks for the legal paper.
    drafts: z.object({ client_request: z.string().min(1).optional(), paper: z.string().min(1).optional() }).strict().default({}),
  })
  .strict();

export type PipelineConfig = z.infer<typeof PipelineConfigSchema>;
export type Mo3amleConfig = z.infer<typeof Mo3amleConfigSchema>;

export interface LoadedConfig {
  pipeline: PipelineConfig;
  categories: Record<string, Mo3amleConfig>;
  library: LegalLibrary;
  templates: Record<string, Template>;
  papers: Record<string, PaperTemplate>;
}
