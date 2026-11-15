// Turns the newest live eval output (output/evals/) into one committed EvalRun file
// (eval/results/<label>.json) that /eval reads. Pure mapping: it invents no numbers.
// Usage: npm run eval:export -- --label "sat-17h"
import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { EvalCaseResult, EvalRun } from "../lib/queries/eval-types.ts";

type Report = {
  mode?: string; model?: string | null; generatedAt?: string;
  cases?: { reference: string; passed: boolean; failures: string[]; result?: { grossCostUsd: number | null } }[];
};

const args = process.argv.slice(2);
const label = args[args.indexOf("--label") + 1];
if (args.indexOf("--label") < 0 || !label || label.startsWith("--")) throw new Error('Usage: eval-export.mts --label "<label>"');
const slug = label.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
if (!slug) throw new Error("Label has no usable characters");

// latest-live.json = last eval:cases run; baseline-live.json = eval:summary. Take the newer one.
const candidates: Report[] = [];
for (const file of ["latest-live.json", "baseline-live.json"]) {
  try { candidates.push(JSON.parse(await readFile(`output/evals/${file}`, "utf8")) as Report); } catch { /* absent */ }
}
const report = candidates
  .filter(r => r.mode !== "offline_fixture_validation" && r.model && r.generatedAt && r.cases?.length)
  .sort((a, b) => Date.parse(b.generatedAt!) - Date.parse(a.generatedAt!))[0];
if (!report) throw new Error("No live eval output found in output/evals/. Run npm run eval:cases -- --live first.");

const category = (JSON.parse(await readFile("config/mo3amle.inheritance-fake.json", "utf8")) as { key: string }).key;
const cases: EvalCaseResult[] = report.cases!.map(c => ({
  caseId: c.reference,
  category,
  passed: c.passed,
  human: c.passed ? "none" : "agent_could_not",
  costUsd: c.result?.grossCostUsd ?? null, // list-price equivalent; null when usage unknown
  durationSec: null, // not recorded in the eval output
  failures: c.failures,
  isFake: c.reference.startsWith("FAKE-"),
}));
const run: EvalRun = { label, ranAt: report.generatedAt!, model: report.model!, cases };
await mkdir("eval/results", { recursive: true });
await writeFile(`eval/results/${slug}.json`, JSON.stringify(run, null, 2) + "\n");
console.log(JSON.stringify({ wrote: `eval/results/${slug}.json`, cases: cases.length, passed: cases.filter(c => c.passed).length }));
