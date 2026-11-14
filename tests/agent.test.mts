import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadBundle } from "../lib/agent/fixtures.mts";
import { runCase, checkFields, type Category, type Deployment, type RunLedger, type CaseResult, type CallRecord } from "../lib/agent/run-case.mts";
import type { Message, ExtractedField } from "../lib/tools/inference.mts";

const category = JSON.parse(await readFile("config/mo3amle.inheritance-fake.json", "utf8")) as Category;
const profiles = JSON.parse(await readFile("config/inference.deployments.json", "utf8"));
const deployment = profiles.deployments[profiles.selected] as Deployment;
function ledger() {
  const events: string[] = [];
  const calls: CallRecord[] = [];
  const runs: CaseResult[] = [];
  const store: RunLedger = {
    async begin() { events.push("begin"); return "FAKE-run"; },
    async startCall() { events.push("start_call"); return "FAKE-call"; },
    async finishCall(_id, record) { events.push("finish_call"); calls.push(record); },
    async finishRun(result) { events.push("finish_run"); runs.push(result); },
  };
  return { store, events, calls, runs };
}
const observation = (key: string, value: string | null, documentId = "FAKE-0001-death-record"): ExtractedField => ({
  key, value, documentId: value === null ? null : documentId, page: value === null ? null : 1, quote: value,
});

test("free-only policy blocks calls and logging without explicit account confirmation", async () => {
  const log = ledger();
  let calls = 0;
  await assert.rejects(runCase(await loadBundle("FAKE-0001"), category, {
    deployment, confirmedFreeAccount: false, ledger: log.store,
    chat: { async complete() { calls++; throw new Error("unexpected"); } },
  }), /FREE_ACCOUNT/);
  assert.equal(calls, 0);
  assert.equal(log.events.length, 0);
});

test("no inference runs if database logging cannot start", async () => {
  const log = ledger();
  let calls = 0;
  log.store.begin = async () => { throw new Error("DB unavailable"); };
  await assert.rejects(runCase(await loadBundle("FAKE-0001"), category, {
    deployment, confirmedFreeAccount: true, ledger: log.store,
    chat: { async complete() { calls++; throw new Error("unexpected"); } },
  }), /DB unavailable/);
  assert.equal(calls, 0);
});

test("tampered document bytes fail before inference or logging", async () => {
  const bundle = await loadBundle("FAKE-0001");
  bundle.documents[0].pages[0].sha256 = "0".repeat(64);
  const log = ledger();
  await assert.rejects(runCase(bundle, category, {
    deployment, confirmedFreeAccount: true, ledger: log.store,
    chat: { async complete() { throw new Error("unexpected"); } },
  }), /SIGNATURE_OR_HASH/);
  assert.equal(log.events.length, 0);
});

test("malformed model JSON still records gross usage before ending the failed run", async () => {
  const log = ledger();
  const result = await runCase(await loadBundle("FAKE-0001"), category, {
    deployment, confirmedFreeAccount: true, ledger: log.store,
    chat: { async complete() { return { model: deployment.model, text: "invalid JSON", finishReason: "stop", usage: { inputTokens: 1000, outputTokens: 100 } }; } },
  });
  assert.equal(result.status, "failed");
  assert.equal(log.calls[0].inputTokens, 1000);
  assert.equal(result.grossCostUsd, 0.0012);
  assert.deepEqual(log.events, ["begin", "start_call", "finish_call", "finish_run"]);
  assert.equal(result.verified, false);
});

test("unknown usage stays null and stops further calls", async () => {
  const log = ledger();
  let calls = 0;
  const result = await runCase(await loadBundle("FAKE-0001"), category, {
    deployment, confirmedFreeAccount: true, ledger: log.store,
    chat: { async complete() { calls++; return { model: deployment.model, text: "{}", finishReason: "stop", usage: null }; } },
  });
  assert.equal(result.grossCostUsd, null);
  assert.equal(result.usageStatus, "unknown");
  assert.equal(calls, 1);
  assert.equal(result.status, "failed");
});

test("network failure stops without retry and records unknown cost", async () => {
  const log = ledger();
  let calls = 0;
  const result = await runCase(await loadBundle("FAKE-0001"), category, {
    deployment, confirmedFreeAccount: true, ledger: log.store,
    chat: { async complete() { calls++; throw new Error("timeout"); } },
  });
  assert.equal(calls, 1);
  assert.equal(log.calls[0].status, "unknown");
  assert.equal(result.grossCostUsd, null);
});

test("document conflicts survive extraction; invalid dates never become verified values", async () => {
  const bundle = await loadBundle("FAKE-0003");
  const checked = checkFields(bundle, category, [
    observation("registry_id", "FAKE-REG-003"), observation("registry_id", "FAKE-REG-CONFLICT", "FAKE-0003-family-record"),
    observation("death_date", "2026-02-30"),
  ]);
  assert.equal(checked.fields.registry_id, null);
  assert.equal(checked.fields.death_date, null);
  assert.ok(checked.flags.includes("conflict:registry_id"));
  assert.ok(checked.flags.includes("invalid_date:death_date"));
});

test("successful extraction remains human review and never reads expected labels", async () => {
  const log = ledger();
  const bundle = await loadBundle("FAKE-0001");
  let index = 0;
  const result = await runCase(bundle, category, {
    deployment, confirmedFreeAccount: true, ledger: log.store,
    chat: { async complete(input: { messages: Message[] }) {
      assert.equal(JSON.stringify(input).includes("required_flags"), false);
      assert.equal(JSON.stringify(input).includes("expected.json"), false);
      const fields = index++ === 0 ? [observation("deceased_name", "FAKE Marie Haddad"), observation("registry_id", "FAKE-REG-001"), observation("death_date", "2026-01-12")] :
        [observation("deceased_name", "FAKE Marie Haddad", "FAKE-0001-family-record"), observation("registry_id", "FAKE-REG-001", "FAKE-0001-family-record"), observation("applicant_name", "FAKE Sami Haddad", "FAKE-0001-family-record")];
      return { model: deployment.model, text: JSON.stringify({ fields: Object.fromEntries(fields.map(f => [f.key, { value: f.value, page: f.page, quote: f.quote }])) }), usage: { inputTokens: 100, outputTokens: 100 }, finishReason: "stop" };
    } },
  });
  assert.equal(result.status, "review_required");
  assert.equal(result.verified, false);
  assert.equal(result.calls, 2);
  assert.deepEqual(result.flags, []);
});
