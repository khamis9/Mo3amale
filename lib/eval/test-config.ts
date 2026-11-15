// Test-only overrides of a loaded config, applied to a copy in memory. The files in
// /config are never changed. Used by the playground; never by the production entry point.

import type { LoadedConfig } from "../config/schema.ts";

/** A deep copy where `scripted` routes every LLM task to the "scripted" provider and
 *  `confirmPlaybook` marks that one category active. The input is never mutated. */
export function testConfig(config: LoadedConfig, opts: { scripted: boolean; confirmPlaybook: string | null }): LoadedConfig {
  const copy = structuredClone(config);
  if (opts.scripted) {
    for (const task of Object.values(copy.pipeline.llm.tasks)) task.provider = "scripted";
  }
  if (opts.confirmPlaybook && copy.categories[opts.confirmPlaybook]) {
    copy.categories[opts.confirmPlaybook].status = "active";
  }
  return copy;
}
