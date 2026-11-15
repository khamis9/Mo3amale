// The shape of one of Barry's tools: a name and description the model reads, a strict
// zod input, and a run that returns plain JSON for the model, plus anything it made
// for the lawyer to see (a paper, a message). Tools read and draft; none sends,
// approves or completes anything (CLAUDE.md rule 1).

import type { z } from "zod";
import type { Paper } from "../../drafts/paper.ts";
import type { CheckedCitation } from "../answer.ts";
import type { Checklist } from "../checklist.ts";
import type { RedlineEdit } from "../drafting.ts";
import type { Plan } from "../plan.ts";
import type { Workspace } from "../workspace.ts";
import type { LoadedConfig, Mo3amleConfig } from "../../config/schema.ts";
import type { Result } from "../../result.ts";
import type { LegalResearch, ResearchPassage } from "../../law/research.ts";
import type { TemplateDocument } from "../../drafts/template-document.ts";

export interface ToolContext {
  workspace: Workspace;
  config: LoadedConfig;
  today: string; // YYYY-MM-DD, for which law is in force
  request?: string;
  legalResearch?: LegalResearch;
  researchCandidates?: Map<string, ResearchPassage>;
}

/** Something a tool made for the lawyer. Drafts only: nothing here has been sent or verified. */
export type Artifact =
  | { kind: "template_document"; document: TemplateDocument }
  | { kind: "paper"; paper: Paper }
  | { kind: "checklist"; checklist: Checklist }
  | { kind: "plan"; plan: Plan }
  | { kind: "memo"; title: string; sections: { heading: string; text: string }[]; citations: CheckedCitation[] }
  | { kind: "redline"; documentId: string; document: string; edits: RedlineEdit[] }
  | { kind: "playbook_proposal"; file: string; playbook: Mo3amleConfig; leftOut: string[] }
  | { kind: "client_message"; to: string; subject: string; body: string; items: string[]; filedForApproval: boolean };

/** One phase of work (start, understand, assess...). Barry's menu shows a group's details only once he reaches it. */
export interface ToolGroup {
  name: string;
  /** What the group is for, in a few words, shown even while the group is closed. */
  purpose: string;
  tools: readonly string[];
}

export interface ToolResult {
  output: unknown; // what the model sees
  artifact?: Artifact;
}

export interface Tool {
  name: string;
  /** What Barry did, for the lawyer ("Checked the file against the playbook"). */
  title: string;
  /** What it does and when to use it, for the model. */
  description: string;
  /** One line for the tool menu Barry sees at every step; defaults to the description's first sentence. */
  summary?: string;
  /** The input, as the model must write it (shown in the prompt). */
  inputExample: Record<string, unknown>;
  input: z.ZodType<unknown>;
  run(input: unknown, ctx: ToolContext): Promise<Result<ToolResult>>;
}

/** Builds a Tool whose run receives the parsed input with its real type. */
export function defineTool<I>(t: {
  name: string;
  title: string;
  description: string;
  summary?: string;
  inputExample: Record<string, unknown>;
  input: z.ZodType<I>;
  run(input: I, ctx: ToolContext): Promise<Result<ToolResult>>;
}): Tool {
  return { ...t, run: (input, ctx) => t.run(input as I, ctx) };
}
