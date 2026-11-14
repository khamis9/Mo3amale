// Document tools: reading the matter's documents, from a quick look to a full text.
// Full texts are what Barry's quotes are checked against (check_against, the answer guard).

import { z } from "zod";
import { generateJson } from "../../llm/generate-json.ts";
import { fail } from "../../result.ts";
import { buildTranscribePrompt, TRANSCRIBE_SYSTEM } from "../prompts.ts";
import { NoInput, reply } from "./shared.ts";
import { defineTool } from "./types.ts";

/** Longest transcript kept for one document. */
const MAX_TRANSCRIPT_CHARS = 20_000;

const TranscriptSchema = z.object({ text: z.string().max(MAX_TRANSCRIPT_CHARS) });

export const readDocuments = defineTool({
  name: "read_documents",
  title: "Read the documents",
  description: "A quick look at every attached document: what kind it is, its language, its issue date if printed, and a short summary. Summaries are not evidence: to quote a document, use read_document or extract_fields.",
  inputExample: {},
  input: NoInput,
  async run(_input, ctx) {
    const done = await ctx.workspace.ensure("read");
    if (!done.ok) return done;
    const docs = ctx.workspace.state.results.read?.data.documents ?? [];
    const files = new Map(ctx.workspace.state.documents.map((d) => [d.id, d.fileName]));
    return reply({
      documents: docs.map((d) => ({
        id: d.documentId, file: files.get(d.documentId), readable: d.readable, reason: d.reason,
        kind_guess: d.kindGuess, language: d.language, issue_date: d.issueDate, summary: d.summary,
      })),
    });
  },
});

export const readDocument = defineTool({
  name: "read_document",
  title: "Read a document in full",
  description: "The full text of one document, exactly as written. Use it to read closely and to quote evidence for check_against or your answer.",
  inputExample: { document_id: "<id from case_overview>" },
  input: z.object({ document_id: z.string().min(1) }).strict(),
  async run({ document_id }, ctx) {
    const ws = ctx.workspace;
    const doc = ws.state.documents.find((d) => d.id === document_id);
    if (!doc) return fail(`no document "${document_id}" in this case. Ids: ${ws.state.documents.map((d) => d.id).join(", ")}`);
    const cached = ws.transcripts.get(doc.id);
    if (cached !== undefined) return reply({ document_id: doc.id, file: doc.fileName, text: cached });
    if (!doc.storagePath || !doc.mimeType || !ws.ctx.llm.supports("transcribe", doc.mimeType)) {
      return fail(`${doc.fileName ?? doc.id} can't be read: unsupported file type ${doc.mimeType ?? "unknown"}`);
    }
    const bytes = await ws.ctx.loadDocumentBytes(doc);
    if (!bytes.ok) return fail(`${doc.fileName ?? doc.id} could not be loaded`);
    const answer = await generateJson(
      ws.ctx.llm,
      {
        task: "transcribe",
        system: TRANSCRIBE_SYSTEM,
        prompt: buildTranscribePrompt(doc),
        attachments: [{ name: doc.fileName ?? doc.id, mimeType: doc.mimeType, data: bytes.value }],
      },
      TranscriptSchema,
    );
    if (!answer.ok) return answer;
    ws.transcripts.set(doc.id, answer.value.text);
    return reply({ document_id: doc.id, file: doc.fileName, text: answer.value.text });
  },
});

export const extractFields = defineTool({
  name: "extract_fields",
  title: "Copied the key details, with quotes",
  description: "Copies the office playbook's fields from the documents, each value with its document, page and a verbatim quote. Needs an office playbook.",
  inputExample: {},
  input: NoInput,
  async run(_input, ctx) {
    const done = await ctx.workspace.ensure("extract");
    if (!done.ok) return done;
    const r = ctx.workspace.state.results.extract;
    if (r?.status === "stub") return reply({ fields: [], note: "This playbook lists no fields yet. Use read_document to read the documents yourself." });
    return reply({
      fields: (r?.data.fields ?? []).map((f) => ({ field: f.key, value: f.value, document_id: f.documentId, page: f.page, quote: f.quote })),
      skipped: r?.data.skipped ?? [],
    });
  },
});
