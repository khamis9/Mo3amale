import "server-only";
import { createServiceClient } from "./server.ts";
import type { RunLedger, Category, Deployment, CallRecord, CaseResult } from "../agent/run-case.mts";

/** Operator/CLI adapter. A future HTTP caller must authorize the user separately. */
export function createRunLedger(): RunLedger {
  const db = createServiceClient();
  return {
    async begin(reference: string, deployment: Deployment, category: Category) {
      const existing = await db.from("cases").select("id,is_fake,mo3amle_type").eq("reference", reference).maybeSingle();
      if (existing.error) throw new Error("CASE_LOOKUP_FAILED");
      let caseId = existing.data?.id as string | undefined;
      if (existing.data && (!existing.data.is_fake ||
          (existing.data.mo3amle_type && existing.data.mo3amle_type !== category.key))) {
        throw new Error("CASE_CATEGORY_OR_FAKE_STATUS_MISMATCH");
      }
      if (!caseId) {
        const inserted = await db.from("cases").insert({ reference, client_name: "FAKE evaluation client",
          mo3amle_type: category.key, summary: "FAKE extraction benchmark; not a legal determination.", is_fake: true,
        }).select("id").single();
        if (inserted.error || !inserted.data) throw new Error("CASE_CREATE_FAILED");
        caseId = inserted.data.id as string;
      }
      // New columns make a missing telemetry migration fail before any model call.
      const inserted = await db.from("runs").insert({ case_id: caseId, model: deployment.model,
        run_status: "running", usage_status: "unknown", billing_mode: "free_tier", net_cost_usd: 0,
        cost_usd: null, config_version: `${category.key}:${category.version}`,
      }).select("id").single();
      if (inserted.error || !inserted.data) throw new Error("RUN_LOG_START_FAILED_CHECK_TELEMETRY_MIGRATION");
      return inserted.data.id as string;
    },
    async startCall(runId: string, inputHash: string, deployment: Deployment) {
      const inserted = await db.from("run_calls").insert({ run_id: runId, stage: "extraction",
        model: deployment.model, provider: deployment.provider, input_sha256: inputHash,
        pricing_version: deployment.pricing_version,
      }).select("id").single();
      if (inserted.error || !inserted.data) throw new Error("CALL_LOG_START_FAILED");
      return inserted.data.id as string;
    },
    async finishCall(callId: string, record: CallRecord) {
      const updated = await db.from("run_calls").update({ model: record.model, call_status: record.status,
        tokens_in: record.inputTokens, tokens_out: record.outputTokens, cost_usd: record.costUsd,
        net_cost_usd: record.netCostUsd, error_code: record.errorCode, ended_at: new Date().toISOString(),
      }).eq("id", callId).select("id").single();
      if (updated.error || !updated.data) throw new Error("CALL_LOG_FINISH_FAILED");
    },
    async finishRun(result: CaseResult, minutes: number) {
      const updated = await db.from("runs").update({ tokens_in: result.tokensIn, tokens_out: result.tokensOut,
        cost_usd: result.grossCostUsd, net_cost_usd: result.netCostUsd,
        usage_status: result.usageStatus, run_status: result.status, result,
        minutes: Math.ceil(minutes * 100) / 100, ended_at: new Date().toISOString(),
      }).eq("id", result.runId).select("id,case_id").single();
      if (updated.error || !updated.data) throw new Error("RUN_LOG_FINISH_FAILED");
      const audit = await db.from("audit_events").insert({ case_id: updated.data.case_id,
        event_type: "agent_run_finished", detail: { run_id: result.runId, status: result.status, usage_status: result.usageStatus },
      });
      if (audit.error) throw new Error("RUN_AUDIT_FAILED");
    },
  };
}
