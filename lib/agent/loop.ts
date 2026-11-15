// Barry's agent loop: the lawyer asks for something about a case, the model picks
// tools step by step, and answers with citations that code checks. The model chooses
// what to do; code decides what is true (citation guard) and what is possible (no send tool).
// One request = one runs row (CLAUDE.md rule 4).

import { generateJson } from "../llm/generate-json.ts";
import { LLM_ERROR_CODES } from "../llm/types.ts";
import { fail, ok, type Result } from "../result.ts";
import type { LegalResearch, ResearchPassage } from "../law/research.ts";
import { citableArticle } from "../law/library.ts";
import { checkCitations, DecisionSchema, type CheckedCitation } from "./answer.ts";
import { writeBarryBrief } from "./barry-brief.ts";
import type { Screening } from "./guard.ts";
import { recall } from "./memory.ts";
import { templateCompletion } from '../drafts/template-document.ts';
import { advancePlan, closePlan, showPlan } from "./plan.ts";
import { attempt, createMeteredClient } from "./meter.ts";
import { intakeOutcome, statusAfter, type Outcome } from "./outcome.ts";
import { RUNNABLE_STATUSES, type PipelineDeps } from "./pipeline.ts";
import { AGENT_SYSTEM, buildAgentPrompt, caseHeader, QA_NOTE, type AgentStep } from "./prompts.ts";
import { runStatusFor } from "./run-status.ts";
import type { RunContext } from "./stages/types.ts";
import { READ_ONLY_TOOLS, TOOL_GROUPS, TOOLS } from "./tools/catalog.ts";
import type { Artifact, Tool, ToolGroup } from "./tools/types.ts";
import { categoryOf, createWorkspace, type Workspace } from "./workspace.ts";

/** Longest request accepted: a lawyer's instruction, not a document. */
export const MAX_REQUEST_CHARS = 4000;

/** One step as the lawyer sees it: what Barry did, why, and whether it worked. */
export interface StepView {
  tool: string;
  title: string;
  planStep: number | null;
  why: string;
  ok: boolean;
  error: string | null;
}

export interface AskSummary {
  sources?: { title: string; url?: string; scope?: string; reviewRequired: true }[];
  runId: string;
  answer: string;
  citations: CheckedCitation[];
  steps: StepView[];
  /** Drafts Barry made (latest of each kind). Nothing in here has been sent or verified. */
  artifacts: Artifact[];
  /** "step_limit" = the model was still calling tools when it ran out of steps. */
  stopped: "answered" | "step_limit";
  /** Intake runs only: the case decision code derived from the checks (null for a plain request). */
  outcome: Outcome | null;
  usage: { tokensIn: number; tokensOut: number; costUsd: number | null };
}

export interface AskDeps extends PipelineDeps {
  legalResearch?: LegalResearch;
  /** "Run Barry": the case moves to REVIEWING first and, after the answer, to the status code derives
   *  from the checks (intakeOutcome). A plain request never moves the case. */
  intake?: boolean;
  /** "qa": a staff question, answered by the qa model with read-only tools (it can't change the case).
   *  "work" (default): Barry's case work on the agent model, with every tool. */
  mode?: "work" | "qa";
  tools?: readonly Tool[]; // defaults to TOOLS (READ_ONLY_TOOLS for qa); tests pass their own
  toolGroups?: readonly ToolGroup[]; // defaults to TOOL_GROUPS
  today?: string; // YYYY-MM-DD; defaults to the current date
  askedBy?: string | null; // the signed-in paralegal's user id, kept on their message
  transcriptCache?: Map<string, string>; // defaults to the process-wide one; tests pass their own
  screeningCache?: Map<string, Screening>; // likewise for Prompt Guard results
}

const STEP_LIMIT_ANSWER = "I couldn't finish this within my step limit. What I gathered is in the steps of this run; please narrow the request or ask again.";

/** Runs Barry on one request about a case. Failures are recorded on the run and returned, never thrown. */
export async function askBarry(caseId: string, request: string, deps: AskDeps): Promise<Result<AskSummary>> {
  const { config, providers, store } = deps;
  const task = request.trim();
  if (!task) return fail("the request is empty");
  if (task.length > MAX_REQUEST_CHARS) return fail(`the request is longer than ${MAX_REQUEST_CHARS} characters`);

  const loaded = await store.loadCase(caseId);
  if (!loaded.ok) return loaded;
  const { case: record, documents } = loaded.value;
  if (!(RUNNABLE_STATUSES as readonly string[]).includes(record.status)) {
    return fail(`case ${record.reference} is ${record.status}; Barry does not work on it`);
  }

  // Memory first: if it can't be read, nothing has been spent yet.
  const memory = await store.loadMemory(caseId, 40);
  if (!memory.ok) return fail(`could not load the matter's memory: ${memory.error}`);

  const metered = createMeteredClient(config.pipeline, providers);
  if (!metered.ok) return metered;
  const { client, meter } = metered.value;
  const started = await attempt(() => store.startRun(caseId, client.modelLabel()));
  if (!started.ok) return started;
  const runId = started.value;
  const startedAt = Date.now();

  const ctx: RunContext = { config, llm: client, loadDocumentBytes: (d) => store.loadDocumentBytes(d) };
  const workspace = createWorkspace({ case: record, documents, results: {} }, ctx, store, { caseId, runId }, memory.value, deps.transcriptCache, deps.screeningCache);
  const today = deps.today ?? new Date().toISOString().slice(0, 10);
  const steps: AgentStep[] = [];
  const artifacts = new Map<Artifact["kind"], Artifact>();
  const qa = deps.mode === "qa" && !deps.intake;
  const tools = deps.tools ?? (qa ? READ_ONLY_TOOLS : TOOLS);
  const result = await attempt(async () => {
    if (deps.intake && record.status !== "REVIEWING") {
      const moved = await store.advanceStatus(caseId, "REVIEWING");
      if (!moved.ok) return moved;
    }
    const asked = await store.saveMessage(caseId, runId, { role: "lawyer", body: task, detail: {}, authorId: deps.askedBy ?? null });
    if (!asked.ok) return fail(`could not save the request: ${asked.error}`);
    return loop(task, tools, steps, artifacts, workspace, { ...deps, today, qa }, client);
  });
  const titles = new Map(tools.map((t) => [t.name, t.title]));

  let summary: Result<AskSummary> = result.ok
    ? ok({
        runId,
        ...result.value,
        steps: steps.map((s) => ({
          tool: s.tool,
          title: titles.get(s.tool) ?? s.tool,
          planStep: s.planStep,
          why: s.why,
          ok: s.result.ok,
          error: s.result.ok ? null : s.result.error,
        })),
        artifacts: [...artifacts.values()],
        // Code decides an intake's outcome from what the checks found, whatever Barry's answer says.
        outcome: deps.intake ? intakeOutcome(workspace.state.results, workspace.checklist) : null,
        usage: { ...meter.usage },
      })
    : result;
  if (summary.ok && deps.intake) {
    // The case page's brief always matches the run: code writes it from the run's work.
    const brief = await attempt(() => writeBarryBrief(workspace, today));
    if (!brief.ok) summary = fail(`Barry answered, but the brief could not be saved: ${brief.error}`);
  }
  if (summary.ok) {
    const { answer, citations, steps: shown, artifacts: made, stopped, outcome, usage } = summary.value;
    // detail is everything the workspace needs to show this answer again later.
    const saved = await attempt(() =>
      store.saveMessage(caseId, runId, { role: "barry", body: answer, detail: { runId, steps: shown, citations, artifacts: made, stopped, outcome, usage }, authorId: null }),
    );
    if (!saved.ok) summary = fail(`Barry answered, but the answer could not be saved: ${saved.error}`);
  }
  const next = summary.ok && summary.value.outcome ? statusAfter(summary.value.outcome) : null;
  if (next) {
    const moved = await attempt(() => store.advanceStatus(caseId, next));
    if (!moved.ok) summary = fail(`Barry answered, but the case status could not be updated: ${moved.error}`);
  }
  if (!summary.ok) {
    const error = summary.error;
    await attempt(() => store.audit(caseId, "barry_failed", { runId, stage: workspace.running() ?? "loop", error }));
  } else {
    const { steps: done, stopped, outcome } = summary.value;
    await attempt(() => store.audit(caseId, "barry_answered", { runId, steps: done.length, stopped, ...(outcome ? { outcome } : {}) }));
  }

  const category = categoryOf(workspace.state);
  const playbook = config.categories[category];
  const finished = await attempt(() =>
    store.finishRun(runId, {
      ...meter.usage,
      minutes: (Date.now() - startedAt) / 60000,
      // An answer is always for a human to review; an intake that found something missing needs clarification.
      status: !summary.ok ? "failed" : summary.value.outcome ? runStatusFor({ ok: true, outcome: summary.value.outcome }) : "review_required",
      usageStatus: meter.usageStatus(),
      configVersion: playbook ? `${playbook.key}@${playbook.version}` : null,
      result: summary.ok
        ? {
            kind: deps.intake ? "intake" : qa ? "qa" : "ask",
            request: task,
            stopped: summary.value.stopped,
            outcome: summary.value.outcome,
            steps: summary.value.steps.map((s) => ({ tool: s.tool, ok: s.ok })),
            artifacts: summary.value.artifacts.map((a) => a.kind),
            answer: summary.value.answer,
            citations: { total: summary.value.citations.length, verified: summary.value.citations.filter((c) => c.verified).length },
          }
        : { kind: deps.intake ? "intake" : qa ? "qa" : "ask", request: task, error: summary.error, steps: steps.map((s) => ({ tool: s.tool, ok: s.result.ok })) },
    }),
  );
  if (!finished.ok) {
    const prior = summary.ok ? "" : `${summary.error}; `;
    return fail(`${prior}run ${runId} could not be recorded in runs: ${finished.error}`);
  }
  return summary;
}

type LoopResult = Pick<AskSummary, "answer" | "citations" | "stopped" | "sources">;

/** The tool-call budget: intake takes a whole case in, so it may have its own (config, never code). */
function stepBudget(agent: AskDeps["config"]["pipeline"]["agent"], intake: boolean, qa: boolean): number {
  if (intake) return agent.intake_max_steps ?? agent.max_steps;
  return qa ? (agent.qa_max_steps ?? agent.max_steps) : agent.max_steps;
}
const INVALID = "(invalid answer)";

/** The steps themselves. Tool errors and malformed answers go back to the model to correct; outages fail the run. */
async function loop(
  request: string,
  tools: readonly Tool[],
  steps: AgentStep[],
  artifacts: Map<Artifact["kind"], Artifact>,
  workspace: Workspace,
  deps: AskDeps & { today: string; qa: boolean },
  client: RunContext["llm"],
): Promise<Result<LoopResult>> {
  const maxSteps = stepBudget(deps.config.pipeline.agent, deps.intake === true, deps.qa);
  const groups = deps.toolGroups ?? TOOL_GROUPS;
  const byName = new Map(tools.map((t) => [t.name, t]));
  const researchCandidates = new Map<string, ResearchPassage>();
  const toolCtx = { workspace, config: deps.config, today: deps.today, request, legalResearch: deps.legalResearch, researchCandidates };
  const titles = new Map(tools.map((t) => [t.name, t.title]));
  const { caseId, runId } = workspace.ids;
  // Live progress for the workspace: one append-only audit event per step. Best effort.
  const report = async (eventType: "barry_step" | "barry_plan", detail: Record<string, unknown>) => {
    await attempt(() => deps.store.audit(caseId, eventType, { runId, ...detail }));
  };
  const reportStep = (s: AgentStep) =>
    report("barry_step", { n: steps.length, tool: s.tool, title: titles.get(s.tool) ?? s.tool, why: s.why, ok: s.result.ok, planStep: s.planStep });

  for (let used = 0; ; ) {
    const left = maxSteps - used;
    const decision = await generateJson(
      client,
      { task: deps.qa ? "qa" : "agent", system: deps.qa ? `${AGENT_SYSTEM}\n${QA_NOTE}` : AGENT_SYSTEM, prompt: buildAgentPrompt(request, caseHeader(workspace.state.case, workspace.state.documents), recall(workspace.memory), showPlan(workspace.plan), [...tools], steps, left, groups) },
      DecisionSchema,
    );
    if (!decision.ok && decision.code !== LLM_ERROR_CODES.badAnswer) return decision; // outage, refusal, truncation
    if (left <= 0 && (!decision.ok || decision.value.type === "tool")) {
      return ok({ answer: STEP_LIMIT_ANSWER, citations: [], stopped: "step_limit" });
    }
    used++;
    if (!decision.ok) {
      steps.push({ tool: INVALID, why: "", planStep: null, input: {}, result: { ok: false, error: `${decision.error}. Answer with one JSON object in the required shape.` } });
      continue;
    }

    const d = decision.value;
    if (d.type === "answer") {
      const unreviewedResearch = d.citations.some((c) => c.kind === "article" && researchCandidates.has(c.article_id)
        && !citableArticle(deps.config.library, c.article_id, deps.today).ok);
      if (unreviewedResearch) {
        if (left <= 0) return fail("Barry could not separate unreviewed research leads from legal citations within the step limit");
        steps.push({ tool: INVALID, why: "", planStep: null, input: {}, result: { ok: false,
          error: "Research candidates are not reviewed articles. Revise the answer: list only their titles, source URLs and review caveats. Do not summarize their legal requirements or put their IDs in citations. Cite only reviewed articles or document evidence." } });
        continue;
      }
      if (workspace.plan) {
        workspace.plan = closePlan(workspace.plan);
        artifacts.set("plan", { kind: "plan", plan: workspace.plan });
      }
      return ok({ answer: d.text, citations: checkCitations(d.citations, workspace.state, deps.config.library, deps.today, workspace.transcripts),
        sources: [...researchCandidates.values()].map((p) => ({ title: p.title, url: p.url, scope: p.scope, reviewRequired: true as const })), stopped: "answered" });
    }
    if (workspace.plan) {
      workspace.plan = advancePlan(workspace.plan, d.plan_step);
      await report("barry_plan", { plan: workspace.plan });
    }
    const tool = byName.get(d.tool);
    if (!tool) {
      steps.push({ tool: d.tool, why: d.why, planStep: d.plan_step, input: d.input, result: { ok: false, error: `no tool "${d.tool}". Tools: ${[...byName.keys()].join(", ")}` } });
      await reportStep(steps[steps.length - 1]);
      continue;
    }
    const input = tool.input.safeParse(d.input);
    if (!input.success) {
      const issues = input.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
      steps.push({ tool: d.tool, why: d.why, planStep: d.plan_step, input: d.input, result: { ok: false, error: `bad input (${issues}). ${tool.name}: ${tool.description} Example: ${JSON.stringify(tool.inputExample)}` } });
      await reportStep(steps[steps.length - 1]);
      continue;
    }
    const out = await attempt(() => tool.run(input.data, toolCtx));
    // Provider capacity won't improve by asking the model to repeat the same document tool.
    if (!out.ok && out.code === LLM_ERROR_CODES.rateLimited) return out;
    if (out.ok && out.value.artifact) artifacts.set(out.value.artifact.kind, out.value.artifact);
    steps.push({ tool: d.tool, why: d.why, planStep: d.plan_step, input: d.input, result: out.ok ? { ok: true, output: out.value.output } : { ok: false, error: out.error } });
    await reportStep(steps[steps.length - 1]);
    // Successful file creation is terminal: keep the artifact even when another model call would hit its rate limit.
    if (out.ok && out.value.artifact?.kind === 'template_document') {
      if (workspace.plan) {workspace.plan=closePlan(workspace.plan);artifacts.set('plan',{kind:'plan',plan:workspace.plan});}
      return ok({answer:templateCompletion(out.value.artifact.document,request),citations:[],sources:[...researchCandidates.values()].map(p=>({title:p.title,url:p.url,scope:p.scope,reviewRequired:true as const})),stopped:'answered'});
    }
    if (out.ok && out.value.artifact?.kind === "plan") await report("barry_plan", { plan: out.value.artifact.plan });
  }
}
