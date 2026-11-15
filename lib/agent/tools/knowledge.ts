// Office knowledge: Barry turns the checklist he built for a matter into a proposed
// office playbook. It is only a proposal: the file is shown to the lawyer, who approves
// it by adding it to /config. Nothing here changes office practice by itself.

import { z } from "zod";
import { Mo3amleConfigSchema } from "../../config/schema.ts";
import { fail } from "../../result.ts";
import { reply } from "./shared.ts";
import { defineTool } from "./types.ts";

const SLUG = /^[a-z][a-z0-9_]{2,40}$/;

function kindOf(requirement: string, i: number): string {
  const s = requirement.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return s || `document-${i + 1}`;
}

export const proposePlaybook = defineTool({
  name: "propose_playbook",
  title: "Proposed an office playbook",
  summary: "Turn your checklist into a proposed office playbook for this kind of matter, for the lawyer.",
  description:
    "Turn the checklist you built for this matter into a proposed office playbook for this kind of matter, so next time the office has a standard. Only for a matter type the office has no playbook for. The lawyer approves it; until then it changes nothing.",
  inputExample: { slug: "heirs_property_sale", name_en: "Sale of a property by the heirs", name_ar: "بيع عقار ورثة", description: "One sentence on what this matter is." },
  input: z
    .object({
      slug: z.string().regex(SLUG, "snake_case, 3 to 41 characters"),
      name_en: z.string().min(3).max(80),
      name_ar: z.string().min(2).max(80),
      description: z.string().min(10).max(300),
    })
    .strict(),
  async run(input, ctx) {
    const checklist = ctx.workspace.checklist;
    if (!checklist) return fail("there is no checklist to turn into a playbook. Build one with build_checklist first.");
    if (ctx.config.categories[input.slug]) return fail(`the office already has a playbook "${input.slug}". Propose changes to the lawyer instead.`);
    const documents = checklist.items.filter((i) => i.kind === "document");
    if (documents.length === 0) return fail("the checklist lists no documents, so there is nothing a playbook could check yet.");

    const proposal = Mo3amleConfigSchema.safeParse({
      key: input.slug,
      version: 1,
      status: "stub", // never active until a lawyer confirms it
      display_name: { en: input.name_en, ar: input.name_ar },
      description: input.description,
      authority: null,
      required_documents: documents.map((d, i) => ({ kind: kindOf(d.requirement, i), label: d.requirement, original_required: null, copies: null, conditions: d.why })),
      fee_rules: { currency: null, source: null, items: [] }, // never invent fees
      output_form: { form_name: null, fields: [] },
    });
    if (!proposal.success) return fail(`the proposal does not fit the playbook format: ${proposal.error.issues[0]?.message ?? "invalid"}`);
    const leftOut = checklist.items.filter((i) => i.kind !== "document").map((i) => i.requirement);
    return reply(
      {
        slug: input.slug,
        required_documents: documents.length,
        left_out: leftOut,
        note: "Proposed, not adopted. Tell the lawyer it becomes office practice only once they approve it and it is added to /config. Facts and steps from the checklist are not part of the playbook format yet.",
      },
      { kind: "playbook_proposal", file: `config/mo3amle.${input.slug}.json`, playbook: proposal.data, leftOut },
    );
  },
});
