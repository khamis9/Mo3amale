// Tolerant prose length, strict source structure. Keep persisted replies within the message limit.
import { z } from 'zod';
export const ResearchAnswerSchema = z.object({
  text:z.string().min(1).max(24000),
  research_notes:z.array(z.object({source_id:z.string(),quote:z.string().min(4).max(1200),label:z.string().max(160).optional()}).strict()).max(4).default([]),
}).strict();
/** Prose length alone never discards the work; source quotes are kept whole or omitted whole. */
export function boundedReply(text:string,sections:string[],tail:string):string {
  const max=10000,reserve=tail.length+200;
  const chosen:string[]=[];let used=0;
  for(const section of sections) if(used+section.length<=Math.max(0,max-reserve-2500)) {chosen.push(section);used+=section.length+2;}
  const budget=Math.max(1000,max-reserve-used);
  let prose=text.trim();
  if(prose.length>budget) {
    const cut=prose.slice(0,budget-110),boundary=Math.max(cut.lastIndexOf('\n\n'),cut.lastIndexOf('. '));
    prose=cut.slice(0,boundary>cut.length*.6?boundary+1:cut.length).trimEnd()+'\n\n[Long reply shortened; source notes and outstanding questions are preserved below.]';
  }
  return [prose,...chosen,tail].filter(Boolean).join('\n\n');
}
