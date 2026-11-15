// Groq adapter for the LlmProvider interface (OpenAI-compatible chat API, vision).
// Server-side only: imported solely by lib/llm/providers.ts. The only
// file that reads GROQ_API_KEY. (No `server-only` import so unit tests can load it.)

import { fail } from "../result.ts";
import { postChat, type ChatDeps } from "./openai-compatible.ts";
import { LLM_ERROR_CODES, type LlmProvider } from "./types.ts";

export const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MIME_TYPES = ["image/png", "image/jpeg"] as const;

/** A slow vision call may still be billed; we give up after this and never retry it. */
const TIMEOUT_MS = 120_000;
const TEXT_TIMEOUT_MS = 30_000;
const MAX_AUTOMATIC_WAIT_MS = 10_000;

type Env = Record<string, string | undefined>;

/** Provider "groq". Never throws; errors never carry the key or response bodies. */
export function createGroqProvider(opts: ChatDeps & { env?: Env } = {}): LlmProvider {
  const env = opts.env ?? process.env;
  return {
    name: "groq",
    supportedMimeTypes: GROQ_MIME_TYPES,
    async generate(call, req) {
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
      return postChat({ name: "groq", url: GROQ_CHAT_URL, apiKey: key,
        timeoutMs: req.attachments?.length ? TIMEOUT_MS : TEXT_TIMEOUT_MS,
        maxRateLimitWaitMs: MAX_AUTOMATIC_WAIT_MS, thinkingParam: "reasoning_effort" }, call, req, opts);
    },
  };
}
