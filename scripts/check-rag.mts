// One integration smoke check, separate from tuning and held-out benchmarks.
// --live uses the production qa model on an in-memory FAKE case, never the database.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { askBarry } from "../lib/agent/loop.ts";
import { createMemoryStore } from "../lib/agent/store.ts";
import { loadConfig } from "../lib/config/load.ts";
import { createLegalResearch } from "../lib/law/research.ts";
import { liveProviders } from "../lib/llm/providers.ts";

const args = process.argv.slice(2);
if (args.some((a) => !["--live", "--work"].includes(a))) throw new Error("Usage: npm run rag:check -- [--live] [--work]");
const search = createLegalResearch({ url: process.env.RAG_RETRIEVAL_URL });
if (!search) throw new Error("Set RAG_RETRIEVAL_URL in .env.local and start npm run rag:serve");
const query = "ما هي مستندات تسجيل شركة جديدة؟";
const found = await search(query);
if (!found.ok) throw new Error(found.error);
if (!found.value.passages.length) throw new Error("smoke question returned no research candidates");
const report: Record<string, unknown> = {
  generatedAt: new Date().toISOString(), mode: args.includes("--live") ? "live_integration_smoke" : "retrieval_smoke",
  retrievedSources: found.value.passages.map((p) => ({ id: p.id, url: p.url, provenance: p.provenance, state: p.state })),
};
if (args.includes("--live")) {
  const config = await loadConfig(path.join(process.cwd(), "config"));
  if (!config.ok) throw new Error(config.error);
  const store = createMemoryStore({ case: {
    id: "fake-rag-smoke", reference: "FAKE-RAG-SMOKE", clientName: "FAKE Client",
    summary: "FAKE integration test; no real client or documents.", status: "QUEUED", mo3amleType: null,
  }, documents: [] });
  let searches = 0;
  const researchResults: { ok: boolean; sourceIds: string[] }[] = [];
  const result = await askBarry("fake-rag-smoke",
    `هذه حالة اختبار وهمية FAKE. استخدم search_law للبحث عن: ${query} ثم بيّن أن المصادر المسترجعة تحتاج مراجعة المحامي ولا تقدّم حكماً قانونياً غير موثّق.`,
    { config: config.value, providers: liveProviders(), store, mode: args.includes("--work") ? "work" : "qa", legalResearch: async (q) => {
      searches++;
      const found = await search(q);
      researchResults.push({ ok: found.ok, sourceIds: found.ok ? found.value.passages.map((p) => p.id) : [] });
      return found;
    } });
  if (!result.ok) throw new Error(result.error);
  if (!searches) throw new Error("model did not call the research tool");
  if (!researchResults.some((r) => r.ok && r.sourceIds.length)) throw new Error("model's research call returned no usable candidates");
  if (result.value.stopped !== "answered") throw new Error("model exhausted its step budget");
  if (result.value.citations.some((c) => c.verified)) throw new Error("unreviewed research was incorrectly verified");
  if (result.value.citations.length) throw new Error("source discovery should return leads, not legal citations");
  if (result.value.steps.some((s) => !s.ok)) throw new Error("model needed a tool-input correction");
  Object.assign(report, { model: config.value.pipeline.llm.tasks[args.includes("--work") ? "agent" : "qa"], searches, researchResults, ...result.value });
}
await mkdir("output/evals", { recursive: true });
const output = `output/evals/rag-${args.includes("--live") ? "live" : "retrieval"}-smoke.json`;
await writeFile(output, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
