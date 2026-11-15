import "server-only";
import path from "node:path";
import { loadConfig } from "../config/load.ts";
import { liveProviders } from "../llm/providers.ts";
import { createLegalResearch } from "../law/research.ts";
import { fail, type Result } from "../result.ts";
import { createSupabaseCaseStore } from "../supabase/case-store.ts";
import { askBarry, type AskDeps, type AskSummary } from "./loop.ts";
import { INTAKE_REQUEST } from "./prompts.ts";
import { needsCaseWork, quickConversation, type ConversationSummary } from "./conversation.ts";

// The entry points for running Barry on a case: wire config, the real model
// providers and the Supabase store into the agent loop. Both go through the loop, so
// Barry picks his tools; the fixed pipeline stays for the playground and eval only.
// Builder 2 calls these from /app routes; the scripts call them from the terminal.

async function liveDeps(): Promise<Result<AskDeps>> {
  const config = await loadConfig(path.join(process.cwd(), "config"));
  if (!config.ok) return config;
  try {
    // createSupabaseCaseStore throws when Supabase env vars are missing.
    return { ok: true, value: { config: config.value, providers: liveProviders(), store: createSupabaseCaseStore(), legalResearch: createLegalResearch({ url: process.env.RAG_RETRIEVAL_URL }) } };
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}

/** Chat routes ordinary questions straight to one answer; explicit case work retains the agent tools. */
export async function converse(caseId: string, request: string, askedBy: string, work = false): Promise<Result<ConversationSummary>> {
  const deps = await liveDeps();
  if (!deps.ok) return deps;
  if (!work && !needsCaseWork(request)) return quickConversation(caseId, request, { ...deps.value, askedBy });
  const result = await askBarry(caseId, request, { ...deps.value, askedBy, mode: "work" });
  return result.ok ? { ok: true, value: { ...result.value, sources: result.value.sources ?? [], path: "work" } } : result;
}

/** "Run Barry": takes a queued case in through the agent loop. Barry chooses the tools; code sets the status. */
export async function runCase(caseId: string): Promise<Result<AskSummary>> {
  const deps = await liveDeps();
  return deps.ok ? askBarry(caseId, INTAKE_REQUEST, { ...deps.value, intake: true }) : deps;
}

/** Gives Barry one request about a case and returns his answer. mode "qa": a staff question, answered
 *  read-only by the qa model; "work" (default): case work ("analyse this", "draft the memo") on the agent model. */
export async function askCase(caseId: string, request: string, askedBy: string | null = null, mode: "work" | "qa" = "work"): Promise<Result<AskSummary>> {
  const deps = await liveDeps();
  return deps.ok ? askBarry(caseId, request, { ...deps.value, askedBy, mode }) : deps;
}
