import { test } from "node:test";
import assert from "node:assert/strict";
import { testConfig } from "../../../lib/eval/test-config.ts";
import { LLM_TASKS } from "../../../lib/config/schema.ts";
import { fakeConfig } from "../agent/helpers.mts";

test("scripted routes every task to the scripted provider", () => {
  const c = testConfig(fakeConfig(), { scripted: true, confirmPlaybook: null });
  for (const task of LLM_TASKS) assert.equal(c.pipeline.llm.tasks[task].provider, "scripted", task);
});

test("confirmPlaybook activates only that category", () => {
  const c = testConfig(fakeConfig(), { scripted: false, confirmPlaybook: "alpha" });
  assert.equal(c.categories.alpha.status, "active");
  assert.equal(c.categories.beta.status, "stub");
  assert.equal(c.pipeline.llm.tasks.read.provider, "fake");
});

test("the input config is not changed", () => {
  const input = fakeConfig();
  const before = structuredClone(input);
  testConfig(input, { scripted: true, confirmPlaybook: "alpha" });
  assert.deepEqual(input, before);
});
