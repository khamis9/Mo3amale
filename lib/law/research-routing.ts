// Source applicability rules are configuration, applied before excerpts reach the model.
import { z } from 'zod';
import raw from '../../config/research-routing.json' with {type:'json'};
import type { ResearchPassage } from './research.ts';
const Rules=z.array(z.object({when_all:z.array(z.string()),require_title_any:z.array(z.string()),exclude_title_any:z.array(z.string()),reason:z.string()}).strict()).parse(raw);
const matches=(text:string,pattern:string)=>new RegExp(pattern,'iu').test(text.normalize('NFKC'));
/** Keep only topic/community-compatible leads; an excluded hit is never evidence. */
export function routeResearch(query:string,passages:ResearchPassage[]):{passages:ResearchPassage[];warnings:string[]} {
  const applicable=Rules.filter(r=>r.when_all.every(p=>matches(query,p))),warnings=new Set<string>();
  const kept=passages.filter(source=>{
    const rejected=applicable.filter(r=>(r.require_title_any.length&&!r.require_title_any.some(p=>matches(source.title,p)))||r.exclude_title_any.some(p=>matches(source.title,p)));
    for(const rule of rejected) warnings.add(rule.reason);
    return rejected.length===0;
  });
  return {passages:kept,warnings:[...warnings]};
}
