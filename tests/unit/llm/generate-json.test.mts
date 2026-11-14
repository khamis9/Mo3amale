import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { createLlmClient } from "../../../lib/llm/client.ts";
import { createFakeProvider } from "../../../lib/llm/fake.ts";
import { generateJson } from "../../../lib/llm/generate-json.ts";
import { fakePipeline } from "./helpers.mts";

const schema = z.object({ a: z.number() });
const req = { task: "classify", system: "s", prompt: "p" } as const;

function clientReturning(text: string) {
  let calls = 0;
  const created = createLlmClient(fakePipeline(), [createFakeProvider(() => text)], () => calls++);
  assert.ok(created.ok);
  return { client: created.value, usageCalls: () => calls };
}

test("parses plain JSON", async () => {
  const r = await generateJson(clientReturning('{"a":1}').client, req, schema);
  assert.deepEqual(r, { ok: true, value: { a: 1 } });
});

test("parses JSON wrapped in a code fence and prose", async () => {
  const r = await generateJson(clientReturning('Here:\n```json\n{"a":1}\n```\nDone.').client, req, schema);
  assert.deepEqual(r, { ok: true, value: { a: 1 } });
});

test("fails on text with no JSON object", async () => {
  const r = await generateJson(clientReturning("I am not sure.").client, req, schema);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /JSON/);
});

test("fails when JSON does not match the schema", async () => {
  const r = await generateJson(clientReturning('{"a":"one"}').client, req, schema);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /\ba\b/);
});

test("counts usage even when parsing fails", async () => {
  const c = clientReturning("not json");
  await generateJson(c.client, req, schema);
  assert.equal(c.usageCalls(), 1);
});
