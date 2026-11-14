// run_calls writer for provider adapters (one row per HTTP attempt: model, tokens,
// cost, status, started_at/ended_at = latency). Acts as the agent (service role),
// which the telemetry migration grants insert + update on these columns.

import "server-only";
import { createServiceClient } from "../supabase/server.ts";
import { fail, ok } from "../result.ts";
import type { CallLog } from "./groq.ts";

/** A CallLog backed by public.run_calls. */
export function createRunCallsLog(): CallLog {
  const db = createServiceClient();
  return {
    async start(row) {
      const res = await db
        .from("run_calls")
        .insert({
          run_id: row.runId,
          stage: row.stage,
          model: row.model,
          provider: row.provider,
          input_sha256: row.inputSha256,
          pricing_version: row.pricingVersion,
        })
        .select("id")
        .single();
      return res.error ? fail(res.error.message) : ok(res.data.id as string);
    },
    async finish(callId, row) {
      const res = await db
        .from("run_calls")
        .update({
          model: row.model,
          call_status: row.status,
          tokens_in: row.tokensIn,
          tokens_out: row.tokensOut,
          cost_usd: row.costUsd,
          error_code: row.errorCode,
          ended_at: new Date().toISOString(),
        })
        .eq("id", callId);
      return res.error ? fail(res.error.message) : ok(undefined);
    },
  };
}
