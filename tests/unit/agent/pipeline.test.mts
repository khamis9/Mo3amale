import { test } from "node:test";
import assert from "node:assert/strict";
import { runPipeline } from "../../../lib/agent/pipeline.ts";
import { createMemoryStore } from "../../../lib/agent/store.ts";
import { createFakeProvider } from "../../../lib/llm/fake.ts";
import type { LlmRequest } from "../../../lib/llm/types.ts";
import type { CaseStatus } from "../../../lib/case-status.ts";
import { doc, fakeCase, fakeConfig } from "./helpers.mts";

const READ = JSON.stringify({ kind_guess: "deed", language: "ar", issue_date: null, summary: "FAKE summary" });
const classifyAs = (category: string, confidence = 0.9) => JSON.stringify({ category, confidence, reason: "FAKE" });

function setup(opts: { classify?: string; status?: CaseStatus; docs?: number } = {}) {
  const calls: LlmRequest[] = [];
  const respond = (req: LlmRequest) => (req.task === "read" ? READ : (opts.classify ?? classifyAs("alpha")));
  const provider = createFakeProvider((_m, req) => (calls.push(req), respond(req)));
  const documents = Array.from({ length: opts.docs ?? 2 }, (_, i) => doc(`d${i + 1}`));
  const store = createMemoryStore({
    case: fakeCase({ status: opts.status ?? "QUEUED", summary: "FAKE note" }),
    documents,
    files: Object.fromEntries(documents.map((d) => [d.storagePath as string, new Uint8Array([1])])),
  });
  const run = () => runPipeline("case-1", { config: fakeConfig(), providers: [provider], store });
  return { store, calls, run };
}

test("known category with an empty playbook: all seven stages run, outcome UNDETERMINED", async () => {
  const { store, run } = setup();
  const r = await run();
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.outcome, "UNDETERMINED");
  assert.equal(r.value.category, "alpha");
  assert.deepEqual(
    r.value.stages.map((s) => `${s.name}:${s.status}`),
    ["read:done", "classify:done", "extract:stub", "check:stub", "investigate:stub", "brief:done", "draft:stub"],
  );
  assert.equal(store.current().mo3amleType, "alpha");
  assert.equal(store.current().status, "REVIEWING");
  assert.equal(store.stageResults.length, 7);
});

test("unknown category: only read, classify, brief run; outcome NO_CATEGORY; category stays null", async () => {
  const { store, run } = setup({ classify: classifyAs("gamma") });
  const r = await run();
  assert.ok(r.ok);
  assert.equal(r.value.outcome, "NO_CATEGORY");
  assert.equal(r.value.category, "unknown");
  assert.deepEqual(
    r.value.stages.map((s) => `${s.name}:${s.status}`),
    ["read:done", "classify:done", "extract:skipped", "check:skipped", "investigate:skipped", "brief:done", "draft:skipped"],
  );
  assert.equal(store.current().mo3amleType, null);
  assert.equal(store.stageResults.length, 3);
});

test("one run row is written with summed usage", async () => {
  const { store, run } = setup();
  const r = await run();
  assert.ok(r.ok);
  assert.deepEqual({ in: r.value.usage.tokensIn, out: r.value.usage.tokensOut }, { in: 30, out: 15 });
  assert.equal(store.runs.length, 1);
  assert.equal(store.runs[0].modelLabel, "fake:m-agent,fake:m-classify,fake:m-extract,fake:m-guard,fake:m-qa,fake:m-read,fake:m-transcribe");
  const totals = store.runs[0].totals as { tokensIn: number; tokensOut: number; costUsd: number; minutes: number };
  assert.equal(totals.tokensIn, 30);
  assert.equal(totals.tokensOut, 15);
  assert.ok(totals.costUsd > 0);
  assert.ok(totals.minutes >= 0);
  assert.ok(store.stageResults.every((s) => s.runId === store.runs[0].id));
});

test("a failing stage records the failure, logs the run and returns an error", async () => {
  const { store, run } = setup({ classify: "not json" });
  const r = await run();
  assert.equal(r.ok, false);
  const failed = store.stageResults.find((s) => s.stage === "classify");
  assert.equal(failed?.status, "failed");
  assert.match(failed?.error ?? "", /JSON/);
  assert.ok(store.audits.some((a) => a.eventType === "pipeline_failed" && a.detail.stage === "classify"));
  const totals = store.runs[0].totals as { tokensIn: number } | null;
  assert.equal(totals?.tokensIn, 30);
  assert.equal(store.current().status, "REVIEWING");
});

test("refuses a COMPLETED case with no writes and no model calls", async () => {
  const { store, calls, run } = setup({ status: "COMPLETED" });
  const r = await run();
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /FAKE-T1 is COMPLETED/);
  assert.equal(calls.length, 0);
  assert.equal(store.runs.length, 0);
  assert.equal(store.stageResults.length, 0);
  assert.equal(store.audits.length, 0);
  assert.equal(store.current().status, "COMPLETED");
});

test("refuses AWAITING_APPROVAL, AWAITING_PAYMENT, ARCHIVING and BLOCKED", async () => {
  for (const status of ["AWAITING_APPROVAL", "AWAITING_PAYMENT", "ARCHIVING", "BLOCKED"] as const) {
    const { store, calls, run } = setup({ status });
    const r = await run();
    assert.equal(r.ok, false, status);
    assert.equal(calls.length + store.runs.length, 0, status);
  }
});

test("re-running a REVIEWING case does not call advanceStatus again", async () => {
  const { store, run } = setup({ status: "REVIEWING" });
  await run();
  assert.equal(store.statusChanges.length, 0);
});

test("a stub pipeline never sets READY_TO_DRAFT", async () => {
  const { store, run } = setup();
  await run();
  assert.equal(store.statusChanges.includes("READY_TO_DRAFT"), false);
});

test("a stage that throws is recorded as a failure and returned, not thrown", async () => {
  const { store, run } = setup();
  store.loadDocumentBytes = async () => {
    throw new Error("disk exploded");
  };
  const r = await run();
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /disk exploded/);
  assert.equal(store.stageResults.find((s) => s.stage === "read")?.status, "failed");
  assert.ok(store.audits.some((a) => a.eventType === "pipeline_failed"));
  assert.notEqual(store.runs[0].totals, null);
});

test("a store call that throws is returned as a failure", async () => {
  const { store, run } = setup();
  store.setCategory = async () => {
    throw new Error("connection reset");
  };
  const r = await run();
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /connection reset/);
  assert.ok(store.audits.some((a) => a.eventType === "pipeline_failed"));
  assert.notEqual(store.runs[0].totals, null);
});

test("a store call that returns a failure is audited like a stage failure", async () => {
  const { store, run } = setup();
  store.setCategory = async () => ({ ok: false, error: "permission denied" });
  const r = await run();
  assert.equal(r.ok, false);
  assert.ok(store.audits.some((a) => a.eventType === "pipeline_failed"));
});

test("a failed finishRun makes the run fail, so cost logging is never silently lost", async () => {
  const { store, run } = setup();
  store.finishRun = async () => ({ ok: false, error: "permission denied for runs" });
  const r = await run();
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /runs/);
});

test("a finishRun that throws does not escape", async () => {
  const { store, run } = setup();
  store.finishRun = async () => {
    throw new Error("socket closed");
  };
  const r = await run();
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /socket closed/);
});

test("the audit trail ends with pipeline_finished carrying runId, outcome and category", async () => {
  const { store, run } = setup();
  const r = await run();
  assert.ok(r.ok);
  const last = store.audits.at(-1);
  assert.equal(last?.eventType, "pipeline_finished");
  assert.deepEqual(last?.detail, { runId: r.value.runId, outcome: "UNDETERMINED", category: "alpha" });
});

test("a playbook with fields: extract runs for real, the case still is not READY (check is a stub)", async () => {
  const config = fakeConfig();
  config.categories.alpha.output_form.fields = [
    { key: "deceased_name", label: "Deceased", sources: ["death-record"], required: true, format: "text" },
  ];
  const extracted = JSON.stringify({ fields: { deceased_name: { value: "FAKE Marie", page: 1, quote: "FAKE Marie" } } });
  const respond = (req: LlmRequest) =>
    req.task === "read" ? READ : req.task === "extract" ? extracted : classifyAs("alpha");
  const provider = createFakeProvider((_m, req) => respond(req));
  const documents = [doc("d1", { kind: "death-record" })];
  const store = createMemoryStore({
    case: fakeCase({ status: "QUEUED", summary: "FAKE note" }),
    documents,
    files: { [documents[0].storagePath as string]: new Uint8Array([1]) },
  });
  const r = await runPipeline("case-1", { config, providers: [provider], store });
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.stages.find((s) => s.name === "extract")?.status, "done");
  assert.equal(r.value.outcome, "UNDETERMINED");
  const saved = store.stageResults.find((s) => s.stage === "extract");
  assert.deepEqual((saved?.data as { fields: unknown[] }).fields, [
    { key: "deceased_name", value: "FAKE Marie", documentId: "d1", page: 1, quote: "FAKE Marie" },
  ]);
});

/** Runs a one-document case on an alpha playbook with the given status; the model reads `name` as `value`. */
async function runOnPlaybook(playbookStatus: "stub" | "active", value: string | null) {
  const config = fakeConfig();
  config.categories.alpha.status = playbookStatus;
  config.categories.alpha.output_form.fields = [
    { key: "name", label: "Name", sources: ["death-record"], required: true, format: "text" },
  ];
  const obs = value === null ? { value: null, page: null, quote: null } : { value, page: 1, quote: value };
  const respond = (req: LlmRequest) =>
    req.task === "read" ? READ : req.task === "extract" ? JSON.stringify({ fields: { name: obs } }) : classifyAs("alpha");
  const documents = [doc("d1", { kind: "death-record" })];
  const store = createMemoryStore({
    case: fakeCase({ status: "QUEUED", summary: "FAKE note" }),
    documents,
    files: { [documents[0].storagePath as string]: new Uint8Array([1]) },
  });
  const r = await runPipeline("case-1", { config, providers: [createFakeProvider((_m, req) => respond(req))], store });
  return { r, store };
}

test("active playbook, every check passes: READY and READY_TO_DRAFT, nothing verified", async () => {
  const { r, store } = await runOnPlaybook("active", "FAKE Marie");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.outcome, "READY");
  assert.equal(store.current().status, "READY_TO_DRAFT");
});

test("active playbook, a required field missing: BLOCKED and NEEDS_CLARIFICATION", async () => {
  const { r, store } = await runOnPlaybook("active", null);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.outcome, "BLOCKED");
  assert.equal(store.current().status, "NEEDS_CLARIFICATION");
});

test("stub playbook with all checks passing still never reaches READY", async () => {
  const { r, store } = await runOnPlaybook("stub", "FAKE Marie");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.outcome, "UNDETERMINED");
  assert.equal(store.current().status, "REVIEWING");
});

test("each run saves one brief whose body points only at its saved citations", async () => {
  const { r, store } = await runOnPlaybook("active", "FAKE Marie");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(store.briefs.length, 1);
  const saved = store.briefs[0];
  assert.equal(saved.runId, store.runs[0].id);
  const ids = new Set(saved.record.citations.map((c) => c.id));
  const cited = [...saved.record.body.facts, ...saved.record.body.issues].flatMap((x) => x.citations);
  assert.ok(cited.length > 0);
  assert.ok(cited.every((id) => ids.has(id) && !/^c\d+$/.test(id)), "body cites database ids only");
});

test("a brief that cannot be saved fails the run, and the run is still closed", async () => {
  const config = fakeConfig();
  const respond = (req: LlmRequest) => (req.task === "read" ? READ : classifyAs("alpha"));
  const documents = [doc("d1")];
  const store = createMemoryStore({
    case: fakeCase({ status: "QUEUED", summary: "FAKE note" }),
    documents,
    files: { [documents[0].storagePath as string]: new Uint8Array([1]) },
  });
  store.saveBrief = async () => ({ ok: false, error: "db down" });
  const r = await runPipeline("case-1", { config, providers: [createFakeProvider((_m, req) => respond(req))], store });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /db down/);
  assert.ok(store.runs[0].totals, "run closed");
});

type Closed = { status: string; usageStatus: string; configVersion: string | null; result: Record<string, unknown> };
const closed = (store: { runs: { totals: unknown }[] }) => store.runs[0].totals as Closed;

test("the run row records status, usage, playbook version and the outcome", async () => {
  const ready = await runOnPlaybook("active", "FAKE Marie");
  const { status, usageStatus, configVersion, result } = closed(ready.store);
  assert.deepEqual(
    { status, usageStatus, configVersion, outcome: result.outcome },
    { status: "review_required", usageStatus: "known", configVersion: "alpha@1", outcome: "READY" },
  );
  const blocked = await runOnPlaybook("active", null);
  assert.equal(closed(blocked.store).status, "needs_clarification");
});

test("an unknown category records no playbook version", async () => {
  const { store, run } = setup({ classify: classifyAs("gamma") });
  assert.ok((await run()).ok);
  assert.equal(closed(store).configVersion, null);
  assert.equal(closed(store).status, "review_required");
});

test("a failed run is 'failed' with its error; a call with no token counts makes usage unknown", async () => {
  const provider = createFakeProvider(() => Object.assign(new Error("timeout"), { code: "usage_unknown" }));
  const documents = [doc("d1")];
  const store = createMemoryStore({
    case: fakeCase({ status: "QUEUED", summary: "FAKE note" }),
    documents,
    files: { [documents[0].storagePath as string]: new Uint8Array([1]) },
  });
  const r = await runPipeline("case-1", { config: fakeConfig(), providers: [provider], store });
  assert.equal(r.ok, false);
  assert.equal(closed(store).status, "failed");
  assert.equal(closed(store).usageStatus, "unknown");
  assert.match(String(closed(store).result.error), /timeout/);
});

/** An alpha playbook needing a death record and a name, with a client request template. */
function draftingSetup(playbookStatus: "stub" | "active", name: string | null) {
  const config = fakeConfig();
  const alpha = config.categories.alpha;
  alpha.status = playbookStatus;
  alpha.required_documents = [{ kind: "death-record", label: "Death record", original_required: null, copies: null, conditions: null }];
  alpha.output_form.fields = [{ key: "name", label: "Name", sources: ["death-record"], required: true, format: "text" }];
  alpha.drafts = { client_request: "client_request.en" };
  config.templates = {
    "client_request.en": { id: "client_request.en", kind: "client_request", language: "en", subject: "File {{reference}}", body: "Dear {{client_name}}:\n{{items}}" },
  };
  const obs = name === null ? { value: null, page: null, quote: null } : { value: name, page: 1, quote: name };
  const respond = (req: LlmRequest) =>
    req.task === "read" ? READ : req.task === "extract" ? JSON.stringify({ fields: { name: obs } }) : classifyAs("alpha");
  const documents = [doc("d1", { kind: "death-record" })];
  const store = createMemoryStore({
    case: fakeCase({ status: "QUEUED", summary: "FAKE note", clientName: "FAKE Client" }),
    documents,
    files: { [documents[0].storagePath as string]: new Uint8Array([1]) },
  });
  const run = () => runPipeline("case-1", { config, providers: [createFakeProvider((_m, req) => respond(req))], store });
  return { store, run };
}

test("a decisive client request is filed as one pending send_message approval with the exact message", async () => {
  const { store, run } = draftingSetup("active", null);
  const r = await run();
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(store.approvals.length, 1);
  const a = store.approvals[0];
  assert.deepEqual([a.action, a.status], ["send_message", "pending"]);
  assert.equal((a.payload as { body: string }).body, "Dear FAKE Client:\n- A clear copy of a document showing the name");
  assert.equal("runId" in (a.payload as object) || "run_id" in (a.payload as object), false, "payload is run-independent");
});

test("re-running the case does not file the same request twice", async () => {
  const { store, run } = draftingSetup("active", null);
  assert.ok((await run()).ok);
  assert.ok((await run()).ok);
  assert.equal(store.approvals.length, 1);
});

test("an unconfirmed playbook files no approval; a READY case has nothing to send", async () => {
  const stub = draftingSetup("stub", null);
  assert.ok((await stub.run()).ok);
  assert.equal(stub.store.approvals.length, 0);
  const ready = draftingSetup("active", "FAKE Marie");
  assert.ok((await ready.run()).ok);
  assert.equal(ready.store.approvals.length, 0);
});

test("a spelling variant anchored by an agreeing registry id: resolved end to end, case READY, no client request", async () => {
  const config = fakeConfig();
  const alpha = config.categories.alpha;
  alpha.status = "active";
  alpha.output_form.fields = [
    { key: "name", label: "Name", sources: ["death-record", "family-record"], required: true, format: "text", variant_anchors: ["registry_id"] },
    { key: "registry_id", label: "Registry id", sources: ["death-record", "family-record"], required: true, format: "text" },
  ];
  alpha.drafts = { client_request: "client_request.en" };
  config.templates = { "client_request.en": { id: "client_request.en", kind: "client_request", language: "en", subject: "S", body: "{{items}}" } };
  const spelling: Record<string, string> = { "d1.pdf": "KHOURY Georges", "d2.pdf": "Georges Khoury" };
  const respond = (req: LlmRequest) => {
    if (req.task === "read") return READ;
    if (req.task !== "extract") return classifyAs("alpha");
    const name = spelling[req.attachments?.[0].name ?? ""];
    return JSON.stringify({ fields: { name: { value: name, page: 1, quote: name }, registry_id: { value: "FAKE-REG-7", page: 1, quote: "FAKE-REG-7" } } });
  };
  const documents = [doc("d1", { kind: "death-record" }), doc("d2", { kind: "family-record" })];
  const store = createMemoryStore({
    case: fakeCase({ status: "QUEUED", summary: "FAKE note" }),
    documents,
    files: Object.fromEntries(documents.map((d) => [d.storagePath as string, new Uint8Array([1])])),
  });
  const r = await runPipeline("case-1", { config, providers: [createFakeProvider((_m, req) => respond(req))], store });
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.outcome, "READY");
  const issue = store.briefs[0].record.body.issues.find((i) => i.id === "issue:consistent:name");
  assert.equal(issue?.severity, "resolved");
  assert.ok(store.briefs[0].record.body.facts.some((f) => f.text === "Name: KHOURY Georges"), "value from the first source kind (death-record)");
  assert.equal(store.approvals.length, 0);
});
