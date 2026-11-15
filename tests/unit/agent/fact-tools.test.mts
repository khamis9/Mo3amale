import { test } from "node:test";
import assert from "node:assert/strict";
import { askBarry } from "../../../lib/agent/loop.ts";
import { FACTS_SYSTEM } from "../../../lib/agent/prompts.ts";
import { createMemoryStore } from "../../../lib/agent/store.ts";
import { createFakeProvider } from "../../../lib/llm/fake.ts";
import type { LlmRequest } from "../../../lib/llm/types.ts";
import { doc, fakeCase, fakeConfig } from "./helpers.mts";

const tool = (name: string, input: Record<string, unknown> = {}) => JSON.stringify({ type: "tool", tool: name, input, why: "FAKE" });
const answer = (text: string) => JSON.stringify({ type: "answer", text, citations: [] });

const TEXTS: Record<string, string> = {
  "sale.png": "FAKE SALE CONTRACT\nSeller: FAKE Karim Saad\nPlot number: FAKE-PLOT-512\nPrice: 100 FAKE units",
  "statement.png": "FAKE PROPERTY STATEMENT\nOwner: Saad, FAKE Karim\nPlot number: FAKE-PLOT-513",
};

/** Facts the model "reads" from each document; the last sale fact quotes words that aren't there. */
const FACTS: Record<string, unknown[]> = {
  "sale.png": [
    { key: "seller_name", category: "party", label: "Seller", value: "FAKE Karim Saad", quote: "Seller: FAKE Karim Saad" },
    { key: "plot_number", category: "identifier", label: "Plot number", value: "FAKE-PLOT-512", quote: "Plot number: FAKE-PLOT-512" },
    { key: "price", category: "amount", label: "Price", value: "200 FAKE units", quote: "Price: 200 FAKE units" },
  ],
  "statement.png": [
    { key: "seller_name", category: "party", label: "Owner", value: "Saad, FAKE Karim", quote: "Owner: Saad, FAKE Karim" },
    { key: "plot_number", category: "identifier", label: "Plot number", value: "FAKE-PLOT-513", quote: "Plot number: FAKE-PLOT-513" },
  ],
};

function setup(script: string[]) {
  const calls: LlmRequest[] = [];
  let next = 0;
  const provider = createFakeProvider((_m, req) => {
    calls.push(req);
    if (req.task === "transcribe") return JSON.stringify({ text: TEXTS[req.attachments?.[0]?.name ?? ""] });
    if (req.task === "guard") return "0.0004";
    if (req.task === "extract" && req.system === FACTS_SYSTEM) {
      const name = Object.keys(TEXTS).find((n) => req.prompt.includes(`Document: ${n}`)) ?? "";
      return JSON.stringify({ facts: FACTS[name] });
    }
    return script[Math.min(next++, script.length - 1)];
  });
  const documents = [
    doc("s1", { fileName: "sale.png", mimeType: "image/png", storagePath: "FAKE/s1.png" }),
    doc("p1", { fileName: "statement.png", mimeType: "image/png", storagePath: "FAKE/p1.png" }),
  ];
  const store = createMemoryStore({
    case: fakeCase({ status: "QUEUED" }),
    documents,
    files: { "FAKE/s1.png": new Uint8Array([1]), "FAKE/p1.png": new Uint8Array([1]) },
  });
  const transcriptCache = new Map<string, string>();
  const ask = (request: string) => askBarry("case-1", request, { config: fakeConfig(), providers: [provider], store, today: "2026-11-15", transcriptCache });
  return { ask, calls, agent: () => calls.filter((c) => c.task === "agent") };
}

test("extract_facts reads any document, with no playbook, and flags facts whose quote isn't in the text", async () => {
  const { ask, agent } = setup([tool("extract_facts", { document_id: "s1" }), answer("ok")]);
  const r = await ask("What does the sale contract say?");
  assert.ok(r.ok, r.ok ? "" : r.error);
  const prompt = agent()[1].prompt;
  assert.match(prompt, /"key":"seller_name".*"verified":true/);
  assert.match(prompt, /"value":"200 FAKE units","quote":"Price: 200 FAKE units","verified":false/);
  assert.match(prompt, /1 facts were not found word for word/);
});

test("compare_documents finds the conflicting plot number and the spelling variant of the seller", async () => {
  const { ask, agent } = setup([tool("compare_documents"), answer("The plot numbers differ.")]);
  const r = await ask("Do the contract and the statement agree?");
  assert.ok(r.ok, r.ok ? "" : r.error);
  const prompt = agent()[1].prompt;
  assert.match(prompt, /"conflicts":\[\{"key":"plot_number"/);
  assert.match(prompt, /"spelling_variants":\[\{"key":"seller_name"/);
  assert.match(prompt, /not that they are authentic/);
});

test("find_in_documents quotes matching lines across documents; each document is transcribed once per request", async () => {
  const { ask, agent, calls } = setup([
    tool("find_in_documents", { query: "plot number", document_ids: null }),
    tool("compare_documents"),
    tool("extract_facts", { document_id: "s1" }),
    answer("Found it."),
  ]);
  const r = await ask("Where is the plot number mentioned?");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.match(agent()[1].prompt, /"document":"sale.png","line":3,"text":"Plot number: FAKE-PLOT-512"/);
  assert.match(agent()[1].prompt, /"document":"statement.png","line":3,"text":"Plot number: FAKE-PLOT-513"/);
  assert.equal(calls.filter((c) => c.task === "transcribe").length, 2); // cached across the three tools
  assert.equal(calls.filter((c) => c.system === FACTS_SYSTEM).length, 2); // facts cached too
  assert.deepEqual(r.value.steps.map((s) => s.ok), [true, true, true]);
});

test("an answer may cite a line found by find_in_documents: it checks against the transcript", async () => {
  const { ask } = setup([
    tool("find_in_documents", { query: "FAKE-PLOT-513", document_ids: ["p1"] }),
    JSON.stringify({ type: "answer", text: "The statement says 513.", citations: [{ kind: "document", document_id: "p1", quote: "Plot number: FAKE-PLOT-513" }] }),
  ]);
  const r = await ask("What plot does the statement name?");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.citations[0].verified, true);
});

test("draft_document fills facts read from the documents and returns a drafted paper", async () => {
  const { ask } = setup([
    tool("extract_facts", { document_id: "s1" }),
    tool("draft_document", {
      title: "عقد بيع",
      title_en: "Sale contract",
      language: "ar",
      lines: ["البائع: {{fact:seller_name}}، العقار رقم {{fact:plot_number}}.", "الثمن: {{fact:price}}."],
      signature: ["البائع"],
    }),
    answer("Here is the draft."),
  ]);
  const r = await ask("Draft the sale contract");
  assert.ok(r.ok, r.ok ? "" : r.error);
  const art = r.value.artifacts.find((a) => a.kind === "paper");
  assert.ok(art?.kind === "paper");
  const by = Object.fromEntries(art.paper.slots.map((s) => [s.key, s.value]));
  assert.deepEqual(by, { seller_name: "FAKE Karim Saad", plot_number: "FAKE-PLOT-512", price: null }); // the unverified price stays blank
  assert.equal(art.paper.origin, "drafted");
});

test("write_memo checks its citations; redline flags passages that aren't in the document", async () => {
  const { ask } = setup([
    tool("read_document", { document_id: "s1" }),
    tool("write_memo", {
      title: "FAKE memo",
      sections: [{ heading: "Facts", text: "The contract names FAKE-PLOT-512." }],
      citations: [
        { kind: "document", document_id: "s1", quote: "Plot number: FAKE-PLOT-512" },
        { kind: "document", document_id: "s1", quote: "Plot number: FAKE-PLOT-999" },
      ],
    }),
    tool("redline", {
      document_id: "s1",
      edits: [
        { original: "Price: 100 FAKE units", replacement: "Price: 120 FAKE units", reason: "FAKE reason" },
        { original: "Penalty: none", replacement: "", reason: "FAKE reason" },
      ],
    }),
    answer("Memo and redline ready."),
  ]);
  const r = await ask("Write a memo and mark up the contract");
  assert.ok(r.ok, r.ok ? "" : r.error);
  const memo = r.value.artifacts.find((a) => a.kind === "memo");
  assert.ok(memo?.kind === "memo");
  assert.deepEqual(memo.citations.map((c) => c.verified), [true, false]);
  const red = r.value.artifacts.find((a) => a.kind === "redline");
  assert.ok(red?.kind === "redline");
  assert.deepEqual(red.edits.map((e) => e.found), [true, false]);
  assert.equal(red.document, "sale.png");
});

test("the calculators run through the loop; bad input is corrected, a legal impossibility is reported", async () => {
  const { ask } = setup([
    tool("compute_shares", { heirs: [{ name: "A", fixed: "1/2", residuary_parts: 0 }, { name: "B", fixed: null, residuary_parts: 1 }], total_units: 2400, rule: "FAKE rule" }),
    tool("compute_shares", { heirs: [{ name: "A", fixed: "2/3", residuary_parts: 0 }, { name: "B", fixed: "1/2", residuary_parts: 0 }], total_units: null, rule: "FAKE rule" }),
    tool("compute_deadline", { from: "2026-11-15", amount: 15, unit: "days", rule: "FAKE rule" }),
    answer("Done."),
  ]);
  const r = await ask("Split the estate and tell me the deadline");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.value.steps.map((s) => s.ok), [true, false, true]);
  assert.match(r.value.steps[1].error ?? "", /more than the whole estate/);
});

test("propose_playbook turns Barry's checklist into a valid stub playbook, and never overwrites one", async () => {
  const { ask } = setup([
    tool("propose_playbook", { slug: "heirs_property_sale", name_en: "Sale by heirs", name_ar: "بيع عقار ورثة", description: "FAKE: heirs sell a property they inherited." }),
    tool("build_checklist", {
      matter: "FAKE sale by heirs",
      items: [
        { requirement: "Inheritance deed", kind: "document", why: "Proves who the heirs are", article_id: null },
        { requirement: "Every heir agrees to sell", kind: "fact", why: "All co-owners must consent", article_id: null },
      ],
    }),
    tool("propose_playbook", { slug: "alpha", name_en: "Alpha", name_ar: "ألفا", description: "FAKE: an existing office playbook." }),
    tool("propose_playbook", { slug: "heirs_property_sale", name_en: "Sale by heirs", name_ar: "بيع عقار ورثة", description: "FAKE: heirs sell a property they inherited." }),
    answer("Proposed."),
  ]);
  const r = await ask("Make this our standard for heir sales");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.value.steps.map((s) => s.ok), [false, true, false, true]);
  assert.match(r.value.steps[0].error ?? "", /build_checklist first/);
  assert.match(r.value.steps[2].error ?? "", /already has a playbook/);
  const p = r.value.artifacts.find((a) => a.kind === "playbook_proposal");
  assert.ok(p?.kind === "playbook_proposal");
  assert.equal(p.playbook.status, "stub"); // never active until a lawyer confirms it
  assert.equal(p.file, "config/mo3amle.heirs_property_sale.json");
  assert.deepEqual(p.playbook.required_documents.map((d) => [d.kind, d.label]), [["inheritance-deed", "Inheritance deed"]]);
  assert.deepEqual(p.leftOut, ["Every heir agrees to sell"]);
});

test("Barry sees the case and its documents from the first step, so he needn't call case_overview", async () => {
  const { ask, agent } = setup([answer("ok")]);
  await ask("What do we have?");
  assert.match(agent()[0].prompt, /Documents \(id: kind, file\): s1: unknown, sale.png; p1: unknown, statement.png/);
});

test("read_document reads several documents in one step; a later request reuses the transcripts", async () => {
  const { ask, calls, agent } = setup([
    tool("read_document", { document_ids: ["s1", "p1", "nope"] }),
    answer("Read both."),
    tool("read_document", { document_ids: ["s1", "p1"] }),
    answer("Read them again."),
  ]);
  const first = await ask("Read everything");
  assert.ok(first.ok, first.ok ? "" : first.error);
  assert.match(agent()[1].prompt, /"document_id":"s1".*"document_id":"p1".*"failed":\[\{"document_id":"nope"/);
  assert.equal(calls.filter((c) => c.task === "transcribe").length, 2);
  const second = await ask("And again");
  assert.ok(second.ok);
  assert.equal(calls.filter((c) => c.task === "transcribe").length, 2); // no new vision calls
});
