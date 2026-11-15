// Routes each task to the provider and model named in config/pipeline.json,
// prices the call, and reports usage. No provider SDK is imported here.

import { LLM_TASKS, type LlmTask, type PipelineConfig } from "../config/schema.ts";
import { fail, ok, type Result } from "../result.ts";
import { LLM_ERROR_CODES, type LlmClient, type LlmProvider, type LlmUsage } from "./types.ts";

/** Builds a client; fails if a task names a provider that is not registered.
 *  onUnknownUsage fires for a call that may have been billed but reported no tokens. */
export function createLlmClient(
  pipeline: PipelineConfig,
  providers: LlmProvider[],
  onUsage: (u: LlmUsage) => void,
  onUnknownUsage: () => void = () => {},
): Result<LlmClient> {
  const byName = new Map(providers.map((p) => [p.name, p]));
  for (const task of LLM_TASKS) {
    const name = pipeline.llm.tasks[task].provider;
    if (!byName.has(name)) return fail(`task "${task}" uses provider "${name}", which is not registered`);
  }
  const route = (task: LlmTask) => {
    const cfg = pipeline.llm.tasks[task];
    return { cfg, provider: byName.get(cfg.provider) as LlmProvider };
  };

  return ok({
    async generate(req) {
      const { cfg, provider } = route(req.task);
      let res;
      try {
        res = await provider.generate(
          { model: cfg.model, maxOutputTokens: cfg.max_output_tokens, temperature: cfg.temperature, thinking: cfg.thinking },
          req,
        );
      } catch (err) {
        onUnknownUsage(); // an adapter that throws gave us no billing facts either
        return fail(`${provider.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
      if (!res.ok) {
        if (res.code === LLM_ERROR_CODES.usageUnknown) onUnknownUsage();
        return res;
      }
      const price = pipeline.llm.pricing[cfg.model];
      const usage: LlmUsage = {
        provider: provider.name,
        model: cfg.model,
        tokensIn: res.value.tokensIn,
        tokensOut: res.value.tokensOut,
        // No published price (null), or no entry: the cost is unknown, never zero (rule 4).
        costUsd:
          price && price.input_per_mtok_usd !== null && price.output_per_mtok_usd !== null
            ? (res.value.tokensIn / 1e6) * price.input_per_mtok_usd + (res.value.tokensOut / 1e6) * price.output_per_mtok_usd
            : null,
      };
      onUsage(usage); // before any parsing or stop check: billed tokens always count
      const stop = res.value.stop ?? "end";
      if (stop === "truncated") {
        return fail(`${provider.name}: answer cut off at max_output_tokens (${cfg.max_output_tokens})`, LLM_ERROR_CODES.truncated);
      }
      if (stop === "refusal") return fail(`${provider.name}: model declined the request`, LLM_ERROR_CODES.refusal);
      return ok({ text: res.value.text, usage });
    },
    supports(task, mimeType) {
      return route(task).provider.supportedMimeTypes.includes(mimeType);
    },
    modelLabel() {
      const pairs = LLM_TASKS.map((t) => `${pipeline.llm.tasks[t].provider}:${pipeline.llm.tasks[t].model}`);
      return [...new Set(pairs)].sort().join(",");
    },
  });
}
