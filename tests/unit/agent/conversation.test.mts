import { test } from "node:test";
import assert from "node:assert/strict";
import { needsCaseWork, needsResearch, quickConversation } from "../../../lib/agent/conversation.ts";
import { createMemoryStore } from "../../../lib/agent/store.ts";
import { createFakeProvider } from "../../../lib/llm/fake.ts";
import { fakeCase, fakeConfig, doc } from "./helpers.mts";
import { fail, ok } from "../../../lib/result.ts";

test("source searches and new-matter narration stay quick; explicit document work uses the agent", () => {
  assert.equal(needsCaseWork("ابحث في المصادر عن مستندات تسجيل شركة جديدة في لبنان"), false);
  assert.equal(needsCaseWork("I have a new matter. My client wants to open a company."), false);
  assert.equal(needsResearch("Find sources about company registration"), true);
  assert.equal(needsCaseWork("Review the documents and tell me what's missing"), true);
  assert.equal(needsCaseWork("راجع المستندات وأخبرني بما ينقص"), true);
  assert.equal(needsCaseWork("Draft a memo for my client"), true);
  assert.equal(needsCaseWork("Prepare the company registration application"), true);
  assert.equal(needsCaseWork("Fill the beneficial owner form"), true);
  assert.equal(needsCaseWork("Draft it"), true);
  assert.equal(needsCaseWork("حضّر طلب تسجيل شركة"), true);
});

test("quick conversation uses one model call, persists the thread and usage, and never opens documents", async () => {
  const store = createMemoryStore({ case: fakeCase(), documents: [doc("d1")] });
  store.loadDocumentBytes = async () => { throw new Error("must not read scans"); };
  let calls = 0;
  const r = await quickConversation("case-1", "Hello Barry", { config: fakeConfig(), store,
    providers: [createFakeProvider(() => { calls++; return JSON.stringify({ text: "Hello! Tell me what’s on your desk." }); })] });
  assert.ok(r.ok);
  assert.equal(calls, 1);
  assert.equal(r.value.path, "quick");
  assert.equal(store.messages.length, 2);
  assert.ok(store.runs[0].totals?.tokensIn);
  assert.equal(store.statusChanges.length, 0);
  assert.equal(store.approvals.length, 0);
});

test("a greeting accepts the research_notes shape requested by its system prompt", async () => {
  const store = createMemoryStore({ case: fakeCase(), documents: [] });
  const result = await quickConversation("case-1", "hello barry", { config: fakeConfig(), store,
    providers: [createFakeProvider(() => JSON.stringify({ text: "Hello. What are we working on?", research_notes: [] }))] });
  assert.ok(result.ok);
  assert.equal(result.value.answer, "Hello. What are we working on?");
  assert.equal(store.messages.length, 2);
  assert.equal(store.runs[0].totals?.status, "review_required");
});

test("contextual planning retrieves sources and publishes only matching research excerpts as unreviewed notes", async () => {
  const store = createMemoryStore({ case: fakeCase(), documents: [] });
  const r = await quickConversation("case-1", "Find legal sources", { config: fakeConfig(), store,
    legalResearch: async () => ok({ passages: [{ id: "fake-law", title: "FAKE law", text: "SECRET BODY", url: "https://example.com/fake" }] }),
    providers: [createFakeProvider((_model, req) => {
      if (req.system.startsWith("Plan the next turn")) return JSON.stringify({ goal: "Find legal sources", facts: [], missing_information: [], research_needed: true, queries: ["مصادر تأسيس الشركة"] });
      assert.match(req.prompt, /example.com/);
      return JSON.stringify({ text: "Here is a research excerpt for lawyer review.", research_notes: [{ source_id: "fake-law", quote: "SECRET BODY" }] });
    })] });
  assert.ok(r.ok);
  assert.equal(r.value.sources.length, 1);
  assert.equal(r.value.sources[0].reviewRequired, true);
  assert.deepEqual(r.value.citations, []);
  assert.match(r.value.answer, /pending lawyer review/);
});

test("a vague follow-up keeps the earlier goal, searches the expanded topic, and batches client questions", async () => {
  const history = ["FAKE client Yasser wants an SARL in Lebanon, importing supplements from the US.", "No docs", "home address", "3k dollars", "sole shareholder", "indefinite"];
  const store = createMemoryStore({ case: fakeCase(), documents: [], memory: { messages: history.map((body) => ({ role: "lawyer", body, createdAt: "", detail: {} })), items: [] } });
  const searched: string[] = [];
  const r = await quickConversation("case-1", "You should tell me", { config: fakeConfig(), store,
    legalResearch: async (q) => { searched.push(q); return ok({ passages: [] }); },
    providers: [createFakeProvider((_m, req) => {
      if (req.system.startsWith("Plan the next turn")) {
        assert.match(req.prompt, /SARL/); assert.match(req.prompt, /supplements/); assert.match(req.prompt, /sole shareholder/);
        return JSON.stringify({ goal: "SARL formation and supplement import process", facts: [{ key: "shareholders", value: "sole shareholder", quote: "sole shareholder" }], missing_information: ["Proposed business name", "Product names and ingredients"], research_needed: true, queries: ["تأسيس شركة محدودة المسؤولية لبنان", "استيراد مكملات غذائية لبنان"] });
      }
      assert.match(req.system, /Never tell the user to supply laws/);
      return JSON.stringify({ text: "I will research company formation and product permissions separately.", research_notes: [] });
    })] });
  assert.ok(r.ok);
  assert.equal(searched.length, 2);
  assert.match(r.value.answer, /- Proposed business name\n- Product names/);
  assert.equal(store.messages.at(-1)?.detail.matterState !== undefined, true);
});

test("an invented research quotation is not published as a supported note", async () => {
  const store = createMemoryStore({ case: fakeCase(), documents: [] });
  const r = await quickConversation("case-1", "Find sources", { config: fakeConfig(), store,
    legalResearch: async () => ok({ passages: [{ id: "fake", title: "FAKE", text: "Actual source" }] }),
    providers: [createFakeProvider((_m, req) => req.system.startsWith("Plan the next turn")
      ? JSON.stringify({ goal: "Research", facts: [], missing_information: [], research_needed: true, queries: ["FAKE query"] })
      : JSON.stringify({ text: "Notes", research_notes: [{ source_id: "fake", quote: "Invented quotation" }] }))] });
  assert.ok(!r.ok);
  assert.equal(store.messages.filter((m) => m.role === "barry").length, 0);
});

test("a provider failure still closes the run and records uncertainty", async () => {
  const store = createMemoryStore({ case: fakeCase(), documents: [] });
  const provider = { name: "fake", supportedMimeTypes: [], generate: async () => fail("network", "usage_unknown") };
  const r = await quickConversation("case-1", "Hello", { config: fakeConfig(), store, providers: [provider] });
  assert.ok(!r.ok);
  assert.equal(store.runs[0].totals?.status, "failed");
  assert.equal(store.runs[0].totals?.usageStatus, "unknown");
});
