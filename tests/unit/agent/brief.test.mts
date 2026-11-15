import { test } from "node:test";
import assert from "node:assert/strict";
import { briefStage } from "../../../lib/agent/stages/brief.ts";
import { checkFields, checkRequiredDocuments } from "../../../lib/checks/fields.ts";
import type { LegalLibrary } from "../../../lib/law/library.ts";
import { briefBodySchema } from "../../../lib/queries/brief-types.ts";
import type { CaseState, ExtractedField, RunContext, StageStatus } from "../../../lib/agent/stages/types.ts";
import { doc, fakeCtx, state } from "./helpers.mts";

const FIELDS = [
  { key: "name", label: "Deceased name", sources: ["death-record", "family-record"], required: true, format: "text" as const },
  { key: "death_date", label: "Date of death", sources: ["death-record"], required: true, format: "date" as const },
];
const REQUIRED = [{ kind: "death-record", label: "Death record", original_required: null, copies: null, conditions: null }];

function ctxWith(o: { library?: LegalLibrary; basis?: Record<string, string>; status?: "stub" | "active" } = {}): RunContext {
  const { ctx } = fakeCtx(() => new Error("the brief stage must not call a model"));
  const alpha = ctx.config.categories.alpha;
  alpha.status = o.status ?? "active";
  alpha.required_documents = REQUIRED;
  alpha.output_form.fields = FIELDS;
  alpha.legal_basis = o.basis ?? {};
  if (o.library) ctx.config.library = o.library;
  return ctx;
}

const obs = (key: string, value: string | null, documentId: string, quote = value): ExtractedField => ({
  key, value, documentId, page: value ? 1 : null, quote,
});

/** A case after extract and check, with the given observations and document kinds. */
function afterChecks(observed: ExtractedField[], o: { kinds?: string[]; status?: StageStatus; category?: string } = {}): CaseState {
  const kinds = o.kinds ?? ["death-record", "family-record"];
  const s = state(kinds.map((kind, i) => doc(`d${i + 1}`, { kind, fileName: `${kind}.png` })));
  const category = o.category ?? "alpha";
  s.results.classify = { status: "done", data: { category, rawCategory: category, confidence: 0.9, reason: "FAKE reason" } };
  if (category === "unknown") return s;
  s.results.extract = { status: "done", data: { fields: observed, skipped: [] } };
  const checked = checkFields(FIELDS, observed);
  s.results.check = {
    status: o.status ?? "done",
    data: { fields: checked.fields, checks: [...checkRequiredDocuments(REQUIRED, s.documents), ...checked.checks] },
  };
  return s;
}

const COMPLETE = [
  obs("name", "FAKE Marie Haddad", "d1", "Deceased name: FAKE Marie Haddad"),
  obs("name", "FAKE Marie Haddad", "d2", "Deceased name: FAKE Marie Haddad"),
  obs("death_date", "2026-01-12", "d1", "Date of death: 2026-01-12"),
];

async function brief(s: CaseState, ctx = ctxWith()) {
  const r = await briefStage.run(s, ctx);
  assert.ok(r.ok, r.ok ? "" : r.error);
  return r.value;
}

test("a clean file: facts cite every document that showed them, decision READY, no issues", async () => {
  const b = await brief(afterChecks(COMPLETE));
  assert.equal(b.status, "done");
  assert.equal(b.data.body.decision, "READY");
  assert.deepEqual(b.data.body.issues, []);
  const name = b.data.body.facts.find((f) => f.id === "fact:name");
  assert.equal(name?.text, "Deceased name: FAKE Marie Haddad");
  const cited = name!.citations.map((id) => b.data.citations.find((c) => c.id === id));
  assert.deepEqual(cited.map((c) => [c?.kind, c?.documentId, c?.page, c?.verified]), [
    ["document", "d1", 1, true],
    ["document", "d2", 1, true],
  ]);
});

test("a quote that does not contain the value is cited but not verified", async () => {
  const b = await brief(afterChecks([obs("name", "FAKE Marie Haddad", "d1", "Deceased: FAKE M. Haddad"), COMPLETE[2]]));
  const fact = b.data.body.facts.find((f) => f.id === "fact:name")!;
  assert.equal(b.data.citations.find((c) => c.id === fact.citations[0])?.verified, false);
});

test("documents that disagree: one blocking issue for the lawyer, citing both values", async () => {
  const b = await brief(afterChecks([
    obs("name", "FAKE Marie Haddad", "d1"), obs("name", "FAKE Maria Haddad", "d2"), COMPLETE[2],
  ]));
  assert.equal(b.data.body.decision, "BLOCKED");
  const issue = b.data.body.issues.find((i) => i.id === "issue:consistent:name")!;
  assert.equal(issue.severity, "blocking");
  assert.equal(issue.route, "lawyer");
  assert.match(issue.text, /FAKE Marie Haddad.*FAKE Maria Haddad/);
  assert.equal(issue.citations.length, 2);
  assert.equal(b.data.body.facts.some((f) => f.id === "fact:name"), false, "no fact for a disputed value");
});

test("a missing document is a blocking issue routed to the client", async () => {
  const b = await brief(afterChecks([obs("name", "FAKE Marie", "d1"), obs("death_date", null, "d1")], { kinds: ["family-record"] }));
  const issue = b.data.body.issues.find((i) => i.id === "issue:required_document:death-record")!;
  assert.equal(issue.route, "client");
  assert.match(issue.title, /Death record/);
});

test("no legal basis: no rule, and a next step says the library has nothing reviewed", async () => {
  const b = await brief(afterChecks([obs("name", "FAKE Marie", "d1"), obs("death_date", null, "d1")]));
  const issue = b.data.body.issues.find((i) => i.id === "issue:required_field:death_date")!;
  assert.equal(issue.rule, undefined);
  assert.ok(b.data.body.next_steps.some((s) => /no reviewed article/i.test(s) && s.includes(issue.title)));
});

const LIBRARY: LegalLibrary = {
  schema_version: 2,
  sources: [{
    id: "FAKE-src", title: "FAKE test text, not law", official_url: "https://example.invalid/FAKE", retrieved_on: "2026-01-01",
    sha256: "a".repeat(64), reviewed_by: "FAKE reviewer", reviewed_on: "2026-01-02", effective_from: "2026-01-01", effective_until: null,
    articles: [{ id: "FAKE-src:7", number: "7", text: "FAKE article: the date of death must be stated." }],
  }],
};

test("a reviewed article linked to the check becomes the issue's rule, with a verified article citation", async () => {
  const ctx = ctxWith({ library: LIBRARY, basis: { "required_field:death_date": "FAKE-src:7" } });
  const b = await brief(afterChecks([obs("name", "FAKE Marie", "d1"), obs("death_date", null, "d1")]), ctx);
  const issue = b.data.body.issues.find((i) => i.id === "issue:required_field:death_date")!;
  assert.match(issue.rule ?? "", /Art\. 7.*FAKE test text, not law.*the date of death must be stated/);
  const article = issue.citations.map((id) => b.data.citations.find((c) => c.id === id)).find((c) => c?.kind === "article");
  assert.deepEqual([article?.articleId, article?.verified], ["FAKE-src:7", true]);
});

test("an unreviewed article is never cited, even when the playbook links it", async () => {
  const unreviewed = { ...LIBRARY, sources: [{ ...LIBRARY.sources[0], reviewed_by: null, reviewed_on: null }] };
  const ctx = ctxWith({ library: unreviewed, basis: { "required_field:death_date": "FAKE-src:7" } });
  const b = await brief(afterChecks([obs("name", "FAKE Marie", "d1"), obs("death_date", null, "d1")]), ctx);
  assert.equal(b.data.body.issues.find((i) => i.id === "issue:required_field:death_date")?.rule, undefined);
  assert.equal(b.data.citations.some((c) => c.kind === "article"), false);
});

test("an unconfirmed playbook: decision UNDETERMINED and a next step says why", async () => {
  const b = await brief(afterChecks(COMPLETE, { status: "stub" }), ctxWith({ status: "stub" }));
  assert.equal(b.data.body.decision, "UNDETERMINED");
  assert.ok(b.data.body.next_steps.some((s) => /not confirmed/i.test(s)));
});

test("no playbook (unknown): NO_PLAYBOOK, one notice for the lawyer, no facts", async () => {
  const b = await brief(afterChecks([], { category: "unknown" }));
  assert.equal(b.data.body.decision, "NO_PLAYBOOK");
  assert.deepEqual(b.data.body.facts, []);
  assert.deepEqual(b.data.body.issues.map((i) => [i.severity, i.route]), [["warning", "lawyer"]]);
});

test("every decisive brief passes the UI's own brief schema", async () => {
  const bodies = [
    (await brief(afterChecks(COMPLETE))).data.body,
    (await brief(afterChecks([obs("name", "FAKE Marie", "d1"), obs("name", "FAKE Maria", "d2"), COMPLETE[2]]))).data.body,
    (await brief(afterChecks([], { category: "unknown" }))).data.body,
  ];
  for (const body of bodies) {
    const parsed = briefBodySchema.safeParse(body);
    assert.ok(parsed.success, JSON.stringify(parsed.error?.issues));
  }
});

test("UNDETERMINED is in the UI brief schema", { todo: "Builder 2: add UNDETERMINED to BRIEF_DECISIONS in lib/queries/brief-types.ts" }, async () => {
  const body = (await brief(afterChecks(COMPLETE, { status: "stub" }), ctxWith({ status: "stub" }))).data.body;
  assert.ok(briefBodySchema.safeParse(body).success);
});

test("an auto-resolved variant is a resolved issue with its reason, and its value becomes a fact", async () => {
  const s = afterChecks([obs("name", "KHOURY Georges", "d1"), obs("name", "Georges Khoury", "d2"), COMPLETE[2]]);
  s.results.investigate = {
    status: "done",
    data: { exceptions: [{ checkKey: "consistent:name", route: "auto", resolution: "Same person: FAKE rule.", value: "Georges Khoury" }] },
  };
  const b = await brief(s);
  const issue = b.data.body.issues.find((i) => i.id === "issue:consistent:name")!;
  assert.deepEqual([issue.severity, issue.route, issue.resolution], ["resolved", "auto", "Same person: FAKE rule."]);
  assert.equal(b.data.body.next_steps.some((x) => x.includes(issue.title)), false, "nothing to do about a resolved issue");
  const fact = b.data.body.facts.find((f) => f.id === "fact:name");
  assert.equal(fact?.text, "Deceased name: Georges Khoury");
  assert.equal(fact?.citations.length, 2, "cites both spellings");
  assert.equal(b.data.body.decision, "READY");
  assert.ok(briefBodySchema.safeParse(b.data.body).success);
});
