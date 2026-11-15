// Versioned, append-only preprocessing cache. Reuse never establishes authenticity.
import { createHash } from "node:crypto";
import { z } from "zod";
import type { PipelineConfig } from "../config/schema.ts";
import type { DocumentRecord } from "./stages/types.ts";
import { FactsAnswerSchema } from "./facts.ts";
import { FACTS_SYSTEM, TRANSCRIBE_SYSTEM } from "./prompts.ts";

export const DocumentCacheSchema = z.object({ key: z.string().length(64), documentId: z.string(),
  text: z.string().max(20_000), facts: FactsAnswerSchema.shape.facts.optional() });
export type DocumentCache = z.infer<typeof DocumentCacheSchema>;
/** Invalidate on document revision, model config or preprocessing prompt changes. */
export function documentCacheKey(doc: DocumentRecord, config: PipelineConfig): string {
  return createHash("sha256").update(JSON.stringify({ v: 1, id: doc.id, revision: doc.sha256 ?? doc.storagePath,
    transcribe: config.llm.tasks.transcribe, extract: config.llm.tasks.extract,
    prompts: [TRANSCRIBE_SYSTEM, FACTS_SYSTEM] })).digest("hex");
}
