// The phases of a matter and which of Barry's tools belong to each. Pure data, no tool
// code, so the UI can draw Barry's work (the /yasser web) without loading the tools.

import type { ToolGroup } from "./types.ts";

/** The phases of a matter, in order. The menu opens them one at a time (prompts.ts buildToolMenu) so
 *  each step's prompt carries full details only for the phase Barry is in; any tool stays callable by name. */
export const TOOL_GROUPS: readonly ToolGroup[] = [
  { name: "start", purpose: "the case, its memory, a plan, and what kind of matter it is", tools: ["make_plan", "case_overview", "get_timeline", "remember", "identify_transaction"] },
  { name: "understand", purpose: "read the documents and pull out their facts", tools: ["read_documents", "read_document", "extract_facts", "find_in_documents", "compare_documents", "extract_fields"] },
  { name: "assess", purpose: "your own checklist for this matter, and the office playbook if there is one", tools: ["build_checklist", "check_against", "get_playbook", "check_requirements"] },
  { name: "research", purpose: "the law and the arithmetic", tools: ["search_law", "compute_shares", "compute_deadline"] },
  { name: "report", purpose: "the brief, drafts for approval, and a proposed office playbook", tools: ["write_brief", "draft_client_request", "draft_paper", "draft_document", "write_memo", "redline", "propose_playbook"] },
];
