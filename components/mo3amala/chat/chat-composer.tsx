"use client"

import { useRef, useState } from "react";
import { ArrowUp, Paperclip, X, FileText, Sparkles } from "lucide-react";
import { useT } from "../i18n";
import { rejectFileReason, MAX_FILES } from "@/lib/queries/new-case.ts";

/** A single always-visible composer; attachments and optional deeper work stay secondary. */
export function ChatComposer({ busy, onSend, initialText, onTextUsed }: {
  busy: boolean; onSend: (text: string, files: File[], work: boolean) => Promise<boolean>;
  initialText: string; onTextUsed: () => void;
}) {
  const { lang } = useT();
  const ar = lang === "ar";
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [work, setWork] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const value = initialText || text;
  async function submit() {
    if (busy || !value.trim()) return;
    const sent = await onSend(value, files, work);
    if (sent) { setText(""); setFiles([]); setWork(false); onTextUsed(); area.current?.focus(); }
  }
  return <div className="w-full">
    {error && <p role="alert" className="mb-2 text-sm text-danger">{error}</p>}
    <div className="rounded-[16px] border border-line bg-surface p-3 shadow-[0_4px_28px_-12px_rgba(45,40,30,0.18)] transition-shadow focus-within:border-ink-muted/50 focus-within:shadow-[0_5px_30px_-12px_rgba(45,40,30,0.25)]">
      {files.length > 0 && <ul className="mb-2 flex flex-wrap gap-2">{files.map((file, i) => <li key={i} className="flex max-w-64 items-center gap-2 rounded-xl bg-paper px-3 py-2 text-xs"><FileText className="size-4 text-barry"/><span className="truncate" dir="auto">{file.name}</span><button type="button" onClick={() => setFiles((f) => f.filter((_, n) => n !== i))} aria-label={`Remove ${file.name}`}><X className="size-3.5"/></button></li>)}</ul>}
      <textarea ref={area} aria-label={ar ? "رسالتك لباري" : "Message Barry"} dir="auto" rows={1} maxLength={4000} value={value}
        onChange={(e) => { if (initialText) onTextUsed(); setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`; }}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); } }}
        placeholder={ar ? "أخبرني بالموضوع. سنرتّب التفاصيل معاً…" : "Tell me what you're working on. We'll take it from here…"}
        className="max-h-44 min-h-10 w-full resize-none border-0 bg-transparent px-2 py-2 text-[15px] leading-relaxed text-ink outline-none placeholder:text-ink-muted/70 focus-visible:outline-none" />
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <input ref={input} type="file" multiple accept="image/png,image/jpeg" className="hidden" onChange={(e) => {
            const selected = Array.from(e.target.files ?? []);
            const rejection = selected.map(rejectFileReason).find(Boolean);
            if (rejection) setError(rejection);
            else if (files.length + selected.length > MAX_FILES) setError(`Attach up to ${MAX_FILES} documents.`);
            else { setFiles((f) => [...f, ...selected]); setError(""); }
            e.target.value = "";
          }}/>
          <button type="button" onClick={() => input.current?.click()} disabled={busy} aria-label={ar ? "إرفاق مستندات" : "Attach documents"} title="Attach JPG or PNG documents" className="chat-icon-button"><Paperclip className="size-[18px]"/></button>
          <button type="button" aria-pressed={work} onClick={() => setWork(!work)} disabled={busy} className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-xs transition-colors ${work ? "bg-barry-tint text-barry" : "text-ink-muted hover:bg-paper"}`} title="Ask Barry to use his document and drafting tools"><Sparkles className="size-3.5"/>{ar ? "عمل معمّق" : "Deep work"}</button>
        </div>
        <button type="button" onClick={() => void submit()} disabled={busy || !value.trim()} aria-label={ar ? "إرسال الرسالة" : "Send message"} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-white transition-all hover:bg-ink/85 disabled:bg-paper-deep disabled:text-ink-muted/50"><ArrowUp className="size-5"/></button>
      </div>
    </div>
    <p className="mt-1.5 text-center text-[11px] text-ink-muted">{ar ? "عين ثانية على الملف. القرار الأخير لك. بيانات تجريبية فقط." : "A second pair of eyes. You make the final call. · FAKE demo data only"}</p>
  </div>;
}
