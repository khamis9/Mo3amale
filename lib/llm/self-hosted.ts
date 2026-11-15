// Adapter for our own Qwen model trained on Lebanese law, served behind any
// OpenAI-compatible server (vLLM, Ollama, LM Studio). Server-side only. The only
// file that reads SELF_HOSTED_LLM_*. Selected per task in config/pipeline.json.

import { fail, ok, type Result } from "../result.ts";
import { postChat, type ChatDeps } from "./openai-compatible.ts";
import { LLM_ERROR_CODES, type LlmProvider } from "./types.ts";

export const SELF_HOSTED_PROVIDER = "self_hosted";
const IMAGE_TYPES = ["image/png", "image/jpeg"] as const;

/** A 27B model on one GPU reading a scan can be slow; past this, usage is unknown. */
const TIMEOUT_MS = 180_000;

type Env = Record<string, string | undefined>;

/** Pure: the chat completions URL, if it is https or plain http to this machine only
 *  (case text must never cross a network unencrypted). */
export function checkEndpoint(raw: string | undefined): Result<string> {
  if (!raw) return fail("SELF_HOSTED_LLM_URL is not set (add it to .env.local, see .env.example)");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return fail("SELF_HOSTED_LLM_URL is not a valid URL");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    return fail("SELF_HOSTED_LLM_URL must use https (plain http only for localhost)");
  }
  return ok(url.toString());
}

/** Provider "self_hosted". Reads images only when SELF_HOSTED_LLM_VISION=true. Never throws. */
export function createSelfHostedProvider(opts: ChatDeps & { env?: Env } = {}): LlmProvider {
  const env = opts.env ?? process.env;
  const mimeTypes: readonly string[] = env.SELF_HOSTED_LLM_VISION === "true" ? IMAGE_TYPES : [];
  return {
    name: SELF_HOSTED_PROVIDER,
    supportedMimeTypes: mimeTypes,
    async generate(call, req) {
      const url = checkEndpoint(env.SELF_HOSTED_LLM_URL);
      if (!url.ok) return url;
      const unsupported = (req.attachments ?? []).find((a) => !mimeTypes.includes(a.mimeType));
      if (unsupported) {
        return fail(`${SELF_HOSTED_PROVIDER}: cannot read ${unsupported.mimeType}`, LLM_ERROR_CODES.rejectedInput);
      }
      // vLLM / LM Studio take Qwen's thinking switch through the chat template.
      const endpoint = { name: SELF_HOSTED_PROVIDER, url: url.value, apiKey: env.SELF_HOSTED_LLM_API_KEY || null, timeoutMs: TIMEOUT_MS, thinkingParam: "chat_template" as const };
      return postChat(endpoint, call, req, opts);
    },
  };
}
