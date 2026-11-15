import "server-only";
import { fail, ok, type Result } from "../result.ts";
import type { MemoryKind } from "../agent/memory.ts";
import type { CaseStore } from "../agent/store.ts";
import type { CaseStatus } from "../case-status.ts";
import { createServiceClient } from "./server.ts";
import { DocumentCacheSchema } from "../agent/document-cache.ts";

// Supabase implementation of CaseStore, acting as the agent (service role).
// Writes only the columns the agent is granted; status moves go through the
// advance_case() RPC so the database lock applies. Never completes a case.

const BUCKET = "case-files";

function err(e: { message: string } | null): Result<void> {
  return e ? fail(e.message) : ok(undefined);
}

/** A CaseStore backed by the project's Supabase database and private bucket. */
export function createSupabaseCaseStore(): CaseStore {
  const db = createServiceClient();
  return {
    async loadDocumentCache(caseId, key) {
      const r = await db.from("stage_results").select("data").eq("case_id", caseId)
        .eq("stage", "document_cache").eq("data->>key", key).order("created_at", { ascending: false }).limit(1);
      if (r.error) return fail(r.error.message);
      if (!r.data?.length) return ok(null);
      const parsed = DocumentCacheSchema.safeParse(r.data[0].data);
      return parsed.success ? ok(parsed.data) : ok(null);
    },
    async saveDocumentCache(caseId, runId, entry) {
      return err((await db.from("stage_results").insert({ case_id: caseId, run_id: runId,
        stage: "document_cache", status: "done", data: entry, error: null })).error);
    },
    async loadCase(caseId) {
      const c = await db
        .from("cases")
        .select("id, reference, client_name, summary, status, mo3amle_type")
        .eq("id", caseId)
        .maybeSingle();
      if (c.error) return fail(c.error.message);
      if (!c.data) return fail(`case ${caseId} not found`);
      const d = await db
        .from("documents")
        .select("id, kind, file_name, storage_path, mime_type, sha256")
        .eq("case_id", caseId)
        .order("created_at", { ascending: true });
      if (d.error) return fail(d.error.message);
      return ok({
        case: {
          id: c.data.id,
          reference: c.data.reference,
          clientName: c.data.client_name,
          summary: c.data.summary,
          status: c.data.status as CaseStatus,
          mo3amleType: c.data.mo3amle_type,
        },
        documents: (d.data ?? []).map((row) => ({
          sha256: row.sha256,
          id: row.id,
          kind: row.kind,
          fileName: row.file_name,
          storagePath: row.storage_path,
          mimeType: row.mime_type,
        })),
      });
    },

    async loadDocumentBytes(doc) {
      if (!doc.storagePath) return fail("no file");
      const res = await db.storage.from(BUCKET).download(doc.storagePath);
      if (res.error) return fail(res.error.message);
      return ok(new Uint8Array(await res.data.arrayBuffer()));
    },

    async startRun(caseId, modelLabel) {
      const res = await db.from("runs").insert({ case_id: caseId, model: modelLabel }).select("id").single();
      return res.error ? fail(res.error.message) : ok(res.data.id as string);
    },

    async finishRun(runId, t) {
      const res = await db
        .from("runs")
        .update({
          tokens_in: t.tokensIn,
          tokens_out: t.tokensOut,
          cost_usd: t.costUsd,
          minutes: t.minutes,
          ended_at: new Date().toISOString(),
          run_status: t.status,
          usage_status: t.usageStatus,
          config_version: t.configVersion,
          result: t.result,
        })
        .eq("id", runId);
      return err(res.error);
    },

    async setCategory(caseId, slug) {
      return err((await db.from("cases").update({ mo3amle_type: slug }).eq("id", caseId)).error);
    },

    async advanceStatus(caseId, status) {
      return err((await db.rpc("advance_case", { p_case_id: caseId, p_status: status })).error);
    },

    async saveStageResult(row) {
      const res = await db.from("stage_results").insert({
        case_id: row.caseId,
        run_id: row.runId,
        stage: row.stage,
        status: row.status,
        data: row.data ?? {},
        error: row.error,
      });
      return err(res.error);
    },

    async saveBrief(caseId, runId, record) {
      // One transaction in Postgres: the brief and its citations land together or not at all.
      const res = await db.rpc("save_brief", {
        p_case_id: caseId,
        p_run_id: runId,
        p_body: record.body,
        p_model: null, // built by code, not by a model
        p_citations: record.citations,
      });
      return res.error ? fail(res.error.message) : ok(res.data as string);
    },

    async requestApproval(caseId, request) {
      // Inserts a pending approval only; the approvals_guard trigger keeps the rest of the lock.
      const res = await db.rpc("request_approval", {
        p_case_id: caseId,
        p_action: request.action,
        p_summary: request.summary,
        p_payload: request.payload,
      });
      return res.error ? fail(res.error.message) : ok(res.data as string);
    },

    async audit(caseId, eventType, detail) {
      return err((await db.from("audit_events").insert({ case_id: caseId, event_type: eventType, detail })).error);
    },

    async loadMemory(caseId, messages) {
      const [m, items] = await Promise.all([
        db.from("barry_messages").select("role, body, detail, created_at").eq("case_id", caseId).order("created_at", { ascending: false }).limit(messages),
        db.from("case_memory").select("kind, text, event_date, document_id, quote, quote_verified, created_at").eq("case_id", caseId).order("created_at"),
      ]);
      if (m.error) return fail(m.error.message);
      if (items.error) return fail(items.error.message);
      return ok({
        messages: (m.data ?? []).reverse().map((r) => ({
          role: r.role as "lawyer" | "barry",
          body: r.body as string,
          detail: (r.detail ?? {}) as Record<string, unknown>,
          createdAt: r.created_at as string,
        })),
        items: (items.data ?? []).map((r) => ({
          kind: r.kind as MemoryKind,
          text: r.text as string,
          eventDate: (r.event_date as string | null) ?? null,
          documentId: (r.document_id as string | null) ?? null,
          quote: (r.quote as string | null) ?? null,
          quoteVerified: r.quote_verified as boolean,
          createdAt: r.created_at as string,
        })),
      });
    },

    async saveMessage(caseId, runId, message) {
      return err((await db.from("barry_messages").insert({
        case_id: caseId, run_id: runId, role: message.role, body: message.body, detail: message.detail, author_id: message.authorId,
      })).error);
    },

    async saveMemory(caseId, runId, item) {
      return err((await db.from("case_memory").insert({
        case_id: caseId, run_id: runId, kind: item.kind, text: item.text, event_date: item.eventDate,
        document_id: item.documentId, quote: item.quote, quote_verified: item.quoteVerified,
      })).error);
    },
  };
}

/** Resolves a case reference (e.g. "FAKE-0001") to its id. */
export async function findCaseIdByReference(reference: string): Promise<Result<string>> {
  const res = await createServiceClient().from("cases").select("id").eq("reference", reference).maybeSingle();
  if (res.error) return fail(res.error.message);
  return res.data ? ok(res.data.id as string) : fail(`no case with reference ${reference}`);
}
