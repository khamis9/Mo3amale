// Stage 6 (PLAN.md section 4): Barry's brief, built by code from the check results.
// Facts cite the document pages that showed them; issues are the failed checks; a
// rule appears only through the playbook's legal_basis and a reviewed library article.

import type { Mo3amleConfig } from "../../config/schema.ts";
import type { CheckResult } from "../../checks/fields.ts";
import { citableArticle, containsVerbatim } from "../../law/library.ts";
import { ok } from "../../result.ts";
import { decideOutcome, resolvedChecks } from "../outcome.ts";
import { CHECK_ROUTE } from "../routes.ts";
import type { BriefBody, BriefCitation, CaseState, ExtractedField, RunContext, Stage } from "./types.ts";

type Issue = BriefBody["issues"][number];

/** The brief's decision for each case outcome. */
export const BRIEF_DECISION = { READY: "READY", BLOCKED: "BLOCKED", NO_CATEGORY: "NO_PLAYBOOK", UNDETERMINED: "UNDETERMINED" } as const;

/** The last next step whenever a brief shows facts (rule 5). */
export const VERIFY_STEP = "Verify each field against the scans before drafting: Barry's checks show consistency, not authenticity.";

class Citations {
  list: BriefCitation[] = [];
  /** Cites an observation; verified only when its value is verbatim in its quote. */
  document(o: ExtractedField): string {
    const verified = o.value !== null && o.quote !== null && containsVerbatim(o.quote, o.value);
    return this.add({ kind: "document", documentId: o.documentId, articleId: null, page: o.page, citedText: o.quote ?? "", verified });
  }
  article(articleId: string, text: string): string {
    return this.add({ kind: "article", documentId: null, articleId, page: null, citedText: text, verified: true });
  }
  private add(c: Omit<BriefCitation, "id">): string {
    const id = `c${this.list.length + 1}`;
    this.list.push({ id, ...c });
    return id;
  }
}

function noPlaybookBrief(state: CaseState): BriefBody {
  const reason = state.results.classify?.data.reason;
  return {
    facts: [],
    issues: [{
      id: "issue:no-playbook",
      severity: "warning",
      title: "No playbook for this file",
      text: `Barry could not match this file to a configured transaction type${reason ? ` (${reason})` : ""}, so no checks ran.`,
      route: "lawyer",
      citations: [],
    }],
    next_steps: ["Review the documents yourself: Barry has no playbook for this kind of file."],
    decision: "NO_PLAYBOOK",
  };
}

/** What the lawyer reads for one failed or warned check. */
function describe(check: CheckResult, playbook: Mo3amleConfig, state: CaseState, seen: ExtractedField[]): Pick<Issue, "title" | "text"> {
  const field = playbook.output_form.fields.find((f) => f.key === check.subject);
  const label = field?.label ?? check.subject;
  const docName = (id: string) => state.documents.find((d) => d.id === id)?.fileName ?? id;
  switch (check.type) {
    case "required_document": {
      const doc = playbook.required_documents.find((d) => d.kind === check.subject);
      return { title: `Missing document: ${doc?.label ?? check.subject}`, text: `The file has no ${doc?.label ?? check.subject}.` };
    }
    case "required_field":
      return { title: `${label} not found`, text: `No document in the file shows the ${label.toLowerCase()}.` };
    case "consistent":
      return {
        title: `Documents disagree on ${label.toLowerCase()}`,
        text: seen.map((o) => `${docName(o.documentId)} shows "${o.value}"`).join("; ") + ".",
      };
    case "date_format":
      return {
        title: `${label} is not a valid date`,
        text: seen.map((o) => `${docName(o.documentId)} shows "${o.value}"`).join("; ") + ", which is not a real YYYY-MM-DD date.",
      };
  }
}

/** The brief from the office playbook's checks (extract, check, investigate must have run). */
export function playbookBrief(state: CaseState, ctx: RunContext, playbook: Mo3amleConfig): { body: BriefBody; citations: BriefCitation[] } {
  const cite = new Citations();
  const observed = (state.results.extract?.data.fields ?? []).filter((o) => o.value !== null);
  const check = state.results.check?.data ?? { fields: [], checks: [] };

  const facts = check.fields
    .filter((f) => f.value !== null)
    .map((f) => ({
      id: `fact:${f.key}`,
      text: `${playbook.output_form.fields.find((x) => x.key === f.key)?.label ?? f.key}: ${f.value}`,
      citations: observed.filter((o) => o.key === f.key && o.value === f.value).map((o) => cite.document(o)),
    }));

  // Resolutions count only from a decisive investigation (same rule as the outcome).
  const resolved = resolvedChecks(state.results);
  const resolutions = (state.results.investigate?.data.exceptions ?? []).filter((e) => resolved.has(e.checkKey));
  for (const r of resolutions) {
    const key = check.checks.find((c) => c.key === r.checkKey)?.subject;
    if (!key || r.value === null || facts.some((f) => f.id === `fact:${key}`)) continue;
    facts.push({
      id: `fact:${key}`,
      text: `${playbook.output_form.fields.find((x) => x.key === key)?.label ?? key}: ${r.value}`,
      citations: observed.filter((o) => o.key === key).map((o) => cite.document(o)), // every spelling it settles
    });
  }

  const today = new Date().toISOString().slice(0, 10);
  const issues: Issue[] = [];
  const actions: string[] = []; // what to do about each issue, in issue order
  const lawGaps: string[] = []; // issues the library cannot back yet
  for (const c of check.checks.filter((x) => x.status !== "pass")) {
    const seen = observed.filter((o) => o.key === c.subject);
    const issue: Issue = {
      id: `issue:${c.key}`,
      severity: c.status === "fail" ? "blocking" : "warning",
      ...describe(c, playbook, state, seen),
      route: CHECK_ROUTE[c.type],
      citations: seen.map((o) => cite.document(o)),
    };
    const resolution = resolutions.find((r) => r.checkKey === c.key);
    if (resolution) {
      // Settled by a playbook rule: shown with its reason, nothing left to do or cite in law.
      issues.push({ ...issue, severity: "resolved", route: "auto", resolution: resolution.resolution ?? "Resolved by a playbook rule." });
      continue;
    }
    const basis = playbook.legal_basis[c.key];
    const found = basis ? citableArticle(ctx.config.library, basis, today) : null;
    if (found?.ok) {
      const { article, source } = found.value;
      issue.rule = `Art. ${article.number}, ${source.title}: "${article.text}"`;
      issue.citations.push(cite.article(article.id, article.text));
    } else {
      lawGaps.push(`No reviewed article in the library covers "${issue.title}" yet: check the law yourself.`);
    }
    actions.push(issue.route === "client" ? `Ask the client: ${issue.title}.` : `Decide: ${issue.title}.`);
    issues.push(issue);
  }

  const nextSteps = [...actions, ...lawGaps];
  const decision = BRIEF_DECISION[decideOutcome(state.results)];
  if (decision === "UNDETERMINED") {
    nextSteps.push("This playbook is not confirmed by the lawyer yet, so these checks are not decisive.");
  }
  if (facts.length > 0) nextSteps.push(VERIFY_STEP);
  return { body: { facts, issues, next_steps: nextSteps, decision }, citations: cite.list };
}

export const briefStage: Stage<"brief"> = {
  name: "brief",
  async run(state, ctx) {
    const slug = state.results.classify?.data.category;
    const playbook = slug ? ctx.config.categories[slug] : undefined;
    if (!playbook) return ok({ status: "done", data: { body: noPlaybookBrief(state), citations: [] } });
    return ok({ status: "done", data: playbookBrief(state, ctx, playbook) });
  },
};
