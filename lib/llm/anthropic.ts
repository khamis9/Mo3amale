// Anthropic adapter for the LlmProvider interface. Server-side only: imported
// solely by lib/agent/run-case.ts. The only file that reads ANTHROPIC_API_KEY.
// (No `server-only` import so unit tests can load buildAnthropicParams.)

import Anthropic from "@anthropic-ai/sdk";
import { fail, ok } from "../result.ts";
import type { LlmProvider, LlmRequest } from "./types.ts";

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
        if (res.stop_reason === "refusal") return fail(`anthropic: model declined the request`);
        if (res.stop_reason === "max_tokens") return fail(`anthropic: answer cut off at max_output_tokens (${maxOutputTokens})`);
        const text = res.content
          .filter((b): b is Anthropic.TextBlock => b.type === "text")
          .map((b) => b.text)
          .join("");
        return ok({ text, tokensIn: res.usage.input_tokens, tokensOut: res.usage.output_tokens });
      } catch (err) {
        if (err instanceof Anthropic.APIError) return fail(`anthropic: API error ${err.status ?? ""} ${err.message}`.trim());
        return fail(`anthropic: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
  };
}
