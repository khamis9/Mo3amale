// Shared test fixtures for the LLM layer and the pipeline. Not a test file.
import type { PipelineConfig } from "../../../lib/config/schema.ts";

/** Three-task pipeline config on a "fake" provider; prices: 2 USD in, 10 USD out per Mtok. */
export function fakePipeline(overrides: Partial<PipelineConfig> = {}): PipelineConfig {
  return {
    version: 1,
    categories: ["alpha", "beta"],
    classification: { min_confidence: 0.7 },
    agent: { max_steps: 6 },
    guard: { flag_at: 0.8, chunk_chars: 900 },
    llm: {
      tasks: {
        read: { provider: "fake", model: "m-read", max_output_tokens: 100, temperature: 0 },
        classify: { provider: "fake", model: "m-classify", max_output_tokens: 100, temperature: 0 },
        extract: { provider: "fake", model: "m-extract", max_output_tokens: 100, temperature: 0 },
        transcribe: { provider: "fake", model: "m-transcribe", max_output_tokens: 100, temperature: 0 },
        agent: { provider: "fake", model: "m-agent", max_output_tokens: 100, temperature: 0 },
        qa: { provider: "fake", model: "m-qa", max_output_tokens: 100, temperature: 0 },
        guard: { provider: "fake", model: "m-guard", max_output_tokens: 16, temperature: 0 },
      },
      pricing: {
        "m-read": { input_per_mtok_usd: 2, output_per_mtok_usd: 10 },
        "m-classify": { input_per_mtok_usd: 2, output_per_mtok_usd: 10 },
        "m-extract": { input_per_mtok_usd: 2, output_per_mtok_usd: 10 },
        "m-agent": { input_per_mtok_usd: 2, output_per_mtok_usd: 10 },
        "m-transcribe": { input_per_mtok_usd: 2, output_per_mtok_usd: 10 },
        "m-qa": { input_per_mtok_usd: 2, output_per_mtok_usd: 10 },
        "m-guard": { input_per_mtok_usd: 2, output_per_mtok_usd: 10 },
      },
    },
    ...overrides,
  };
}
