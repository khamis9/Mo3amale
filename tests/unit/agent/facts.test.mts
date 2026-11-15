import { test } from "node:test";
import assert from "node:assert/strict";
import { compareFacts, searchDocuments, verifyFacts, type RawFact } from "../../../lib/agent/facts.ts";
import { foldText } from "../../../lib/checks/names.ts";

const raw = (o: Partial<RawFact>): RawFact => ({ key: "deceased_name", category: "party", label: "Deceased", value: "FAKE Layla", quote: "Name: FAKE Layla", ...o });

test("a fact is verified only if its quote is in the text and its value is in its quote", () => {
  const facts = verifyFacts(
    [
      raw({}),
      raw({ quote: "Name: FAKE Layla Mansour" }), // quote not in the text
      raw({ value: "FAKE Nour" }), // value not in the quote
    ],
    { id: "d1", name: "death.png", text: "FAKE RECORD\nName: FAKE Layla\nDied: 2026-02-14" },
  );
  assert.deepEqual(facts.map((f) => f.verified), [true, false, false]);
  assert.equal(facts[0].document, "death.png");
});

test("comparison: agreement, a spelling variant of a name, and a real conflict; unverified facts are ignored", () => {
  const d1 = { id: "d1", name: "death.png", text: "Name: FAKE Layla Mansour\nPlot: FAKE-512\nDate: 2026-02-14" };
  const d2 = { id: "d2", name: "family.png", text: "Name: Mansour, FAKE Layla\nPlot: FAKE-513\nDate: 2026-02-14" };
  const facts = [
    ...verifyFacts([
      raw({ value: "FAKE Layla Mansour", quote: "Name: FAKE Layla Mansour" }),
      raw({ key: "plot_number", category: "identifier", label: "Plot", value: "FAKE-512", quote: "Plot: FAKE-512" }),
      raw({ key: "date_of_death", category: "date", label: "Date of death", value: "2026-02-14", quote: "Date: 2026-02-14" }),
    ], d1),
    ...verifyFacts([
      raw({ value: "Mansour, FAKE Layla", quote: "Name: Mansour, FAKE Layla" }),
      raw({ key: "plot_number", category: "identifier", label: "Plot", value: "FAKE-513", quote: "Plot: FAKE-513" }),
      raw({ key: "date_of_death", category: "date", label: "Date of death", value: "2026-02-14", quote: "Date: 2026-02-14" }),
      raw({ key: "price", category: "amount", label: "Price", value: "1", quote: "not in text" }),
    ], d2),
  ];
  const c = compareFacts(facts);
  assert.deepEqual(c.map((x) => [x.key, x.outcome]), [["plot_number", "conflict"], ["deceased_name", "spelling_variant"], ["date_of_death", "agree"]]);
  assert.deepEqual(c[0].values.map((v) => v.documents), [["death.png"], ["family.png"]]);
});

test("a key seen in only one document is not compared", () => {
  const d1 = { id: "d1", name: "a", text: "Name: FAKE Layla" };
  assert.deepEqual(compareFacts(verifyFacts([raw({}), raw({})], d1)), []);
});

test("search ignores Arabic letter variants, harakat and Arabic-Indic digits", () => {
  const docs = [
    { id: "d1", name: "statement.png", text: "إفادة عقارية\nالعقار رقم ٥١٢ في منطقة عاليه\nالمالك: أحمد" },
    { id: "d2", name: "id.png", text: "Name: FAKE Karim\nPlot 512 mentioned" },
  ];
  const hits = searchDocuments(docs, "رقم 512");
  assert.equal(hits[0].documentId, "d1"); // both words
  assert.equal(hits[0].line, 2);
  assert.equal(hits[0].text, "العقار رقم ٥١٢ في منطقة عاليه"); // quoted as written
  assert.ok(searchDocuments(docs, "احمد").some((h) => h.text === "المالك: أحمد")); // alef variant
  assert.deepEqual(searchDocuments(docs, " "), []);
});

test("foldText keeps word order while removing writing differences", () => {
  assert.equal(foldText("Mansour, FAKE Layla"), "mansour fake layla");
  assert.equal(foldText("مُحَمَّد ٢٠٢٦"), "محمد 2026");
});
