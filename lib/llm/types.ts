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
  /** Empty = no system message (a classifier like Prompt Guard reads only the text it screens). */
  system: string;
  prompt: string;
  attachments?: LlmAttachment[];
  /** "json" (default) asks for one JSON object; "text" for a model that answers in plain text. */
  format?: "json" | "text";
}

export interface LlmUsage {
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  /** null = the model has no published price: the cost is unknown, never zero. */
  costUsd: number | null;
}

/** How a billed call ended. Anything but "end" becomes a failure after usage is counted. */
export type LlmStop = "end" | "truncated" | "refusal";

/** Failure codes callers may branch on. */
export const LLM_ERROR_CODES = {
  rateLimited: "rate_limited", // refused or not submitted: no unknown billed usage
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
  /** Hidden reasoning: false = off, true = on, a level for models that can't turn it off,
   *  undefined = the model's default (nothing sent). */
  thinking?: boolean | "low" | "medium" | "high";
}

export interface LlmProvider {
  name: string;
  supportedMimeTypes: readonly string[];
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
  /** Distinct "provider:model" pairs across tasks, sorted, comma-joined (for the runs row). */
  modelLabel(): string;
}
