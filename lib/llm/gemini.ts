// Google Gemini adapter (e.g. Gemini Flash) through Google's OpenAI-compatible chat API, on the
// shared core: no SDK. Server-side only: imported solely by lib/llm/providers.ts. The only file
// that reads GEMINI_API_KEY. Selected per task in config/pipeline.json.

import { fail } from "../result.ts";
import { postChat, type ChatDeps } from "./openai-compatible.ts";
import { LLM_ERROR_CODES, type LlmProvider } from "./types.ts";

export const GEMINI_PROVIDER = "gemini";
export const GEMINI_CHAT_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const GEMINI_MIME_TYPES = ["image/png", "image/jpeg"] as const;

/** A slow vision call may still be billed; we give up after this and never retry it. */
const TIMEOUT_MS = 120_000;

type Env = Record<string, string | undefined>;

/** Provider "gemini". Never throws; errors never carry the key or response bodies. */
export function createGeminiProvider(opts: ChatDeps & { env?: Env } = {}): LlmProvider {
  const env = opts.env ?? process.env;
  return {
    name: GEMINI_PROVIDER,
    supportedMimeTypes: GEMINI_MIME_TYPES,
    async generate(call, req) {
      const key = env.GEMINI_API_KEY;
      if (!key) return fail("GEMINI_API_KEY is not set (add it to .env.local, see .env.example)");
      const unsupported = (req.attachments ?? []).find((a) => !(GEMINI_MIME_TYPES as readonly string[]).includes(a.mimeType));
      if (unsupported) return fail(`${GEMINI_PROVIDER}: cannot read ${unsupported.mimeType}`, LLM_ERROR_CODES.rejectedInput);
      // Gemini takes the OpenAI-standard reasoning_effort values ("none" turns thinking off).
      return postChat({ name: GEMINI_PROVIDER, url: GEMINI_CHAT_URL, apiKey: key, timeoutMs: TIMEOUT_MS, thinkingParam: "openai_effort" }, call, req, opts);
    },
  };
}
