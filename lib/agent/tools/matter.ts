// Matter tools: what Barry knows about the case as a whole, and what he keeps for later.

import { z } from "zod";
import { containsVerbatim } from "../../law/library.ts";
import { fail } from "../../result.ts";
import { buildTimeline, MEMORY_KINDS } from "../memory.ts";
import { categoryOf } from "../workspace.ts";
import { documentTexts, NoInput, playbookOf, reply } from "./shared.ts";
import { defineTool } from "./types.ts";

export const caseOverview = defineTool({
  name: "case_overview",
  title: "Looked at the case",
  summary: "Case status and transaction type only. Reference, note and documents are already above: don't call for them.",
  description: "The case's status, transaction type and how much you remember about it. Its reference, note and documents are already in your prompt.",
  inputExample: {},
  input: NoInput,
  async run(_input, ctx) {
    const { case: c, documents } = ctx.workspace.state;
    return reply({
      reference: c.reference,
      client: c.clientName,
      lawyer_note: c.summary,
      status: c.status,
      documents: documents.map((d) => ({ id: d.id, kind: d.kind, file: d.fileName })),
      transaction_type: ctx.workspace.state.results.classify ? categoryOf(ctx.workspace.state) : "not identified yet",
      remembered_items: ctx.workspace.memory.items.length,
    });
  },
});

const RememberSchema = z
  .object({
    kind: z.enum(MEMORY_KINDS),
    text: z.string().min(3).max(1000),
    event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD").nullable().default(null),
    document_id: z.string().min(1).nullable().default(null),
    quote: z.string().min(1).max(500).nullable().default(null),
  })
  .strict()
  .refine((x) => x.quote === null || x.document_id !== null, "a quote needs the document_id it comes from");

export const remember = defineTool({
  name: "remember",
  title: "Noted it in the matter",
  description: "Keeps something for later in this matter: a fact the lawyer told you, a decision, an open question or a note. Give event_date if it happened on a date (it goes on the timeline). A quote must be copied exactly from read_document.",
  inputExample: { kind: "fact", text: "The client says there was no second marriage.", event_date: null, document_id: null, quote: null },
  input: RememberSchema,
  async run(input, ctx) {
    let quoteVerified = false;
    if (input.quote && input.document_id) {
      const doc = documentTexts(ctx).find((d) => d.id === input.document_id);
      if (!doc) return fail(`no document "${input.document_id}" in this case`);
      quoteVerified = doc.texts.some((t) => containsVerbatim(t, input.quote as string));
      if (!quoteVerified) return fail("that quote is not in the document's text. Read the document with read_document and copy the words exactly, or remember it without a quote.");
    }
    const saved = await ctx.workspace.remember({
      kind: input.kind, text: input.text, eventDate: input.event_date, documentId: input.document_id, quote: input.quote, quoteVerified,
    });
    if (!saved.ok) return saved;
    return reply({ remembered: input.text, kind: input.kind, quote_verified: input.quote ? quoteVerified : null });
  },
});

export const getTimeline = defineTool({
  name: "get_timeline",
  title: "Built the matter's timeline",
  summary: "Every dated event in the matter, oldest first: issue dates, dates in documents, dated memories.",
  description: "Every dated event in the matter, oldest first: when documents were issued, dates read from them, and dated events you remembered. Use it for deadlines, chronology and 'what happened when'.",
  inputExample: {},
  input: NoInput,
  async run(_input, ctx) {
    const done = await ctx.workspace.ensure("read");
    if (!done.ok) return done;
    const { state, memory } = ctx.workspace;
    const labels = Object.fromEntries((playbookOf(ctx)?.output_form.fields ?? []).map((f) => [f.key, f.label]));
    const events = buildTimeline({
      documents: state.documents.map((d) => ({ id: d.id, name: d.fileName ?? d.id })),
      read: state.results.read?.data.documents ?? [],
      extracted: (state.results.extract?.data.fields ?? []).map((f) => ({ key: f.key, label: labels[f.key] ?? f.key, value: f.value, documentId: f.documentId })),
      memory: memory.items,
    });
    return reply({
      events,
      note: events.length ? null : "No dated events yet. Read the documents in full or remember dated facts to build the timeline.",
    });
  },
});
