import { test } from "node:test";
import assert from "node:assert/strict";
import { documentCacheKey } from "../../../lib/agent/document-cache.ts";
import { createWorkspace } from "../../../lib/agent/workspace.ts";
import { createMemoryStore } from "../../../lib/agent/store.ts";
import { fakeConfig, fakeCtx, fakeCase, doc } from "./helpers.mts";
import { ok } from "../../../lib/result.ts";

test("document revisions and model changes invalidate the preprocessing cache", () => {
  const config = fakeConfig(); const d = doc("d1", { sha256: "first" });
  const first = documentCacheKey(d, config.pipeline);
  assert.notEqual(documentCacheKey({ ...d, sha256: "second" }, config.pipeline), first);
  config.pipeline.llm.tasks.extract.model = "different";
  assert.notEqual(documentCacheKey(d, config.pipeline), first);
});

test("a persisted transcript and facts survive a fresh workspace without another OCR or extraction call", async () => {
  const d = doc("d1");
  const { ctx, calls } = fakeCtx((req) => { assert.equal(req.task, "guard"); return "0"; });
  const store = createMemoryStore({ case: fakeCase(), documents: [d] });
  store.loadDocumentCache = async () => ok({ key: documentCacheKey(d, ctx.config.pipeline), documentId: "d1", text: "FAKE Name",
    facts: [{ key: "person_name", category: "party", label: "Name", value: "FAKE Name", quote: "FAKE Name" }] });
  const workspace = createWorkspace({ case: fakeCase(), documents: [d], results: {} }, ctx, store, { caseId: "case-1", runId: "run-1" }, undefined, new Map(), new Map());
  const result = await workspace.transcribe("d1");
  assert.ok(result.ok);
  assert.equal(result.value, "FAKE Name");
  assert.equal(workspace.facts.get("d1")?.[0].verified, true);
  assert.ok(calls.every((c) => c.task === "guard"));
});
