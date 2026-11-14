// Drives the real extract + check stages on the real FAKE bundles and playbook,
// with a scripted "perfect reader" built from the hand-written transcripts.
// It proves config, stages and labels agree; it says nothing about model quality.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { loadConfig } from "../../../lib/config/load.ts";
import type { LoadedConfig } from "../../../lib/config/schema.ts";
import { loadExpected, loadFakeBundle } from "../../../lib/eval/bundle.ts";
import { evalCase } from "../../../lib/eval/run-eval-case.ts";
import { createLlmClient } from "../../../lib/llm/client.ts";
import { createFakeProvider } from "../../../lib/llm/fake.ts";
import type { LlmRequest } from "../../../lib/llm/types.ts";

const CASES = path.join(process.cwd(), "cases");
const LABEL_TO_KEY: Record<string, string> = {
  "Deceased name": "deceased_name",
  "Registry identifier": "registry_id",
  "Date of death": "death_date",
  "Applicant name": "applicant_name",
};

/** Answers an extract request from cases/<ref>/<kind>.transcript.txt. */
function transcriptReader(reference: string, misread: Record<string, string> = {}) {
  return (_model: string, req: LlmRequest) => {
    const file = (req.attachments?.[0].name ?? "").replace(/\.png$/, ".transcript.txt");
    const lines = readFileSync(path.join(CASES, reference, file), "utf8").split(/\r?\n/);
    const seen: Record<string, string> = {};
    for (const line of lines) {
      const m = /^([A-Za-z ]+): (.+)$/.exec(line.trim());
      if (m && LABEL_TO_KEY[m[1]] && !m[2].startsWith("[")) seen[LABEL_TO_KEY[m[1]]] = misread[LABEL_TO_KEY[m[1]]] ?? m[2];
    }
    const keys = (JSON.parse(req.prompt.slice(req.prompt.indexOf("{"))) as { fields: { key: string }[] }).fields.map((f) => f.key);
    return JSON.stringify({
      fields: Object.fromEntries(
        keys.map((k) => [k, seen[k] ? { value: seen[k], page: 1, quote: seen[k] } : { value: null, page: null, quote: null }]),
      ),
    });
  };
}

async function run(reference: string, misread: Record<string, string> = {}) {
  const config = await loadConfig(path.join(process.cwd(), "config"));
  assert.ok(config.ok, config.ok ? "" : config.error);
  // Route every task to the scripted reader; keep the real playbooks.
  const tasks = Object.fromEntries(
    Object.entries(config.value.pipeline.llm.tasks).map(([t, cfg]) => [t, { ...cfg, provider: "fake" }]),
  ) as LoadedConfig["pipeline"]["llm"]["tasks"];
  const loaded: LoadedConfig = { ...config.value, pipeline: { ...config.value.pipeline, llm: { ...config.value.pipeline.llm, tasks } } };
  const client = createLlmClient(loaded.pipeline, [createFakeProvider(transcriptReader(reference, misread), ["image/png"])], () => {});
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
