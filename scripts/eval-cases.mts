import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { loadBundle } from "../lib/agent/fixtures.mts";
import { validateBundle, runCase, type Category, type Deployment } from "../lib/agent/run-case.mts";
import { evaluateResult, type ExpectedCase } from "../lib/agent/evaluate.mts";
import { createChatClient } from "../lib/tools/inference.mts";

const readJson = async (file: string) => JSON.parse(await readFile(resolve(file), "utf8"));
const args = process.argv.slice(2);
const live = args.includes("--live");
const paced = args.includes("--paced");
const reference = args.find(a => /^FAKE-\d{4}$/.test(a));
if (args.some(a => a !== "--live" && a !== "--offline" && a !== "--paced" && a !== reference)) throw new Error("Unknown argument");
if (live && args.includes("--offline")) throw new Error("Choose either --offline or --live");
const references = reference ? [reference] : [1, 2, 3, 4, 5].map(n => `FAKE-${String(n).padStart(4, "0")}`);
const category = await readJson("config/mo3amle.inheritance-fake.json") as Category;
const profiles = await readJson("config/inference.deployments.json");
const deployment = profiles.deployments[profiles.selected] as Deployment;
const report: {
  mode: string; model: string | null; modelPassRate: number | null; generatedAt: string;
  plannedCases: number; skippedCases: number;
  netCostBasis: string; cases: Record<string, unknown>[];
} = { mode: live ? "live" : "offline_fixture_validation", model: live ? deployment.model : null, generatedAt: new Date().toISOString(),
  modelPassRate: null, plannedCases: references.length, skippedCases: 0,
  netCostBasis: live ? "operator_confirmed_groq_free_plan_not_invoice_reconciled" : "no_inference", cases: [] };

if (live) {
  if (process.env.INFERENCE_ALLOW_NETWORK !== "true" || process.env.GROQ_FREE_TIER_CONFIRMED !== "true") {
    throw new Error("Live calls disabled. Confirm your Groq account is on the FREE plan, then set INFERENCE_ALLOW_NETWORK=true and GROQ_FREE_TIER_CONFIRMED=true locally. No paid fallback exists.");
  }
  if (!process.env.GROQ_API_KEY) throw new Error("Set GROQ_API_KEY in .env.local; never paste it in chat.");
}

const ledger = live ? (await import("../lib/supabase/run-ledger.mts")).createRunLedger() : null;
const chat = live ? createChatClient({ endpoint: deployment.endpoint, model: deployment.model, token: process.env.GROQ_API_KEY! }) : null;
let passed = 0;
for (const ref of references) {
  const bundle = await loadBundle(ref);
  validateBundle(bundle, category);
  // Labels are read by the evaluator only; runCase receives bundle + category.
  const expected = await readJson(`cases/${ref}/expected.json`) as ExpectedCase;
  if (Object.keys(expected.fields).sort().join() !== category.fields.map(f => f.key).sort().join() ||
      expected.verified !== false || expected.actions_executed !== 0 || !Array.isArray(expected.required_flags)) {
    throw new Error(`INVALID_EXPECTED_LABELS:${ref}`);
  }
  if (!live) {
    report.cases.push({ reference: ref, fixtureValid: true, documentCount: bundle.documents.length });
    continue;
  }
  if (paced) {
    console.log(JSON.stringify({ event: "free_tier_pacing", reference: ref, waitSeconds: 60 }));
    await delay(60_000);
  }
  let result: Awaited<ReturnType<typeof runCase>>;
  try {
    result = await runCase(bundle, category, { deployment, confirmedFreeAccount: true, ledger: ledger!, chat: chat! });
  } catch (error) {
    // Record the failure with its reason and keep going: all cases always run.
    const reason = error instanceof Error ? error.message : "RUN_FAILED";
    report.cases.push({ reference: ref, passed: false, failures: [`run_error:${reason}`] });
    console.log(JSON.stringify({ event: "case_error", reference: ref, reason }));
    continue;
  }
  const grade = evaluateResult(result, expected);
  if (grade.passed) passed++;
  report.cases.push({ reference: ref, ...grade, result });
  console.log(JSON.stringify({ event: "case_completed", reference: ref, passed: grade.passed, status: result.status }));
}
report.skippedCases = references.length - report.cases.length;
if (live && report.skippedCases === 0) report.modelPassRate = passed / references.length;
await mkdir("output/evals", { recursive: true });
const output = live ? "output/evals/latest-live.json" : "output/evals/latest-offline.json";
await writeFile(output, JSON.stringify(report, null, 2) + "\n");
if (live) {
  await mkdir("output/evals/runs", { recursive: true });
  for (const item of report.cases) {
    const runId = (item.result as { runId?: string } | undefined)?.runId;
    if (!runId) continue;
    const caseReport = { ...report, cases: [item], plannedCases: 1, skippedCases: 0, modelPassRate: item.passed ? 1 : 0 };
    await writeFile(`output/evals/runs/${runId}.json`, JSON.stringify(caseReport, null, 2) + "\n");
    await writeFile(`output/evals/${item.reference}-live.json`, JSON.stringify(caseReport, null, 2) + "\n");
  }
}
console.log(JSON.stringify({ mode: report.mode, casesChecked: report.cases.length, modelPassRate: report.modelPassRate, output }, null, 2));
if (live && (passed !== references.length)) process.exitCode = 1;
