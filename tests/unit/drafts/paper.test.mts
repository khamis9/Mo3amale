import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { checkPaperSlots, fillPaper, paperStatus, slotValue, type PaperTemplate } from "../../../lib/drafts/paper.ts";
import { loadConfig } from "../../../lib/config/load.ts";

const TEMPLATE: PaperTemplate = {
  id: "paper.alpha.ar",
  kind: "paper",
  language: "ar",
  origin: "generated",
  title: "عنوان",
  title_en: "Title",
  lines: ["الملف {{reference}}: {{deceased_name}} توفي في {{death_date}}.", "السند: {{legal_basis}}."],
  signature: ["المحامي"],
  lawyer_fields: [{ key: "legal_basis", label: "Legal basis", hint: "No reviewed article." }],
};

const fill = (fields: { key: string; value: string | null; documentIds: string[] }[]) =>
  fillPaper(TEMPLATE, {
    fields,
    fieldLabels: { deceased_name: "Deceased", death_date: "Date of death" },
    caseValues: { reference: "FAKE-0001", client_name: "FAKE Client" },
  });

test("slots fill from consolidated fields and the case; lawyer fields stay blank", () => {
  const paper = fill([{ key: "deceased_name", value: "FAKE Layla", documentIds: ["d1"] }]);
  const by = Object.fromEntries(paper.slots.map((s) => [s.key, s]));
  assert.equal(by.reference.value, "FAKE-0001");
  assert.equal(by.deceased_name.value, "FAKE Layla");
  assert.deepEqual(by.deceased_name.documentIds, ["d1"]);
  assert.equal(by.death_date.value, null); // not found, or documents disagree
  assert.equal(by.legal_basis.value, null);
  assert.equal(by.legal_basis.from, "lawyer");
});

test("lines keep text and slots in order, so text from a value can't become a slot", () => {
  const paper = fill([{ key: "deceased_name", value: "{{legal_basis}}", documentIds: ["d1"] }]);
  assert.deepEqual(paper.lines[0], [{ text: "الملف " }, { slot: "reference" }, { text: ": " }, { slot: "deceased_name" }, { text: " توفي في " }, { slot: "death_date" }, { text: "." }]);
  assert.equal(paper.slots.find((s) => s.key === "deceased_name")?.value, "{{legal_basis}}"); // shown literally
});

test("a paper is ready only when the lawyer has checked or written every slot", () => {
  const paper = fill([
    { key: "deceased_name", value: "FAKE Layla", documentIds: ["d1"] },
    { key: "death_date", value: "2026-02-14", documentIds: ["d1"] },
  ]);
  assert.equal(paperStatus(paper, {}).ready, false); // filled from documents is not verified
  assert.equal(paperStatus(paper, { reference: true, deceased_name: true, death_date: true }).ready, false);
  assert.equal(paperStatus(paper, { reference: true, deceased_name: true, death_date: true, legal_basis: "FAKE basis" }).ready, true);
  assert.equal(paperStatus(paper, { death_date: true, legal_basis: "  " }).blank, 1); // blank text is blank
  const blank = fill([]).slots.find((s) => s.key === "death_date");
  assert.ok(blank);
  assert.equal(paperStatus(fill([]), { death_date: true }).verified, 0); // nothing to check in an empty slot
  assert.equal(slotValue(blank, { death_date: "2026-02-14" }), "2026-02-14"); // the lawyer can write it
});

test("a slot that is not a field, case value or lawyer field is rejected", () => {
  assert.ok(checkPaperSlots(TEMPLATE, ["deceased_name", "death_date"]).ok);
  const bad = checkPaperSlots({ ...TEMPLATE, lines: ["{{fee_amount}}"] }, []);
  assert.ok(!bad.ok && /fee_amount/.test(bad.error));
});

test("the real config's papers load and every slot is accounted for", async () => {
  const r = await loadConfig(path.join(process.cwd(), "config"));
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(Object.keys(r.value.papers).sort(), ["paper.inheritance_deed.ar", "paper.special_poa.ar"]);
  for (const p of Object.values(r.value.papers)) assert.equal(p.origin, "generated"); // no office form yet
});
