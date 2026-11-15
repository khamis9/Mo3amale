"use client"

import { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import type { TemplateDocument } from '@/lib/drafts/template-document.ts';
import { getBrowserSupabase } from '@/app/_lib/supabase-browser';

/** Saved draft contract and authenticated document downloads, beside the conversation. */
export function TemplateDraft({document}:{document:TemplateDocument}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const filled=document.fields.filter(f=>f.value!==null),missing=document.fields.filter(f=>f.value===null);
  async function download(format:'pdf'|'json') {
    setBusy(true);setError('');
    try {
      const session=await getBrowserSupabase()?.auth.getSession();
      const token=session?.data.session?.access_token;
      if(!token) throw new Error('Sign in to download this draft.');
      const response=await fetch('/api/barry/drafts',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({caseId:document.caseId,runId:document.runId,format})});
      if(!response.ok) { const result=await response.json();throw new Error(result.error??'Download failed.'); }
      const url=URL.createObjectURL(await response.blob());
      const link=window.document.createElement('a');link.href=url;link.download=`DRAFT-${document.templateId}.${format}`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(e) {setError(e instanceof Error?e.message:'Download failed.');} finally{setBusy(false);}
  }
  return <section className="rounded-2xl border border-line bg-surface p-4">
    <FileText className="mb-3 size-5 text-barry"/><h3 dir="auto" className="text-sm font-semibold">{document.title}</h3>
    <p className="mt-2 text-xs text-warn">FAKE draft · lawyer review required</p>
    <p className="mt-3 text-xs leading-relaxed text-ink-muted">{document.scope}</p>
    <p className="mt-3 text-xs">{filled.length} fields filled · {missing.length} left blank</p>
    <div className="mt-4 flex flex-wrap gap-2">{(['pdf','json'] as const).map(format=><button key={format} disabled={busy} onClick={()=>void download(format)} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs hover:bg-paper disabled:opacity-50"><Download className="size-3.5"/>{busy?'Preparing…':`Download ${format.toUpperCase()}`}</button>)}</div>
    {error&&<p role="alert" className="mt-3 text-xs text-danger">{error}</p>}
    {missing.length>0&&<details className="mt-4 text-xs"><summary className="cursor-pointer">Missing information</summary><ul className="mt-2 list-disc space-y-1 ps-4">{missing.map(f=><li key={f.key}>{f.label}{f.required?' *':''}</li>)}</ul></details>}
    <details className="mt-4 text-xs"><summary className="cursor-pointer">Fields & sources</summary><div className="mt-3 space-y-3">{filled.map(f=><div key={f.key}><p className="font-medium">{f.label}</p><p dir="auto">{f.value}</p><p className="text-ink-muted">{f.source==='user'?'User supplied · unverified':'Document quote · lawyer review required'}</p></div>)}</div><pre dir="ltr" className="mt-4 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-paper p-3 text-[10px]">{JSON.stringify(document,null,2)}</pre></details>
  </section>;
}
