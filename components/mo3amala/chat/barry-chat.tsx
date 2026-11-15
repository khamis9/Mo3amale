"use client"

// Case workspace with an unfolding command web, persistent answers and collapsible evidence panels.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, BookOpen, Copy, Check, PanelLeft, PanelRight, Plus, FileText, MessageSquare, Scale, X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { BarryAvatar } from "../barry-avatar";
import { displaySerif } from "../fonts";
import { LangProvider, LangToggle, useT } from "../i18n";
import { useCaseList } from "../use-case-data";
import { useBarryProgress } from "../use-barry-progress";
import { ChatSidebar } from "./chat-sidebar";
import { ChatComposer } from "./chat-composer";
import { ChatInspector, type InspectorTab } from "./chat-inspector";
import { MessageText } from "./message-text";
import { useConversation } from "./use-conversation";
import { WorkWeb } from './work-web';
import { ResizablePanel } from './resizable-panel';
import { CATEGORY_EVENT, readCaseLabels, saveCaseLabel, type CategoryId, type CaseLabel } from './case-categories';
import './case-desk.css';
import type { AskSummary } from "@/lib/agent/loop.ts";
import hide from "@/config/demo-hide.json";
import { isHiddenCase } from "@/lib/queries/case-state.ts";

const PROMPTS = [
  { icon: MessageSquare, title: "Start with a new matter", detail: "Tell me the story. I’ll help organise it.", text: "I have a new matter. Help me organise what I know and what I need to ask next." },
  { icon: FileText, title: "Make sense of a document", detail: "The details, the gaps, the next steps.", text: "I’d like you to review a document. What should I upload?" },
  { icon: Scale, title: "Find the right sources", detail: "Lebanese law, with links you can check.", text: "ابحث في المصادر عن مستندات تسجيل شركة جديدة في لبنان، واعرض روابط المصادر وما يحتاج مراجعة المحامي." },
];

/** Public route component keeps language and Suspense concerns outside chat state. */
export function BarryChat() { return <LangProvider><ChatHome/></LangProvider>; }

function ChatHome() {
  const { lang } = useT(); const ar = lang === "ar";
  const initialId = useSearchParams().get("case");
  const list = useCaseList();
  const chat = useConversation(initialId, list.refresh);
  const [labels, setLabels] = useState<Record<string, CaseLabel>>({});
  const [draftCategory, setDraftCategory] = useState<CategoryId>('general');
  const [draftTitle, setDraftTitle] = useState('');
  const [organizationError, setOrganizationError] = useState('');
  useEffect(() => {
    const refresh = () => setLabels(readCaseLabels());
    refresh(); window.addEventListener('storage', refresh); window.addEventListener(CATEGORY_EVENT, refresh);
    return () => { window.removeEventListener('storage', refresh); window.removeEventListener(CATEGORY_EVENT, refresh); };
  }, []);
  const [sidebar, setSidebar] = useState(true);
  const [categoryWidth, setCategoryWidth] = useState(260);
  const [detailsWidth, setDetailsWidth] = useState(380);
  const [mobileHistory, setMobileHistory] = useState(false);
  const [inspector, setInspector] = useState(false);
  const [mobileInspector, setMobileInspector] = useState(false);
  const [tab, setTab] = useState<InspectorTab>("sources");
  const [selectedReply, setSelectedReply] = useState<AskSummary | null>(null);
  const [suggestion, setSuggestion] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const progress = useBarryProgress(chat.id ?? "", chat.busy && !!chat.id, true);
  const cases = list.state.status === "ready" ? list.state.data.filter((c) => !isHiddenCase(c, hide)) : [];
  const active = cases.find((c) => c.id === chat.id);
  const latest = chat.last ?? [...chat.messages].reverse().find((m) => m.answer)?.answer ?? null;
  const summary = selectedReply ?? latest;
  const isWelcome = !chat.messages.length && !chat.loading;

  useEffect(() => {
    if (!chat.busy) return;
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [chat.busy]);
  useEffect(() => {
    // Keep the unfolding work in view during execution; show the answer once it arrives.
    if (chat.busy) scroll.current?.scrollTo({ top: 0, behavior: 'smooth' });
    else if (nearBottom.current) end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.messages.length, chat.busy]);

  function select(id: string | null) { chat.select(id); setSelectedReply(null); setMobileHistory(false); setSuggestion(""); nearBottom.current = true; scroll.current?.scrollTo({ top: 0 }); }
  function openDetails(next: InspectorTab, reply: AskSummary | null = latest) { setTab(next); setSelectedReply(reply); setInspector(true); setMobileInspector(window.matchMedia('(max-width: 1279px)').matches); }
  function newCase(category: CategoryId = 'general') { select(null); setDraftCategory(category); setDraftTitle(''); }
  function labelCase(label: CaseLabel) {
    if (chat.id && !saveCaseLabel(chat.id, label)) setOrganizationError('Your browser could not save this category. Enable local storage and try again.');
  }
  const caseLabel = chat.id ? labels[chat.id] : undefined;
  function changeCategory(category: CategoryId) {
    if (chat.id) labelCase({ category, title: caseLabel?.title ?? active?.clientName.replace(/^FAKE\s*/i, '') ?? '' });
    else setDraftCategory(category);
  }
  const history = <ChatSidebar category={chat.id ? caseLabel?.category ?? 'general' : draftCategory} onCategoryChange={changeCategory} cases={cases} labels={labels} onNew={newCase} selected={chat.id} onSelect={select}/>;

  if (list.state.status === "signed-out") return <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-paper p-6"><BarryAvatar size="hero"/><h1 className={`${displaySerif.className} text-4xl`}>Let’s get to work.</h1><p className="text-sm text-ink-muted">Sign in to your office to talk with Barry.</p><Link href="/login?next=%2Fworkspace" className="rounded-xl bg-ink px-6 py-3 text-sm text-white">Sign in</Link></main>;

  return <div className="barry-chat flex h-dvh min-h-0 overflow-hidden bg-paper text-ink">
    <a href="#barry-composer" className="sr-only focus:not-sr-only focus:fixed focus:z-[100] focus:bg-white focus:p-3">Skip to message box</a>
    {sidebar && <ResizablePanel id="case-category-panel" label="Case categories" side="start" width={categoryWidth} onWidthChange={setCategoryWidth} minWidth={220} maxWidth={480} className="hidden shrink-0 flex-col border-e border-line/70 bg-[#f1eee7] md:flex">{history}</ResizablePanel>}
    <Sheet open={mobileHistory} onOpenChange={setMobileHistory}><SheetContent side="left" showCloseButton={true} className="w-[280px] gap-0 bg-paper-deep p-0"><SheetTitle className="sr-only">Case categories</SheetTitle><SheetDescription className="sr-only">Your legal categories and cases.</SheetDescription>{history}</SheetContent></Sheet>
    <main className="relative flex min-w-0 flex-1 flex-col">
      <header className="desk-topbar">
        <button className="chat-icon-button" aria-label={sidebar ? 'Collapse categories' : 'Expand categories'} aria-expanded={sidebar} aria-controls="case-category-panel" title="Toggle categories" onClick={() => { if (window.matchMedia('(min-width: 768px)').matches) setSidebar(!sidebar); else setMobileHistory(!mobileHistory); }}><PanelLeft size={17}/></button>
        <BarryAvatar size="sm" state={chat.busy ? 'reading' : 'idle'} decorative/>
        <input aria-label={ar ? 'اسم الملف' : 'Case name'} dir="auto" placeholder={ar ? 'ملف جديد' : 'New case'} value={chat.id ? caseLabel?.title ?? active?.clientName.replace(/^FAKE\s*/i, '') ?? '' : draftTitle} onChange={(e) => chat.id ? labelCase({ category: caseLabel?.category ?? 'general', title: e.target.value }) : setDraftTitle(e.target.value)} className="desk-case-title"/>
        <LangToggle className="border-0 bg-transparent"/>
        <button onClick={() => newCase()} className="chat-icon-button" aria-label="New case" title="New case"><Plus size={16}/></button>
        <button onClick={() => openDetails('sources')} className="chat-icon-button" aria-label="Sources" title="Sources"><BookOpen size={17}/></button>
        <button className="chat-icon-button" aria-label={inspector ? 'Collapse details panel' : 'Expand details panel'} title="Toggle details" aria-expanded={inspector} aria-controls="case-details-panel" onClick={() => { if (inspector) { setInspector(false); setMobileInspector(false); } else openDetails(tab); }}><PanelRight size={17}/></button>
      </header>
      {organizationError && <p role="alert" className="px-6 text-xs text-danger">{organizationError}</p>}
      <div ref={scroll} onScroll={() => { const el = scroll.current; if (el) nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 150; }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {list.state.status === 'error' && <p role="alert" className="mx-auto max-w-3xl px-6 py-3 text-sm text-danger">{list.state.message} <button onClick={list.retry} className="underline">Retry</button></p>}
        {chat.loading && <div role="status" className="mx-auto max-w-[740px] space-y-5 px-6 py-14"><div className="h-12 w-2/3 animate-pulse rounded-2xl bg-paper-deep"/><div className="h-28 animate-pulse rounded-2xl bg-paper-deep"/><p className="text-xs text-ink-muted">Opening your case…</p></div>}
        {!chat.loading && <div className="desk-work-area"><WorkWeb key={chat.id ?? 'new'} busy={chat.busy} status={chat.status} summary={latest} progress={progress} error={chat.error} request={[...chat.messages].reverse().find((m) => m.role === 'lawyer')?.body} onInspect={() => openDetails('work')}/></div>}
        {isWelcome && <div className="desk-shortcuts">{PROMPTS.map((p, i) => <button key={p.title} onClick={() => setSuggestion(p.text)}><p.icon size={14}/>{ar ? ['ملف جديد', 'راجع مستنداً', 'استكشف المصادر'][i] : ['Organise a case', 'Review a document', 'Explore sources'][i]}<ArrowUpRight size={12}/></button>)}</div>}
        {!chat.loading && chat.messages.length > 0 && <div className="desk-messages w-full space-y-7 px-5 pt-6 pb-6 md:px-7">
          {chat.messages.map((m) => m.role === 'lawyer' ? <div key={m.id} className="flex justify-end"><div className="max-w-[85%] rounded-[22px] rounded-ee-md bg-[#eeeae1] px-5 py-3.5"><p dir="auto" className="whitespace-pre-wrap text-[14px] leading-relaxed">{m.body}</p></div></div> : <article key={m.id} className="group">
            <div className="mb-3 flex items-center gap-2.5"><span className="flex size-8 items-center justify-center rounded-full bg-barry-tint"><BarryAvatar size="sm" decorative/></span><span className="text-[13px] font-semibold">Barry</span><span className="text-[10px] text-ink-muted">{new Date(m.createdAt).toLocaleTimeString(ar ? 'ar-LB' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Beirut' })}</span></div>
            <div className="ps-0 sm:ps-[42px]"><MessageText text={m.body}/>
              {m.answer && <details className="reply-work-map"><summary>{ar ? 'خريطة هذا الطلب' : 'Work map for this request'} · {m.answer.steps.length} {ar ? 'خطوات' : 'steps'}</summary><WorkWeb busy={false} status="" summary={m.answer} progress={null} onInspect={() => openDetails('work', m.answer)}/></details>}
              <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                <button onClick={() => { void navigator.clipboard.writeText(m.body).then(() => { setCopied(m.id); window.setTimeout(() => setCopied(null), 2000); }); }} className="chat-icon-button size-7!" aria-label="Copy answer">{copied === m.id ? <Check className="size-3.5 text-barry"/> : <Copy className="size-3.5"/>}</button>
                {m.answer && <><button onClick={() => openDetails('work', m.answer)} className="rounded-full px-2.5 py-1.5 hover:bg-paper-deep">{ar ? 'وراء العمل' : 'Behind the work'}{m.answer.steps.length ? ` · ${m.answer.steps.length}` : ''}</button>{(m.answer.sources?.length || m.answer.citations.length) ? <button onClick={() => openDetails('sources', m.answer)} className="flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1.5 hover:bg-paper-deep"><BookOpen className="size-3"/>{ar ? 'المصادر' : 'Sources'} · {(m.answer.sources?.length ?? 0) + m.answer.citations.length}</button> : null}{m.answer.artifacts.length > 0 && <button onClick={() => openDetails('drafts', m.answer)} className="rounded-full bg-barry-tint px-2.5 py-1.5 text-barry">{ar ? 'المسودات' : 'View drafts'} · {m.answer.artifacts.length}</button>}</>}
              </div>
            </div>
          </article>)}
          {chat.busy && <div role="status" aria-live="polite" className="flex items-center gap-3 py-2"><BarryAvatar size="md" state="reading"/><div><p className="text-[13px] font-medium text-barry">{progress?.steps.at(-1)?.title ?? chat.status}</p><p className="mt-1 text-[11px] text-ink-muted">{seconds > 20 ? `${seconds}s · I’ll keep my work here as I go.` : 'A little paperwork, a little detective work…'}</p></div><button className="ms-auto text-xs text-ink-muted underline underline-offset-4" onClick={() => openDetails('work')}>See progress</button></div>}
          <div ref={end}/>
        </div>}
      </div>

      <div id="barry-composer" className="desk-composer w-full shrink-0 px-4 pt-2 pb-2 md:px-6">
        {chat.error && <div role="alert" className="mb-3 flex items-start justify-between gap-3 rounded-2xl border border-danger/15 bg-danger-tint/40 px-4 py-3 text-xs leading-relaxed text-danger"><span>{chat.error}</span><button aria-label="Dismiss error" onClick={chat.clearError}><X className="size-4"/></button></div>}
        <ChatComposer busy={chat.busy || list.state.status !== 'ready'} onSend={async (...args) => { setSeconds(0); nearBottom.current = true; const metadata = { category: draftCategory, title: draftTitle.trim() || args[0].slice(0, 75) };
          const sent = await chat.send(...args, metadata);
          return sent; }} initialText={suggestion} onTextUsed={() => setSuggestion('')}/>
      </div>
    </main>
    {inspector && <ResizablePanel id="case-details-panel" label="Sources and work details" side="end" width={detailsWidth} onWidthChange={setDetailsWidth} minWidth={300} maxWidth={600} className="hidden shrink-0 flex-col border-s border-line/70 bg-[#f5f3ed] xl:flex"><ChatInspector tab={tab} setTab={setTab} summary={summary} progress={progress} busy={chat.busy}/></ResizablePanel>}
    <Sheet open={mobileInspector && inspector} onOpenChange={(open) => { setMobileInspector(open); if (!open) setInspector(false); }}><SheetContent side="right" showCloseButton={true} className="w-[min(420px,100vw)] gap-0 bg-paper p-0 sm:max-w-[420px]"><SheetTitle className="sr-only">Behind Barry’s work</SheetTitle><SheetDescription className="sr-only">Recorded steps, source links and drafts for this reply.</SheetDescription><ChatInspector tab={tab} setTab={setTab} summary={summary} progress={progress} busy={chat.busy}/></SheetContent></Sheet>
  </div>;
}
