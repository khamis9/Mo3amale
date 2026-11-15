// Fact tools: read the facts of any document (not just a playbook's fields), search the
// matter's documents, and compare what they say. The model reads; code checks every
// quote against the document's text and does the comparing.

import { z } from "zod";
import { generateJson } from "../../llm/generate-json.ts";
import { ok, type Result } from "../../result.ts";
import { compareFacts, FactsAnswerSchema, searchDocuments, verifyFacts, type DocFact } from "../facts.ts";
import { buildFactsPrompt, FACTS_SYSTEM } from "../prompts.ts";
import { reply } from "./shared.ts";
import { defineTool, type ToolContext } from "./types.ts";

const DocumentIds = z.array(z.string().min(1)).min(1).max(20).nullable().default(null);

/** The facts of one document, read once per run and checked against its text. */
async function factsOf(ctx: ToolContext, documentId: string): Promise<Result<DocFact[]>> {
  const ws = ctx.workspace;
  const cached = ws.facts.get(documentId);
  if (cached) return ok(cached);
  const text = await ws.transcribe(documentId);
  if (!text.ok) return text;
  const restored = ws.facts.get(documentId);
  if (restored) return ok(restored);
  const doc = ws.state.documents.find((d) => d.id === documentId);
  const answer = await generateJson(
    ws.ctx.llm,
    { task: "extract", system: FACTS_SYSTEM, prompt: buildFactsPrompt(doc?.fileName ?? null, text.value) },
    FactsAnswerSchema,
  );
  if (!answer.ok) return answer;
  const facts = verifyFacts(answer.value.facts, { id: documentId, name: doc?.fileName ?? documentId, text: text.value });
  ws.facts.set(documentId, facts);
  const saved = await ws.cacheFacts(documentId, answer.value.facts);
  if (!saved.ok) return saved;
  return ok(facts);
}

/** The ids to work on: the ones asked for, or every document of the case. */
function targets(ctx: ToolContext, ids: string[] | null): string[] {
  return ids ?? ctx.workspace.state.documents.map((d) => d.id);
}

export const extractFacts = defineTool({
  name: "extract_facts",
  title: "Read the facts of a document",
  summary: "The facts of one document (parties, dates, amounts, ids, property, obligations), each quoted.",
  description: "Lists the facts of one document (parties, dates, amounts, identifiers, property, obligations), each with a quote. Works on any document, with or without a playbook. Only facts marked verified may be cited.",
  inputExample: { document_id: "<id from case_overview>" },
  input: z.object({ document_id: z.string().min(1) }).strict(),
  async run({ document_id }, ctx) {
    const facts = await factsOf(ctx, document_id);
    if (!facts.ok) return facts;
    const unverified = facts.value.filter((f) => !f.verified).length;
    const warning = ctx.workspace.guardNote(document_id);
    return reply({
      document_id,
      ...(warning ? { warning } : {}),
      facts: facts.value.map((f) => ({ key: f.key, category: f.category, label: f.label, value: f.value, quote: f.quote, verified: f.verified })),
      note: unverified ? `${unverified} facts were not found word for word in the text: don't cite them.` : null,
    });
  },
});

export const findInDocuments = defineTool({
  name: "find_in_documents",
  title: "Searched the documents",
  summary: "Find the lines of the documents that mention a name, number or word (spelling-insensitive).",
  description: "Finds the lines of the matter's documents that mention something (a name, a number, a word), ignoring spelling differences such as Arabic letter variants and digits. Reads documents in full if needed.",
  inputExample: { query: "FAKE-PLOT-512", document_ids: null },
  input: z.object({ query: z.string().min(2).max(200), document_ids: DocumentIds }).strict(),
  async run({ query, document_ids }, ctx) {
    const docs: { id: string; name: string; text: string }[] = [];
    const unread: { document_id: string; why: string }[] = [];
    for (const id of targets(ctx, document_ids)) {
      const text = await ctx.workspace.transcribe(id);
      if (!text.ok) {
        unread.push({ document_id: id, why: text.error });
        continue;
      }
      const name = ctx.workspace.state.documents.find((d) => d.id === id)?.fileName ?? id;
      docs.push({ id, name, text: text.value });
    }
    const hits = searchDocuments(docs, query);
    const warnings = docs.flatMap((d) => {
      const warning = ctx.workspace.guardNote(d.id);
      return warning ? [{ document_id: d.id, warning }] : [];
    });
    return reply({
      ...(warnings.length ? { warnings } : {}),
      hits: hits.map((h) => ({ document_id: h.documentId, document: h.document, line: h.line, text: h.text })),
      searched: docs.length,
      unread,
      note: hits.length ? "Each line is quoted exactly as written: you may cite it." : "Nothing found in the documents searched.",
    });
  },
});

export const compareDocuments = defineTool({
  name: "compare_documents",
  title: "Compared the documents",
  summary: "Where the documents agree, differ only in spelling, or conflict on the same facts.",
  description: "Compares what the matter's documents say about the same facts (names, numbers, dates): where they agree, where a name is only spelled differently, and where they conflict. Reads each document's facts if needed.",
  inputExample: { document_ids: null },
  input: z.object({ document_ids: DocumentIds }).strict(),
  async run({ document_ids }, ctx) {
    const all: DocFact[] = [];
    const unread: { document_id: string; why: string }[] = [];
    for (const id of targets(ctx, document_ids)) {
      const facts = await factsOf(ctx, id);
      if (facts.ok) all.push(...facts.value);
      else unread.push({ document_id: id, why: facts.error });
    }
    const comparisons = compareFacts(all);
    return reply({
      conflicts: comparisons.filter((c) => c.outcome === "conflict"),
      spelling_variants: comparisons.filter((c) => c.outcome === "spelling_variant"),
      agreements: comparisons.filter((c) => c.outcome === "agree").map((c) => ({ key: c.key, label: c.label, value: c.values[0].value, documents: c.values[0].documents })),
      unread,
      note: "Agreement shows consistency between documents, not that they are authentic. Only verified facts were compared.",
    });
  },
});
