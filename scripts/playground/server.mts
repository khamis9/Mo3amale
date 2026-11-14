/**
 * Local pipeline playground: one page to drive a FAKE case through the whole
 * pipeline against the linked Supabase project (read -> ... -> draft -> approval
 * -> outbox). For the backend team only; binds to 127.0.0.1, never deployed.
 *
 *   npm run playground   ->  http://127.0.0.1:4317
 *
 * Test-only toggles (scripted model, treat playbook as confirmed) change an
 * in-memory copy of the config; /config is never written. Approving signs in as
 * the existing paralegal. Never prints env values.
 */
import { readdir, readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { z } from "zod";
import { runPipeline } from "../../lib/agent/pipeline.ts";
import { loadConfig } from "../../lib/config/load.ts";
import { loadFakeBundle } from "../../lib/eval/bundle.ts";
import { testConfig } from "../../lib/eval/test-config.ts";
import { createTranscriptProvider } from "../../lib/eval/transcript-provider.ts";
import { createGroqProvider } from "../../lib/llm/groq.ts";
import { createOutboxChannel } from "../../lib/messaging/channel.ts";
import { sendApproved } from "../../lib/messaging/send-approved.ts";
import type { Result } from "../../lib/result.ts";
import { readCaseView } from "../../lib/supabase/case-view.ts";
import { createSupabaseCaseStore, findCaseIdByReference } from "../../lib/supabase/case-store.ts";
import { ensureFakeCase } from "../../lib/supabase/fake-case.ts";
import { createSupabaseOutbox } from "../../lib/supabase/outbox-store.ts";
import { approveAsParalegal } from "../../lib/supabase/paralegal-session.ts";
import { createServiceClient } from "../../lib/supabase/server.ts";
import { isLocalRequest } from "./local-only.ts";

const PORT = 4317;
const MAX_BODY_BYTES = 64 * 1024;
const ROOT = process.cwd();
const CASES = path.join(ROOT, "cases");
const PAGE = path.join(ROOT, "scripts", "playground", "index.html");

const Reference = z.string().regex(/^FAKE-\d{4}$/, "must be a FAKE-NNNN reference");
const ReferenceBody = z.object({ reference: Reference });
const RunBody = z.object({ reference: Reference, scripted: z.boolean(), confirmPlaybook: z.boolean() });
const ApprovalBody = z.object({ approvalId: z.uuid() });

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new HttpError(400, "request body too large");
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw new HttpError(400, "request body is not JSON");
  }
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return r.data;
}

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new HttpError(500, r.error);
  return r.value;
}

async function caseIdFor(reference: string): Promise<string> {
  return unwrap(await findCaseIdByReference(reference));
}

async function runCase(body: z.infer<typeof RunBody>): Promise<Result<unknown>> {
  const bundle = await loadFakeBundle(CASES, body.reference);
  if (!bundle.ok) return bundle;
  const loaded = await loadConfig(path.join(ROOT, "config"));
  if (!loaded.ok) return loaded;
  const config = testConfig(loaded.value, {
    scripted: body.scripted,
    confirmPlaybook: body.confirmPlaybook ? bundle.value.category : null,
  });
  const providers = [createGroqProvider(), createTranscriptProvider(CASES, bundle.value)];
  return runPipeline(await caseIdFor(body.reference), { config, providers, store: createSupabaseCaseStore() });
}

async function route(req: IncomingMessage, url: URL): Promise<unknown> {
  const key = `${req.method} ${url.pathname}`;
  switch (key) {
    case "GET /api/bundles":
      return (await readdir(CASES)).filter((d) => /^FAKE-\d{4}$/.test(d)).sort();
    case "POST /api/prepare": {
      const { reference } = parse(ReferenceBody, await readBody(req));
      const bundle = unwrap(await loadFakeBundle(CASES, reference));
      return unwrap(await ensureFakeCase(bundle));
    }
    case "GET /api/case": {
      const reference = parse(Reference, url.searchParams.get("reference"));
      return unwrap(await readCaseView(await caseIdFor(reference)));
    }
    case "POST /api/run":
      return unwrap(await runCase(parse(RunBody, await readBody(req))));
    case "POST /api/reset": {
      const { reference } = parse(ReferenceBody, await readBody(req));
      const res = await createServiceClient().rpc("advance_case", { p_case_id: await caseIdFor(reference), p_status: "REVIEWING" });
      if (res.error) throw new HttpError(500, res.error.message);
      return { status: "REVIEWING" };
    }
    case "POST /api/approve": {
      const { approvalId } = parse(ApprovalBody, await readBody(req));
      unwrap(await approveAsParalegal(approvalId));
      return { approved: approvalId };
    }
    case "POST /api/send": {
      const { approvalId } = parse(ApprovalBody, await readBody(req));
      return unwrap(await sendApproved(approvalId, { outbox: createSupabaseOutbox(), channel: createOutboxChannel() }));
    }
    default:
      throw new HttpError(404, `no route ${key}`);
  }
}

function send(res: ServerResponse, status: number, body: unknown, type = "application/json"): void {
  res.writeHead(status, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(type === "application/json" ? JSON.stringify(body) : (body as string));
}

const server = createServer(async (req, res) => {
  if (!isLocalRequest(req.headers.host, PORT)) return send(res, 403, { error: "the playground only serves this machine" });
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  try {
    if (req.method === "GET" && url.pathname === "/") return send(res, 200, await readFile(PAGE, "utf8"), "text/html");
    send(res, 200, await route(req, url));
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    send(res, status, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Playground on http://127.0.0.1:${PORT} (FAKE data only; Ctrl+C to stop)`);
});

