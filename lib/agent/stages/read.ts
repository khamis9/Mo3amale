// Stage 2 (PLAN.md section 4): read every document once. One model call per
// readable document, in parallel. Unreadable documents are listed with a reason.

import { z } from "zod";
import { generateJson } from "../../llm/generate-json.ts";
import { LLM_ERROR_CODES } from "../../llm/types.ts";
import { fail, ok, type Result } from "../../result.ts";
import { buildReadPrompt, READ_SYSTEM } from "../prompts.ts";
import type { DocumentRecord, ReadDocument, RunContext, Stage } from "./types.ts";

const ReadAnswerSchema = z.object({
  kind_guess: z.string().nullable(),
  language: z.enum(["ar", "en", "fr", "other"]).nullable(),
  issue_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD")
    .nullable(),
  summary: z.string().max(600),
});

function unreadable(doc: DocumentRecord, reason: string): ReadDocument {
  return { documentId: doc.id, readable: false, reason, kindGuess: null, language: null, issueDate: null, summary: "" };
}

async function readOne(doc: DocumentRecord, ctx: RunContext): Promise<Result<ReadDocument>> {
  if (!doc.storagePath) return ok(unreadable(doc, "no file"));
  if (!doc.mimeType || !ctx.llm.supports("read", doc.mimeType)) {
    return ok(unreadable(doc, `unsupported type: ${doc.mimeType ?? "unknown"}`));
  }
  const bytes = await ctx.loadDocumentBytes(doc);
  if (!bytes.ok) return ok(unreadable(doc, "could not load file"));

  const answer = await generateJson(
    ctx.llm,
    {
      task: "read",
      system: READ_SYSTEM,
      prompt: buildReadPrompt(doc),
      attachments: [{ name: doc.fileName ?? doc.id, mimeType: doc.mimeType, data: bytes.value }],
    },
    ReadAnswerSchema,
  );
  // The provider rejected this file (corrupt, too large): the document is unreadable, the case goes on.
  if (!answer.ok && answer.code === LLM_ERROR_CODES.rejectedInput) {
    return ok(unreadable(doc, `rejected by the model: ${answer.error}`));
  }
  // Any other model or parse failure means an outage or a broken prompt, not a bad document.
  if (!answer.ok) return fail(`document ${doc.id}: ${answer.error}`);
  return ok({
    documentId: doc.id,
    readable: true,
    reason: null,
    kindGuess: answer.value.kind_guess,
    language: answer.value.language,
    issueDate: answer.value.issue_date,
    summary: answer.value.summary,
  });
}

export const readStage: Stage<"read"> = {
  name: "read",
  async run(state, ctx) {
    const results = await Promise.all(state.documents.map((d) => readOne(d, ctx)));
    const documents: ReadDocument[] = [];
    for (const r of results) {
      if (!r.ok) return r;
      documents.push(r.value);
    }
    return ok({ status: "done", data: { documents } });
  },
};
