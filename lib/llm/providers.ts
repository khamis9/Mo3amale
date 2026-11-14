// Every real LLM provider Barry can be routed to. config/pipeline.json picks one per
// task; registering a provider here costs nothing until a task names it.

import { createGroqProvider } from "./groq.ts";
import { createSelfHostedProvider } from "./self-hosted.ts";
import type { LlmProvider } from "./types.ts";

/** The live providers (Groq and our self-hosted model), reading their env lazily per call. */
export function liveProviders(): LlmProvider[] {
  return [createGroqProvider(), createSelfHostedProvider()];
}
