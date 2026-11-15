import { test } from "node:test";
import assert from "node:assert/strict";
import { askBarry } from "../../../lib/agent/loop.ts";
import { createMemoryStore } from "../../../lib/agent/store.ts";
import { createFakeProvider } from "../../../lib/llm/fake.ts";
import { fail, ok } from "../../../lib/result.ts";
import { fakeCase, fakeConfig } from "./helpers.mts";
import { defineTool } from "../../../lib/agent/tools/types.ts";
import { z } from "zod";

test("a rate-limited document tool closes the run without another model or tool retry", async () => {
  let calls = 0;
  const store = createMemoryStore({ case: fakeCase(), documents: [] });
  const r = await askBarry("case-1", "FAKE read request", {
    config: fakeConfig(), store,
    providers: [createFakeProvider(() => { calls++; return JSON.stringify({ type: "tool", tool: "slow_read", input: {} }); })],
    tools: [defineTool({ name: "slow_read", title: "FAKE read", description: "FAKE", inputExample: {}, input: z.object({}).strict(),
      run: async () => fail("retry in 45 s", "rate_limited") })],
  });
  assert.ok(!r.ok);
  assert.equal(r.code, "rate_limited");
  assert.equal(calls, 1);
  assert.ok(store.runs[0].totals);
  assert.ok(store.audits.some((a) => a.eventType === "barry_failed"));
});

test("research exposes leads only, and a candidate citation is corrected before publication", async () => {
  let calls = 0;
  const r = await askBarry("case-1", "FAKE research request", {
    config: fakeConfig(), store: createMemoryStore({ case: fakeCase(), documents: [] }),
    providers: [createFakeProvider((_model, req) => {
      const step = calls++;
      if (step === 0) return JSON.stringify({ type: "tool", tool: "search_law", input: { query: "FAKE law" } });
      assert.match(req.system, /search_law takes exactly/);
      assert.match(req.prompt, /research_candidates/);
      assert.match(req.prompt, /"verified":false/);
      assert.match(req.prompt, /"review_required":true/);
      assert.doesNotMatch(req.prompt, /REPEALED TEXT/);
      assert.doesNotMatch(req.prompt, /SECRET EXCERPT/);
      if (step === 1) {
        assert.doesNotMatch(req.prompt, /fake-rag/);
        return JSON.stringify({ type: "answer", text: "FAKE source requires lawyer review.",
          citations: [{ kind: "article", article_id: "fake-rag", quote: "SECRET EXCERPT" }] });
      }
      assert.match(req.prompt, /Research candidates are not reviewed articles/);
      return JSON.stringify({ type: "answer", text: "FAKE source https://example.com/fake needs lawyer review.", citations: [] });
    })],
    legalResearch: async () => ok({ passages: [
      { id: "fake-rag", title: "FAKE", url: "https://example.com/fake", text: "SECRET EXCERPT", state: "in_force" },
      { id: "repealed", title: "FAKE", text: "REPEALED TEXT", state: "repealed" },
    ] }),
  });
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.value.citations, []);
  assert.equal(calls, 3);
  assert.equal(r.value.steps[0].ok, true);
});

test("persistent candidate citation misuse stops at the step budget", async () => {
  let calls = 0;
  const r = await askBarry("case-1", "FAKE research request", {
    config: fakeConfig(), store: createMemoryStore({ case: fakeCase(), documents: [] }),
    providers: [createFakeProvider(() => calls++ === 0
      ? JSON.stringify({ type: "tool", tool: "search_law", input: { query: "FAKE law" } })
      : JSON.stringify({ type: "answer", text: "FAKE claim", citations: [{ kind: "article", article_id: "fake-rag", quote: "FAKE" }] }))],
    legalResearch: async () => ok({ passages: [{ id: "fake-rag", title: "FAKE", text: "FAKE" }] }),
  });
  assert.ok(!r.ok);
  assert.match(r.error, /within the step limit/);
  assert.equal(calls, 7); // fake config: six steps, then one final answer attempt
});

test("Barry sees a retrieval outage distinctly from no matching reviewed articles", async () => {
  let calls = 0;
  const r = await askBarry("case-1", "FAKE research request", {
    config: fakeConfig(), store: createMemoryStore({ case: fakeCase(), documents: [] }),
    providers: [createFakeProvider((_model, req) => {
      if (calls++ === 0) return JSON.stringify({ type: "tool", tool: "search_law", input: { query: "FAKE law" } });
      assert.match(req.prompt, /"research_status":"unavailable"/);
      return JSON.stringify({ type: "answer", text: "Research unavailable; lawyer review needed." });
    })], legalResearch: async () => fail("FAKE outage"),
  });
  assert.ok(r.ok);
});
