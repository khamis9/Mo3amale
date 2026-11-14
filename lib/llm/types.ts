// The provider-agnostic LLM contract. Pipeline code depends only on LlmClient;
// each provider (Anthropic, fake, ...) implements LlmProvider.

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

export interface LlmProvider {
  name: string;
  supportedMimeTypes: readonly string[];
  generate(
    model: string,
    maxOutputTokens: number,
    req: LlmRequest,
  ): Promise<Result<{ text: string; tokensIn: number; tokensOut: number }>>;
}

export interface LlmClient {
  /** Runs the request on the task's configured provider/model and reports usage. */
  generate(req: LlmRequest): Promise<Result<{ text: string; usage: LlmUsage }>>;
  /** Whether the task's provider accepts this attachment type. */
  supports(task: LlmTask, mimeType: string): boolean;
  /** Distinct "provider:model" pairs across tasks, sorted, comma-joined (for the runs row). */
  modelLabel(): string;
}
