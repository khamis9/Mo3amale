import { readFile, writeFile } from "node:fs/promises";
import { evaluateResult, type ExpectedCase } from "../lib/agent/evaluate.mts";
import type { CaseResult } from "../lib/agent/run-case.mts";

const cases = [];
const runIds = new Set<string>();
let model: string | null = null;
let extractorVersion: string | null = null;
for (let n = 1; n <= 5; n++) {
  const reference = `FAKE-${String(n).padStart(4, "0")}`;
  const report = JSON.parse(await readFile(`output/evals/${reference}-live.json`, "utf8"));
  if (report.mode !== "live" || report.cases.length !== 1 || report.cases[0].reference !== reference ||
      !report.model || (model !== null && report.model !== model)) throw new Error("INCOMPATIBLE_CASE_REPORT");
  model = report.model;
  const result = report.cases[0].result as CaseResult;
  const version = result.extractorVersion ?? "initial-array-format";
  if (extractorVersion !== null && version !== extractorVersion) throw new Error("MIXED_EXTRACTOR_VERSIONS_RERUN_FULL_SUITE");
  extractorVersion = version;
  if (!result.runId || runIds.has(result.runId)) throw new Error("DUPLICATE_OR_MISSING_RUN_ID");
  runIds.add(result.runId);
  const expected = JSON.parse(await readFile(`cases/${reference}/expected.json`, "utf8")) as ExpectedCase;
  cases.push({ reference, ...evaluateResult(result, expected), result });
}
const passed = cases.filter(c => c.passed).length;
const grossKnown = cases.every(c => c.result.grossCostUsd !== null);
const summary = {
  generatedAt: new Date().toISOString(), model, extractorVersion, suite: "five-English-synthetic-FAKE-cases",
  casesPassed: passed, casesTotal: cases.length, modelPassRate: passed / cases.length,
  tokensIn: cases.reduce((n, c) => n + c.result.tokensIn, 0),
  tokensOut: cases.reduce((n, c) => n + c.result.tokensOut, 0),
  grossListPriceEquivalentUsd: grossKnown ? Math.round(cases.reduce((n, c) => n + c.result.grossCostUsd!, 0) * 1e6) / 1e6 : null,
  netCostBasis: "operator_confirmed_groq_free_plan_not_invoice_reconciled",
  netCostUsd: cases.reduce((n, c) => n + c.result.netCostUsd, 0),
  limitation: "Small synthetic English smoke test. No claim of Arabic/French, production, legal-correctness, or dedicated guard-model accuracy.",
  cases,
};
await writeFile("output/evals/baseline-live.json", JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify({ ...summary, cases: cases.map(c => ({ reference: c.reference, passed: c.passed, failures: c.failures, runId: c.result.runId })) }, null, 2));
if (passed !== cases.length) process.exitCode = 1;
