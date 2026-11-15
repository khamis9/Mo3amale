// Small helpers every tool family uses.

import { z } from "zod";
import { UNKNOWN_CATEGORY } from "../../config/schema.ts";
import { ok, type Result } from "../../result.ts";
import type { DocumentText } from "../checklist.ts";
import { categoryOf } from "../workspace.ts";
import type { Artifact, ToolContext, ToolResult } from "./types.ts";

/** A tool's success: output for the model, and optionally something for the lawyer. */
export function reply(output: unknown, artifact?: Artifact): Result<ToolResult> {
  return ok(artifact ? { output, artifact } : { output });
}

export const NoInput = z.object({}).strict();

/** The office playbook for the matter's transaction type, if it has one. */
export function playbookOf(ctx: ToolContext) {
  const slug = categoryOf(ctx.workspace.state);
  return slug === UNKNOWN_CATEGORY ? undefined : ctx.config.categories[slug];
}

/** Every text a quote from each document may be checked against: its transcript and extracted quotes. */
export function documentTexts(ctx: ToolContext): DocumentText[] {
  const { state, transcripts } = ctx.workspace;
  const extracted = state.results.extract?.data.fields ?? [];
  return state.documents.map((d) => ({
    id: d.id,
    name: d.fileName ?? d.id,
    texts: [
      ...(transcripts.has(d.id) ? [transcripts.get(d.id) as string] : []),
      ...extracted.filter((o) => o.documentId === d.id && o.quote !== null).map((o) => o.quote as string),
    ],
  }));
}

/** True when the office playbook lists something to check. An empty one is no better than none. */
export function playbookHasRequirements(ctx: ToolContext): boolean {
  const p = playbookOf(ctx);
  return !!p && (p.required_documents.length > 0 || p.output_form.fields.length > 0);
}
