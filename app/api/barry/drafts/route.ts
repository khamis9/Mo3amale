// Downloads are reconstructed from the saved artifact through the user's RLS session.
import { z } from 'zod';
import { requireParalegal } from '../../../_lib/paralegal-session';
import { TemplateDocumentSchema } from '../../../../lib/drafts/template-document.ts';
import { renderTemplatePdf } from '../../../../lib/drafts/template-pdf.ts';

export async function POST(request:Request) {
  const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
  if(!token) return Response.json({error:'Sign in to download drafts.'},{status:401});
  const parsed=z.object({caseId:z.uuid(),runId:z.uuid(),format:z.enum(['pdf','json'])}).strict().safeParse(await request.json().catch(()=>null));
  if(!parsed.success) return Response.json({error:'Invalid draft request.'},{status:400});
  const session=await requireParalegal(token);
  if(!session.ok) return Response.json({error:session.error},{status:403});
  const {caseId,runId,format}=parsed.data;
  const saved=await session.value.client.from('barry_messages').select('detail').eq('case_id',caseId).eq('run_id',runId).eq('role','barry').maybeSingle();
  if(saved.error||!saved.data) return Response.json({error:'Draft not found.'},{status:404});
  const detail=saved.data.detail as {artifacts?:{kind?:string;document?:unknown}[]}|null;
  const document=TemplateDocumentSchema.safeParse(detail?.artifacts?.find(a=>a.kind==='template_document')?.document);
  if(!document.success||document.data.caseId!==caseId||document.data.runId!==runId) return Response.json({error:'Draft not found.'},{status:404});
  const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':`attachment; filename="DRAFT-${document.data.templateId}.${format}"`};
  if(format==='json') return new Response(JSON.stringify(document.data,null,2),{headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
  try {
    const rendered=await renderTemplatePdf(document.data);
    return new Response(Uint8Array.from(rendered.bytes).buffer,{headers:{...headers,'Content-Type':'application/pdf'}});
  } catch { return Response.json({error:'Could not render this draft. The source template may have changed; ask Barry to prepare a new one.'},{status:409}); }
}
