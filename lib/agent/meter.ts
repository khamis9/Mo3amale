// The model client one run uses, with every billed token counted for its runs row
// (CLAUDE.md rule 4). Shared by the fixed pipeline and Barry's tool loop.

import type { PipelineConfig } from "../config/schema.ts";
import { createLlmClient } from "../llm/client.ts";
import type { LlmClient, LlmProvider } from "../llm/types.ts";
import { fail, type Result } from "../result.ts";
import { usageStatusFor, type UsageStatus } from "./run-status.ts";

export interface Meter {
  /** costUsd turns null for good once one call has no known price: the run's total is then unknown. */
  usage: { tokensIn: number; tokensOut: number; costUsd: number | null };
  calls: { billedCalls: number; unknownCalls: number };
  usageStatus(): UsageStatus;
}

/** A client whose calls are all added to the returned meter. */
export function createMeteredClient(pipeline: PipelineConfig, providers: LlmProvider[]): Result<{ client: LlmClient; meter: Meter }> {
  const meter: Meter = {
    usage: { tokensIn: 0, tokensOut: 0, costUsd: 0 },
    calls: { billedCalls: 0, unknownCalls: 0 },
    usageStatus: () => usageStatusFor(meter.calls),
  };
  const client = createLlmClient(
    pipeline,
    providers,
    (u) => {
      meter.calls.billedCalls++;
      meter.usage.tokensIn += u.tokensIn;
      meter.usage.tokensOut += u.tokensOut;
      meter.usage.costUsd = meter.usage.costUsd === null || u.costUsd === null ? null : meter.usage.costUsd + u.costUsd;
    },
    () => meter.calls.unknownCalls++,
  );
  return client.ok ? { ok: true, value: { client: client.value, meter } } : client;
}

/** Runs fn and turns a thrown exception into a failed Result. */
export async function attempt<T>(fn: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await fn();
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}
