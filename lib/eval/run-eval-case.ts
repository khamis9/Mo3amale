// Runs one FAKE bundle through the pipeline's real extract and check stages and
// grades the result. The category comes from the manifest: the eval measures
// extraction and checks, not classification. Labels never reach the stages.

import type { LoadedConfig } from "../config/schema.ts";
import type { LlmClient } from "../llm/types.ts";
import { fail, ok, type Result } from "../result.ts";
import { checkStage } from "../agent/stages/check.ts";
import { extractStage } from "../agent/stages/extract.ts";
import type { CaseState, RunContext, StageDataMap, StageStatus } from "../agent/stages/types.ts";
import type { FakeBundle } from "./bundle.ts";
import { gradeCase, type ExpectedCase } from "./grade.ts";

export interface EvalCaseResult {
  passed: boolean;
  failures: string[];
  extract: { status: StageStatus; data: StageDataMap["extract"] };
  check: { status: StageStatus; data: StageDataMap["check"] };
}

/** Extract + check on one bundle, then grade against its labels. Model failures are returned, not thrown. */
export async function evalCase(
  bundle: FakeBundle,
  expected: ExpectedCase,
  config: LoadedConfig,
  llm: LlmClient,
): Promise<Result<EvalCaseResult>> {
  if (!config.categories[bundle.category]) return fail(`${bundle.reference}: category "${bundle.category}" is not in config`);
  const state: CaseState = {
    case: {
      id: bundle.reference,
      reference: bundle.reference,
      clientName: "FAKE",
      summary: null,
      status: "REVIEWING",
      mo3amleType: bundle.category,
    },
    documents: bundle.documents,
    results: {
      classify: {
        status: "done",
        data: { category: bundle.category, rawCategory: bundle.category, confidence: 1, reason: "eval: category from manifest" },
      },
    },
  };
  const ctx: RunContext = {
    config,
    llm,
    async loadDocumentBytes(doc) {
      const bytes = doc.storagePath ? bundle.files[doc.storagePath] : undefined;
      return bytes ? ok(bytes) : fail("not in bundle");
    },
  };

  const extract = await extractStage.run(state, ctx);
  if (!extract.ok) return fail(`${bundle.reference}: extract failed: ${extract.error}`);
  state.results.extract = extract.value;
  const check = await checkStage.run(state, ctx);
  if (!check.ok) return fail(`${bundle.reference}: check failed: ${check.error}`);

  const grade = gradeCase(check.value.data, expected);
  return ok({ ...grade, extract: extract.value, check: check.value });
}
