// Loads /config once per run: pipeline.json, legal-library.json, then exactly the category files it
// lists. Anything else in the folder (e.g. mo3amle.example.json) is ignored.

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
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
    categories[slug] = category.value;
  }

  return ok({ pipeline: pipeline.value, categories, library: library.value });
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
