import { test } from "node:test";
import assert from "node:assert/strict";
import { createLlmClient } from "../../../lib/llm/client.ts";
import { createFakeProvider } from "../../../lib/llm/fake.ts";
import type { LlmProvider, LlmUsage } from "../../../lib/llm/types.ts";
import { fakePipeline } from "./helpers.mts";

function setup(respond: Parameters<typeof createFakeProvider>[0] = () => "hi") {
  const usages: LlmUsage[] = [];
  const created = createLlmClient(fakePipeline(), [createFakeProvider(respond)], (u) => usages.push(u));
  assert.ok(created.ok, created.ok ? "" : created.error);
  return { client: created.value, usages };
}

test("routes the task to its configured provider and model", async () => {
  const models: string[] = [];
  const { client } = setup((model) => {
    models.push(model);
    return "x";
  });
  await client.generate({ task: "read", system: "s", prompt: "p" });
  await client.generate({ task: "classify", system: "s", prompt: "p" });
  assert.deepEqual(models, ["m-read", "m-classify"]);
});

test("hands the provider the task's model, output limit, temperature and thinking switch from config", async () => {
  const calls: unknown[] = [];
  const provider: LlmProvider = {
    name: "fake",
    supportedMimeTypes: [],
    async generate(call) {
      calls.push(call);
      return { ok: true, value: { text: "x", tokensIn: 1, tokensOut: 1 } };
    },
  };
  const pipeline = fakePipeline();
  pipeline.llm.tasks.classify.temperature = 0.3;
  pipeline.llm.tasks.classify.thinking = false;
  const created = createLlmClient(pipeline, [provider], () => {});
  assert.ok(created.ok);
  await created.value.generate({ task: "classify", system: "s", prompt: "p" });
  assert.deepEqual(calls, [{ model: "m-classify", maxOutputTokens: 100, temperature: 0.3, thinking: false }]);
});

test("computes cost from pricing", async () => {
  const { client } = setup();
  const r = await client.generate({ task: "read", system: "s", prompt: "p" });
  assert.ok(r.ok);
  assert.equal(r.value.usage.tokensIn, 10);
  assert.equal(r.value.usage.tokensOut, 5);
  assert.ok(Math.abs((r.value.usage.costUsd ?? NaN) - 0.00007) < 1e-12);
});

test("a model with no published price (null) gives an unknown cost, never zero", async () => {
  const provider: LlmProvider = {
    name: "fake",
    supportedMimeTypes: [],
    async generate() {
      return { ok: true, value: { text: "0.01", tokensIn: 14, tokensOut: 0 } };
    },
  };
  const pipeline = fakePipeline();
  pipeline.llm.pricing["m-guard"] = { input_per_mtok_usd: null, output_per_mtok_usd: null };
  const created = createLlmClient(pipeline, [provider], () => {});
  assert.ok(created.ok);
  const r = await created.value.generate({ task: "guard", system: "", prompt: "text", format: "text" });
  assert.ok(r.ok);
  assert.equal(r.value.usage.tokensIn, 14);
  assert.equal(r.value.usage.costUsd, null);
});

test("reports usage through onUsage on success", async () => {
  const { client, usages } = setup();
  await client.generate({ task: "read", system: "s", prompt: "p" });
  assert.equal(usages.length, 1);
  assert.equal(usages[0].provider, "fake");
  assert.equal(usages[0].model, "m-read");
});

test("fails at creation when a task's provider is not registered", () => {
  const r = createLlmClient(fakePipeline(), [], () => {});
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /provider/);
});

test("turns a throwing provider into a failed Result", async () => {
  const { client, usages } = setup(() => new Error("boom"));
  const r = await client.generate({ task: "read", system: "s", prompt: "p" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /boom/);
  assert.equal(usages.length, 0);
});

test("a provider that stops early still reports its billed usage, then fails with the stop as code", async () => {
  const usages: LlmUsage[] = [];
  const cut: LlmProvider = {
    name: "fake",
    supportedMimeTypes: [],
    async generate() {
      return { ok: true, value: { text: '{"a":', tokensIn: 100, tokensOut: 8000, stop: "truncated" } };
    },
  };
  const created = createLlmClient(fakePipeline(), [cut], (u) => usages.push(u));
  assert.ok(created.ok);
  const r = await created.value.generate({ task: "read", system: "s", prompt: "p" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "truncated");
  assert.equal(usages.length, 1);
  assert.equal(usages[0].tokensOut, 8000);
});

test("modelLabel lists distinct provider:model pairs", () => {
  assert.equal(setup().client.modelLabel(), "fake:m-agent,fake:m-classify,fake:m-extract,fake:m-guard,fake:m-qa,fake:m-read,fake:m-transcribe");
});

test("supports() reflects the task's provider mime types", () => {
  const { client } = setup();
  assert.equal(client.supports("read", "image/png"), true);
  assert.equal(client.supports("read", "application/msword"), false);
});

test("a failure the provider marks usage_unknown is reported through onUnknownUsage", async () => {
  let unknown = 0;
  const provider = createFakeProvider(() => Object.assign(new Error("timeout"), { code: "usage_unknown" }));
  const created = createLlmClient(fakePipeline(), [provider], () => {}, () => unknown++);
  assert.ok(created.ok);
  const r = await created.value.generate({ task: "read", system: "s", prompt: "p" });
  assert.equal(r.ok, false);
  assert.equal(unknown, 1);
});

test("an ordinary unbilled failure is not counted as unknown usage", async () => {
  let unknown = 0;
  const created = createLlmClient(fakePipeline(), [createFakeProvider(() => new Error("bad request"))], () => {}, () => unknown++);
  assert.ok(created.ok);
  await created.value.generate({ task: "read", system: "s", prompt: "p" });
  assert.equal(unknown, 0);
});
