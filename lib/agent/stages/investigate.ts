// Stage 5b (PLAN.md section 4): try to resolve each failed check with a rule the
// playbook allows, then route what is left to the client or the lawyer. Today's
// rule: a spelling variant of a field whose identity anchors all agree. No model call.

import { sameNameVariant } from "../../checks/names.ts";
import type { CheckResult } from "../../checks/fields.ts";
import type { Mo3amleConfig } from "../../config/schema.ts";
import { ok } from "../../result.ts";
import { CHECK_ROUTE } from "../routes.ts";
import type { CaseState, Exception, Stage } from "./types.ts";

type Field = Mo3amleConfig["output_form"]["fields"][number];

/** The resolution for a disagreement that is only a spelling variant, or null. */
function resolveVariant(check: CheckResult, field: Field | undefined, playbook: Mo3amleConfig, state: CaseState): Exception | null {
  if (check.type !== "consistent" || !field?.variant_anchors) return null;
  const checks = state.results.check?.data;
  const shown = (state.results.extract?.data.fields ?? []).filter((o) => o.key === field.key && o.value !== null);
  const values = [...new Set(shown.map((o) => o.value as string))];
  if (values.length < 2 || !values.every((v) => sameNameVariant(v, values[0]))) return null;

  // Every anchor must be found, and no check on it may have failed (missing or disagreeing).
  for (const anchor of field.variant_anchors) {
    const found = checks?.fields.find((f) => f.key === anchor)?.value;
    const failed = checks?.checks.some((c) => c.subject === anchor && c.status === "fail");
    if (!found || failed) return null;
  }

  // A fixed rule, not a guess: the first document kind in the field's sources wins.
  const kindOf = (documentId: string) => state.documents.find((d) => d.id === documentId)?.kind ?? "";
  const ranked = [...shown].sort((a, b) => rank(field, kindOf(a.documentId)) - rank(field, kindOf(b.documentId)));
  const labels = field.variant_anchors.map((a) => playbook.output_form.fields.find((f) => f.key === a)?.label ?? a);
  return {
    checkKey: check.key,
    route: "auto",
    resolution: `Same person: the spellings differ only in writing, and ${labels.join(", ")} agree on every document.`,
    value: ranked[0].value,
  };
}

function rank(field: Field, kind: string): number {
  const i = field.sources.indexOf(kind);
  return i === -1 ? field.sources.length : i;
}

export const investigateStage: Stage<"investigate"> = {
  name: "investigate",
  async run(state, ctx) {
    const slug = state.results.classify?.data.category;
    const playbook = slug ? ctx.config.categories[slug] : undefined;
    const check = state.results.check;
    if (!playbook || !check) return ok({ status: "stub", data: { exceptions: [] } });

    const exceptions = check.data.checks
      .filter((c) => c.status !== "pass")
      .map((c): Exception => {
        const field = playbook.output_form.fields.find((f) => f.key === c.subject);
        return resolveVariant(c, field, playbook, state) ?? { checkKey: c.key, route: CHECK_ROUTE[c.type], resolution: null, value: null };
      });
    // A resolution built on unconfirmed checks is not decisive either.
    return ok({ status: check.status === "done" ? "done" : "stub", data: { exceptions } });
  },
};
