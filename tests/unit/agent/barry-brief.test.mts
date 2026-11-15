import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBarryBrief, OWN_CHECKLIST_STEP, type BarryBriefInput } from "../../../lib/agent/barry-brief.ts";
import { toBriefRecord } from "../../../lib/agent/brief-record.ts";
import type { Checklist, ChecklistItem } from "../../../lib/agent/checklist.ts";
import type { DocFact } from "../../../lib/agent/facts.ts";
import { VERIFY_STEP } from "../../../lib/agent/stages/brief.ts";
import type { LegalLibrary } from "../../../lib/law/library.ts";
import { briefBodySchema } from "../../../lib/queries/brief-types.ts";

const library: LegalLibrary = {
  schema_version: 2,
  sources: [{
    id: "sample", title: "Sample Code (FAKE)", official_url: "https://example.org/fake", retrieved_on: "2026-01-01",
    sha256: "0".repeat(64), reviewed_by: "FAKE Lawyer", reviewed_on: "2026-01-02", effective_from: "2000-01-01", effective_until: null,
    articles: [{ id: "sample-1", number: "1", text: "FAKE heirs inherit in equal shares under this sample article." }],
  }],
};

const fact = (over: Partial<DocFact> = {}): DocFact => ({
  key: "deceased_name", category: "party", label: "Deceased name", value: "FAKE Layla Mansour",
  quote: "Deceased name: FAKE Layla Mansour", documentId: "d1", document: "death.png", verified: true, ...over,
});

const item = (over: Partial<ChecklistItem>): ChecklistItem => ({
  id: "r1", requirement: "Death record", kind: "document", why: "FAKE: proves the death", legal: null, status: "not_assessed", evidence: [], note: "", ...over,
});
const checklist = (...items: ChecklistItem[]): Checklist => ({ matter: "FAKE inheritance", basis: "judgment", items });

const input = (over: Partial<BarryBriefInput> = {}): BarryBriefInput => ({ base: null, facts: [], checklist: null, outcome: "NO_CATEGORY", library, today: "2026-11-15", ...over });

test("only verified facts reach the brief, each citing its document with a verified quote", () => {
  const b = buildBarryBrief(input({ facts: [fact(), fact({ key: "date_of_death", label: "Date of death", value: "2026-02-14", verified: false })] }));
  assert.deepEqual(b.body.facts.map((f) => f.text), ["Deceased name: FAKE Layla Mansour"]);
  const cited = b.citations.find((c) => c.id === b.body.facts[0].citations[0]);
  assert.deepEqual([cited?.kind, cited?.documentId, cited?.verified], ["document", "d1", true]);
});

test("the same fact in two documents is one fact with two citations; different values are flagged, not resolved", () => {
  const same = buildBarryBrief(input({ facts: [fact(), fact({ documentId: "d2", document: "family.png" })] }));
  assert.equal(same.body.facts.length, 1);
  assert.equal(same.body.facts[0].citations.length, 2);

  const differ = buildBarryBrief(input({ facts: [fact(), fact({ documentId: "d2", document: "family.png", value: "FAKE Leila Mansour", quote: "Name: FAKE Leila Mansour" })] }));
  assert.equal(differ.body.facts.length, 2);
  const conflict = differ.body.issues.find((i) => i.id === "conflict:deceased_name");
  assert.equal(conflict?.severity, "warning");
  assert.equal(conflict?.route, "lawyer");
  assert.match(conflict?.text ?? "", /death\.png shows "FAKE Layla Mansour"; family\.png shows "FAKE Leila Mansour"/);
});

test("checklist: met is a fact citing only verified quotes; missing blocks (client for a document); unclear warns the lawyer", () => {
  const b = buildBarryBrief(input({
    outcome: "BLOCKED",
    checklist: checklist(
      item({ id: "r1", status: "met", evidence: [
        { documentId: "d1", document: "death.png", quote: "FAKE DEATH RECORD", verified: true },
        { documentId: "d1", document: "death.png", quote: "invented words", verified: false },
      ] }),
      item({ id: "r2", requirement: "Family record", status: "missing", note: "Not in the file." }),
      item({ id: "r3", requirement: "Religious community", kind: "fact", status: "unclear" }),
    ),
  }));
  const met = b.body.facts.find((f) => f.id === "check:r1");
  assert.equal(met?.citations.length, 1);
  assert.ok(met?.citations.every((id) => b.citations.find((c) => c.id === id)?.verified));
  assert.deepEqual(b.body.issues.map((i) => `${i.severity}:${i.route}:${i.title}`), [
    "blocking:client:Missing: Family record",
    "warning:lawyer:Not shown in the file: Religious community",
  ]);
  assert.equal(b.body.issues[0].text, "Not in the file.");
  assert.equal(b.body.decision, "BLOCKED");
  assert.deepEqual(b.body.next_steps, ["Ask the client: Missing: Family record.", "Decide: Not shown in the file: Religious community.", OWN_CHECKLIST_STEP, VERIFY_STEP]);
});

test("a rule appears only from a reviewed article; an unverified one is left out", () => {
  const b = buildBarryBrief(input({
    checklist: checklist(
      item({ id: "r1", status: "missing", legal: { articleId: "sample-1", source: "Art. 1, Sample Code (FAKE)", verified: true } }),
      item({ id: "r2", requirement: "Court fee receipt", status: "missing", legal: { articleId: "art_?", source: "art_?", verified: false } }),
    ),
  }));
  const [withLaw, without] = b.body.issues;
  assert.match(withLaw.rule ?? "", /^Art\. 1, Sample Code \(FAKE\)/);
  assert.ok(withLaw.citations.some((id) => b.citations.find((c) => c.id === id)?.kind === "article"));
  assert.equal(without.rule, undefined);
});

test("with no playbook checks and no checklist, the brief says nothing was checked", () => {
  const b = buildBarryBrief(input());
  assert.deepEqual(b.body.issues.map((i) => i.id), ["issue:nothing-checked"]);
  assert.equal(b.body.decision, "NO_PLAYBOOK");
  assert.deepEqual(b.body.next_steps, []);
});

test("the playbook brief is kept: its facts win over the same key, and the verify step comes once, last", () => {
  const base: BarryBriefInput["base"] = {
    body: { facts: [{ id: "fact:deceased_name", text: "Deceased person's name: FAKE Layla Mansour", citations: ["c1"] }], issues: [], next_steps: ["Decide: FAKE.", VERIFY_STEP], decision: "READY" },
    citations: [{ id: "c1", kind: "document", documentId: "d1", articleId: null, page: 1, citedText: "Deceased name: FAKE Layla Mansour", verified: true }],
  };
  const b = buildBarryBrief(input({ base, outcome: "READY", facts: [fact(), fact({ key: "date_of_death", label: "Date of death", value: "2026-02-14", quote: "Date of death: 2026-02-14" })] }));
  assert.deepEqual(b.body.facts.map((f) => f.id), ["fact:deceased_name", "fact:date_of_death:1"]);
  assert.deepEqual(b.body.next_steps, ["Decide: FAKE.", VERIFY_STEP]);
  assert.equal(b.body.decision, "READY");
});

test("the brief passes the UI's schema and every citation id it uses exists", () => {
  const b = buildBarryBrief(input({
    outcome: "BLOCKED",
    facts: [fact()],
    checklist: checklist(item({ id: "r1", status: "missing", legal: { articleId: "sample-1", source: "x", verified: true } })),
  }));
  assert.ok(briefBodySchema.safeParse(b.body).success);
  let n = 0;
  assert.ok(toBriefRecord(b, () => `id-${++n}`).ok);
});
