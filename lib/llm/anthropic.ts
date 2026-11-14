// Anthropic adapter for the LlmProvider interface. Server-side only: imported
// solely by lib/agent/run-case.ts. The only file that reads ANTHROPIC_API_KEY.
// (No `server-only` import so unit tests can load buildAnthropicParams.)

import Anthropic from "@anthropic-ai/sdk";
import { fail, ok, type Result } from "../result.ts";
import { LLM_ERROR_CODES, type LlmProvider, type LlmRequest, type LlmStop } from "./types.ts";

export const ANTHROPIC_MIME_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "application/pdf"] as const;

type ImageMime = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

/** Pure: turns our request into Messages API params. Exported for testing. */
export function buildAnthropicParams(model: string, maxOutputTokens: number, req: LlmRequest) {
  const attachmentBlocks = (req.attachments ?? []).map((a) => {
    const data = Buffer.from(a.data).toString("base64");
    return a.mimeType === "application/pdf"
      ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data } } as const)
      : ({ type: "image", source: { type: "base64", media_type: a.mimeType as ImageMime, data } } as const);
  });
  return {
    model,
    max_tokens: maxOutputTokens,
    system: req.system,
    messages: [{ role: "user" as const, content: [...attachmentBlocks, { type: "text" as const, text: req.prompt }] }],
  };
}

/** Provider "anthropic". Never throws; never puts key material in an error. */
export function createAnthropicProvider(): LlmProvider {
  let client: Anthropic | null = null;
  return {
    name: "anthropic",
    supportedMimeTypes: ANTHROPIC_MIME_TYPES,
    async generate(model, maxOutputTokens, req) {
      if (!process.env.ANTHROPIC_API_KEY) {
        return fail("ANTHROPIC_API_KEY is not set (add it to .env.local, see .env.example)");
      }
      client ??= new Anthropic();
      try {
        const res = await client.messages.create(buildAnthropicParams(model, maxOutputTokens, req));
        const text = res.content
          .filter((b): b is Anthropic.TextBlock => b.type === "text")
          .map((b) => b.text)
          .join("");
        // Truncated and refused answers are billed: return usage, let the client fail them.
        return ok({ text, tokensIn: res.usage.input_tokens, tokensOut: res.usage.output_tokens, stop: mapStop(res.stop_reason) });
      } catch (err) {
        return toFailure(err);
      }
    },
  };
}

/** Pure: maps the API's stop_reason to our stop values. Exported for testing. */
export function mapStop(stopReason: string | null): LlmStop {
  if (stopReason === "max_tokens") return "truncated";
  if (stopReason === "refusal") return "refusal";
  return "end";
}

/** Pure: turns a thrown SDK error into a failure. A 400 means this input was rejected, not an outage. */
export function toFailure(err: unknown): Result<never> {
  if (err instanceof Anthropic.BadRequestError) {
    return fail(`anthropic: input rejected (${err.message})`, LLM_ERROR_CODES.rejectedInput);
  }
  // A dropped connection or timeout may come after the call was billed (checked before APIError, its parent).
  if (err instanceof Anthropic.APIConnectionError) {
    return fail(`anthropic: connection failed, usage unknown (${err.message})`, LLM_ERROR_CODES.usageUnknown);
  }
  if (err instanceof Anthropic.APIError) return fail(`anthropic: API error ${err.status ?? ""} ${err.message}`.trim());
  return fail(`anthropic: ${err instanceof Error ? err.message : String(err)}`);
}
