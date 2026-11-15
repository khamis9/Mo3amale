import { test } from "node:test";
import assert from "node:assert/strict";
import { assessChecklist, buildChecklist, checklistSummary, type ChecklistInput } from "../../../lib/agent/checklist.ts";
import type { LegalLibrary } from "../../../lib/law/library.ts";

const LIBRARY: LegalLibrary = {
  schema_version: 2,
  sources: [{
    id: "sample", title: "Sample Code (FAKE)", official_url: "https://example.org/fake", retrieved_on: "2026-01-01",
    sha256: "0".repeat(64), reviewed_by: "FAKE Lawyer", reviewed_on: "2026-01-02", effective_from: "2000-01-01", effective_until: null,
    articles: [{ id: "sample-1", number: "1", text: "FAKE text." }],
  }],
};

const INPUT: ChecklistInput = {
  matter: "FAKE inheritance deed",
  items: [
    { requirement: "Death record", kind: "document", why: "Proves the death", article_id: "sample-1" },
    { requirement: "Family record", kind: "document", why: "Lists the heirs", article_id: "art_from_memory" },
    { requirement: "Religious community known", kind: "fact", why: "Rules depend on it", article_id: null },
  ],
};

const DOCS = [{ id: "d1", name: "death-record.png", texts: ["FAKE DEATH RECORD\nDeceased name: FAKE Layla Mansour\nDate of death: 2026-02-14"] }];

test("items get stable ids; only reviewed articles count as legal basis", () => {
  const c = buildChecklist(INPUT, LIBRARY, "2026-11-15");
  assert.deepEqual(c.items.map((i) => i.id), ["r1", "r2", "r3"]);
  assert.equal(c.basis, "judgment"); // Barry's, never office practice
  assert.deepEqual(c.items.map((i) => i.legal?.verified ?? null), [true, false, null]);
  assert.equal(c.items[0].legal?.source, "Art. 1, Sample Code (FAKE)");
  assert.ok(c.items.every((i) => i.status === "not_assessed"));
});

test("'met' stands only with a quote found word for word in the document", () => {
  const c = buildChecklist(INPUT, LIBRARY, "2026-11-15");
  const { checklist } = assessChecklist(c, {
    results: [
      { item: "r1", status: "met", evidence: [{ document_id: "d1", quote: "Deceased name: FAKE Layla Mansour" }], note: "" },
      { item: "r2", status: "met", evidence: [{ document_id: "d1", quote: "Heirs: FAKE Rami Mansour" }], note: "" }, // invented
      { item: "r3", status: "missing", evidence: [], note: "Ask the lawyer" },
    ],
  }, DOCS);
  assert.deepEqual(checklist.items.map((i) => i.status), ["met", "unclear", "missing"]);
  assert.equal(checklist.items[0].evidence[0].verified, true);
  assert.equal(checklist.items[0].evidence[0].document, "death-record.png");
  assert.equal(checklist.items[1].evidence[0].verified, false);
  assert.match(checklist.items[1].note, /none of his quotes was found/);
  assert.deepEqual(checklistSummary(checklist), { total: 3, met: 1, missing: 1, unclear: 1, notAssessed: 0 });
});

test("evidence from a document that was never read can't verify anything", () => {
  const c = buildChecklist(INPUT, LIBRARY, "2026-11-15");
  const { checklist, unknownItems } = assessChecklist(c, {
    results: [
      { item: "r1", status: "met", evidence: [{ document_id: "d9", quote: "anything" }], note: "" },
      { item: "r7", status: "met", evidence: [], note: "" },
    ],
  }, DOCS);
  assert.equal(checklist.items[0].status, "unclear");
  assert.equal(checklist.items[1].status, "not_assessed"); // untouched
  assert.deepEqual(unknownItems, ["r7"]);
});
