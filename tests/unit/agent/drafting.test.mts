import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRedlines, resolveDraft, type KnownFact } from "../../../lib/agent/drafting.ts";

const KNOWN: KnownFact[] = [
  { key: "principal_name", label: "Principal", value: "FAKE Karim Saad", documentIds: ["d1"], from: "documents" },
  { key: "plot_number", label: "Plot number", value: null, documentIds: ["d1", "d2"], from: "documents" }, // documents disagree
  { key: "reference", label: "Case reference", value: "FAKE-0003", documentIds: [], from: "case" },
];

const draft = (lines: string[]) => resolveDraft({ title: "وكالة خاصة", title_en: "Special power of attorney", language: "ar", lines, signature: ["الموكِّل"] }, KNOWN);

test("facts are filled by code from verified sources; Barry never types them", () => {
  const { paper, unknownFacts, typedNumbers } = draft(["الملف {{fact:reference}}: أنا {{fact:principal_name}}، أوكّل {{fact:attorney_name}}.", "حدود الوكالة: {{blank:limits of the power}}."]);
  const by = Object.fromEntries(paper.slots.map((s) => [s.key, s]));
  assert.equal(paper.origin, "drafted");
  assert.equal(by.reference.value, "FAKE-0003");
  assert.equal(by.principal_name.value, "FAKE Karim Saad");
  assert.deepEqual(by.principal_name.documentIds, ["d1"]);
  assert.equal(by.attorney_name.value, null); // no verified fact: a blank for the lawyer
  assert.match(by.attorney_name.hint ?? "", /no document showed/);
  assert.equal(by.blank_limits_of_the_power.from, "lawyer");
  assert.deepEqual(unknownFacts, ["attorney_name"]);
  assert.deepEqual(typedNumbers, []);
  assert.deepEqual(paper.lines[0].map((s) => ("slot" in s ? `[${s.slot}]` : s.text)).join(""), "الملف [reference]: أنا [principal_name]، أوكّل [attorney_name].");
});

test("a fact the documents disagree on stays blank, with the reason", () => {
  const { paper } = draft(["العقار رقم {{fact:plot_number}}."]);
  assert.equal(paper.slots[0].value, null);
  assert.match(paper.slots[0].hint ?? "", /disagree/);
});

test("numbers typed straight into the text are flagged, Latin or Arabic-Indic", () => {
  assert.deepEqual(draft(["العقار رقم 512 في عاليه.", "الثمن ٢٠٠ ألف."]).typedNumbers, ["العقار رقم 512 في عاليه.", "الثمن ٢٠٠ ألف."]);
});

test("the same slot used twice is one field for the lawyer", () => {
  const { paper } = draft(["{{fact:principal_name}} و {{fact:principal_name}}", "{{blank:Date}} {{ blank : date }}"]);
  assert.equal(paper.slots.length, 2);
});

test("a redline may only change text that is in the document", () => {
  const text = "Article 4: The buyer pays within 90 days.\nArticle 9: Courts of Paris have jurisdiction.";
  const edits = checkRedlines(
    {
      document_id: "d1",
      edits: [
        { original: "Courts of Paris have jurisdiction.", replacement: "Courts of Beirut have jurisdiction.", reason: "Office position: Lebanese courts." },
        { original: "The seller may terminate at will.", replacement: "", reason: "Unbalanced" },
      ],
    },
    text,
  );
  assert.deepEqual(edits.map((e) => e.found), [true, false]);
});
