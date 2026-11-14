// Groq adapter for the LlmProvider interface (OpenAI-compatible chat API, vision).
// Server-side only: imported solely by lib/agent/run-case.ts. The only file that
// reads GROQ_API_KEY. (No `server-only` import so unit tests can load it.)

import { fail, ok, type Result } from "../result.ts";
import { LLM_ERROR_CODES, type LlmProvider, type LlmRequest, type LlmStop } from "./types.ts";

export const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
export const GROQ_MIME_TYPES = ["image/png", "image/jpeg"] as const;

/** A slow vision call may still be billed; we give up after this and never retry. */
const TIMEOUT_MS = 120_000;

type Env = Record<string, string | undefined>;

/** Pure: turns our request into a chat completions body. Images go inline only,
 *  so a document can never make the host fetch a URL. Exported for testing. */
export function buildGroqBody(model: string, maxOutputTokens: number, req: LlmRequest) {
  const images = (req.attachments ?? []).map((a) => ({
    type: "image_url" as const,
    image_url: { url: `data:${a.mimeType};base64,${Buffer.from(a.data).toString("base64")}` },
  }));
  return {
    model,
    max_tokens: maxOutputTokens,
    stream: false,
    // Strict json_schema mode failed in live tests (json_validate_failed); we validate locally with zod.
    response_format: { type: "json_object" as const },
    messages: [
      { role: "system" as const, content: req.system },
      { role: "user" as const, content: [...images, { type: "text" as const, text: req.prompt }] },
    ],
  };
}

/** Provider "groq". Never throws; errors never carry the key or response bodies. */
export function createGroqProvider(opts: { fetcher?: typeof fetch; env?: Env } = {}): LlmProvider {
  const env = opts.env ?? process.env;
  const request = opts.fetcher ?? fetch;
  return {
    name: "groq",
    supportedMimeTypes: GROQ_MIME_TYPES,
    async generate(model, maxOutputTokens, req) {
      const key = env.GROQ_API_KEY;
      if (!key) return fail("GROQ_API_KEY is not set (add it to .env.local, see .env.example)");
      // Team rule: only a confirmed free account may be used; never fall back to a paid one.
      if (env.GROQ_FREE_TIER_CONFIRMED !== "true") {
        return fail("groq: set GROQ_FREE_TIER_CONFIRMED=true once the key is confirmed to be a free account");
      }
      const unsupported = (req.attachments ?? []).find(
        (a) => !(GROQ_MIME_TYPES as readonly string[]).includes(a.mimeType),
      );
      if (unsupported) return fail(`groq: cannot read ${unsupported.mimeType}`, LLM_ERROR_CODES.rejectedInput);

      let res: Response;
      try {
        res = await request(GROQ_CHAT_URL, {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify(buildGroqBody(model, maxOutputTokens, req)),
          redirect: "error",
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        // The thrown error may echo the request; drop it. A timeout can happen after billing.
        return fail("groq: network failure, usage unknown", LLM_ERROR_CODES.usageUnknown);
      }
      if (!res.ok) return httpFailure(res.status, await errorCode(res));

      let body: unknown;
      try {
        body = await res.json();
      } catch {
        return fail("groq: answer is not JSON, usage unknown", LLM_ERROR_CODES.usageUnknown);
      }
      return parseCompletion(body);
    },
  };
}

/** Pure: reads text, usage and stop from a completion. Exported for testing. */
export function parseCompletion(body: unknown): Result<{ text: string; tokensIn: number; tokensOut: number; stop: LlmStop }> {
  const b = body as { choices?: unknown; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } };
  const choice = Array.isArray(b?.choices) && b.choices.length === 1
    ? (b.choices[0] as { message?: { content?: unknown }; finish_reason?: unknown })
    : null;
  if (!choice || typeof choice.finish_reason !== "string") {
    return fail("groq: malformed answer, usage unknown", LLM_ERROR_CODES.usageUnknown);
  }
  const tokensIn = b.usage?.prompt_tokens;
  const tokensOut = b.usage?.completion_tokens;
  if (!isCount(tokensIn) || !isCount(tokensOut)) {
    return fail("groq: answer has no usage counts", LLM_ERROR_CODES.usageUnknown);
  }
  const text = typeof choice.message?.content === "string" ? choice.message.content : "";
  return ok({ text, tokensIn, tokensOut, stop: mapStop(choice.finish_reason) });
}

function mapStop(finishReason: string): LlmStop {
  if (finishReason === "length") return "truncated";
  if (finishReason === "content_filter") return "refusal";
  return "end";
}

function isCount(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
}

/** Only a short, safe provider code survives; the rest of the body may hold document text. */
async function errorCode(res: Response): Promise<string | null> {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } })?.error?.code;
    return typeof code === "string" && /^[a-zA-Z0-9_]{1,64}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

function httpFailure(status: number, code: string | null): Result<never> {
  const label = `groq: HTTP ${status}${code ? ` ${code}` : ""}`;
  // A 400 usually means this input (image) was refused; invalid model JSON is a model failure.
  if (status === 400 && code !== "json_validate_failed") return fail(label, LLM_ERROR_CODES.rejectedInput);
  return fail(label);
}
