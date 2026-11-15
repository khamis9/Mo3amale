// Replay the reported FAKE matter against live planning/retrieval, entirely in memory.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { quickConversation } from "../lib/agent/conversation.ts";
import { createMemoryStore } from "../lib/agent/store.ts";
import { loadConfig } from "../lib/config/load.ts";
import { createLegalResearch } from "../lib/law/research.ts";
import { liveProviders } from "../lib/llm/providers.ts";

const config = await loadConfig(path.join(process.cwd(), "config"));
if (!config.ok) throw new Error(config.error);
const history = [
  "Hi Barry. This is a FAKE demo matter: I need help organising a new client file. Where do we start?",
  "A male called FAKE Yasser Helbawi wants to open a sarl company, what should he do step by step",
  "yes lebanon, no docs as of now", "he want his company to sell supplements", "home address", "3k dollars",
  "sole shareholder", "indefinite", "The company imports supplements from the united states and sell them here in beirut",
  "You should tell me",
];
const store = createMemoryStore({ case: { id: "fake-replay", reference: "FAKE-REPLAY", clientName: "FAKE Yasser", summary: history[0], status: "QUEUED", mo3amleType: null },
  documents: [], memory: { messages: history.map((body) => ({ role: "lawyer", body, detail: {}, createdAt: "" })), items: [] } });
const result = await quickConversation("fake-replay", "no docs you have to tell me what docs should I ask him to submit and what is the expected legal process", {
  config: config.value, store, providers: liveProviders(), legalResearch: createLegalResearch({ url: process.env.RAG_RETRIEVAL_URL }),
});
const report = { result, state: store.messages.at(-1)?.detail.matterState, run: store.runs[0]?.totals };
await mkdir("output/evals", { recursive: true });
await writeFile("output/evals/conversation-replay.json", JSON.stringify(report, null, 2));
if (!result.ok) throw new Error(result.error);
if (!result.value.sources.some((s) => s.url?.includes("investinlebanon.gov.lb"))) throw new Error("Relevant SARL guide was not retrieved");
console.log(JSON.stringify({ answer: result.value.answer, queries: result.value.steps.filter((s) => s.tool === "search_law").map((s) => s.why),
  usage: result.value.usage, sourceTitles: result.value.sources.map((s) => s.title) }, null, 2));
