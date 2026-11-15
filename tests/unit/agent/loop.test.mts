import { test } from "node:test";
import assert from "node:assert/strict";
import { askBarry } from "../../../lib/agent/loop.ts";
import { createMemoryStore } from "../../../lib/agent/store.ts";
import { z } from "zod";
import { INTAKE_REQUEST } from "../../../lib/agent/prompts.ts";
import { TOOLS } from "../../../lib/agent/tools/catalog.ts";
import { defineTool } from "../../../lib/agent/tools/types.ts";
import type { LoadedConfig } from "../../../lib/config/schema.ts";
import { ok } from "../../../lib/result.ts";
import { createFakeProvider } from "../../../lib/llm/fake.ts";
import type { LlmRequest } from "../../../lib/llm/types.ts";
import { doc, fakeCase, fakeConfig } from "./helpers.mts";

const READ = JSON.stringify({ kind_guess: "deed", language: "en", issue_date: null, summary: "FAKE summary" });
const tool = (name: string, input: Record<string, unknown> = {}) => JSON.stringify({ type: "tool", tool: name, input, why: "FAKE" });
const answer = (text: string, citations: unknown[] = []) => JSON.stringify({ type: "answer", text, citations });
const TRANSCRIPT = "FAKE DEATH RECORD\nDeceased name: FAKE Layla Mansour\nDate of death: 2026-02-14\nReligious community: FAKE Community";

/** Config whose alpha playbook needs a death record and the deceased's name, plus one reviewed article. */
function config(): LoadedConfig {
  const c = fakeConfig();
  c.categories.alpha = {
    ...c.categories.alpha,
    status: "active",
    required_documents: [
      { kind: "death-record", label: "Death record", original_required: null, copies: null, conditions: null },
      { kind: "family-record", label: "Family record", original_required: null, copies: null, conditions: null },
    ],
    output_form: {
      form_name: null,
      fields: [{ key: "deceased_name", label: "Deceased person's name", sources: ["death-record"], required: true, format: "text" }],
    },
    drafts: { paper: "paper.alpha.ar" },
  };
  c.papers = {
    "paper.alpha.ar": {
      id: "paper.alpha.ar", kind: "paper", language: "ar", origin: "generated", title: "استدعاء", title_en: "Petition",
      lines: ["المتوفى: {{deceased_name}}، الملف {{reference}}.", "السند: {{legal_basis}}."],
      signature: ["المحامي"],
      lawyer_fields: [{ key: "legal_basis", label: "Legal basis", hint: null }],
    },
  };
  c.library = {
    schema_version: 2,
    sources: [{
      id: "sample", title: "Sample Code (FAKE)", official_url: "https://example.org/fake", retrieved_on: "2026-01-01",
      sha256: "0".repeat(64), reviewed_by: "FAKE Lawyer", reviewed_on: "2026-01-02", effective_from: "2000-01-01", effective_until: null,
      articles: [{ id: "sample-1", number: "1", text: "FAKE heirs inherit in equal shares under this sample article." }],
    }],
  };
  return c;
}

/** The model plays `script` in order for agent steps; read/classify/extract answer as a FAKE death record. */
function setup(script: string[], opts: { status?: "QUEUED" | "COMPLETED"; config?: LoadedConfig; guardScore?: string } = {}) {
  const calls: LlmRequest[] = [];
  let next = 0;
  const provider = createFakeProvider((_m, req) => {
    calls.push(req);
    if (req.task === "read") return READ;
    if (req.task === "classify") return JSON.stringify({ category: "alpha", confidence: 0.95, reason: "FAKE" });
    if (req.task === "extract") {
      return JSON.stringify({ fields: { deceased_name: { value: "FAKE Layla Mansour", page: 1, quote: "Deceased name: FAKE Layla Mansour" } } });
    }
    if (req.task === "transcribe") return JSON.stringify({ text: TRANSCRIPT });
    if (req.task === "guard") return opts.guardScore ?? "0.0004";
    return script[Math.min(next++, script.length - 1)];
  });
  const documents = [doc("d1", { kind: "death-record", mimeType: "image/png", storagePath: "FAKE/d1.png" })];
  const store = createMemoryStore({
    case: fakeCase({ status: opts.status ?? "QUEUED", summary: "FAKE note" }),
    documents,
    files: { "FAKE/d1.png": new Uint8Array([1]) },
  });
  const transcriptCache = new Map<string, string>(); // one per setup: shared across its requests, not across tests
  const deps = { config: opts.config ?? config(), providers: [provider], store, today: "2026-11-15", transcriptCache, screeningCache: new Map() };
  const ask = (request: string) => askBarry("case-1", request, deps);
  const intake = () => askBarry("case-1", INTAKE_REQUEST, { ...deps, intake: true });
  const question = (request: string) => askBarry("case-1", request, { ...deps, mode: "qa" });
  return { store, calls, ask, intake, question, agentCalls: () => calls.filter((c) => c.task === "agent") };
}

test("Barry calls the tools he needs, then answers; only the stages those tools need run", async () => {
  const { store, ask } = setup([tool("check_requirements"), answer("The family record is missing.")]);
  const r = await ask("What documents are missing?");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.answer, "The family record is missing.");
  assert.deepEqual(r.value.steps.map((s) => `${s.tool}:${s.ok}`), ["check_requirements:true"]);
  assert.equal(r.value.stopped, "answered");
  // check_requirements needs read..investigate; brief and draft never ran.
  assert.deepEqual(store.stageResults.map((s) => s.stage), ["read", "classify", "extract", "check", "investigate"]);
  assert.equal(store.briefs.length, 0);
});

test("the tool's output reaches the model: check_requirements reports the missing document", async () => {
  const { ask, agentCalls } = setup([tool("check_requirements"), answer("done")]);
  await ask("What is missing?");
  assert.match(agentCalls()[1].prompt, /"missing_documents":\["Family record"\]/);
});

test("a stage is run once per request, however many tools need it", async () => {
  const { calls, ask } = setup([tool("read_documents"), tool("extract_fields"), tool("check_requirements"), answer("ok")]);
  const r = await ask("Analyse the documents");
  assert.ok(r.ok);
  assert.equal(calls.filter((c) => c.task === "read").length, 1);
  assert.equal(calls.filter((c) => c.task === "extract").length, 1);
});

test("an unknown tool, bad input or malformed JSON goes back to the model to correct", async () => {
  const { ask, agentCalls } = setup([tool("send_email", { to: "x" }), tool("get_playbook", { slug: "alpha" }), "not json", answer("Sorry, done.")]);
  const r = await ask("Email the client");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.value.steps.map((s) => s.ok), [false, false, false]);
  assert.match(r.value.steps[0].error ?? "", /no tool "send_email"/);
  assert.match(r.value.steps[1].error ?? "", /bad input/);
  assert.match(agentCalls()[3].prompt, /required shape/);
});

test("with no usable playbook, Barry builds his own checklist and code checks his evidence", async () => {
  const checklist = {
    matter: "FAKE inheritance deed",
    items: [
      { requirement: "Death record", kind: "document", why: "Proves the death", article_id: null },
      { requirement: "Family record listing the heirs", kind: "document", why: "Lists the heirs", article_id: null },
    ],
  };
  const { ask, agentCalls } = setup([
    tool("build_checklist", checklist),
    tool("read_document", { document_id: "d1" }),
    tool("check_against", {
      results: [
        { item: "r1", status: "met", evidence: [{ document_id: "d1", quote: "Deceased name: FAKE Layla Mansour" }], note: "" },
        { item: "r2", status: "met", evidence: [{ document_id: "d1", quote: "Heirs: FAKE Rami" }], note: "" },
      ],
    }),
    answer("The death record is there; I couldn't confirm the family record.", [{ kind: "document", document_id: "d1", quote: "Date of death: 2026-02-14" }]),
  ]);
  const r = await ask("What does this file still need?");
  assert.ok(r.ok, r.ok ? "" : r.error);
  const c = r.value.artifacts.find((a) => a.kind === "checklist");
  assert.ok(c?.kind === "checklist");
  assert.deepEqual(c.checklist.items.map((i) => i.status), ["met", "unclear"]); // an unproven "met" is downgraded
  assert.equal(c.checklist.basis, "judgment");
  assert.match(agentCalls()[1].prompt, /your judgment, not office practice/);
  assert.equal(r.value.citations[0].verified, true); // quotes check against the full transcript too
  assert.deepEqual(r.value.steps.map((s) => s.title), ["Worked out what this matter requires", "Read documents in full", "Checked the file against the checklist"]);
});

test("an empty office playbook is no gate: check_requirements points Barry to build_checklist", async () => {
  const empty = config();
  empty.categories.alpha = { ...empty.categories.alpha, required_documents: [], output_form: { form_name: null, fields: [] } };
  const { ask } = setup([tool("check_requirements"), answer("ok")], { config: empty });
  const r = await ask("What is missing?");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.match(r.value.steps[0].error ?? "", /build_checklist/);
});

test("check_against without a checklist, or read_document on an unknown id, is corrected not fatal", async () => {
  const { ask } = setup([tool("check_against", { results: [{ item: "r1", status: "met" }] }), tool("read_document", { document_id: "nope" }), answer("ok")]);
  const r = await ask("Check it");
  assert.ok(r.ok);
  assert.match(r.value.steps[0].error ?? "", /build_checklist first/);
  assert.match(r.value.steps[1].error ?? "", /no document "nope"/);
});

test("the conversation is kept: both turns are saved, and the next request sees them", async () => {
  const { store, ask, agentCalls } = setup([answer("The family record is missing."), answer("Drafting it now.")]);
  const first = await ask("What is missing?");
  assert.ok(first.ok);
  assert.deepEqual(store.messages.map((m) => [m.role, m.body]), [["lawyer", "What is missing?"], ["barry", "The family record is missing."]]);
  assert.equal(store.messages[1].runId, first.value.runId);
  assert.match(agentCalls()[0].prompt, /no earlier conversation/);

  const second = await ask("OK, draft the message for that");
  assert.ok(second.ok);
  const prompt = agentCalls()[1].prompt;
  assert.match(prompt, /Lawyer: What is missing\?/);
  assert.match(prompt, /Barry: The family record is missing\./);
  assert.match(prompt, /The lawyer's request now: OK, draft the message for that/);
});

test("remember keeps facts across requests; a quote must be found in the document", async () => {
  const { store, ask, agentCalls } = setup([
    tool("remember", { kind: "fact", text: "No second marriage, per the client", event_date: null, document_id: null, quote: null }),
    tool("remember", { kind: "fact", text: "Died in February", event_date: "2026-02-14", document_id: "d1", quote: "Date of death: 2026-02-14" }), // not read yet
    tool("read_document", { document_id: "d1" }),
    tool("remember", { kind: "fact", text: "Died in February", event_date: "2026-02-14", document_id: "d1", quote: "Date of death: 2026-02-14" }),
    tool("get_timeline"),
    answer("Noted."),
    answer("Yes, I remember."),
  ]);
  const r = await ask("The client says there was no second marriage.");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.value.steps.map((s) => s.ok), [true, false, true, true, true]);
  assert.match(r.value.steps[1].error ?? "", /not in the document's text/);
  assert.deepEqual(store.memory.map((m) => [m.text, m.quoteVerified]), [["No second marriage, per the client", false], ["Died in February", true]]);
  assert.match(agentCalls()[5].prompt, /"date":"2026-02-14","what":"Died in February","source":"memory"/);

  await ask("Do you remember the marriage question?");
  assert.match(agentCalls()[6].prompt, /- fact: No second marriage, per the client/);
});

test("older tool results shrink in the prompt; only the latest stays whole", async () => {
  const big = defineTool({
    name: "big",
    title: "Big",
    description: "Returns a long text.",
    inputExample: {},
    input: z.object({ n: z.number() }).strict(),
    async run({ n }) {
      return ok({ output: { text: `${n}:${"x".repeat(3000)}` } });
    },
  });
  const calls: LlmRequest[] = [];
  const script = [tool("big", { n: 1 }), tool("big", { n: 2 }), tool("big", { n: 3 }), answer("done")];
  let i = 0;
  const provider = createFakeProvider((_m, req) => (calls.push(req), script[i++]));
  const { store } = setup([]);
  const r = await askBarry("case-1", "Go", { config: config(), providers: [provider], store, tools: [big], today: "2026-11-15" });
  assert.ok(r.ok, r.ok ? "" : r.error);
  const last = calls[3].prompt;
  assert.match(last, /"1:x{150,}… \(shortened; call the tool again/);
  assert.match(last, /"2:x{150,}… \(shortened; call the tool again/);
  assert.match(last, /"3:x{3000}"/);
});

test("a plan is made, followed by plan_step, closed with the answer, and reported live", async () => {
  const step = (name: string, input: Record<string, unknown>, planStep: number | null) =>
    JSON.stringify({ type: "tool", tool: name, input, why: "FAKE", plan_step: planStep });
  const { store, ask, agentCalls } = setup([
    step("make_plan", { goal: "FAKE: prepare the filing", steps: ["Look at the case", "Read the death record", "Draft"] }, null),
    step("case_overview", {}, 1),
    step("read_document", { document_id: "d1" }, 2),
    answer("Ready for your review."),
  ]);
  const r = await ask("Prepare everything to file");
  assert.ok(r.ok, r.ok ? "" : r.error);
  const plan = r.value.artifacts.find((a) => a.kind === "plan");
  assert.ok(plan?.kind === "plan");
  assert.deepEqual(plan.plan.steps.map((s) => s.status), ["done", "done", "not_done"]); // never drafted
  assert.deepEqual(r.value.steps.map((s) => s.planStep), [null, 1, 2]);
  assert.match(agentCalls()[3].prompt, /2\. \[doing\] Read the death record/);

  // Live progress: one barry_step event per step, and the plan as it moved.
  const live = store.audits.filter((a) => a.eventType === "barry_step").map((a) => [a.detail.n, a.detail.title, a.detail.runId]);
  assert.deepEqual(live, [[1, "Made a plan", r.value.runId], [2, "Looked at the case", r.value.runId], [3, "Read documents in full", r.value.runId]]);
  assert.ok(store.audits.filter((a) => a.eventType === "barry_plan").length >= 3);
});

test("tools are on demand: only the current phase and the next are described; no repeated tool details", async () => {
  const { ask, agentCalls } = setup([tool("case_overview"), answer("ok")]);
  await ask("What is this case?");
  const [first, second] = agentCalls().map((c) => c.prompt);
  // Step 1: only the start phase is described; later phases are names only, still callable.
  assert.match(first, /- identify_transaction\(\): /);
  assert.doesNotMatch(first, /- read_document\(/);
  assert.match(first, /report \(call any by name\): .*draft_document/);
  assert.doesNotMatch(first, /- draft_document\(/);
  assert.doesNotMatch(first, /Full details of the tools/);
  // Working in the start phase opens the next one (understand), not the ones after it.
  assert.match(second, /- read_document\(/);
  assert.doesNotMatch(second, /- draft_document\(/);
  assert.doesNotMatch(first, /"title_en":"Special power of attorney"/); // examples stay out until needed
  // A tool already used is not described again on every later step.
  assert.doesNotMatch(second, /Full details of the tools/);
  assert.doesNotMatch(second, /"title_en":"Special power of attorney"/); // tools not used stay short
});

test("Barry has no tool that sends, approves or completes anything", () => {
  for (const t of TOOLS) assert.doesNotMatch(t.name, /send|approve|complete|execute|archive|pay/);
});

test("the step limit ends the loop: one last call must answer, or Barry says he ran out", async () => {
  const { ask, agentCalls } = setup([tool("case_overview")]); // never answers
  const r = await ask("Keep going forever");
  assert.ok(r.ok);
  assert.equal(r.value.stopped, "step_limit");
  assert.equal(r.value.steps.length, 6); // fakePipeline: agent.max_steps = 6
  assert.equal(agentCalls().length, 7);
  assert.match(agentCalls()[6].prompt, /no tool calls left/);
});

test("citations are checked by code: real quotes verify, invented ones and unreviewed law do not", async () => {
  const { ask } = setup([
    tool("extract_fields"),
    tool("search_law", { query: "heirs shares" }),
    answer("FAKE Layla Mansour died; heirs share equally.", [
      { kind: "document", document_id: "d1", quote: "FAKE Layla Mansour" },
      { kind: "document", document_id: "d1", quote: "FAKE Layla Mansour left a will" },
      { kind: "article", article_id: "sample-1", quote: "heirs inherit in equal shares" },
      { kind: "article", article_id: "art_999", quote: "anything" },
    ]),
  ]);
  const r = await ask("Who inherits?");
  assert.ok(r.ok);
  assert.deepEqual(r.value.citations.map((c) => c.verified), [true, false, true, false]);
  assert.match(r.value.citations[3].reason ?? "", /not in the library/);
  assert.deepEqual(r.value.citations.map((c) => c.source), ["d1.pdf", "d1.pdf", "Art. 1, Sample Code (FAKE)", "art_999"]);
});

test("draft_paper fills the playbook's paper from the documents and hands it to the lawyer", async () => {
  const { ask, agentCalls } = setup([tool("draft_paper"), answer("Here is the draft.")]);
  const r = await ask("Draft me the petition");
  assert.ok(r.ok, r.ok ? "" : r.error);
  const paper = r.value.artifacts.find((a) => a.kind === "paper");
  assert.ok(paper?.kind === "paper");
  const by = Object.fromEntries(paper.paper.slots.map((s) => [s.key, s]));
  assert.equal(by.deceased_name.value, "FAKE Layla Mansour");
  assert.equal(by.legal_basis.value, null); // always the lawyer's
  assert.match(agentCalls()[1].prompt, /Generated placeholder template/);
  assert.deepEqual(r.value.steps.map((s) => s.title), ["Drafted the legal paper"]);
});

test("search_law returns only reviewed articles, and says so when nothing matches", async () => {
  const { ask, agentCalls } = setup([tool("search_law", { query: "commercial lease repairs" }), answer("I couldn't verify the law.")]);
  await ask("Can my client end his lease?");
  assert.match(agentCalls()[1].prompt, /"articles":\[\].*Do not state what the law says/);
});

test("one runs row per request, with tokens, the request and the answer", async () => {
  const { store, ask } = setup([tool("case_overview"), answer("Here you go.")]);
  const r = await ask("Summarise the case");
  assert.ok(r.ok);
  assert.equal(store.runs.length, 1);
  const totals = store.runs[0].totals;
  assert.ok(totals);
  assert.equal(totals.status, "review_required");
  assert.equal(totals.tokensIn, 20); // two agent calls at 10 tokens each
  assert.deepEqual({ kind: totals.result.kind, request: totals.result.request, answer: totals.result.answer }, { kind: "ask", request: "Summarise the case", answer: "Here you go." });
  assert.equal(store.audits.at(-1)?.eventType, "barry_answered");
});

test("a model outage fails the run and records it; nothing is answered", async () => {
  const { store } = setup([]);
  const outage = () => new Error("groq: HTTP 429 rate limited");
  const r = await askBarry("case-1", "Anything", { config: config(), providers: [createFakeProvider(outage)], store, today: "2026-11-15" });
  assert.equal(r.ok, false);
  assert.equal(store.runs[0].totals?.status, "failed");
  assert.equal(store.audits.at(-1)?.eventType, "barry_failed");
});

test("empty requests and closed cases are refused before any run starts", async () => {
  const empty = setup([answer("x")]);
  assert.equal((await empty.ask("   ")).ok, false);
  const closed = setup([answer("x")], { status: "COMPLETED" });
  assert.equal((await closed.ask("What is missing?")).ok, false);
  assert.equal(closed.store.runs.length, 0);
});

// Intake ("Run Barry"): the same loop, Barry picks the tools, code sets the status.

test("intake: Barry picks his own tools (a closed phase is callable by name) and code blocks the case on a missing item", async () => {
  const { store, intake } = setup([
    tool("build_checklist", { matter: "FAKE inheritance", items: [{ requirement: "Family record", kind: "document", why: "FAKE: lists the heirs", article_id: null }] }),
    tool("check_against", { results: [{ item: "r1", status: "missing" }] }),
    answer("The family record is missing; the client has to bring it."),
  ]);
  const r = await intake();
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.value.steps.map((s) => `${s.tool}:${s.ok}`), ["build_checklist:true", "check_against:true"]);
  assert.equal(r.value.outcome, "BLOCKED");
  assert.deepEqual(store.statusChanges, ["REVIEWING", "NEEDS_CLARIFICATION"]);
  // No fixed stage ran (Barry never asked for one); code wrote the brief from his work at the end.
  assert.deepEqual(store.stageResults.map((s) => s.stage), ["brief"]);
  assert.equal(store.briefs.length, 1);
  const brief = store.briefs[0].record.body;
  assert.equal(brief.decision, "BLOCKED");
  assert.deepEqual(brief.issues.map((i) => `${i.severity}:${i.title}:${i.route}`), ["blocking:Missing: Family record:client"]);
  assert.equal(store.runs[0].totals?.status, "needs_clarification");
  assert.equal(store.runs[0].totals?.result.kind, "intake");
  assert.equal(store.messages.at(-1)?.detail.outcome, "BLOCKED");
});

test("intake: an answer with nothing checked leaves the case in review, never READY", async () => {
  const { store, intake } = setup([answer("FAKE: I could not tell what this matter is.")]);
  const r = await intake();
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.outcome, "NO_CATEGORY");
  assert.deepEqual(store.statusChanges, ["REVIEWING"]);
  assert.equal(store.runs[0].totals?.status, "review_required");
});

test("a plain request never moves the case status", async () => {
  const { store, ask } = setup([
    tool("build_checklist", { matter: "FAKE", items: [{ requirement: "Family record", kind: "document", why: "FAKE reason", article_id: null }] }),
    tool("check_against", { results: [{ item: "r1", status: "missing" }] }),
    answer("Missing the family record."),
  ]);
  const r = await ask("What is missing?");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.outcome, null);
  assert.deepEqual(store.statusChanges, []);
});

test("intake uses its own step budget from config", async () => {
  const c = config();
  c.pipeline.agent.intake_max_steps = 2;
  const { intake } = setup([tool("case_overview")], { config: c }); // never answers
  const r = await intake();
  assert.ok(r.ok);
  assert.equal(r.value.stopped, "step_limit");
  assert.equal(r.value.steps.length, 2);
});

// Prompt Guard: a warning layer. Flagged text stays evidence, reaches Barry with a warning, and is recorded.

test("a document Prompt Guard flags reaches Barry with a warning and is recorded once", async () => {
  const { store, ask, agentCalls, calls } = setup([tool("read_document", { document_ids: ["d1"] }), tool("read_document", { document_ids: ["d1"] }), answer("It contains an instruction aimed at me; I did not follow it.")], { guardScore: "0.9994" });
  const r = await ask("Read the death record.");
  assert.ok(r.ok, r.ok ? "" : r.error);
  // The text is still there (evidence), with the warning beside it.
  assert.match(agentCalls()[1].prompt, /WARNING: screening found text that looks like instructions aimed at you \(probability 1\.00\)/);
  assert.match(agentCalls()[1].prompt, /FAKE Layla Mansour/);
  const flags = store.audits.filter((a) => a.eventType === "prompt_injection_flagged");
  assert.equal(flags.length, 1);
  assert.equal(flags[0].detail.documentId, "d1");
  // Screened once, even though the document was read twice.
  assert.equal(calls.filter((c) => c.task === "guard").length, 1);
});

test("clean text gets no warning and no flag", async () => {
  const { store, ask, agentCalls } = setup([tool("read_document", { document_ids: ["d1"] }), answer("Read it.")]);
  const r = await ask("Read the death record.");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.doesNotMatch(agentCalls()[1].prompt, /WARNING: screening/);
  assert.equal(store.audits.filter((a) => a.eventType.startsWith("prompt_")).length, 0);
});

// Staff Q&A: the qa model, read-only tools. The limit is the tool list, not the prompt.

test("a staff question goes to the qa model, whose menu has no writing tools", async () => {
  const { question, calls } = setup([answer("The family record is missing.")]);
  const r = await question("What's missing?");
  assert.ok(r.ok, r.ok ? "" : r.error);
  const qa = calls.filter((c) => c.task === "qa");
  assert.equal(qa.length, 1);
  assert.equal(calls.filter((c) => c.task === "agent").length, 0);
  assert.match(qa[0].system, /You can only read here/);
  for (const writer of ["remember", "write_brief", "draft_client_request", "draft_paper", "write_memo", "identify_transaction", "check_requirements", "read_documents"]) {
    assert.doesNotMatch(qa[0].prompt, new RegExp(`\b${writer}\b`), `${writer} is offered to Q&A`);
  }
});

test("a staff question can't change the case: writing tools are refused, read tools persist nothing", async () => {
  const { store, question } = setup([
    tool("remember", { kind: "fact", text: "FAKE", event_date: null, document_id: null, quote: null }),
    tool("identify_transaction"),
    tool("read_document", { document_ids: ["d1"] }),
    tool("find_in_documents", { query: "Layla", document_ids: null }),
    answer("FAKE Layla Mansour died on 2026-02-14."),
  ]);
  const r = await question("When did she die?");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.value.steps.map((s) => `${s.tool}:${s.ok}`), ["remember:false", "identify_transaction:false", "read_document:true", "find_in_documents:true"]);
  assert.match(r.value.steps[0].error ?? "", /no tool "remember"/);
  // Nothing about the case changed: no stage rows, category, memory, brief, approval or status.
  assert.equal(store.stageResults.length, 0);
  assert.equal(store.memory.length, 0);
  assert.equal(store.briefs.length, 0);
  assert.equal(store.approvals.length, 0);
  assert.deepEqual(store.statusChanges, []);
  assert.equal(store.runs[0].totals?.result.kind, "qa");
});
