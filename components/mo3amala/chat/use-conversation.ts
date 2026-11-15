"use client"

// Conversation state stays independent of layout; the authenticated browser reads
// history directly so it is never queued behind a long-running server action.
import { useCallback, useEffect, useRef, useState } from "react";
import { getBrowserSupabase } from "@/app/_lib/supabase-browser";
import { startConversation, sendConversation } from "@/app/workspace/actions";
import { getThread, type ThreadMessage } from "@/lib/queries/thread.ts";
import { uploadCaseDocuments } from "../upload-documents";
import { rejectFileReason } from "@/lib/queries/new-case.ts";
import type { ConversationSummary } from "@/lib/agent/conversation.ts";
import { saveCaseLabel, type CaseLabel } from './case-categories';

export function useConversation(initialId: string | null, onCreated: () => void) {
  const [id, setId] = useState(initialId);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [loading, setLoading] = useState(!!initialId);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<ConversationSummary | null>(null);
  const current = useRef(id);
  const sending = useRef(false);
  const generation = useRef(0);
  const draftId = useRef(crypto.randomUUID());
  const skipLoad = useRef(false);

  const select = useCallback((next: string | null) => {
    if (next !== null && next === current.current) return;
    generation.current++;
    current.current = next;
    setId(next); setMessages([]); setLast(null); setError(null); setLoading(!!next);
    draftId.current = crypto.randomUUID();
    window.history.replaceState(null, "", next ? `/workspace?case=${next}` : "/workspace");
  }, []);

  useEffect(() => {
    if (skipLoad.current) { skipLoad.current = false; return; }
    if (!id) return;
    const version = ++generation.current;
    const sb = getBrowserSupabase();
    if (!sb) { queueMicrotask(() => setLoading(false)); return; }
    void getThread(sb, id).then((r) => {
      if (version !== generation.current) return;
      if (r.ok) setMessages(r.value.messages);
      else setError(r.error);
      setLoading(false);
    }).catch(() => { if (version === generation.current) { setError("Couldn't load this conversation. Try selecting it again."); setLoading(false); } });
  }, [id]);

  async function send(text: string, files: File[], work: boolean, label?: CaseLabel): Promise<boolean> {
    if (sending.current || !text.trim()) return false;
    const rejected = files.map((f) => rejectFileReason(f)).find(Boolean);
    if (rejected) { setError(rejected); return false; }
    sending.current = true; setBusy(true); setError(null); setStatus(files.length ? "Getting your documents ready…" : "Looking into it…");
    let target = current.current;
    const question = text.trim();
    try {
      const sb = getBrowserSupabase();
      const session = sb ? await sb.auth.getSession() : null;
      const token = session?.data.session?.access_token;
      if (!sb || !token) throw new Error("Sign in to talk with Barry.");
      if (!target) {
        target = draftId.current;
        const created = await startConversation(token, target, question);
        if (!created.ok) throw new Error(created.error);
        current.current = target;
        // Keep the optimistic first message while the new matter is created.
        generation.current++;
        skipLoad.current = true;
        setId(target);
        if (label && !saveCaseLabel(target, label)) setError('This browser could not save your case category. You can still work on the case.');
        window.history.replaceState(null, "", `/workspace?case=${target}`);
        onCreated();
      }
      const activeId = target;
      if (files.length) {
        const upload = await uploadCaseDocuments(sb, token, target, files, setStatus);
        if (upload.failed.length) throw new Error(upload.failed.join("; "));
      }
      if (current.current === target) setMessages((m) => [...m, { id: crypto.randomUUID(), role: "lawyer", body: question,
        createdAt: new Date().toISOString(), answer: null }]);
      setStatus(work || files.length ? "Reading, checking, and connecting the dots…" : "Putting an answer together…");
      const result = await sendConversation(token, target, question, work || files.length > 0);
      if (!result.ok) throw new Error(result.error);
      if (current.current === activeId) {
        setLast(result.value);
        setMessages((m) => [...m, { id: crypto.randomUUID(), role: "barry", body: result.value.answer,
          createdAt: new Date().toISOString(), answer: result.value }]);
      }
      onCreated();
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : "Something interrupted Barry. Please try again."); return false; }
    finally { sending.current = false; setBusy(false); setStatus(""); }
  }

  return { id, messages, loading, busy, status, error, last, select, send, clearError: () => setError(null) };
}
