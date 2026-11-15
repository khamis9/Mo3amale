// Barry's brief (briefs.body) from the work of one agent run: the office playbook's checks
// if they ran, the facts he read with verified quotes, and his own checklist. Built by code,
// not written by the model: a fact needs a verified document quote, a rule a reviewed article.

import { foldText } from "../checks/names.ts";
import { citableArticle, type LegalLibrary } from "../law/library.ts";
import { ok, type Result } from "../result.ts";
import type { Checklist, ItemStatus } from "./checklist.ts";
import type { DocFact } from "./facts.ts";
import { intakeOutcome, type Outcome } from "./outcome.ts";
import { BRIEF_DECISION, playbookBrief, VERIFY_STEP } from "./stages/brief.ts";
import type { BriefBody, BriefCitation, StageDataMap } from "./stages/types.ts";
import type { Workspace } from "./workspace.ts";

type Brief = StageDataMap["brief"];
type Issue = BriefBody["issues"][number];
type Fact = BriefBody["facts"][number];

export interface BarryBriefInput {
  /** The playbook brief, when the office playbook's checks ran in this run; null otherwise. */
  base: Brief | null;
  /** Every fact Barry read in this run. Only verified ones reach the brief. */
  facts: DocFact[];
  checklist: Checklist | null;
  outcome: Outcome;
  library: LegalLibrary;
  today: string; // YYYY-MM-DD, for which law is in force
}

const ISSUE_TITLE: Record<Exclude<ItemStatus, "met">, string> = { missing: "Missing", unclear: "Not shown in the file", not_assessed: "Not checked yet" };

export const OWN_CHECKLIST_STEP = "Barry's checklist is his own judgment, not office practice: confirm what this matter requires.";

/** The brief for one run. Pure. Never adds a fact without a verified quote, and never decides the outcome itself. */
export function buildBarryBrief(input: BarryBriefInput): Brief {
  const citations: BriefCitation[] = [...(input.base?.citations ?? [])];
  const cite = (c: Omit<BriefCitation, "id">): string => {
    const id = `b${citations.length + 1}`; // base citations are c1, c2...: no clash
    citations.push({ id, ...c });
    return id;
  };
  const document = (documentId: string, quote: string, verified: boolean) =>
    cite({ kind: "document", documentId, articleId: null, page: null, citedText: quote, verified });

  const facts: Fact[] = [...(input.base?.body.facts ?? [])];
  const issues: Issue[] = [...(input.base?.body.issues ?? [])];
  const mine: Issue[] = []; // issues this builder adds, for next steps

  // Facts Barry read, one per key and value, citing every document that shows it.
  const byKey = new Map<string, Map<string, DocFact[]>>();
  for (const f of input.facts.filter((x) => x.verified)) {
    if (facts.some((x) => x.id === `fact:${f.key}`)) continue; // the playbook brief already shows it
    const values = byKey.get(f.key) ?? new Map<string, DocFact[]>();
    const v = foldText(f.value);
    values.set(v, [...(values.get(v) ?? []), f]);
    byKey.set(f.key, values);
  }
  for (const [key, values] of byKey) {
    const groups = [...values.values()];
    groups.forEach((group, i) => {
      facts.push({ id: `fact:${key}:${i + 1}`, text: `${group[0].label}: ${group[0].value}`, citations: group.map((f) => document(f.documentId, f.quote, true)) });
    });
    if (groups.length > 1) {
      // Disagreement is shown, never resolved here: which document is right is for a person.
      mine.push({
        id: `conflict:${key}`,
        severity: "warning",
        title: `Documents disagree on ${groups[0][0].label.toLowerCase()}`,
        text: groups.map((g) => `${g.map((f) => f.document).join(", ")} ${g.length === 1 ? "shows" : "show"} "${g[0].value}"`).join("; ") + ".",
        route: "lawyer",
        citations: groups.flat().map((f) => document(f.documentId, f.quote, true)),
      });
    }
  }

  for (const item of input.checklist?.items ?? []) {
    const shown = item.evidence.filter((e) => e.verified);
    if (item.status === "met") {
      // Met always has a verified quote (assessChecklist); cite only those, so the fact can show.
      facts.push({ id: `check:${item.id}`, text: `${item.requirement}: shown in the file`, citations: shown.map((e) => document(e.documentId, e.quote, true)) });
      continue;
    }
    const issue: Issue = {
      id: `check:${item.id}`,
      severity: item.status === "missing" ? "blocking" : "warning",
      title: `${ISSUE_TITLE[item.status]}: ${item.requirement}`,
      text: item.note || item.why,
      route: item.kind === "document" ? "client" : "lawyer",
      citations: item.evidence.map((e) => document(e.documentId, e.quote, e.verified)),
    };
    const found = item.legal?.verified ? citableArticle(input.library, item.legal.articleId, input.today) : null;
    if (found?.ok) {
      const { article, source } = found.value;
      issue.rule = `Art. ${article.number}, ${source.title}: "${article.text}"`;
      issue.citations.push(cite({ kind: "article", documentId: null, articleId: article.id, page: null, citedText: article.text, verified: true }));
    }
    mine.push(issue);
  }

  if (!input.base && !input.checklist) {
    mine.push({
      id: "issue:nothing-checked",
      severity: "warning",
      title: "Nothing was checked",
      text: "In this run Barry checked the file neither against an office playbook nor against a checklist of his own.",
      route: "lawyer",
      citations: [],
    });
  }

  const steps = [
    ...(input.base?.body.next_steps ?? []).filter((s) => s !== VERIFY_STEP),
    ...mine.filter((i) => i.id !== "issue:nothing-checked").map((i) => (i.route === "client" ? `Ask the client: ${i.title}.` : `Decide: ${i.title}.`)),
    ...(input.checklist ? [OWN_CHECKLIST_STEP] : []),
    ...(facts.length ? [VERIFY_STEP] : []),
  ];
  return {
    body: { facts, issues: [...issues, ...mine], next_steps: [...new Set(steps)], decision: BRIEF_DECISION[input.outcome] },
    citations,
  };
}

/** Builds the brief from the run's workspace and saves it as a new brief version for the case. */
export async function writeBarryBrief(ws: Workspace, today: string): Promise<Result<Brief>> {
  const { state, ctx } = ws;
  const slug = state.results.classify?.data.category;
  const playbook = slug ? ctx.config.categories[slug] : undefined;
  const base = playbook && state.results.check ? playbookBrief(state, ctx, playbook) : null;
  const brief = buildBarryBrief({
    base,
    facts: [...ws.facts.values()].flat(),
    checklist: ws.checklist,
    outcome: intakeOutcome(state.results, ws.checklist),
    library: ctx.config.library,
    today,
  });
  const saved = await ws.record("brief", { status: "done", data: brief });
  return saved.ok ? ok(brief) : saved;
}
