// Analysis tools: what kind of matter this is and what it requires. With an office
// playbook Barry checks against it; without one he decides the requirements himself
// (build_checklist) and assesses the file (check_against), quoting his evidence.

import { z } from "zod";
import { fail } from "../../result.ts";
import { assessChecklist, AssessmentInputSchema, buildChecklist, ChecklistInputSchema, checklistSummary, type DocumentText } from "../checklist.ts";
import { CHECK_ROUTE } from "../routes.ts";
import { NoInput, playbookHasRequirements, playbookOf, reply } from "./shared.ts";
import { defineTool, type ToolContext } from "./types.ts";

export const identifyTransaction = defineTool({
  name: "identify_transaction",
  title: "Worked out the transaction type",
  description: "Matches the case to one of the office's transaction types, with a confidence. 'unknown' just means the office has no playbook for it: you can still handle it with build_checklist.",
  inputExample: {},
  input: NoInput,
  async run(_input, ctx) {
    const done = await ctx.workspace.ensure("classify");
    if (!done.ok) return done;
    const c = ctx.workspace.state.results.classify?.data;
    const playbook = playbookOf(ctx);
    return reply({
      category: c?.category,
      confidence: c?.confidence,
      reason: c?.reason,
      playbook: playbook
        ? { name: playbook.display_name.en, name_ar: playbook.display_name.ar, confirmed_by_lawyer: playbook.status === "active", has_requirements: playbookHasRequirements(ctx) }
        : null,
      note: playbookHasRequirements(ctx) ? null : "No usable office playbook: decide the requirements yourself with build_checklist.",
    });
  },
});

export const getPlaybook = defineTool({
  name: "get_playbook",
  title: "Looked up the office playbook",
  description: "What the office's playbook for a transaction type requires: documents and fields.",
  inputExample: { category: "inheritance_deed" },
  input: z.object({ category: z.string() }).strict(),
  async run({ category }, ctx) {
    const playbook = ctx.config.categories[category];
    if (!playbook) return fail(`no office playbook "${category}". Known: ${ctx.config.pipeline.categories.join(", ")}. Without one, use build_checklist.`);
    return reply({
      name: playbook.display_name.en,
      name_ar: playbook.display_name.ar,
      confirmed_by_lawyer: playbook.status === "active",
      required_documents: playbook.required_documents.map((d) => ({ kind: d.kind, label: d.label, conditions: d.conditions })),
      fields: playbook.output_form.fields.map((f) => ({ key: f.key, label: f.label, required: f.required, read_from: f.sources })),
    });
  },
});

export const checkRequirements = defineTool({
  name: "check_requirements",
  title: "Checked the file against the office playbook",
  description: "Checks the file against the office playbook: missing documents, missing or disagreeing fields, and who must act on each. Needs an office playbook with requirements; otherwise use build_checklist.",
  inputExample: {},
  input: NoInput,
  async run(_input, ctx) {
    const done = await ctx.workspace.ensure("investigate");
    if (!done.ok) return done;
    if (!playbookHasRequirements(ctx)) return fail("the office playbook for this matter lists no requirements yet. Decide them yourself with build_checklist.");
    const { check, investigate } = ctx.workspace.state.results;
    const playbook = playbookOf(ctx);
    const checks = check?.data.checks ?? [];
    return reply({
      decisive: check?.status === "done",
      note: check?.status === "done" ? null : "The playbook is not confirmed by a lawyer, so these checks are indicative only.",
      missing_documents: checks
        .filter((c) => c.type === "required_document" && c.status === "fail")
        .map((c) => playbook?.required_documents.find((d) => d.kind === c.subject)?.label ?? c.subject),
      problems: checks
        .filter((c) => c.status !== "pass")
        .map((c) => {
          const e = investigate?.data.exceptions.find((x) => x.checkKey === c.key);
          return { check: c.key, status: c.status, detail: c.detail, who_acts: e?.route ?? CHECK_ROUTE[c.type], resolution: e?.resolution ?? null };
        }),
      passed: checks.filter((c) => c.status === "pass").length,
    });
  },
});

export const buildChecklistTool = defineTool({
  name: "build_checklist",
  title: "Worked out what this matter requires",
  description: "Write your own checklist for this matter from your knowledge of Lebanese law and practice: the documents, facts and steps it needs, each with why. Give an article_id only if search_law returned it. Use it whenever there is no usable office playbook, then assess the file with check_against.",
  inputExample: {
    matter: "Inheritance deed for a deceased Lebanese citizen",
    items: [
      { requirement: "Death record of the deceased", kind: "document", why: "Proves the death and its date", article_id: null },
      { requirement: "The deceased's religious community is known", kind: "fact", why: "Inheritance rules depend on it", article_id: null },
    ],
  },
  input: ChecklistInputSchema,
  async run(input, ctx) {
    const checklist = buildChecklist(input, ctx.config.library, ctx.today);
    ctx.workspace.checklist = checklist;
    const unverified = checklist.items.filter((i) => i.legal && !i.legal.verified).map((i) => i.id);
    return reply(
      {
        items: checklist.items.map((i) => ({ id: i.id, requirement: i.requirement, kind: i.kind, legal_basis: i.legal ? { source: i.legal.source, verified: i.legal.verified } : null })),
        note: [
          "This checklist is your judgment, not office practice: say so to the lawyer.",
          unverified.length ? `Articles not in the reviewed library (${unverified.join(", ")}): don't present them as law.` : null,
          "Next: read the documents with read_document and assess each item with check_against, quoting evidence.",
        ].filter(Boolean).join(" "),
      },
      { kind: "checklist", checklist },
    );
  },
});

/** Every text a quote from each document may be checked against: its transcript and extracted quotes. */
function documentTexts(ctx: ToolContext): DocumentText[] {
  const { state, transcripts } = ctx.workspace;
  const extracted = state.results.extract?.data.fields ?? [];
  return state.documents.map((d) => ({
    id: d.id,
    name: d.fileName ?? d.id,
    texts: [
      ...(transcripts.has(d.id) ? [transcripts.get(d.id) as string] : []),
      ...extracted.filter((o) => o.documentId === d.id && o.quote !== null).map((o) => o.quote as string),
    ],
  }));
}

export const checkAgainst = defineTool({
  name: "check_against",
  title: "Checked the file against the checklist",
  description: "Assess each item of your checklist as met, missing or unclear. For 'met', quote the words that prove it, copied exactly from read_document. Code checks every quote: a 'met' without a quote found in the document becomes 'unclear'.",
  inputExample: { results: [{ item: "r1", status: "met", evidence: [{ document_id: "<id>", quote: "<exact words>" }], note: "" }] },
  input: AssessmentInputSchema,
  async run(input, ctx) {
    const current = ctx.workspace.checklist;
    if (!current) return fail("there is no checklist yet. Build one with build_checklist first.");
    const { checklist, unknownItems } = assessChecklist(current, input, documentTexts(ctx));
    ctx.workspace.checklist = checklist;
    const s = checklistSummary(checklist);
    return reply(
      {
        summary: s,
        items: checklist.items.map((i) => ({ id: i.id, requirement: i.requirement, status: i.status, quotes_verified: i.evidence.filter((e) => e.verified).length, note: i.note || null })),
        note: [
          unknownItems.length ? `Unknown items ignored: ${unknownItems.join(", ")}.` : null,
          s.notAssessed ? `${s.notAssessed} items not assessed yet.` : null,
        ].filter(Boolean).join(" ") || null,
      },
      { kind: "checklist", checklist },
    );
  },
});
