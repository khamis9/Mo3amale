// Stage 3 (PLAN.md section 4): pick one configured category, or "unknown".
// The model proposes; code decides: unlisted or low-confidence answers become "unknown".

import { z } from "zod";
import { UNKNOWN_CATEGORY } from "../../config/schema.ts";
import { generateJson } from "../../llm/generate-json.ts";
import { ok } from "../../result.ts";
import { buildClassifyPrompt, CLASSIFY_SYSTEM } from "../prompts.ts";
import type { Stage } from "./types.ts";

const ClassifyAnswerSchema = z.object({
  category: z.string(),
  confidence: z.number().min(0).max(1),
  reason: z.string(),
});

export const classifyStage: Stage<"classify"> = {
  name: "classify",
  async run(state, ctx) {
    const readable = (state.results.read?.data.documents ?? []).filter((d) => d.readable);
    if (readable.length === 0 && !state.case.summary?.trim()) {
      return ok({
        status: "done",
        data: { category: UNKNOWN_CATEGORY, rawCategory: null, confidence: 0, reason: "no evidence" },
      });
    }

    const answer = await generateJson(
      ctx.llm,
      { task: "classify", system: CLASSIFY_SYSTEM, prompt: buildClassifyPrompt(ctx.config, state) },
      ClassifyAnswerSchema,
    );
    if (!answer.ok) return answer;

    const { category: raw, confidence, reason } = answer.value;
    const known = ctx.config.pipeline.categories.includes(raw);
    const confident = confidence >= ctx.config.pipeline.classification.min_confidence;
    return ok({
      status: "done",
      data: { category: known && confident ? raw : UNKNOWN_CATEGORY, rawCategory: raw, confidence, reason },
    });
  },
};
