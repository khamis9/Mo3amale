// Matter tools: what Barry knows about the case as a whole.

import { categoryOf } from "../workspace.ts";
import { NoInput, reply } from "./shared.ts";
import { defineTool } from "./types.ts";

export const caseOverview = defineTool({
  name: "case_overview",
  title: "Looked at the case",
  description: "The case: reference, client, the lawyer's note, status and the list of attached documents (with their ids). Use it first when you need context.",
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
    });
  },
});
