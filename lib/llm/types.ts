// The provider-agnostic LLM contract. Pipeline code depends only on LlmClient;
// each provider (Groq, fake, ...) implements LlmProvider.

import type { LlmTask } from "../config/schema.ts";
import type { Result } from "../result.ts";

export interface LlmAttachment {
  name: string;
  mimeType: string;
  data: Uint8Array;
}

export interface LlmRequest {
  task: LlmTask;
  system: string;
  prompt: string;
  attachments?: LlmAttachment[];
}

export interface LlmUsage {
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
}

/** How a billed call ended. Anything but "end" becomes a failure after usage is counted. */
export type LlmStop = "end" | "truncated" | "refusal";

/** Failure codes callers may branch on. */
export const LLM_ERROR_CODES = {
  rejectedInput: "rejected_input", // the provider refused this input (corrupt file, too large); not an outage
  truncated: "truncated",
  refusal: "refusal",
  usageUnknown: "usage_unknown", // the call may have been billed, but we never got its token counts
  badAnswer: "bad_answer", // billed and returned, but not the JSON shape we asked for
} as const;

/** The per-task model settings from config/pipeline.json, handed to a provider on every call. */
export interface ModelCall {
  model: string;
  maxOutputTokens: number;
  temperature: number; // 0 = the same input gets the same answer; set per task in config
}

export interface LlmProvider {
  name: string;
  supportedMimeTypes: readonly string[];
  /** Extra attempts when the answer is not valid JSON of the expected shape (default 0). */
  invalidOutputRetries?: number;
  /** Returns ok for every billed call (with its stop), fail only for unbilled errors. */
  generate(
    call: ModelCall,
    req: LlmRequest,
  ): Promise<Result<{ text: string; tokensIn: number; tokensOut: number; stop?: LlmStop }>>;
}

export interface LlmClient {
  /** Runs the request on the task's configured provider/model and reports usage. */
  generate(req: LlmRequest): Promise<Result<{ text: string; usage: LlmUsage }>>;
  /** Whether the task's provider accepts this attachment type. */
  supports(task: LlmTask, mimeType: string): boolean;
  /** Extra attempts generateJson may make for this task after an invalid answer (0 when absent). */
  invalidOutputRetries?(task: LlmTask): number;
  /** Distinct "provider:model" pairs across tasks, sorted, comma-joined (for the runs row). */
  modelLabel(): string;
}
