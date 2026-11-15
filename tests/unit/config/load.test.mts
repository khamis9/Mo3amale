import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadConfig } from "../../../lib/config/load.ts";
import { LLM_TASKS } from "../../../lib/config/schema.ts";

const basePipeline = () => ({
  version: 1,
  categories: ["alpha", "beta"],
  classification: { min_confidence: 0.7 },
  agent: { max_steps: 8 },
  guard: { flag_at: 0.8, chunk_chars: 900 },
  llm: {
    tasks: {
      read: { provider: "fake", model: "m1", max_output_tokens: 100, temperature: 0 },
      classify: { provider: "fake", model: "m1", max_output_tokens: 100, temperature: 0 },
      extract: { provider: "fake", model: "m1", max_output_tokens: 100, temperature: 0 },
      transcribe: { provider: "fake", model: "m1", max_output_tokens: 100, temperature: 0 },
      agent: { provider: "fake", model: "m1", max_output_tokens: 100, temperature: 0 },
      qa: { provider: "fake", model: "m1", max_output_tokens: 100, temperature: 0 },
      guard: { provider: "fake", model: "m1", max_output_tokens: 16, temperature: 0 },
    },
    pricing: { m1: { input_per_mtok_usd: 1, output_per_mtok_usd: 2 } },
  },
});

const baseCategory = (key: string) => ({
  key,
  version: 1,
  status: "stub",
  display_name: { en: `${key} en`, ar: `${key} ar` },
  description: `${key} description`,
  authority: null,
  required_documents: [],
  fee_rules: { currency: null, source: null, items: [] },
  output_form: { form_name: null, fields: [] },
});

async function fixture(
  pipeline: unknown,
  categories: Record<string, unknown>,
  extra: Record<string, unknown> = {},
  library: unknown = { schema_version: 2, sources: [] },
  templates: Record<string, unknown> = {},
): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "mo3amle-config-"));
  await writeFile(path.join(dir, "pipeline.json"), JSON.stringify(pipeline));
  if (library !== null) await writeFile(path.join(dir, "legal-library.json"), JSON.stringify(library));
  for (const [slug, body] of Object.entries({ ...categories, ...extra })) {
    await writeFile(path.join(dir, `mo3amle.${slug}.json`), JSON.stringify(body));
  }
  if (Object.keys(templates).length) {
    await mkdir(path.join(dir, "templates"));
    for (const [file, body] of Object.entries(templates)) {
      await writeFile(path.join(dir, "templates", file), JSON.stringify(body));
    }
  }
  return dir;
}

const both = () => ({ alpha: baseCategory("alpha"), beta: baseCategory("beta") });

async function expectFail(dir: string, pattern: RegExp): Promise<void> {
  const r = await loadConfig(dir);
  assert.equal(r.ok, false, "expected loadConfig to fail");
  if (!r.ok) assert.match(r.error, pattern);
}

test("loads the real config directory: five categories, all stubs", async () => {
  const r = await loadConfig(path.join(process.cwd(), "config"));
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(Object.keys(r.value.categories).sort(), [
    "company_formation",
    "general_judicial_poa",
    "inheritance_deed",
    "partition_contract",
    "special_poa",
  ]);
  assert.ok(Object.values(r.value.categories).every((c) => c.status === "stub"));
});

test("loads a valid fixture", async () => {
  const r = await loadConfig(await fixture(basePipeline(), both()));
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.categories.beta.display_name.ar, "beta ar");
});

test("fails naming the file when a listed category file is missing", async () => {
  await expectFail(await fixture(basePipeline(), { alpha: baseCategory("alpha") }), /mo3amle\.beta\.json/);
});

test("fails when a category file's key differs from its slug", async () => {
  await expectFail(await fixture(basePipeline(), { alpha: baseCategory("alpha"), beta: baseCategory("gamma") }), /key/);
});

test("fails when a slug is 'unknown' or not snake_case", async () => {
  for (const bad of ["unknown", "Bad-Slug"]) {
    const p = { ...basePipeline(), categories: ["alpha", bad] };
    await expectFail(await fixture(p, { alpha: baseCategory("alpha"), [bad]: baseCategory(bad) }), /pipeline\.json/);
  }
});

test("fails when min_confidence is outside 0..1", async () => {
  const p = { ...basePipeline(), classification: { min_confidence: 1.5 } };
  await expectFail(await fixture(p, both()), /min_confidence/);
});

test("fails when a task's model has no pricing entry", async () => {
  const p = basePipeline();
  p.llm.tasks.classify.model = "m2";
  await expectFail(await fixture(p, both()), /pricing/);
});

test("fails on an unexpected key (strict)", async () => {
  await expectFail(await fixture(basePipeline(), { alpha: baseCategory("alpha"), beta: { ...baseCategory("beta"), fees: 1 } }), /mo3amle\.beta\.json/);
});

test("does not load mo3amle.example.json", async () => {
  const dir = await fixture(basePipeline(), both(), { example: { key: "<placeholder>" } });
  const r = await loadConfig(dir);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal("example" in r.value.categories, false);
});

const field = (key: string, sources: string[]) => ({ key, label: `${key} label`, sources, required: true, format: "text" });
const withFields = (key: string, fields: unknown[]) => {
  const c = baseCategory(key);
  return { ...c, output_form: { ...c.output_form, fields } };
};

test("fails when the extract task is missing", async () => {
  const p = basePipeline();
  const { read, classify } = p.llm.tasks;
  await expectFail(await fixture({ ...p, llm: { ...p.llm, tasks: { read, classify } } }, both()), /extract/);
});

test("a field lists every document kind it is read from", async () => {
  const alpha = withFields("alpha", [field("deceased_name", ["death-record", "family-record"])]);
  const r = await loadConfig(await fixture(basePipeline(), { alpha, beta: baseCategory("beta") }));
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.value.categories.alpha.output_form.fields[0].sources, ["death-record", "family-record"]);
});

test("fails when a field has no sources", async () => {
  const alpha = withFields("alpha", [field("deceased_name", [])]);
  await expectFail(await fixture(basePipeline(), { alpha, beta: baseCategory("beta") }), /sources/);
});

test("fails when two fields share a key", async () => {
  const alpha = withFields("alpha", [field("name", ["a"]), field("name", ["b"])]);
  await expectFail(await fixture(basePipeline(), { alpha, beta: baseCategory("beta") }), /unique/);
});

const fakeLibrary = {
  schema_version: 2,
  sources: [{
    id: "FAKE-src", title: "FAKE text, not law", official_url: "https://example.invalid/FAKE", retrieved_on: "2026-11-01",
    sha256: "a".repeat(64), reviewed_by: null, reviewed_on: null, effective_from: null, effective_until: null,
    articles: [{ id: "FAKE-src:1", number: "1", text: "FAKE article text." }],
  }],
};

test("loads the legal library next to the playbooks", async () => {
  const r = await loadConfig(await fixture(basePipeline(), both(), {}, fakeLibrary));
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.library.sources[0].articles[0].id, "FAKE-src:1");
});

test("fails naming the file when legal-library.json is missing", async () => {
  await expectFail(await fixture(basePipeline(), both(), {}, null), /legal-library\.json/);
});

test("a playbook may link a check to a library article", async () => {
  const alpha = { ...baseCategory("alpha"), legal_basis: { "required_document:death-record": "FAKE-src:1" } };
  const r = await loadConfig(await fixture(basePipeline(), { alpha, beta: baseCategory("beta") }, {}, fakeLibrary));
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.categories.alpha.legal_basis["required_document:death-record"], "FAKE-src:1");
  assert.deepEqual(r.value.categories.beta.legal_basis, {});
});

test("fails when a playbook links a check to an article the library does not have", async () => {
  const alpha = { ...baseCategory("alpha"), legal_basis: { "required_document:death-record": "invented:9" } };
  await expectFail(await fixture(basePipeline(), { alpha, beta: baseCategory("beta") }, {}, fakeLibrary), /invented:9/);
});

const template = (id: string, o: Record<string, unknown> = {}) => ({
  id, kind: "client_request", language: "en", subject: "File {{reference}}", body: "Dear {{client_name}},\n{{items}}", ...o,
});
const withDrafts = (key: string, drafts: Record<string, string>) => ({ ...baseCategory(key), drafts });
const loadWith = (alpha: unknown, templates: Record<string, unknown>) =>
  fixture(basePipeline(), { alpha, beta: baseCategory("beta") }, {}, undefined, templates).then(loadConfig);

test("loads templates and a playbook's draft template link", async () => {
  const r = await loadWith(withDrafts("alpha", { client_request: "client_request.en" }), {
    "client_request.en.json": template("client_request.en"),
  });
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.templates["client_request.en"].language, "en");
  assert.equal(r.value.categories.alpha.drafts.client_request, "client_request.en");
  assert.deepEqual(r.value.categories.beta.drafts, {});
});

test("fails when a playbook names a template that does not exist", async () => {
  const r = await loadWith(withDrafts("alpha", { client_request: "missing.en" }), {});
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /missing\.en/);
});

test("fails when a template's file name differs from its id", async () => {
  const r = await loadWith(baseCategory("alpha"), { "other.json": template("client_request.en") });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /other\.json/);
});

test("fails when a template uses an unknown placeholder", async () => {
  const r = await loadWith(baseCategory("alpha"), { "t.en.json": template("t.en", { body: "Pay {{fee_amount}}" }) });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /fee_amount/);
});

test("fails when a template of another kind fills the client_request slot", async () => {
  const r = await loadWith(withDrafts("alpha", { client_request: "t.en" }), { "t.en.json": template("t.en", { kind: "case_summary" }) });
  assert.equal(r.ok, false);
});

const anchored = (anchors: string[], extra: unknown[] = []) =>
  withFields("alpha", [
    { key: "deceased_name", label: "Name", sources: ["death-record", "family-record"], required: true, format: "text", variant_anchors: anchors },
    { key: "registry_id", label: "Registry id", sources: ["death-record", "family-record"], required: true, format: "text" },
    ...extra,
  ]);

test("a field may name the fields that anchor a spelling variant", async () => {
  const r = await loadConfig(await fixture(basePipeline(), { alpha: anchored(["registry_id"]), beta: baseCategory("beta") }));
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.value.categories.alpha.output_form.fields[0].variant_anchors, ["registry_id"]);
  assert.equal(r.value.categories.alpha.output_form.fields[1].variant_anchors, undefined);
});

test("fails when an anchor is not a field of the playbook, or is the field itself", async () => {
  for (const anchors of [["mother_name"], ["deceased_name"]]) {
    const r = await loadConfig(await fixture(basePipeline(), { alpha: anchored(anchors), beta: baseCategory("beta") }));
    assert.equal(r.ok, false, anchors.join());
    if (!r.ok) assert.match(r.error, /variant_anchors/);
  }
});

test("fails when an anchor field is optional: an anchor must always be checked", async () => {
  const optional = { key: "locality", label: "Locality", sources: ["death-record"], required: false, format: "text" };
  const r = await loadConfig(await fixture(basePipeline(), { alpha: anchored(["locality"], [optional]), beta: baseCategory("beta") }));
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /locality/);
});

test("fails when variant_anchors is empty", async () => {
  const r = await loadConfig(await fixture(basePipeline(), { alpha: anchored([]), beta: baseCategory("beta") }));
  assert.equal(r.ok, false);
});

test("every LLM task in the real config uses one of our providers (team decision: no Anthropic)", async () => {
  const r = await loadConfig(path.join(process.cwd(), "config"));
  assert.ok(r.ok, r.ok ? "" : r.error);
  for (const task of LLM_TASKS) assert.ok(["groq", "gemini", "self_hosted"].includes(r.value.pipeline.llm.tasks[task].provider), task);
});
