// Drafting tools: the brief, the message to the client and the legal paper.
// Drafts only: a message can be filed for approval, never sent (CLAUDE.md rule 1).

import { fillPaper } from "../../drafts/paper.ts";
import { fail } from "../../result.ts";
import { NoInput, playbookOf, reply } from "./shared.ts";
import { defineTool } from "./types.ts";

export const writeBrief = defineTool({
  name: "write_brief",
  title: "Wrote the brief",
  description: "Writes and saves the lawyer's one-page brief for the case from the office playbook's checks: facts, issues, next steps and the decision.",
  inputExample: {},
  input: NoInput,
  async run(_input, ctx) {
    const done = await ctx.workspace.ensure("brief");
    if (!done.ok) return done;
    const body = ctx.workspace.state.results.brief?.data.body;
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
  description: "Drafts the legal paper for this matter's transaction type (e.g. the petition or the power of attorney), filled from the documents. Blanks are left for the lawyer, who verifies every field.",
  inputExample: {},
  input: NoInput,
  async run(_input, ctx) {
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
