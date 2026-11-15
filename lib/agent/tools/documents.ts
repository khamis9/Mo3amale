// Document tools: reading the matter's documents, from a quick look to a full text.
// Full texts are what Barry's quotes are checked against (check_against, the answer guard).

import { z } from "zod";
import { fail } from "../../result.ts";
import { NoInput, reply } from "./shared.ts";
import { defineTool } from "./types.ts";

export const readDocuments = defineTool({
  name: "read_documents",
  title: "Read the documents",
  summary: "A quick look at every document: kind, language, issue date if printed, and a short summary.",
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
  title: "Read documents in full",
  summary: "The full text of one or more documents, exactly as written: give document_ids (all you need, in one call).",
  description: "The full text of documents, exactly as written. Read every document you need in one call by listing their ids. Use it to read closely and to quote evidence.",
  inputExample: { document_ids: ["<id>", "<id>"] },
  input: z
    .object({ document_id: z.string().min(1).optional(), document_ids: z.array(z.string().min(1)).min(1).max(20).optional() })
    .strict()
    .refine((x) => x.document_id || x.document_ids, "give document_ids"),
  async run(input, ctx) {
    const ids = [...new Set([...(input.document_ids ?? []), ...(input.document_id ? [input.document_id] : [])])];
    const documents: { document_id: string; file: string | null; warning?: string; text: string }[] = [];
    const failed: { document_id: string; why: string }[] = [];
    for (const id of ids) {
      const text = await ctx.workspace.transcribe(id);
      const doc = ctx.workspace.state.documents.find((d) => d.id === id);
      const warning = ctx.workspace.guardNote(id);
      if (text.ok) documents.push({ document_id: id, file: doc?.fileName ?? null, ...(warning ? { warning } : {}), text: text.value });
      else failed.push({ document_id: id, why: text.error });
    }
    if (documents.length === 0) return fail(failed.map((f) => f.why).join("; "));
    return reply({ documents, failed });
  },
});

export const extractFields = defineTool({
  name: "extract_fields",
  title: "Copied the key details, with quotes",
  summary: "Copies the office playbook's fields from the documents, each with its document, page and quote.",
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
