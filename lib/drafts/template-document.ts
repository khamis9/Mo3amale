// Resolve model field assignments against quoted user text or verified document facts.
// The saved JSON is the draft contract; no generated value becomes verified evidence.
import { z } from 'zod';
import { containsVerbatim } from '../law/library.ts';
import { DOCUMENT_TEMPLATES } from './template-catalog.ts';
export const TemplateInputSchema = z.object({
  template_id: z.string().min(1),
  scope_confirmed: z.literal(true),
  fields: z.array(z.object({ field: z.string(), value: z.string().min(1).max(1000), source: z.enum(['user','document']), quote: z.string().min(1).max(2000), document_id: z.string().optional() }).strict()).max(50),
}).strict();
export type TemplateInput = z.infer<typeof TemplateInputSchema>;
export const TemplateDocumentSchema = z.object({
  version: z.literal(1), caseId:z.uuid(), runId:z.uuid(), templateId:z.string().regex(/^[a-z_]+$/), templateSha256:z.string().regex(/^[a-f0-9]{64}$/), title:z.string(), scope:z.string(),
  status:z.literal('draft_for_review'), isFake:z.literal(true), verified:z.literal(false),
  fields:z.array(z.object({key:z.string(),label:z.string(),required:z.boolean(),value:z.string().nullable(), source:z.enum(['user','document']).nullable(),quote:z.string().nullable(),documentId:z.string().nullable(),reason:z.string().nullable()}).strict()),
  reviewNotes:z.array(z.string()),
}).strict();
export type TemplateDocument = z.infer<typeof TemplateDocumentSchema>;
export interface TemplateEvidence { userTexts: string[]; documents: {id:string;text:string}[] }
/** Deterministic completion avoids another model call after the document already exists. */
export function templateCompletion(draft:TemplateDocument,request:string):string {
  const missing=draft.fields.filter(f=>f.required&&f.value===null),ar=/[\u0600-\u06ff]/.test(request);
  return [ar?`جهزت مسودة: ${draft.title}.`:`I've prepared a draft of ${draft.title}.`,
    ar?'يمكنك تنزيل ملف PDF القابل للتعديل وملف JSON من «المسودات».':'Open View drafts to download the editable PDF and structured JSON.',
    ar?'هذه مسودة تجريبية غير متحقق منها، لمراجعة المحامي. التواقيع والأقسام الرسمية متروكة فارغة.':'This is an unverified FAKE draft for lawyer review. Signatures and official-use sections remain blank.',
    ...(missing.length?[`${ar?'المعلومات التي ما زلت أحتاجها:':'I still need these details:'}\n${missing.map(f=>`- ${f.label}`).join('\n')}`]:[]),
  ].join('\n\n');
}
/** Reject unknown/duplicate fields; unresolved or ungrounded values remain visibly blank. */
export function resolveTemplate(input: TemplateInput, evidence: TemplateEvidence, ids:{caseId:string;runId:string}, sha256:string): TemplateDocument {
  const template = DOCUMENT_TEMPLATES.find(t=>t.id===input.template_id);
  if (!template) throw new Error('Unknown document template.');
  const seen = new Set<string>();
  for(const f of input.fields) {
    if (!template.fields.some(x=>x.key===f.field) || seen.has(f.field)) throw new Error(`Unknown or duplicate template field: ${f.field}`);
    seen.add(f.field);
  }
  return TemplateDocumentSchema.parse({ version:1,...ids, templateId:template.id,templateSha256:sha256,title:template.title,scope:template.scope,status:'draft_for_review',isFake:true,verified:false,
    fields:template.fields.map(f=>{
      const assigned=input.fields.find(x=>x.field===f.key);
      const text = assigned?.source==='document' ? evidence.documents.filter(d=>d.id===assigned.document_id).map(d=>d.text) : evidence.userTexts;
      const grounded=!!assigned && containsVerbatim(assigned.quote,assigned.value) && text.some(t=>containsVerbatim(t,assigned.quote));
      return {key:f.key,label:f.label,required:f.required,value:grounded?assigned!.value:null,source:grounded?assigned!.source:null,quote:grounded?assigned!.quote:null,documentId:grounded&&assigned!.source==='document'?assigned!.document_id??null:null,reason:grounded?null:assigned?'Value could not be matched to the stated source.':'Not supplied.'};
    }),reviewNotes:['FAKE demo draft. Lawyer must review all values, applicability and printed clauses.','User-provided values are assertions, not verified evidence.','Signatures, stamps, official-use sections and selection boxes are left for human completion.'] });
}
