// Stage 8 (PLAN.md section 4): draft the client request from the playbook's template.
// Items come from playbook labels only, never from document text, so nothing a
// document says can reach a client. Drafting is reversible; sending is not a stage.

import { renderTemplate } from "../../drafts/template.ts";
import { fail, ok } from "../../result.ts";
import { resolvedChecks } from "../outcome.ts";
import { CHECK_ROUTE } from "../routes.ts";
import type { Draft, Stage } from "./types.ts";

export const draftStage: Stage<"draft"> = {
  name: "draft",
  async run(state, ctx) {
    const slug = state.results.classify?.data.category;
    const playbook = slug ? ctx.config.categories[slug] : undefined;
    const templateId = playbook?.drafts.client_request;
    // TODO(_draft): transaction documents and the case summary (.docx) for READY cases.
    if (!playbook || !templateId) return ok({ status: "stub", data: { drafts: [] } });
    const template = ctx.config.templates[templateId];
    if (!template) return fail(`template ${templateId} is not loaded`);

    const check = state.results.check;
    const resolved = resolvedChecks(state.results); // never ask the client for what a rule settled
    const items = (check?.data.checks ?? [])
      .filter((c) => c.status === "fail" && CHECK_ROUTE[c.type] === "client" && !resolved.has(c.key))
      .map((c) => {
        if (c.type === "required_document") {
          return playbook.required_documents.find((d) => d.kind === c.subject)?.label ?? c.subject;
        }
        const label = playbook.output_form.fields.find((f) => f.key === c.subject)?.label ?? c.subject;
        return `A clear copy of a document showing the ${label.toLowerCase()}`;
      });

    const drafts: Draft[] = [];
    if (items.length > 0) {
      const values = { client_name: state.case.clientName, reference: state.case.reference, items: items.map((i) => `- ${i}`).join("\n") };
      const subject = renderTemplate(template.subject, values);
      if (!subject.ok) return subject;
      const body = renderTemplate(template.body, values);
      if (!body.ok) return body;
      drafts.push({
        kind: "client_request",
        templateId,
        language: template.language,
        recipient: state.case.clientName,
        subject: subject.value,
        body: body.value,
        items,
      });
    }
    // Only confirmed checks make a draft decisive; the pipeline files approvals only for "done".
    return ok({ status: check?.status === "done" ? "done" : "stub", data: { drafts } });
  },
};
