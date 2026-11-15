/**
 * Scores the pipeline's extract + check stages on the FAKE bundles in cases/.
 *
 *   npm run eval:cases                       offline: validate bundles and labels, no model calls
 *   npm run eval:cases -- --live [--paced]   call the extract model configured in config/pipeline.json
 *   npm run eval:cases -- FAKE-0003 --live   one case
 *
 * Writes output/evals/latest-<mode>.json. Never prints env values. A failed model
 * call stops the run: an outage or rate limit must not trigger more requests.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { loadConfig } from "../lib/config/load.ts";
import { loadExpected, loadFakeBundle } from "../lib/eval/bundle.ts";
import { evalCase } from "../lib/eval/run-eval-case.ts";
import { createLlmClient } from "../lib/llm/client.ts";
import { liveProviders } from "../lib/llm/providers.ts";
import type { LlmUsage } from "../lib/llm/types.ts";

/** The free extraction tier is rate limited per minute; --paced waits this long between cases. */
const PACE_MS = 60_000;

const args = process.argv.slice(2);
const live = args.includes("--live");
const paced = args.includes("--paced");
const only = args.find((a) => /^FAKE-\d{4}$/.test(a));
const arabic = args.includes("--arabic");
const unknownArg = args.find((a) => !["--live", "--offline", "--paced", "--arabic", only].includes(a));
if (unknownArg) fail(`unknown argument: ${unknownArg}`);
if (live && args.includes("--offline")) fail("Choose either --offline or --live");
if (only && arabic) fail("Choose either a case reference or --arabic");

const casesDir = path.join(process.cwd(), "cases");
const references = only ? [only] : (arabic ? [6, 7, 8, 9, 10] : [1, 2, 3, 4, 5])
  .map((n) => `FAKE-${String(n).padStart(4, "0")}`);

const config = await loadConfig(path.join(process.cwd(), "config"));
if (!config.ok) fail(config.error);

// Offline validation runs in both modes: never spend tokens on a broken fixture.
const prepared = [];
for (const reference of references) {
  const bundle = await loadFakeBundle(casesDir, reference);
  if (!bundle.ok) fail(bundle.error);
  const expected = await loadExpected(casesDir, reference);
  if (!expected.ok) fail(expected.error);
  const playbook = config.value.categories[bundle.value.category];
  if (!playbook) fail(`${reference}: category "${bundle.value.category}" is not in config`);
  const want = playbook.output_form.fields.map((f) => f.key).sort().join(",");
  if (Object.keys(expected.value.fields).sort().join(",") !== want) {
    fail(`${reference}: expected.json fields do not match the ${bundle.value.category} playbook fields`);
  }
  prepared.push({ reference, bundle: bundle.value, expected: expected.value });
}

const report: Record<string, unknown> & { cases: Record<string, unknown>[] } = {
  mode: live ? "live" : "offline_fixture_validation",
  generatedAt: new Date().toISOString(),
  extractModel: live ? `${config.value.pipeline.llm.tasks.extract.provider}:${config.value.pipeline.llm.tasks.extract.model}` : null,
  plannedCases: references.length,
  passRate: null,
  cases: [],
};

if (!live) {
  for (const p of prepared) report.cases.push({ reference: p.reference, fixtureValid: true, documents: p.bundle.documents.length });
} else {
  let usage: LlmUsage[] = [];
  const client = createLlmClient(config.value.pipeline, liveProviders(), (u) => usage.push(u));
  if (!client.ok) fail(client.error);
  let passed = 0;
  for (const [i, p] of prepared.entries()) {
    if (paced && i > 0) {
      console.log(JSON.stringify({ event: "pacing", waitSeconds: PACE_MS / 1000 }));
      await delay(PACE_MS);
    }
    usage = [];
    const started = Date.now();
    const r = await evalCase(p.bundle, p.expected, config.value, client.value);
    const spent = {
      calls: usage.length,
      tokensIn: usage.reduce((n, u) => n + u.tokensIn, 0),
      tokensOut: usage.reduce((n, u) => n + u.tokensOut, 0),
      // Unknown if any call had no known price: never counted as zero (rule 4).
      costUsd: usage.some((u) => u.costUsd === null) ? null : usage.reduce((n, u) => n + (u.costUsd ?? 0), 0),
      minutes: (Date.now() - started) / 60000,
    };
    if (!r.ok) {
      report.cases.push({ reference: p.reference, error: r.error, usage: spent });
      console.log(JSON.stringify({ event: "case_failed", reference: p.reference, error: r.error }));
      break;
    }
    if (r.value.passed) passed++;
    report.cases.push({ reference: p.reference, ...r.value, usage: spent });
    console.log(JSON.stringify({ event: "case_graded", reference: p.reference, passed: r.value.passed, failures: r.value.failures }));
  }
  if (report.cases.length === references.length) report.passRate = passed / references.length;
  if (passed !== references.length) process.exitCode = 1;
}

await mkdir("output/evals", { recursive: true });
const output = `output/evals/latest-${arabic ? "arabic-" : ""}${live ? "live" : "offline"}.json`;
await writeFile(output, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ mode: report.mode, cases: report.cases.length, passRate: report.passRate, output }, null, 2));

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}
