// Barry's tools, grouped by family (matter, documents, facts, analysis, calculators, drafting, research).
// Each tool's output is compact JSON for the model; drafts also come back as artifacts
// for the lawyer. There is deliberately no send, approve or complete tool (CLAUDE.md rule 1).

import { computeDeadlineTool, computeSharesTool } from "./calculators.ts";
import { buildChecklistTool, checkAgainst, checkRequirements, getPlaybook, identifyTransaction } from "./analysis.ts";
import { extractFields, readDocument, readDocuments } from "./documents.ts";
import { compareDocuments, extractFacts, findInDocuments } from "./facts.ts";
import { draftClientRequest, draftDocument, draftPaper, redline, writeBrief, writeMemo } from "./drafting.ts";
import { proposePlaybook } from "./knowledge.ts";
import { caseOverview, getTimeline, remember } from "./matter.ts";
import { makePlanTool } from "./planning.ts";
import { searchLaw } from "./research.ts";
import type { Tool } from "./types.ts";

export { TOOL_GROUPS } from "./groups.ts";

/** Staff Q&A (the qa task): tools that only read. None saves a stage, sets the category, remembers,
 *  writes a brief or files an approval, so a question can never change the case. */
export const READ_ONLY_TOOL_NAMES = [
  "case_overview",
  "read_document",
  "extract_facts",
  "find_in_documents",
  "compare_documents",
  "get_playbook",
  "build_checklist",
  "check_against",
  "search_law",
  "compute_shares",
  "compute_deadline",
] as const;

/** Every tool Barry may call. Order is the order the model sees them in. */
export const TOOLS: readonly Tool[] = [
  makePlanTool,
  caseOverview,
  getTimeline,
  remember,
  readDocuments,
  readDocument,
  extractFacts,
  findInDocuments,
  compareDocuments,
  extractFields,
  identifyTransaction,
  getPlaybook,
  checkRequirements,
  buildChecklistTool,
  checkAgainst,
  computeSharesTool,
  computeDeadlineTool,
  proposePlaybook,
  writeBrief,
  draftClientRequest,
  draftPaper,
  draftDocument,
  writeMemo,
  redline,
  searchLaw,
];

/** The read-only tools, in catalog order. */
export const READ_ONLY_TOOLS: readonly Tool[] = TOOLS.filter((t) => (READ_ONLY_TOOL_NAMES as readonly string[]).includes(t.name));
