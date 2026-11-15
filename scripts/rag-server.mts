// Local retrieval sidecar: reuse rag-lab's index, embeddings, query expansion and
// context packing without copying its corpus or sending questions to a model.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ResearchQuerySchema, ResearchResponseSchema } from "../lib/law/research.ts";

const args = process.argv.slice(2);
if (args.some((a) => a !== "--lexical")) throw new Error("Usage: npm run rag:serve -- [--lexical]");
const root = path.resolve(process.env.RAG_LAB_DIR || path.join(process.cwd(), "..", "rag-lab"));
const semantic = !args.includes("--lexical");
const port = 4318;
// Resolve through the lab so the app needs neither its native dependencies nor its large files.
const labRequire = createRequire(path.join(root, "package.json"));
const { env } = await import(pathToFileURL(labRequire.resolve("@huggingface/transformers")).href);
env.allowRemoteModels = false; // this integration never downloads model weights
const { createLegalRetriever } = await import(pathToFileURL(path.join(root, "legal-retrieval.mjs")).href);
const { packLegalContext } = await import(pathToFileURL(path.join(root, "legal-context.mjs")).href);
const retriever = await createLegalRetriever({ semantic, relatedSources: true });
if (semantic && !retriever.vectorCount) {
  retriever.close();
  throw new Error("rag-lab's E5 vector index is missing; build it in the lab or explicitly use --lexical");
}

const server = createServer(async (req, res) => {
  const json = (status: number, body: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    res.end(JSON.stringify(body));
  };
  // No browser origin can submit work. Exact Host prevents DNS rebinding.
  if (req.headers.host !== `127.0.0.1:${port}` || req.headers.origin) return json(403, { error: "local server requests only" });
  if (req.method === "GET" && req.url === "/health") {
    return json(200, { ready: true, semantic, indexedVectors: retriever.vectorCount });
  }
  if (req.method !== "POST" || req.url !== "/search") return json(404, { error: "not found" });
  if (req.headers["content-type"] !== "application/json") return json(415, { error: "JSON required" });
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 4096) return json(413, { error: "query too large" });
      chunks.push(chunk);
    }
    let body: unknown;
    try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
    catch { return json(400, { error: "invalid JSON" }); }
    const input = ResearchQuerySchema.safeParse(body);
    if (!input.success) return json(400, { error: "expected a query of 2 to 800 characters" });
    const found = await retriever.search(input.data.query);
    // Fit complete sources inside Barry's 6,000-character latest-tool-result budget.
    const packed = packLegalContext(found.passages, input.data.query, { budget: 3000, perPassage: 900, limit: 4 });
    const parsed = ResearchResponseSchema.safeParse({ passages: packed });
    if (!parsed.success) return json(502, { error: "retrieval returned invalid source metadata" });
    json(200, { ...parsed.data, diagnostics: found.diagnostics });
  } catch { json(503, { error: "legal retrieval failed" }); }
});
server.requestTimeout = 10_000;
server.on("close", () => retriever.close());
server.listen(port, "127.0.0.1", () => console.log(JSON.stringify({
  service: "rag-lab-retrieval", url: `http://127.0.0.1:${port}/search`, semantic, indexedVectors: retriever.vectorCount,
})));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => server.close());
