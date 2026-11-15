// Stage 5 (PLAN.md section 4): run the generic check library against the playbook.
// No model call. Results are "done" only when the playbook is confirmed (active)
// and extraction was real; otherwise they are shown but marked stub, never decisive.

import { checkFields, checkRequiredDocuments } from "../../checks/fields.ts";
import { ok } from "../../result.ts";
import type { Stage } from "./types.ts";

export const checkStage: Stage<"check"> = {
  name: "check",
  async run(state, ctx) {
    const slug = state.results.classify?.data.category;
    const playbook = slug ? ctx.config.categories[slug] : undefined;
    if (!playbook || (playbook.required_documents.length === 0 && playbook.output_form.fields.length === 0)) {
      return ok({ status: "stub", data: { fields: [], checks: [] } });
    }

    const documents = checkRequiredDocuments(playbook.required_documents, state.documents);
    const fields = checkFields(playbook.output_form.fields, state.results.extract?.data.fields ?? []);
    // TODO(_checks): RECENCY (document age vs. a config threshold) once playbooks say how recent.
    const decisive = playbook.status === "active" && state.results.extract?.status === "done";
    return ok({
      status: decisive ? "done" : "stub",
      data: { fields: fields.fields, checks: [...documents, ...fields.checks] },
    });
  },
};
