"use client"

import { Check, ExternalLink, FileText, CircleAlert, Clock3, BookOpen } from "lucide-react";
import type { AskSummary } from "@/lib/agent/loop.ts";
import type { Progress } from "@/lib/queries/progress.ts";
import { useT } from "../i18n";
import { MessageText } from "./message-text";
import { MemoCard, RedlineCard, PlaybookProposalCard } from "../barry-drafts";
import { LegalPaper } from "../legal-paper";
import { useState } from "react";
import type { Paper, PaperReview } from "@/lib/drafts/paper.ts";
import { getBrowserSupabase } from "@/app/_lib/supabase-browser";
import { TemplateDraft } from './template-draft';

function DraftPaper({ paper }: { paper: Paper }) {
  const [review, setReview] = useState<PaperReview>({});
  return <LegalPaper paper={paper} review={review} onReview={(key, value) => setReview((previous) => {
    const next = { ...previous };
    if (value === null) delete next[key]; else next[key] = value;
    return next;
  })}/>;
}

export type InspectorTab = "work" | "sources" | "drafts";

/** Shows actual tool activity and source status, never private model reasoning. */
export function ChatInspector({ tab, setTab, summary, progress, busy }: {
  tab: InspectorTab; setTab: (tab: InspectorTab) => void; summary: AskSummary | null; progress: Progress | null; busy: boolean;
}) {
  const { lang } = useT(); const ar = lang === "ar";
  const sources = summary?.sources ?? [];
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<AskSummary['sources']>(undefined);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  async function search() {
    if (query.trim().length < 2 || searching) return;
    setSearching(true); setSearchError("");
    try {
      const sb = getBrowserSupabase(); const session = sb ? await sb.auth.getSession() : null;
      const token = session?.data.session?.access_token;
      if (!token) { setSearchError("Sign in to search your office sources."); return; }
      const response = await fetch('/api/barry/sources', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ query }) });
      const r = await response.json() as { ok: true; value: NonNullable<AskSummary['sources']> } | { ok: false; error: string };
      if (r.ok) setFound(r.value); else setSearchError(r.error);
    } catch { setSearchError("Source search is unavailable. Try again."); }
    finally { setSearching(false); }
  }
  const citations = summary?.citations ?? [];
  const steps = busy ? progress?.steps ?? [] : summary?.steps ?? [];
  return <>
    <div className="flex items-center justify-between px-6 pt-6 pb-4"><div><h2 className="text-sm font-semibold">{ar ? "مساحة العمل" : "Working memory"}</h2><p className="mt-1 text-xs text-ink-muted">{ar ? "العمل والمصادر، بوضوح." : "Sources, evidence & the work in motion."}</p></div></div>
    <div role="tablist" aria-label="Conversation details" className="mx-5 flex gap-5 border-b border-line text-[12px]">
      {([['work', ar ? 'العمل' : 'Behind the work'], ['sources', ar ? 'المصادر' : 'Sources'], ['drafts', ar ? 'المسودات' : 'Drafts']] as const).map(([key, label]) => <button key={key} role="tab" id={`inspect-tab-${key}`} aria-controls="inspect-panel" aria-selected={tab === key} onClick={() => setTab(key)} className={`border-b-2 pt-2 pb-3 transition-colors ${tab === key ? 'border-barry font-medium text-barry' : 'border-transparent text-ink-muted hover:text-ink'}`}>{label}</button>)}
    </div>
    <div role="tabpanel" id="inspect-panel" aria-labelledby={`inspect-tab-${tab}`} className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
      {tab === "work" && <>
        <p className="mb-5 text-xs leading-relaxed text-ink-muted">Actual steps Barry took, rather than a transcript of his internal reasoning.</p>
        {!steps.length && <div className="rounded-2xl border border-dashed border-line p-5 text-xs leading-relaxed text-ink-muted"><Clock3 className="mb-3 size-5 text-barry"/>{busy ? "Barry is putting together a direct answer. No document tools are running." : summary ? "A direct answer. No documents were opened for this message." : "Start a conversation. Barry’s work will appear here as it happens."}</div>}
        <ol className="space-y-5">{steps.map((step, i) => <li key={i} className="flex gap-3"><div className={`flex size-6 shrink-0 items-center justify-center rounded-full ${step.ok ? 'bg-barry-tint text-barry' : 'bg-warn-tint text-warn'}`}>{step.ok ? <Check className="size-3.5"/> : <CircleAlert className="size-3.5"/>}</div><div><p dir="auto" className="text-[13px] font-medium">{step.title}</p><p dir="auto" className="mt-1 text-xs leading-relaxed text-ink-muted">{step.why}</p>{'error' in step && step.error && <p className="mt-2 text-xs text-danger">{String(step.error)}</p>}</div></li>)}</ol>
        {summary && <div className="mt-8 rounded-2xl bg-paper p-4 text-xs text-ink-muted"><p className="mb-3 font-medium text-ink">This reply, measured</p><div className="flex justify-between"><span>Tokens in / out</span><span className="tabular-nums">{summary.usage.tokensIn.toLocaleString()} / {summary.usage.tokensOut.toLocaleString()}</span></div><div className="mt-2 flex justify-between"><span>Estimated model cost</span><span>{summary.usage.costUsd === null ? 'Unknown' : `$${summary.usage.costUsd.toFixed(4)}`}</span></div><p className="mt-3 break-all text-[10px]">Run {summary.runId.slice(0, 8)}</p></div>}
      </>}
      {tab === "sources" && <>
        <div className="mb-5 rounded-2xl border border-line bg-surface p-4"><div className="flex items-center gap-2"><BookOpen className="size-4 text-barry"/><p className="text-[12px] font-medium">Lebanese source index</p></div><p className="mt-2 text-[11px] leading-relaxed text-ink-muted">Search the local legal library directly. No model call needed.</p><form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void search(); }}><input aria-label="Search source index" dir="auto" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Article, topic, or question…" className="min-w-0 flex-1 rounded-lg border border-line bg-paper px-2.5 py-2 text-xs outline-none focus:border-barry"/><button disabled={searching || query.trim().length < 2} className="rounded-lg bg-ink px-3 text-xs text-white disabled:opacity-40">{searching ? '…' : 'Find'}</button></form>{searchError && <p role="alert" className="mt-2 text-xs text-danger">{searchError}</p>}</div>
        {found && <><p className="mb-3 text-[11px] text-ink-muted">{found.length} source leads found · lawyer review required</p><div className="mb-6 space-y-3">{found.map((s, i) => <a key={i} href={s.url && /^https?:\/\//.test(s.url) ? s.url : undefined} target="_blank" rel="noopener noreferrer" className="block rounded-xl border border-line bg-surface p-3 transition-colors hover:border-barry/40"><p dir="auto" className="text-[12px] font-medium leading-relaxed">{s.title}</p><p className="mt-2 text-[10px] text-barry">Open source ↗</p></a>)}</div></>}
        {!sources.length && !citations.length && !found && <div className="rounded-2xl border border-dashed border-line p-5 text-xs leading-relaxed text-ink-muted">The sources Barry uses will collect here, beside your conversation. Search above to explore the index yourself.</div>}
        {sources.length > 0 && <p className="mb-4 text-xs leading-relaxed text-ink-muted">These are research leads. A lawyer must review them before they support a legal conclusion.</p>}
        <div className="space-y-3">{sources.map((s, i) => <div key={i} className="rounded-2xl border border-line bg-surface p-4"><span className="mb-3 inline-flex rounded-full bg-paper-deep px-2 py-1 text-[10px] text-ink-muted">Needs lawyer review</span><p dir="auto" className="text-sm font-medium leading-relaxed">{s.title}</p>{s.scope && <p dir="auto" className="mt-2 text-xs leading-relaxed text-ink-muted">{s.scope}</p>}{s.url && /^https?:\/\//.test(s.url) && <a href={s.url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs text-barry">Open source <ExternalLink className="size-3"/></a>}</div>)}
          {citations.map((c, i) => <div key={`cite-${i}`} className="rounded-2xl border border-line p-4"><p dir="auto" className="text-sm font-medium">{c.source}</p><blockquote dir="auto" className="my-3 border-s-2 border-line ps-3 text-xs leading-relaxed">{c.quote}</blockquote><p className={`text-[11px] ${c.verified ? 'text-barry' : 'text-warn'}`}>{c.verified ? 'Quote matched to evidence' : c.reason ?? 'Not verified'}</p></div>)}
        </div>
      </>}
      {tab === "drafts" && <div className="space-y-5">
        {!summary?.artifacts.length && <div className="rounded-2xl border border-dashed border-line p-5 text-xs leading-relaxed text-ink-muted"><FileText className="mb-3 size-5 text-barry"/>Nothing drafted yet. Ask Barry to prepare a memo, a client request, or a document for your review.</div>}
        {summary?.artifacts.map((a, i) => <div key={i}>
          {a.kind === 'template_document' && <TemplateDraft document={a.document}/>}
          {a.kind === 'memo' && <MemoCard memo={a}/>}{a.kind === 'redline' && <RedlineCard redline={a}/>}{a.kind === 'playbook_proposal' && <PlaybookProposalCard proposal={a}/>}
          {a.kind === 'paper' && <DraftPaper paper={a.paper}/>}
          {a.kind === 'client_message' && <section className="rounded-2xl border border-line p-4"><p className="mb-3 text-xs text-warn">Draft only · nothing sent</p><h3 className="font-medium" dir="auto">{a.subject}</h3><MessageText text={a.body}/></section>}
          {a.kind === 'checklist' && <p className="text-sm">Checklist prepared. Ask Barry to explain its findings.</p>}
        </div>)}
      </div>}
    </div>
  </>;
}
