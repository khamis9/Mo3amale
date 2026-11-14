import "server-only";
import path from "node:path";
import { loadConfig } from "../config/load.ts";
import { createAnthropicProvider } from "../llm/anthropic.ts";
import { createGroqProvider } from "../llm/groq.ts";
import { fail, type Result } from "../result.ts";
import { createSupabaseCaseStore } from "../supabase/case-store.ts";
import { runPipeline, type PipelineSummary } from "./pipeline.ts";

// The one entry point for running Barry on a case: wires config, the real model
// provider and the Supabase store into the pipeline. Builder 2 calls this from
// an /app route; scripts/run-case.mts calls it from the terminal.

/** Runs the full pipeline on one case by id. */
export async function runCase(caseId: string): Promise<Result<PipelineSummary>> {
  const config = await loadConfig(path.join(process.cwd(), "config"));
  if (!config.ok) return config;
  let store;
  try {
    store = createSupabaseCaseStore(); // throws when Supabase env vars are missing
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
  return runPipeline(caseId, { config: config.value, providers: [createAnthropicProvider(), createGroqProvider()], store });
}
