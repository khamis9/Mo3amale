import "server-only";

/** Low-level inference clients. Call only from a runner that persists usage. */
export type Fetcher = typeof fetch;
export type Message = {
  role: "system" | "user" | "assistant";
  content: string | ({ type: "text"; text: string } | {
    type: "image_url"; image_url: { url: string };
  })[];
};

export type Usage = { inputTokens: number; outputTokens: number };
export type ChatResult = {
  model: string;
  text: string;
  usage: Usage | null;
  finishReason: string;
};

export class InferenceError extends Error {
  code: string;
  httpStatus?: number;
  providerCode?: string;
  constructor(code: string, httpStatus?: number, providerCode?: string) {
    // Never include upstream response bodies, document contents, or credentials.
    super(code);
    this.name = "InferenceError";
    this.code = code;
    this.httpStatus = httpStatus;
    this.providerCode = providerCode;
  }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new InferenceError("INVALID_RESPONSE");
  }
  return value as Record<string, unknown>;
}

function integer(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function endpoint(raw: string): string {
  let url: URL;
  try { url = new URL(raw); } catch { throw new InferenceError("INVALID_ENDPOINT"); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new InferenceError("HTTPS_ENDPOINT_REQUIRED");
  }
  return url.href.replace(/\/$/, "");
}

export function createTransport(options: {
  endpoint: string;
  token: string;
  fetcher?: Fetcher;
  timeoutMs?: number;
}) {
  const url = endpoint(options.endpoint);
  if (!options.token.trim()) throw new InferenceError("MISSING_INFERENCE_TOKEN");
  const timeout = options.timeoutMs ?? 120_000;
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 300_000) {
    throw new InferenceError("INVALID_TIMEOUT");
  }
  const request = options.fetcher ?? fetch;
  return async (payload: unknown): Promise<unknown> => {
    let response: Response;
    try {
      response = await request(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${options.token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
      });
    } catch {
      // A timeout can happen after billing. Never automatically retry.
      throw new InferenceError("NETWORK_FAILURE_USAGE_UNKNOWN");
    }
    if (!response.ok) {
      let providerCode: string | undefined;
      try {
        const errorBody = object(await response.json());
        const code = object(errorBody.error).code;
        if (typeof code === "string" && /^[a-zA-Z0-9_]{1,64}$/.test(code)) providerCode = code;
      } catch { /* Never include raw response bodies or generated text. */ }
      throw new InferenceError("UPSTREAM_HTTP_ERROR", response.status, providerCode);
    }
    try { return await response.json(); } catch {
      throw new InferenceError("INVALID_JSON_USAGE_UNKNOWN");
    }
  };
}

export function createChatClient(options: {
  endpoint: string;
  token: string;
  model: string;
  fetcher?: Fetcher;
}) {
  if (!options.model.trim()) throw new InferenceError("MISSING_MODEL");
  if (options.endpoint.startsWith("https://router.huggingface.co/") &&
      !/:[a-z0-9-]+$/.test(options.model)) {
    throw new InferenceError("PIN_HF_PROVIDER_SUFFIX");
  }
  const post = createTransport(options);
  return {
    async complete(input: {
      messages: Message[];
      maxOutputTokens: number;
      jsonSchema?: Record<string, unknown>;
      jsonObject?: boolean;
    }): Promise<ChatResult> {
      if (!integer(input.maxOutputTokens) || input.maxOutputTokens < 1 || !input.messages.length) {
        throw new InferenceError("INVALID_CHAT_REQUEST");
      }
      if (input.jsonSchema && input.jsonObject) throw new InferenceError("CHOOSE_ONE_JSON_FORMAT");
      if (input.jsonObject && !input.messages.some(message =>
        typeof message.content === "string" ? /json/i.test(message.content) :
          message.content.some(part => part.type === "text" && /json/i.test(part.text)))) {
        throw new InferenceError("JSON_INSTRUCTION_REQUIRED");
      }
      // Never allow a document-provided URL to trigger an external image fetch.
      for (const message of input.messages) {
        if (Array.isArray(message.content)) {
          for (const part of message.content) {
            if (part.type === "image_url" &&
                !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(part.image_url.url)) {
              throw new InferenceError("INLINE_IMAGE_REQUIRED");
            }
          }
        }
      }
      const raw = object(await post({
        model: options.model,
        messages: input.messages,
        max_tokens: input.maxOutputTokens,
        stream: false,
        ...(input.jsonSchema ? { response_format: {
          type: "json_schema",
          json_schema: { name: "case_extraction", strict: true, schema: input.jsonSchema },
        } } : input.jsonObject ? { response_format: { type: "json_object" } } : {}),
      }));
      if (!Array.isArray(raw.choices) || raw.choices.length !== 1 || typeof raw.model !== "string") {
        throw new InferenceError("INVALID_CHAT_RESPONSE");
      }
      const choice = object(raw.choices[0]);
      const message = object(choice.message);
      const refused = typeof message.refusal === "string" && message.refusal.length > 0;
      const toolCalls = Array.isArray(message.tool_calls) && message.tool_calls.length > 0;
      if ((typeof message.content !== "string" && !refused && !toolCalls) || typeof choice.finish_reason !== "string") {
        throw new InferenceError("UNEXPECTED_CHAT_OUTPUT");
      }
      let usage: Usage | null = null;
      if (raw.usage != null) {
        const u = object(raw.usage);
        if (!integer(u.prompt_tokens) || !integer(u.completion_tokens)) {
          throw new InferenceError("INVALID_USAGE");
        }
        usage = { inputTokens: u.prompt_tokens, outputTokens: u.completion_tokens };
      }
      // Preserve usage even for truncation/refusal. The runner records it before parsing.
      return {
        model: raw.model,
        text: typeof message.content === "string" ? message.content : "",
        finishReason: refused ? "refusal" : toolCalls ? "tool_calls" : choice.finish_reason,
        usage,
      };
    },
  };
}

/** Environment is read only on the server and never exposed in a result. */
export function createConfiguredChatClient(env: Record<string, string | undefined> = process.env) {
  const url = env.INFERENCE_CHAT_ENDPOINT;
  const model = env.INFERENCE_CHAT_MODEL;
  if (!url || !model) throw new InferenceError("CHAT_DEPLOYMENT_NOT_CONFIGURED");
  const host = new URL(endpoint(url)).hostname;
  // An HF token must never be forwarded to an unrelated inference host.
  const token = host === "router.huggingface.co" ? env.HF_TOKEN : env.INFERENCE_API_KEY;
  if (!token) throw new InferenceError("MISSING_INFERENCE_TOKEN");
  return createChatClient({ endpoint: url, model, token });
}

/** HF feature-extraction task endpoint or a dedicated endpoint with that contract. */
export function createEmbeddingClient(options: Parameters<typeof createTransport>[0]) {
  const post = createTransport(options);
  return {
    async embed(texts: string[]): Promise<number[][]> {
      if (!texts.length || texts.length > 32 || texts.some(t => !t.trim() || t.length > 20_000)) {
        throw new InferenceError("INVALID_EMBEDDING_INPUT");
      }
      const raw = await post({ inputs: texts, normalize: true, truncate: false });
      if (!Array.isArray(raw) || raw.length !== texts.length) {
        throw new InferenceError("INVALID_EMBEDDINGS");
      }
      let dimension = 0;
      for (const vector of raw) {
        if (!Array.isArray(vector) || !vector.length ||
            vector.some(n => typeof n !== "number" || !Number.isFinite(n)) ||
            (dimension !== 0 && dimension !== vector.length)) {
          throw new InferenceError("INVALID_EMBEDDINGS");
        }
        dimension = vector.length;
      }
      return raw as number[][];
    },
  };
}

/** Full input is tokenized locally using the deployed guard's exact tokenizer. */
export function createGuardClient(options: Parameters<typeof createTransport>[0] & {
  chunkText: (text: string) => Promise<{ chunks: string[]; complete: boolean }>;
  maliciousLabel: string;
  benignLabel: string;
  threshold: number;
}) {
  const post = createTransport(options);
  if (!Number.isFinite(options.threshold) || options.threshold <= 0 || options.threshold >= 1 ||
      !options.maliciousLabel || !options.benignLabel || options.maliciousLabel === options.benignLabel) {
    throw new InferenceError("INVALID_GUARD_CONFIG");
  }
  return {
    async screen(text: string): Promise<{ flagged: boolean; maxScore: number; chunks: number }> {
      if (!text.trim() || text.length > 200_000) throw new InferenceError("INVALID_GUARD_INPUT");
      const split = await options.chunkText(text);
      if (!split.complete || !split.chunks.length || split.chunks.length > 128 ||
          split.chunks.some(t => !t.trim())) throw new InferenceError("GUARD_COVERAGE_INCOMPLETE");
      let maxScore = 0;
      for (const chunk of split.chunks) {
        const raw = await post({ inputs: chunk, parameters: { top_k: 2, function_to_apply: "softmax" } });
        if (!Array.isArray(raw) || raw.length !== 2) throw new InferenceError("INVALID_GUARD_RESPONSE");
        const scores = raw.map(object);
        const attack = scores.find(s => s.label === options.maliciousLabel);
        const benign = scores.find(s => s.label === options.benignLabel);
        if (!attack || !benign || scores.some(s => typeof s.score !== "number" ||
            !Number.isFinite(s.score) || s.score < 0 || s.score > 1)) {
          throw new InferenceError("UNKNOWN_GUARD_LABELS");
        }
        maxScore = Math.max(maxScore, attack.score as number);
      }
      return { flagged: maxScore >= options.threshold, maxScore, chunks: split.chunks.length };
    },
  };
}

export type ExtractedField = {
  key: string;
  value: string | null;
  documentId: string | null;
  page: number | null;
  quote: string | null;
};

export type IllegibleField = { key: string; page: number };

// An abstention may cite a page and quote only when the quote says the text cannot be read.
const ILLEGIBLE_QUOTE = /illegible|unreadable|not legible|cannot be read|can't be read/i;

/** One document per call: its source ID is trusted server metadata, not model output. Illegible abstentions are returned separately. */
export function parseDocumentExtractionDetailed(text: string, keys: string[], document: { id: string; pages: number }) {
  let raw: Record<string, unknown>;
  try { raw = object(JSON.parse(text)); } catch { throw new InferenceError("INVALID_EXTRACTION_JSON"); }
  if (Object.keys(raw).length !== 1) throw new InferenceError("INVALID_EXTRACTION_FIELDS");
  const fields = object(raw.fields);
  if (Object.keys(fields).length !== keys.length || Object.keys(fields).some(key => !keys.includes(key))) {
    throw new InferenceError("INVALID_EXTRACTION_FIELDS");
  }
  const illegible: IllegibleField[] = [];
  const observations = keys.map(key => {
    const field = object(fields[key]);
    if (Object.keys(field).length !== 3 || ["value", "page", "quote"].some(k => !(k in field))) {
      throw new InferenceError("INVALID_EXTRACTION_FIELD");
    }
    if (field.value === null && (field.page !== null || field.quote !== null)) {
      if (!integer(field.page) || field.page < 1 || field.page > document.pages ||
          typeof field.quote !== "string" || !ILLEGIBLE_QUOTE.test(field.quote)) {
        throw new InferenceError("INVALID_ABSTENTION");
      }
      illegible.push({ key, page: field.page });
      return { key, value: null, documentId: null, page: null, quote: null };
    }
    return { key, ...field, documentId: field.value === null ? null : document.id };
  });
  return { observations: parseExtraction(JSON.stringify({ fields: observations }), keys, [document]), illegible };
}

/** Same as the detailed parser, observations only. */
export function parseDocumentExtraction(text: string, keys: string[], document: { id: string; pages: number }) {
  return parseDocumentExtractionDetailed(text, keys, document).observations;
}

/** Independent validation: schema enforcement at the model host is insufficient. */
export function parseExtraction(text: string, allowedKeys: string[], documents: {
  id: string; pages: number;
}[]): ExtractedField[] {
  let raw: Record<string, unknown>;
  try { raw = object(JSON.parse(text)); } catch { throw new InferenceError("INVALID_EXTRACTION_JSON"); }
  if (Object.keys(raw).length !== 1 || !Array.isArray(raw.fields) || raw.fields.length !== allowedKeys.length ||
      new Set(allowedKeys).size !== allowedKeys.length) throw new InferenceError("INVALID_EXTRACTION_FIELDS");
  const seen = new Set<string>();
  return raw.fields.map(value => {
    const field = object(value);
    const keys = ["key", "value", "documentId", "page", "quote"];
    if (Object.keys(field).length !== keys.length || keys.some(k => !(k in field)) ||
        typeof field.key !== "string" || !allowedKeys.includes(field.key) || seen.has(field.key)) {
      throw new InferenceError("INVALID_EXTRACTION_FIELD");
    }
    seen.add(field.key);
    if (field.value === null) {
      if (field.documentId !== null || field.page !== null || field.quote !== null) {
        throw new InferenceError("INVALID_ABSTENTION");
      }
    } else {
      const doc = documents.find(d => d.id === field.documentId);
      if (typeof field.value !== "string" || !field.value.trim()) throw new InferenceError("MISSING_FIELD_EVIDENCE_VALUE");
      if (!doc) throw new InferenceError("MISSING_FIELD_EVIDENCE_DOCUMENT_REFERENCE");
      if (!integer(field.page) || field.page < 1 || field.page > doc.pages) throw new InferenceError("MISSING_FIELD_EVIDENCE_PAGE_REFERENCE");
      if (typeof field.quote !== "string" || !field.quote.trim()) throw new InferenceError("MISSING_FIELD_EVIDENCE_QUOTE");
    }
    return field as ExtractedField;
  });
}
