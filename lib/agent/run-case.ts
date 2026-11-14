import "server-only";
import path from "node:path";
import { loadConfig } from "../config/load.ts";
import { createAnthropicProvider } from "../llm/anthropic.ts";
import { createGroqProvider } from "../llm/groq.ts";
import { createRunCallsLog } from "../llm/run-calls-log.ts";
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
  let groq;
  try {
    const base = createSupabaseCaseStore(); // throws when Supabase env vars are missing
    // Providers are registered by name; config/pipeline.json picks one per task.
    groq = createGroqProvider({ pricing: config.value.pipeline.llm.pricing, log: createRunCallsLog() });
    const g = groq;
    // Groq logs each call to run_calls under the run, so it learns the run id when the run starts.
    store = {
      ...base,
      async startRun(id: string, modelLabel: string) {
        const started = await base.startRun(id, modelLabel);
        if (started.ok) g.bindRun(started.value);
        return started;
      },
    };
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
  return runPipeline(caseId, { config: config.value, providers: [createAnthropicProvider(), groq], store });
}
