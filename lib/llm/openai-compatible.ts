// The shared core of every adapter that speaks the OpenAI chat completions API
// (Groq, and our self-hosted Qwen behind vLLM / Ollama / LM Studio). It builds the
// body, posts it, retries a 429 within limits and reads text, usage and stop.

import { fail, ok, type Result } from "../result.ts";
import { LLM_ERROR_CODES, type LlmRequest, type LlmStop, type ModelCall } from "./types.ts";

/** How many times a 429 is retried. A 429 is refused before any work, so a retry can't double-bill. */
export const MAX_RATE_LIMIT_RETRIES = 2;
/** Longer waits than this (a daily cap, say) fail at once instead of stalling a case. */
export const MAX_RATE_LIMIT_WAIT_MS = 60_000;
/** Used when a 429 carries no usable retry-after header. */
const DEFAULT_RATE_LIMIT_WAIT_MS = 10_000;

export interface ChatEndpoint {
  name: string; // provider name, used to label errors
  url: string;
  apiKey: string | null; // null = the server needs no key (a local model)
  timeoutMs: number; // a timed-out call may still be billed; it is never retried
  maxRateLimitWaitMs?: number; // cumulative pacing/retry allowance for this call
  /** How this server takes the thinking switch: Groq's reasoning_effort, or the chat template
   *  flag of vLLM-style servers (our self-hosted Qwen). */
  thinkingParam?: ThinkingParam;
}

/** reasoning_effort: Groq (true = "default"); openai_effort: the OpenAI-standard values only, as Gemini
 *  takes them (true = the model's default, so nothing is sent); chat_template: vLLM-style servers. */
export type ThinkingParam = "reasoning_effort" | "openai_effort" | "chat_template";

/** Pure: the body fields that set thinking, in this server's dialect. Nothing when unset. */
export function thinkingFields(thinking: ModelCall["thinking"], param: ThinkingParam | undefined): Record<string, unknown> {
  if (thinking === undefined || !param) return {};
  if (param === "chat_template") return { chat_template_kwargs: { enable_thinking: thinking !== false } };
  if (thinking === false) return { reasoning_effort: "none" };
  if (thinking === true) return param === "reasoning_effort" ? { reasoning_effort: "default" } : {};
  return { reasoning_effort: thinking };
}

export interface ChatDeps {
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Where the server's last word on its token budget is kept; defaults to one shared per process. */
  budgets?: Map<string, TokenBudget>;
}

/** What the server last said about its per-minute token budget. */
export interface TokenBudget {
  remaining: number;
  resetAt: number; // epoch ms
}

/** Shared by every run in this process, so two requests on one key pace together. */
const BUDGETS = new Map<string, TokenBudget>();

/** Rough tokens a request will take from the budget: its text, each image, and the answer it may write. */
export function estimateTokens(call: ModelCall, req: LlmRequest): number {
  const TOKENS_PER_IMAGE = 1000;
  return Math.ceil((req.system.length + req.prompt.length) / 3) + (req.attachments?.length ?? 0) * TOKENS_PER_IMAGE + call.maxOutputTokens;
}

/** Pure: Groq-style durations ("46.177s", "1m2.5s", "17m16.8s", "250ms") in ms, or null. */
export function parseDuration(text: string | null): number | null {
  if (!text) return null;
  const m = /^(?:(\d+)h)?(?:(\d+)m(?!s))?(?:(\d+(?:\.\d+)?)s)?(?:(\d+(?:\.\d+)?)ms)?$/.exec(text.trim());
  if (!m || !m.slice(1).some(Boolean)) return null;
  const [, h, min, s, ms] = m;
  return Math.ceil((Number(h ?? 0) * 3600 + Number(min ?? 0) * 60 + Number(s ?? 0)) * 1000 + Number(ms ?? 0));
}

function readBudget(headers: Headers, now: number): TokenBudget | null {
  const remaining = Number(headers.get("x-ratelimit-remaining-tokens"));
  const reset = parseDuration(headers.get("x-ratelimit-reset-tokens"));
  return Number.isFinite(remaining) && headers.has("x-ratelimit-remaining-tokens") && reset !== null ? { remaining, resetAt: now + reset } : null;
}

export type Completion = { text: string; tokensIn: number; tokensOut: number; stop: LlmStop };

/** Pure: our request as a chat completions body. Images go inline only, so a
 *  document can never make the host fetch a URL. */
export function buildChatBody(call: ModelCall, req: LlmRequest, thinkingParam?: ThinkingParam) {
  const images = (req.attachments ?? []).map((a) => ({
    type: "image_url" as const,
    image_url: { url: `data:${a.mimeType};base64,${Buffer.from(a.data).toString("base64")}` },
  }));
  const user = { role: "user" as const, content: [...images, { type: "text" as const, text: req.prompt }] };
  return {
    model: call.model,
    max_tokens: call.maxOutputTokens,
    temperature: call.temperature,
    stream: false,
    ...thinkingFields(call.thinking, thinkingParam),
    // Strict json_schema mode failed in live Groq tests (json_validate_failed); we validate locally with zod.
    ...(req.format === "text" ? {} : { response_format: { type: "json_object" as const } }),
    // A classifier reads only the text it screens: no system message when there is none.
    messages: req.system ? [{ role: "system" as const, content: req.system }, user] : [user],
  };
}

/** Posts one request. Never throws; errors never carry the key or response bodies. */
export async function postChat(endpoint: ChatEndpoint, call: ModelCall, req: LlmRequest, deps: ChatDeps = {}): Promise<Result<Completion>> {
  const request = deps.fetcher ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = deps.now ?? Date.now;
  const budgets = deps.budgets ?? BUDGETS;
  const budgetKey = `${endpoint.name} ${endpoint.url}`;
  const needed = estimateTokens(call, req);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (endpoint.apiKey) headers.Authorization = `Bearer ${endpoint.apiKey}`;
  const body = JSON.stringify(buildChatBody(call, req, endpoint.thinkingParam));
  const waitLimit = endpoint.maxRateLimitWaitMs ?? Infinity;
  let waitedMs = 0;
  const rateLimited = (wait: number) => fail(
    `${endpoint.name}: rate limited; retry in ${Math.ceil(wait / 1000)} s (automatic wait limit reached)`,
    LLM_ERROR_CODES.rateLimited,
  );

  for (let attempt = 0; ; attempt++) {
    // Pace instead of failing: if the server said this call won't fit its budget, wait for the reset.
    const budget = budgets.get(budgetKey);
    if (budget && needed > budget.remaining) {
      const wait = budget.resetAt - now();
      if (wait > 0 && waitedMs + wait + 250 > waitLimit) return rateLimited(wait);
      if (wait > 0 && wait <= MAX_RATE_LIMIT_WAIT_MS) {
        await sleep(wait + 250);
        waitedMs += wait + 250;
      }
      budgets.delete(budgetKey); // the window has reset (or the wait is too long and the server decides)
    }
    let res: Response;
    try {
      res = await request(endpoint.url, {
        method: "POST",
        headers,
        body,
        redirect: "error",
        signal: AbortSignal.timeout(endpoint.timeoutMs),
      });
    } catch {
      // The thrown error may echo the request; drop it. A timeout can happen after billing.
      return fail(`${endpoint.name}: network failure, usage unknown`, LLM_ERROR_CODES.usageUnknown);
    }
    const seen = readBudget(res.headers, now());
    if (seen) budgets.set(budgetKey, seen);
    if (res.status === 429) {
      const wait = retryAfterMs(res.headers.get("retry-after"));
      await res.body?.cancel();
      if (waitedMs + wait > waitLimit) return rateLimited(wait);
      if (attempt < MAX_RATE_LIMIT_RETRIES && wait <= MAX_RATE_LIMIT_WAIT_MS) {
        await sleep(wait);
        waitedMs += wait;
        continue;
      }
      const why = wait > MAX_RATE_LIMIT_WAIT_MS ? `asked to wait ${Math.ceil(wait / 1000)} s` : `after ${attempt} retries`;
      return fail(`${endpoint.name}: HTTP 429 rate limited (${why})`, LLM_ERROR_CODES.rateLimited);
    }
    if (!res.ok) return httpFailure(endpoint.name, res.status, await errorCode(res));

    let json: unknown;
    try {
      json = await res.json();
    } catch {
      return fail(`${endpoint.name}: answer is not JSON, usage unknown`, LLM_ERROR_CODES.usageUnknown);
    }
    return parseCompletion(endpoint.name, json);
  }
}

/** Pure: retry-after in ms (seconds form only; dates and junk use the default). */
export function retryAfterMs(header: string | null): number {
  const seconds = header === null ? NaN : Number(header.trim());
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds * 1000) : DEFAULT_RATE_LIMIT_WAIT_MS;
}

/** Pure: reads text, usage and stop from a completion. Qwen's <think> block is dropped
 *  so its reasoning can never be parsed as the answer. */
export function parseCompletion(name: string, body: unknown): Result<Completion> {
  const b = body as { choices?: unknown; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } };
  const choice = Array.isArray(b?.choices) && b.choices.length === 1
    ? (b.choices[0] as { message?: { content?: unknown }; finish_reason?: unknown })
    : null;
  if (!choice || typeof choice.finish_reason !== "string") {
    return fail(`${name}: malformed answer, usage unknown`, LLM_ERROR_CODES.usageUnknown);
  }
  const tokensIn = b.usage?.prompt_tokens;
  const tokensOut = b.usage?.completion_tokens;
  if (!isCount(tokensIn) || !isCount(tokensOut)) {
    return fail(`${name}: answer has no usage counts`, LLM_ERROR_CODES.usageUnknown);
  }
  const raw = typeof choice.message?.content === "string" ? choice.message.content : "";
  const text = raw.replace(/^\s*<think>[\s\S]*?<\/think>\s*/, "");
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

function httpFailure(name: string, status: number, code: string | null): Result<never> {
  const label = `${name}: HTTP ${status}${code ? ` ${code}` : ""}`;
  // A 400 usually means this input (image) was refused; invalid model JSON is a model failure.
  if (status === 400 && code !== "json_validate_failed") return fail(label, LLM_ERROR_CODES.rejectedInput);
  return fail(label);
}
