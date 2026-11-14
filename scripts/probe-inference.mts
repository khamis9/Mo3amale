import { readFile } from "node:fs/promises";
import { createServiceClient } from "../lib/supabase/server.ts";

const config = JSON.parse(await readFile("config/inference.deployments.json", "utf8"));
const selected = config.deployments[config.selected];
let ok = true;
try {
  const db = createServiceClient();
  const checks = await Promise.all([
    db.from("runs").select("id,run_status,usage_status").limit(0),
    db.from("run_calls").select("id,call_status").limit(0),
    db.from("cases").select("reference,is_fake").eq("reference", "FAKE-0001").single(),
  ]);
  const ready = checks.every(c => !c.error) && checks[2].data?.is_fake === true;
  console.log(JSON.stringify({ databaseReady: ready }));
  if (!ready) ok = false;
} catch {
  console.log(JSON.stringify({ databaseReady: false, error: "DATABASE_PROBE_FAILED" }));
  ok = false;
}
try {
  if (!process.env.GROQ_API_KEY) throw new Error("Missing key");
  const response = await fetch("https://api.groq.com/openai/v1/models", {
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    redirect: "error", signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    console.log(JSON.stringify({ modelAccessReady: false, httpStatus: response.status }));
    ok = false;
  } else {
    const raw = await response.json();
    const models = Array.isArray(raw.data) ? raw.data.map((m: { id: string }) => m.id) : [];
    const available = models.includes(selected.model);
    console.log(JSON.stringify({ modelAccessReady: available, selectedModel: selected.model,
      qwenModels: models.filter((id: string) => /qwen/i.test(id)) }));
    if (!available) ok = false;
  }
} catch {
  console.log(JSON.stringify({ modelAccessReady: false, error: "MODEL_METADATA_PROBE_FAILED" }));
  ok = false;
}
if (!ok) process.exitCode = 1;
