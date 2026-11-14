import "server-only";
import path from "node:path";
import { loadConfig } from "../config/load.ts";
import { liveProviders } from "../llm/providers.ts";
import { fail, type Result } from "../result.ts";
import { createSupabaseCaseStore } from "../supabase/case-store.ts";
import { askBarry, type AskSummary } from "./loop.ts";
import { runPipeline, type PipelineDeps, type PipelineSummary } from "./pipeline.ts";

// The entry points for running Barry on a case: wire config, the real model
// providers and the Supabase store into the agent loop or the fixed pipeline.
// Builder 2 calls these from /app routes; the scripts call them from the terminal.

async function liveDeps(): Promise<Result<PipelineDeps>> {
  const config = await loadConfig(path.join(process.cwd(), "config"));
  if (!config.ok) return config;
  try {
    // createSupabaseCaseStore throws when Supabase env vars are missing.
    return { ok: true, value: { config: config.value, providers: liveProviders(), store: createSupabaseCaseStore() } };
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}

/** Runs the full fixed pipeline on one case by id. */
export async function runCase(caseId: string): Promise<Result<PipelineSummary>> {
  const deps = await liveDeps();
  return deps.ok ? runPipeline(caseId, deps.value) : deps;
}

/** Gives Barry one request about a case ("what's missing?", "analyse this case") and returns his answer. */
export async function askCase(caseId: string, request: string, askedBy: string | null = null): Promise<Result<AskSummary>> {
  const deps = await liveDeps();
  return deps.ok ? askBarry(caseId, request, { ...deps.value, askedBy }) : deps;
}
