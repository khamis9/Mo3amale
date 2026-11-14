// Drives the real extract + check stages on the real FAKE bundles and playbook,
// with a scripted "perfect reader" built from the hand-written transcripts.
// It proves config, stages and labels agree; it says nothing about model quality.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loadConfig } from "../../../lib/config/load.ts";
import type { LoadedConfig } from "../../../lib/config/schema.ts";
import { loadExpected, loadFakeBundle } from "../../../lib/eval/bundle.ts";
import { evalCase } from "../../../lib/eval/run-eval-case.ts";
import { createLlmClient } from "../../../lib/llm/client.ts";
import { createTranscriptProvider } from "../../../lib/eval/transcript-provider.ts";
import type { LlmProvider } from "../../../lib/llm/types.ts";

const CASES = path.join(process.cwd(), "cases");
/** The shared scripted reader, optionally misreading some fields (the value only). */
function transcriptReader(reference: string, misread: Record<string, string> = {}): LlmProvider {
  const inner = createTranscriptProvider(CASES, { reference, category: "inheritance_deed" });
  return {
    ...inner,
    async generate(model, max, req) {
      const r = await inner.generate(model, max, req);
      if (!r.ok || req.task !== "extract") return r;
      const answer = JSON.parse(r.value.text) as { fields: Record<string, { value: string | null }> };
      for (const [k, v] of Object.entries(misread)) if (answer.fields[k]?.value) answer.fields[k] = { ...answer.fields[k], value: v };
      return { ...r, value: { ...r.value, text: JSON.stringify(answer) } };
    },
  };
}

async function run(reference: string, misread: Record<string, string> = {}) {
  const config = await loadConfig(path.join(process.cwd(), "config"));
  assert.ok(config.ok, config.ok ? "" : config.error);
  // Route every task to the scripted reader; keep the real playbooks.
  const tasks = Object.fromEntries(
    Object.entries(config.value.pipeline.llm.tasks).map(([t, cfg]) => [t, { ...cfg, provider: "scripted" }]),
  ) as LoadedConfig["pipeline"]["llm"]["tasks"];
  const loaded: LoadedConfig = { ...config.value, pipeline: { ...config.value.pipeline, llm: { ...config.value.pipeline.llm, tasks } } };
  const client = createLlmClient(loaded.pipeline, [transcriptReader(reference, misread)], () => {});
  assert.ok(client.ok);
  const bundle = await loadFakeBundle(CASES, reference);
  const expected = await loadExpected(CASES, reference);
  assert.ok(bundle.ok && expected.ok);
  return evalCase(bundle.value, expected.value, loaded, client.value);
}

for (const reference of ["FAKE-0001", "FAKE-0002", "FAKE-0003", "FAKE-0004", "FAKE-0005"]) {
  test(`${reference}: a perfect reader passes the labels through the real stages`, async () => {
    const r = await run(reference);
    assert.ok(r.ok, r.ok ? "" : r.error);
    assert.deepEqual(r.value.failures, []);
    assert.equal(r.value.passed, true);
  });
}

test("a misread value fails the case on that field", async () => {
  const r = await run("FAKE-0001", { applicant_name: "FAKE Sami Hadad" });
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.passed, false);
  assert.deepEqual(r.value.failures, ["field:applicant_name"]);
});

test("a category the config does not know fails clearly", async () => {
  const config = await loadConfig(path.join(process.cwd(), "config"));
  assert.ok(config.ok);
  const bundle = await loadFakeBundle(CASES, "FAKE-0001");
  const expected = await loadExpected(CASES, "FAKE-0001");
  assert.ok(bundle.ok && expected.ok);
  const client = createLlmClient(config.value.pipeline, [], () => {});
  // No providers registered: evalCase must fail on the category before any call.
  const llm = client.ok ? client.value : { generate: async () => ({ ok: false as const, error: "x" }), supports: () => true, modelLabel: () => "" };
  const r = await evalCase({ ...bundle.value, category: "not_a_category" }, expected.value, config.value, llm);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /not_a_category/);
});
