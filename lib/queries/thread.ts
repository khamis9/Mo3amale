// Barry's conversation and memory on one case, for /ask. Read with the browser client
// and the paralegal's session (RLS). Barry's saved answers carry their detail, so an
// earlier answer can be shown in full again.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AskSummary } from "../agent/loop.ts";
import { OUTCOMES } from "../agent/outcome.ts";
import { fail, ok, type Result } from "../result.ts";
import { isMissingTable } from "./cases.ts";
import { caseWording } from "./wording.ts";

export interface ThreadMessage {
  id: string;
  role: "lawyer" | "barry";
  body: string;
  createdAt: string;
  /** For Barry's answers: the saved answer with its steps, citations and drafts. */
  answer: AskSummary | null;
}

export interface RememberedItem {
  id: string;
  kind: "fact" | "decision" | "question" | "note";
  text: string;
  eventDate: string | null;
  quoted: boolean;
}

export interface Thread {
  messages: ThreadMessage[];
  memory: RememberedItem[];
}

/** Rebuilds a saved answer. The detail was written by our own loop; missing parts fall back to empty. */
function answerOf(id: string, body: string, detail: Record<string, unknown>): AskSummary {
  const d = detail as Partial<AskSummary>;
  return {
    runId: typeof d.runId === "string" ? d.runId : id,
    answer: body,
    sources: Array.isArray(d.sources) ? d.sources : [],
    citations: Array.isArray(d.citations) ? d.citations : [],
    steps: Array.isArray(d.steps) ? d.steps.map((s) => ({ ...s, title: caseWording(String(s.title ?? "")) })) : [],
    artifacts: Array.isArray(d.artifacts) ? d.artifacts : [],
    stopped: d.stopped === "step_limit" ? "step_limit" : "answered",
    outcome: typeof d.outcome === "string" && (OUTCOMES as readonly string[]).includes(d.outcome) ? d.outcome : null,
    usage: d.usage ?? { tokensIn: 0, tokensOut: 0, costUsd: 0 },
  };
}

/** The case's conversation (oldest first, latest 50 turns) and Barry's remembered items. Missing tables read as empty. */
export async function getThread(sb: SupabaseClient, caseId: string): Promise<Result<Thread>> {
  const [m, k] = await Promise.all([
    sb.from("barry_messages").select("id, role, body, detail, created_at").eq("case_id", caseId).order("created_at", { ascending: false }).limit(50),
    sb.from("case_memory").select("id, kind, text, event_date, quote_verified").eq("case_id", caseId).order("created_at"),
  ]);
  if (m.error && !isMissingTable(m.error)) return fail(m.error.message);
  if (k.error && !isMissingTable(k.error)) return fail(k.error.message);
  return ok({
    messages: (m.data ?? []).reverse().map((r) => ({
      id: r.id as string,
      role: r.role as "lawyer" | "barry",
      body: r.body as string,
      createdAt: r.created_at as string,
      answer: r.role === "barry" ? answerOf(r.id as string, r.body as string, (r.detail ?? {}) as Record<string, unknown>) : null,
    })),
    memory: (k.data ?? []).map((r) => ({
      id: r.id as string,
      kind: r.kind as RememberedItem["kind"],
      text: r.text as string,
      eventDate: (r.event_date as string | null) ?? null,
      quoted: r.quote_verified as boolean,
    })),
  });
}
