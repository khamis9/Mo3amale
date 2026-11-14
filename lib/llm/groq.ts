// Groq adapter for the LlmProvider interface. Server-side only: wired in by
// lib/agent/run-case.ts. Reuses the hardened OpenAI-compatible transport from
// lib/tools/inference.mts (HTTPS only, inline images only, no response bodies in
// errors) and logs every HTTP attempt to run_calls through an injected CallLog.
// The only file in lib/llm that reads GROQ_API_KEY.

import "server-only";
import { createHash } from "node:crypto";
import { createChatClient, InferenceError, type Fetcher, type Message } from "../tools/inference.mts";
import { fail, ok, type Result } from "../result.ts";
import { LLM_ERROR_CODES, type LlmProvider, type LlmRequest, type LlmStop } from "./types.ts";

/** Same endpoint as config/inference.deployments.json ("groq-free-qwen"). */
export const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
/** Prices in config/pipeline.json come from this list. Verify against groq.com/pricing. */
export const GROQ_PRICING_VERSION = "groq-list-2026-11-14 (verify against groq.com/pricing)";
/** inference.mts accepts only inline PNG/JPEG data URLs; PDFs are reported unreadable by the read stage. */
export const GROQ_MIME_TYPES = ["image/png", "image/jpeg"] as const;

export const GROQ_ERROR_CODES = { rateLimited: "rate_limited" } as const;
const RATE_LIMIT_RETRIES = 3;
const RATE_LIMIT_BASE_DELAY_MS = 2000; // 2s, 4s, 8s

export interface ModelPrice {
  input_per_mtok_usd: number;
  output_per_mtok_usd: number;
}

/** One run_calls row per HTTP attempt. Implemented in lib/llm/run-calls-log.ts. */
export interface CallLog {
  start(row: { runId: string; stage: string; model: string; provider: string; inputSha256: string; pricingVersion: string }): Promise<Result<string>>;
  finish(
    callId: string,
    row: { model: string; status: "succeeded" | "failed" | "unknown"; tokensIn: number | null; tokensOut: number | null; costUsd: number | null; errorCode: string | null }
  ): Promise<Result<void>>;
}

export interface GroqProviderOptions {
  pricing: Record<string, ModelPrice>;
  log: CallLog;
  env?: Record<string, string | undefined>;
  fetcher?: Fetcher;
  sleep?: (ms: number) => Promise<void>;
}

export type GroqProvider = LlmProvider & {
  /** Calls are logged under this runs row; set once startRun() has created it. */
  bindRun(runId: string): void;
};

/** Pure: our request as OpenAI-compatible chat messages. Exported for testing. */
export function buildGroqMessages(req: LlmRequest): Message[] {
  const images = (req.attachments ?? []).map((a) => ({
    type: "image_url" as const,
    image_url: { url: `data:${a.mimeType};base64,${Buffer.from(a.data).toString("base64")}` },
  }));
  return [
    { role: "system", content: req.system },
    { role: "user", content: [...images, { type: "text" as const, text: req.prompt }] },
  ];
}

/** Pure: hash of exactly what was sent (run_calls.input_sha256); never the content itself. */
export function inputSha256(model: string, req: LlmRequest): string {
  const h = createHash("sha256").update(JSON.stringify({ model, task: req.task, system: req.system, prompt: req.prompt }));
  for (const a of req.attachments ?? []) h.update(a.mimeType).update(a.data);
  return h.digest("hex");
}

/** Pure: maps finish_reason to our stop values. */
export function mapGroqStop(finishReason: string): LlmStop {
  if (finishReason === "length") return "truncated";
  if (finishReason === "refusal" || finishReason === "content_filter") return "refusal";
  return "end";
}

/** Pure: list-price cost of one call. */
export function priceCall(price: ModelPrice, tokensIn: number, tokensOut: number): number {
  return (tokensIn / 1e6) * price.input_per_mtok_usd + (tokensOut / 1e6) * price.output_per_mtok_usd;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Provider "groq". Never throws; never puts key material or response bodies in an error. */
export function createGroqProvider(opts: GroqProviderOptions): GroqProvider {
  const env = opts.env ?? process.env;
  const sleep = opts.sleep ?? defaultSleep;
  let runId: string | null = null;

  return {
    name: "groq",
    supportedMimeTypes: GROQ_MIME_TYPES,
    // Invalid JSON or a wrong shape gets one more try (see generateJson).
    invalidOutputRetries: 1,
    bindRun(id) {
      runId = id;
    },
    async generate(model, maxOutputTokens, req) {
      // Same switches as the other Groq callers (scripts/eval-cases.mts): no accidental paid calls.
      if (env.INFERENCE_ALLOW_NETWORK !== "true" || env.GROQ_FREE_TIER_CONFIRMED !== "true") {
        return fail("groq: live calls disabled (set INFERENCE_ALLOW_NETWORK=true and GROQ_FREE_TIER_CONFIRMED=true in .env.local)");
      }
      const token = env.GROQ_API_KEY;
      if (!token) return fail("groq: GROQ_API_KEY is not set (add it to .env.local, see .env.example)");
      const price = opts.pricing[model];
      if (!price) return fail(`groq: no price for model "${model}" in config/pipeline.json llm.pricing`);
      if (!runId) return fail("groq: no run bound; calls cannot be logged to run_calls");

      let chat;
      try {
        chat = createChatClient({ endpoint: GROQ_ENDPOINT, token, model, fetcher: opts.fetcher });
      } catch (err) {
        return fail(`groq: ${err instanceof InferenceError ? err.code : "client setup failed"}`);
      }
      const messages = buildGroqMessages(req);
      const hash = inputSha256(model, req);

      for (let attempt = 0; ; attempt++) {
        const call = await opts.log.start({ runId, stage: req.task, model, provider: "groq", inputSha256: hash, pricingVersion: GROQ_PRICING_VERSION });
        if (!call.ok) return fail(`groq: run_calls could not be recorded, call not sent (${call.error})`);

        let res;
        try {
          res = await chat.complete({ messages, maxOutputTokens, jsonObject: true });
        } catch (err) {
          const e = err instanceof InferenceError ? err : new InferenceError("UNEXPECTED_ERROR");
          const rateLimited = e.httpStatus === 429;
          // Network/JSON failures may have been billed: usage unknown, never retried.
          const status = e.code.endsWith("USAGE_UNKNOWN") ? "unknown" : "failed";
          const errorCode = rateLimited ? GROQ_ERROR_CODES.rateLimited : [e.code, e.httpStatus, e.providerCode].filter(Boolean).join(":");
          const logged = await opts.log.finish(call.value, { model, status, tokensIn: null, tokensOut: null, costUsd: null, errorCode });
          if (!logged.ok) return fail(`groq: run_calls could not be recorded (${logged.error})`);
          if (rateLimited) {
            if (attempt < RATE_LIMIT_RETRIES) {
              await sleep(RATE_LIMIT_BASE_DELAY_MS * 2 ** attempt);
              continue;
            }
            return fail(`groq: rate limited (HTTP 429 after ${RATE_LIMIT_RETRIES} retries)`, GROQ_ERROR_CODES.rateLimited);
          }
          // A 4xx other than 429 means this input was refused (too large, bad image): not an outage.
          if (e.httpStatus && e.httpStatus >= 400 && e.httpStatus < 500) {
            return fail(`groq: input rejected (${errorCode})`, LLM_ERROR_CODES.rejectedInput);
          }
          return fail(`groq: ${errorCode}`);
        }

        if (!res.usage) {
          await opts.log.finish(call.value, { model: res.model, status: "unknown", tokensIn: null, tokensOut: null, costUsd: null, errorCode: "MISSING_USAGE" });
          return fail("groq: response had no token usage, so its cost cannot be recorded");
        }
        const { inputTokens, outputTokens } = res.usage;
        const logged = await opts.log.finish(call.value, {
          model: res.model,
          status: "succeeded",
          tokensIn: inputTokens,
          tokensOut: outputTokens,
          costUsd: priceCall(price, inputTokens, outputTokens),
          errorCode: null,
        });
        if (!logged.ok) return fail(`groq: run_calls could not be recorded (${logged.error})`);
        return ok({ text: res.text, tokensIn: inputTokens, tokensOut: outputTokens, stop: mapGroqStop(res.finishReason) });
      }
    },
  };
}
