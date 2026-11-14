// Stage 4 (PLAN.md section 4): copy the playbook's fields from each document,
// each value with its page and a verbatim quote. Comparing values across
// documents is the check stage's job; nothing here is ever "verified".

import { z } from "zod";
import type { Mo3amleConfig } from "../../config/schema.ts";
import { generateJson } from "../../llm/generate-json.ts";
import { fail, ok, type Result } from "../../result.ts";
import { buildExtractPrompt, EXTRACT_SYSTEM } from "../prompts.ts";
import type { CaseState, DocumentRecord, ExtractedField, RunContext, Stage, StageDataMap } from "./types.ts";

type Field = Mo3amleConfig["output_form"]["fields"][number];

/** A value must come with evidence; an abstention must carry none. */
const ObservationSchema = z
  .object({
    value: z.string().nullable(),
    page: z.number().int().min(1).nullable(),
    quote: z.string().nullable(),
  })
  .strict()
  .refine(
    (o) => (o.value === null ? o.page === null && o.quote === null : !!o.value.trim() && o.page !== null && !!o.quote?.trim()),
    "a value needs a page and a quote; a null value needs neither",
  );

/** Exactly the requested keys: a missing or invented key fails the answer. */
function answerSchema(keys: string[]) {
  return z.object({ fields: z.object(Object.fromEntries(keys.map((k) => [k, ObservationSchema]))).strict() }).strict();
}

function normalize(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ");
}

async function extractOne(doc: DocumentRecord, fields: Field[], ctx: RunContext): Promise<Result<ExtractedField[]>> {
  const bytes = await ctx.loadDocumentBytes(doc);
  if (!bytes.ok) return fail(`document ${doc.id}: could not load file`);
  const keys = fields.map((f) => f.key);
  const answer = await generateJson(
    ctx.llm,
    {
      task: "extract",
      system: EXTRACT_SYSTEM,
      prompt: buildExtractPrompt(fields),
      attachments: [{ name: doc.fileName ?? doc.id, mimeType: doc.mimeType ?? "", data: bytes.value }],
    },
    answerSchema(keys),
  );
  if (!answer.ok) return fail(`document ${doc.id}: ${answer.error}`);
  const observed = answer.value.fields as Record<string, z.infer<typeof ObservationSchema>>;
  return ok(
    keys.map((key) => {
      const o = observed[key];
      return { key, value: o.value === null ? null : normalize(o.value), documentId: doc.id, page: o.page, quote: o.quote };
    }),
  );
}

/** Why a document cannot be extracted, or null when it can. */
function skipReason(doc: DocumentRecord, state: CaseState, ctx: RunContext): string | null {
  const read = state.results.read?.data.documents.find((d) => d.documentId === doc.id);
  if (read && !read.readable) return `unreadable: ${read.reason ?? "unknown"}`;
  if (!doc.storagePath) return "no file";
  if (!doc.mimeType || !ctx.llm.supports("extract", doc.mimeType)) {
    return `unsupported type for extract: ${doc.mimeType ?? "unknown"}`;
  }
  return null;
}

export const extractStage: Stage<"extract"> = {
  name: "extract",
  async run(state, ctx) {
    const slug = state.results.classify?.data.category;
    const fields = (slug && ctx.config.categories[slug]?.output_form.fields) || [];
    // TODO(_extract): playbooks other than the one being programmed list no fields yet.
    if (fields.length === 0) return ok({ status: "stub", data: { fields: [], skipped: [] } });

    const data: StageDataMap["extract"] = { fields: [], skipped: [] };
    // Sequential on purpose: the free extraction tier is rate limited per minute.
    for (const doc of state.documents) {
      const wanted = fields.filter((f) => f.sources.includes(doc.kind));
      if (wanted.length === 0) continue;
      const reason = skipReason(doc, state, ctx);
      if (reason) {
        data.skipped.push({ documentId: doc.id, reason });
        continue;
      }
      const observed = await extractOne(doc, wanted, ctx);
      if (!observed.ok) return observed;
      data.fields.push(...observed.value);
    }
    return ok({ status: "done", data });
  },
};
