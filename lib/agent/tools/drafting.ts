// Drafting tools: the brief, the message to the client and the legal paper.
// Drafts only: a message can be filed for approval, never sent (CLAUDE.md rule 1).

import { z } from "zod";
import { fillPaper } from "../../drafts/paper.ts";
import { foldText } from "../../checks/names.ts";
import { fail } from "../../result.ts";
import { checkCitations, CitationSchema } from "../answer.ts";
import { writeBarryBrief } from "../barry-brief.ts";
import { checkRedlines, DraftInputSchema, RedlineInputSchema, resolveDraft, type KnownFact } from "../drafting.ts";
import { NoInput, playbookOf, reply } from "./shared.ts";
import { defineTool, type ToolContext } from "./types.ts";
import { documentTemplateMenu } from "../../drafts/template-catalog.ts";
import { TemplateInputSchema, resolveTemplate } from "../../drafts/template-document.ts";
import { renderTemplatePdf, templateBytes, templateHash } from "../../drafts/template-pdf.ts";
import { documentTexts } from "./shared.ts";
import { previousConversationState } from "../conversation-state.ts";

export const writeBrief = defineTool({
  name: "write_brief",
  title: "Wrote the brief",
  summary: "Write and save the lawyer's one-page brief from your work so far. Runs nothing new.",
  description:
    "Writes and saves the lawyer's one-page brief from your work so far: the facts you read with verified quotes, your checklist, and the office playbook's checks if they ran. It runs nothing new, so do the work first. A Run Barry intake writes it for you at the end.",
  inputExample: {},
  input: NoInput,
  async run(_input, ctx) {
    const written = await writeBarryBrief(ctx.workspace, ctx.today);
    if (!written.ok) return written;
    const body = written.value.body;
    return reply({
      decision: body?.decision,
      facts: body?.facts.map((f) => f.text) ?? [],
      issues: body?.issues.map((i) => ({ severity: i.severity, title: i.title, text: i.text, rule: i.rule ?? null, who_acts: i.route })) ?? [],
      next_steps: body?.next_steps ?? [],
    });
  },
});

export const draftClientRequest = defineTool({
  name: "draft_client_request",
  title: "Drafted the message to the client",
  description: "Drafts the message asking the client for what the office playbook says is missing. If the checks are decisive it is filed for the lawyer's approval. It is never sent by you.",
  inputExample: {},
  input: NoInput,
  async run(_input, ctx) {
    const done = await ctx.workspace.ensure("draft");
    if (!done.ok) return done;
    const r = ctx.workspace.state.results.draft;
    const drafts = r?.data.drafts ?? [];
    const filed = r?.status === "done" && drafts.length > 0;
    const first = drafts[0];
    return reply(
      {
        drafts: drafts.map((d) => ({ to: d.recipient, subject: d.subject, body: d.body, items: d.items })),
        filed_for_approval: filed,
        note: drafts.length === 0 ? "Nothing to ask the client, or this playbook has no message template." : null,
      },
      first ? { kind: "client_message", to: first.recipient, subject: first.subject, body: first.body, items: first.items, filedForApproval: filed } : undefined,
    );
  },
});

export const draftPaper = defineTool({
  name: "draft_paper",
  title: "Drafted the legal paper",
  summary: "Fill a supplied legal template as an editable PDF + JSON, or draft the category's office paper.",
  description: "For a supplied PDF use {template_id, scope_confirmed:true, fields:[{field,value,source:'user'|'document',quote,document_id?}]}. Match scope and exclusions first; ask once if compatibility is unknown. Copy values and quotes exactly from the user's words or read documents. Reuse prior matter facts; never ask for laws. Call with fields:[] to produce an editable blank draft immediately when details are missing, then list missing fields together. Do not run classification or checks first for a supplied PDF. Successful output includes actual PDF-ready JSON and a downloadable draft artifact. Signatures remain blank. For the category's existing office paper use {}. Available PDF templates:\n" + documentTemplateMenu(),
  inputExample: {template_id:'company_registration',scope_confirmed:true,fields:[]},
  input: z.union([NoInput, TemplateInputSchema]),
  async run(input, ctx) {
    const supplied = TemplateInputSchema.safeParse(input);
    if (supplied.success) {
      try {
        const { workspace } = ctx;
        const previous = previousConversationState(workspace.memory);
        const evidence = { userTexts: [ctx.request ?? '', ...workspace.memory.messages.filter(m=>m.role==='lawyer').map(m=>m.body), ...(previous?.facts.map(f=>f.quote)??[])], documents:documentTexts(ctx).flatMap(d=>d.texts.map(text=>({id:d.id,text}))) };
        const draft = resolveTemplate(supplied.data, evidence, workspace.ids, templateHash(await templateBytes(supplied.data.template_id)));
        const rendered = await renderTemplatePdf(draft);
        return reply({template_id:rendered.draft.templateId,title:rendered.draft.title,status:rendered.draft.status,filled:rendered.draft.fields.filter(f=>f.value!==null).map(f=>({field:f.key,value:f.value,source:f.source})),missing:rendered.draft.fields.filter(f=>f.value===null).map(f=>({field:f.key,required:f.required,reason:f.reason})),downloads:['editable PDF','structured JSON'],note:'Saved in View drafts. Draft only; signatures and official-use sections remain blank.'}, {kind:'template_document',document:rendered.draft});
      } catch (error) { return fail(error instanceof Error ? error.message : 'Could not prepare the PDF draft.'); }
    }
    const done = await ctx.workspace.ensure("check");
    if (!done.ok) return done;
    const playbook = playbookOf(ctx);
    const templateId = playbook?.drafts.paper;
    if (!playbook || !templateId) return fail("this transaction type has no paper template yet");
    const template = ctx.config.papers[templateId];
    if (!template) return fail(`paper template ${templateId} is not loaded`);
    const { case: c, results } = ctx.workspace.state;
    const paper = fillPaper(template, {
      fields: results.check?.data.fields ?? [],
      fieldLabels: Object.fromEntries(playbook.output_form.fields.map((f) => [f.key, f.label])),
      caseValues: { reference: c.reference, client_name: c.clientName },
    });
    return reply(
      {
        title: paper.title,
        filled: paper.slots.filter((x) => x.value !== null).map((x) => ({ field: x.label, value: x.value })),
        blank: paper.slots.filter((x) => x.value === null).map((x) => ({ field: x.label, why: x.hint })),
        note: template.origin === "generated"
          ? "Generated placeholder template, not one of the office's forms. Tell the lawyer it must be checked line by line."
          : null,
      },
      { kind: "paper", paper },
    );
  },
});

/** Every value code may put into a drafted paper: verified document facts, playbook fields, and the case itself. */
function knownFacts(ctx: ToolContext): KnownFact[] {
  const { state, facts } = ctx.workspace;
  const out = new Map<string, KnownFact>();
  const add = (k: KnownFact) => {
    const prev = out.get(k.key);
    if (!prev) return void out.set(k.key, k);
    // Two sources with different values: the lawyer decides, so the slot stays empty.
    const same = prev.value !== null && k.value !== null && foldText(prev.value) === foldText(k.value);
    out.set(k.key, { ...prev, value: same ? prev.value : null, documentIds: [...new Set([...prev.documentIds, ...k.documentIds])] });
  };
  add({ key: "reference", label: "Case reference", value: state.case.reference, documentIds: [], from: "case" });
  add({ key: "client_name", label: "Client", value: state.case.clientName, documentIds: [], from: "case" });
  for (const list of facts.values()) {
    for (const f of list.filter((x) => x.verified)) add({ key: f.key, label: f.label, value: f.value, documentIds: [f.documentId], from: "documents" });
  }
  const labels = Object.fromEntries((playbookOf(ctx)?.output_form.fields ?? []).map((f) => [f.key, f.label]));
  for (const f of state.results.check?.data.fields ?? []) {
    if (f.value !== null) add({ key: f.key, label: labels[f.key] ?? f.key, value: f.value, documentIds: f.documentIds, from: "documents" });
  }
  return [...out.values()];
}

export const draftDocument = defineTool({
  name: "draft_document",
  title: "Drafted a document from scratch",
  summary: "Write a legal paper line by line. Never type a name, number or date: use {{fact:<key>}} or {{blank:<what>}}.",
  description:
    "Write any legal paper yourself (a petition, power of attorney, contract, notice, letter), line by line, in its language. Never type a name, number or date: write {{fact:<key>}} with a key from extract_facts, extract_fields, or 'reference'/'client_name', and code fills the verified value. Write {{blank:<what is needed>}} for anything the documents don't show. Prefer draft_paper when the office has a template.",
  inputExample: {
    title: "وكالة خاصة",
    title_en: "Special power of attorney",
    language: "ar",
    lines: ["أنا الموقّع أدناه {{fact:principal_name}}،", "أوكّل {{fact:attorney_name}} ليقوم ببيع العقار رقم {{fact:plot_number}}.", "حدود الوكالة: {{blank:limits of the power}}."],
    signature: ["الموكِّل", "التاريخ"],
  },
  input: DraftInputSchema,
  async run(input, ctx) {
    const { paper, typedNumbers, unknownFacts } = resolveDraft(input, knownFacts(ctx));
    return reply(
      {
        title: paper.title,
        filled: paper.slots.filter((x) => x.value !== null).map((x) => ({ field: x.label, value: x.value })),
        blank: paper.slots.filter((x) => x.value === null).map((x) => ({ field: x.label, why: x.hint })),
        unknown_fact_keys: unknownFacts,
        typed_numbers: typedNumbers,
        note: [
          "Drafted from scratch, not an office template: tell the lawyer to check the wording line by line.",
          unknownFacts.length ? "Some fact keys matched no verified fact: they are blanks now. Run extract_facts to fill them." : null,
          typedNumbers.length ? "You typed numbers straight into the text: put them in {{fact:...}} or {{blank:...}} slots instead." : null,
        ].filter(Boolean).join(" "),
      },
      { kind: "paper", paper },
    );
  },
});

const MemoInputSchema = z
  .object({
    title: z.string().min(2).max(200),
    sections: z.array(z.object({ heading: z.string().min(1).max(150), text: z.string().min(1).max(4000) }).strict()).min(1).max(12),
    citations: z.array(CitationSchema).max(30).default([]),
  })
  .strict();

export const writeMemo = defineTool({
  name: "write_memo",
  title: "Wrote a memo",
  description:
    "Write a memo for the lawyer (research, advice, a case summary) in sections. Keep facts from documents, law from search_law, and your own judgment apart, and say which is which. Cite with exact quotes: code checks every citation.",
  inputExample: {
    title: "Can the heirs sell before the inheritance deed?",
    sections: [{ heading: "Facts", text: "..." }, { heading: "My view", text: "..." }],
    citations: [{ kind: "document", document_id: "<id>", quote: "<exact words>" }],
  },
  input: MemoInputSchema,
  async run(input, ctx) {
    const { state, transcripts } = ctx.workspace;
    const citations = checkCitations(input.citations, state, ctx.config.library, ctx.today, transcripts);
    const unverified = citations.filter((c) => !c.verified);
    return reply(
      {
        title: input.title,
        sections: input.sections.length,
        citations: citations.map((c) => ({ source: c.source, verified: c.verified, reason: c.reason })),
        note: unverified.length ? `${unverified.length} citations could not be checked: the memo shows them as unverified.` : null,
      },
      { kind: "memo", title: input.title, sections: input.sections, citations },
    );
  },
});

export const redline = defineTool({
  name: "redline",
  title: "Suggested edits to a document",
  summary: "Suggest edits to a document: each original passage copied exactly, its replacement, and why.",
  description:
    "Suggest edits to a document (e.g. a contract against the office's positions): for each, the original passage copied exactly from read_document, the replacement ('' to delete) and why. Code checks every original passage is in the document.",
  inputExample: { document_id: "<id>", edits: [{ original: "<exact words>", replacement: "<new words>", reason: "<why>" }] },
  input: RedlineInputSchema,
  async run(input, ctx) {
    const text = await ctx.workspace.transcribe(input.document_id);
    if (!text.ok) return text;
    const edits = checkRedlines(input, text.value);
    const doc = ctx.workspace.state.documents.find((d) => d.id === input.document_id);
    const missing = edits.filter((e) => !e.found).length;
    return reply(
      {
        edits: edits.map((e, i) => ({ edit: i + 1, found: e.found })),
        note: missing ? `${missing} original passages are not in the document word for word: copy them exactly from read_document.` : null,
      },
      { kind: "redline", documentId: input.document_id, document: doc?.fileName ?? input.document_id, edits },
    );
  },
});
