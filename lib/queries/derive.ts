// Pure helpers that turn raw rows into what the UI shows. No Supabase here.

import type { CaseStatus } from "../case-status.ts";
import type { CaseDecision, CaseListItem, CheckRow, ExceptionRow } from "./types.ts";

export type Readiness = "READY" | "BLOCKED" | "NO_PLAYBOOK" | "IN_PROGRESS";
export type CaseFilter = "all" | "blocked" | "ready" | "progress";

/** Decision wins once Barry has made one; otherwise the case is still in progress. */
export function readinessOf(decision: CaseDecision | null, status: CaseStatus): Readiness {
  if (decision) return decision;
  return status === "BLOCKED" ? "BLOCKED" : "IN_PROGRESS";
}

const RESOLVED = new Set(["resolved", "closed", "done"]);

function autoResolvedCheckIds(exceptions: ExceptionRow[]): Set<string> {
  const ids = new Set<string>();
  for (const e of exceptions) {
    if (e.route === "auto" && RESOLVED.has(e.status) && e.check_id) ids.add(e.check_id);
  }
  return ids;
}

export interface ChecksSummary {
  passed: number;
  autoResolved: number;
  needAttention: number;
}

export function summarizeChecks(checks: CheckRow[], exceptions: ExceptionRow[]): ChecksSummary {
  const auto = autoResolvedCheckIds(exceptions);
  let passed = 0;
  let autoResolved = 0;
  let needAttention = 0;
  for (const c of checks) {
    if (c.status === "pass") passed += 1;
    else if (auto.has(c.id)) autoResolved += 1;
    else needAttention += 1;
  }
  return { passed, autoResolved, needAttention };
}

export function checksSummaryText(s: ChecksSummary): string {
  return `${s.passed} passed · ${s.autoResolved} auto-resolved · ${s.needAttention} need attention`;
}

export function isAutoResolved(checkId: string, exceptions: ExceptionRow[]): boolean {
  return autoResolvedCheckIds(exceptions).has(checkId);
}

/** Worst status among the checks that reference a document (via evidence.document_ids). */
export function documentMark(documentId: string, checks: CheckRow[]): "ok" | "warn" | null {
  let seen = false;
  let worst: "ok" | "warn" = "ok";
  for (const c of checks) {
    const ids = c.evidence?.document_ids;
    if (!Array.isArray(ids) || !ids.includes(documentId)) continue;
    seen = true;
    if (c.status !== "pass") worst = "warn";
  }
  return seen ? worst : null;
}

/** "inheritance_deed" is never shown raw: snake_case becomes a readable label. */
export function humanize(key: string): string {
  const text = key.replace(/[_-]+/g, " ").trim().toLowerCase();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : key;
}

export function evidenceLine(c: CheckRow): string {
  const e = c.evidence ?? {};
  for (const k of ["summary", "message", "detail", "note"]) {
    const v = e[k];
    if (typeof v === "string" && v.trim()) return v;
  }
  return c.status === "pass" ? "No problem found." : "See the documents for details.";
}

export function subjectLineOf(subject: Record<string, unknown> | null): string {
  if (!subject) return "";
  for (const k of ["line", "title", "summary", "description", "name"]) {
    const v = subject[k];
    if (typeof v === "string" && v.trim()) return v;
  }
  return "";
}

export function matchesFilter(item: Pick<CaseListItem, "decision" | "status">, filter: CaseFilter): boolean {
  const r = readinessOf(item.decision, item.status);
  if (filter === "all") return true;
  if (filter === "blocked") return r === "BLOCKED";
  if (filter === "ready") return r === "READY";
  return r === "IN_PROGRESS";
}
