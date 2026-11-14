import { readFile, mkdir, writeFile } from "node:fs/promises";
import { loadBundle } from "../lib/agent/fixtures.mts";
import { runCase, type Category, type Deployment, type RunLedger } from "../lib/agent/run-case.mts";
import { createRunLedger } from "../lib/supabase/run-ledger.mts";
import { createChatClient, InferenceError } from "../lib/tools/inference.mts";
import { evaluateResult, type ExpectedCase } from "../lib/agent/evaluate.mts";

const reference = process.argv[2] ?? "FAKE-0003";
const started = Date.now();
const transcript: string[] = [];
const print = (message = "") => { console.log(message); transcript.push(message); };
const step = (message: string) => print(`[${((Date.now() - started) / 1000).toFixed(1).padStart(5)}s] ${message}`);

try {
  if (!/^FAKE-\d{4}$/.test(reference)) throw new InferenceError("FAKE_REFERENCE_REQUIRED");
  if (process.env.GROQ_FREE_TIER_CONFIRMED !== "true" || process.env.INFERENCE_ALLOW_NETWORK !== "true" || !process.env.GROQ_API_KEY) {
    throw new InferenceError("FREE_TIER_CONFIGURATION_REQUIRED");
  }
  print("====================================================================");
  print("  MO3AMALE | LIVE INHERITANCE CASE DEMO | FAKE DATA ONLY");
  print("====================================================================");
  print(`  Case: ${reference}   |   Real API calls, synthetic documents`);
  print("  No payments, messages, approvals or archive actions will execute.");
  print();
  step("Loading document images and category rules...");
  const bundle = await loadBundle(reference);
  const category = JSON.parse(await readFile("config/mo3amle.inheritance-fake.json", "utf8")) as Category;
  const profiles = JSON.parse(await readFile("config/inference.deployments.json", "utf8"));
  const deployment = profiles.deployments[profiles.selected] as Deployment;
  for (const doc of bundle.documents) print(`          Document: ${doc.kind} (${doc.pages.length} page)`);
  print(`          Model: ${deployment.model} | Provider: ${deployment.provider}`);
  print();
  const store = createRunLedger();
  let index = 0;
  const ledger: RunLedger = {
    async begin(ref, model, config) {
      step("Creating run record in Supabase before inference...");
      const id = await store.begin(ref, model, config);
      step("Run logging ready.");
      return id;
    },
    async startCall(id, hash, model) {
      const callId = await store.startCall(id, hash, model);
      step(`Sending document ${++index}/${bundle.documents.length} to the vision model: ${bundle.documents[index - 1].kind}`);
      return callId;
    },
    async finishCall(id, record) {
      await store.finishCall(id, record);
      if (record.status === "succeeded") step(`Model response saved: ${record.inputTokens} input / ${record.outputTokens} output tokens.`);
      else step(`Call stopped: ${record.errorCode ?? "usage unknown"}. No automatic retry.`);
    },
    async finishRun(result, minutes) {
      step("Checking missing fields, document references and cross-document conflicts...");
      await store.finishRun(result, minutes);
      step("Result and usage persisted in Supabase.");
    },
  };
  const chat = createChatClient({ endpoint: deployment.endpoint, model: deployment.model, token: process.env.GROQ_API_KEY });
  const result = await runCase(bundle, category, { deployment, confirmedFreeAccount: true, ledger, chat });
  print();
  print("  EXTRACTED FIELDS");
  for (const field of category.fields) print(`    ${field.key.padEnd(18)} ${result.fields[field.key] ?? "[unresolved / missing]"}`);
  print();
  for (const flag of result.flags) {
    print(`  WARNING: ${flag}`);
    if (flag.startsWith("conflict:")) {
      const key = flag.slice("conflict:".length);
      for (const observation of result.observations.filter(o => o.key === key && o.value !== null)) {
        print(`    ${observation.documentId}: ${observation.value}`);
      }
    }
  }
  print();
  print(`  FINAL STATUS: ${result.status.toUpperCase()}`);
  print("  Human review required. Facts verified: NO. Actions executed: NONE.");
  print(`  Usage: ${result.tokensIn} input + ${result.tokensOut} output tokens / ${result.calls} calls`);
  print(`  List-price equivalent: ${result.grossCostUsd === null ? "unknown" : "$" + result.grossCostUsd.toFixed(6)}`);
  print("  Recorded free-plan charge: $0 (account-confirmed; not invoice reconciled)");
  const expected = JSON.parse(await readFile(`cases/${reference}/expected.json`, "utf8")) as ExpectedCase;
  const grade = evaluateResult(result, expected);
  print(`  FAKE case evaluation: ${grade.passed ? "PASS" : "FAIL"}`);
  print(`  Run ID: ${result.runId}`);
  print("====================================================================");
  await mkdir("output/demo", { recursive: true });
  await writeFile(`output/demo/${reference}-${result.runId}.json`, JSON.stringify({ reference, ...grade, result }, null, 2) + "\n");
  await writeFile(`output/demo/${reference}-latest.txt`, transcript.join("\n") + "\n");
  if (!grade.passed) process.exitCode = 1;
} catch (error) {
  step(`STOPPED: ${error instanceof InferenceError ? error.code : "DEMO_FAILED"}`);
  print("No automatic retry. Check the saved database run before continuing.");
  process.exitCode = 1;
}
