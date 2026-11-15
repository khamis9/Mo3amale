// Loads /config once per run: pipeline.json, legal-library.json, templates/*.json, papers/*.json,
// then exactly the category files pipeline.json lists. Anything else in the folder
// (e.g. mo3amle.example.json) is ignored.

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { checkPaperSlots, PaperTemplateSchema } from "../drafts/paper.ts";
import { placeholdersIn, TEMPLATE_PLACEHOLDERS, TemplateSchema, type Template } from "../drafts/template.ts";
import { articleIds, LegalLibrarySchema } from "../law/library.ts";
import { fail, ok, type Result } from "../result.ts";
import {
  LLM_TASKS,
  Mo3amleConfigSchema,
  PipelineConfigSchema,
  type LoadedConfig,
  type Mo3amleConfig,
} from "./schema.ts";

/** Reads, parses and validates the config folder. Errors start with the offending file name. */
export async function loadConfig(configDir: string): Promise<Result<LoadedConfig>> {
  const pipeline = await readValidated(configDir, "pipeline.json", PipelineConfigSchema);
  if (!pipeline.ok) return pipeline;

  for (const task of LLM_TASKS) {
    const model = pipeline.value.llm.tasks[task].model;
    if (!(model in pipeline.value.llm.pricing)) {
      return fail(`pipeline.json: llm.pricing has no entry for model "${model}" (used by task "${task}")`);
    }
  }

  const library = await readValidated(configDir, "legal-library.json", LegalLibrarySchema);
  if (!library.ok) return library;
  const known = articleIds(library.value);

  const templates = await loadTemplates(configDir);
  if (!templates.ok) return templates;
  const papers = await loadFolder(configDir, "papers", PaperTemplateSchema);
  if (!papers.ok) return papers;

  const categories: Record<string, Mo3amleConfig> = {};
  for (const slug of pipeline.value.categories) {
    const file = `mo3amle.${slug}.json`;
    const category = await readValidated(configDir, file, Mo3amleConfigSchema);
    if (!category.ok) return category;
    if (category.value.key !== slug) {
      return fail(`${file}: key "${category.value.key}" must equal the slug "${slug}"`);
    }
    // A typo in a link must fail loudly, not silently drop the rule from every brief.
    for (const [check, article] of Object.entries(category.value.legal_basis)) {
      if (!known.has(article)) return fail(`${file}: legal_basis "${check}" names "${article}", which is not in legal-library.json`);
    }
    const fields = category.value.output_form.fields;
    for (const field of fields) {
      for (const anchor of field.variant_anchors ?? []) {
        const target = fields.find((f) => f.key === anchor && f.key !== field.key);
        // An optional anchor could be missing and silently stop anchoring anything.
        if (!target || !target.required) {
          return fail(`${file}: ${field.key}.variant_anchors names "${anchor}", which must be another required field`);
        }
      }
    }
    const paperId = category.value.drafts.paper;
    if (paperId) {
      const paper = papers.value[paperId];
      if (!paper) return fail(`${file}: drafts.paper names "${paperId}", which is not in papers/`);
      const slots = checkPaperSlots(paper, fields.map((f) => f.key));
      if (!slots.ok) return fail(`${file}: ${slots.error}`);
    }
    for (const [kind, id] of Object.entries(category.value.drafts)) {
      if (kind === "paper") continue;
      const template = templates.value[id];
      if (!template) return fail(`${file}: drafts.${kind} names template "${id}", which is not in templates/`);
      if (template.kind !== kind) return fail(`${file}: drafts.${kind} names "${id}", a ${template.kind} template`);
    }
    categories[slug] = category.value;
  }

  return ok({ pipeline: pipeline.value, categories, library: library.value, templates: templates.value, papers: papers.value });
}

/** templates/<id>.json, each named after its id and using only known placeholders. No folder = none. */
async function loadTemplates(configDir: string): Promise<Result<Record<string, Template>>> {
  let files: string[];
  try {
    files = (await readdir(path.join(configDir, "templates"))).filter((f) => f.endsWith(".json"));
  } catch {
    return ok({});
  }
  const templates: Record<string, Template> = {};
  for (const file of files) {
    const t = await readValidated(configDir, path.join("templates", file), TemplateSchema);
    if (!t.ok) return t;
    if (`${t.value.id}.json` !== file) return fail(`templates/${file}: id "${t.value.id}" must match the file name`);
    const unknown = placeholdersIn(`${t.value.subject}\n${t.value.body}`).filter(
      (p) => !(TEMPLATE_PLACEHOLDERS as readonly string[]).includes(p),
    );
    if (unknown.length) return fail(`templates/${file}: unknown placeholder(s): ${unknown.join(", ")}`);
    templates[t.value.id] = t.value;
  }
  return ok(templates);
}

/** <folder>/<id>.json validated by schema, each named after its id. No folder = none. */
async function loadFolder<T extends { id: string }>(configDir: string, folder: string, schema: z.ZodType<T>): Promise<Result<Record<string, T>>> {
  let files: string[];
  try {
    files = (await readdir(path.join(configDir, folder))).filter((f) => f.endsWith(".json"));
  } catch {
    return ok({});
  }
  const out: Record<string, T> = {};
  for (const file of files) {
    const t = await readValidated(configDir, path.join(folder, file), schema);
    if (!t.ok) return t;
    if (`${t.value.id}.json` !== file) return fail(`${folder}/${file}: id "${t.value.id}" must match the file name`);
    out[t.value.id] = t.value;
  }
  return ok(out);
}

async function readValidated<T>(dir: string, file: string, schema: z.ZodType<T>): Promise<Result<T>> {
  let raw: string;
  try {
    raw = await readFile(path.join(dir, file), "utf8");
  } catch {
    return fail(`${file}: file not found in ${dir}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    return fail(`${file}: invalid JSON (${(err as Error).message})`);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return fail(`${file}: ${formatIssues(parsed.error)}`);
  return ok(parsed.data);
}

function formatIssues(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
}
