"use client"

import { useId, useState } from 'react';
import { Check, CircleAlert, ArrowUpRight, Minus, Plus, Maximize2, Clock3 } from 'lucide-react';
import type { AskSummary } from '@/lib/agent/loop.ts';
import type { Progress } from '@/lib/queries/progress.ts';
import { workMapLayout } from '@/lib/queries/work-map.ts';
import { BarryAvatar } from '../barry-avatar';
import { useT } from '../i18n';

type WorkNode={id:string;title:string;detail:string;tool:string;state:'done'|'failed'|'working'|'paused'};

/** SVG draws links; accessible HTML cards avoid foreignObject clipping and scaled-down text. */
export function WorkWeb({busy,status,summary,progress,onInspect,request='',error=null}:{
  busy:boolean;status:string;summary:AskSummary|null;progress:Progress|null;onInspect:()=>void;request?:string;error?:string|null;
}) {
  const {lang}=useT(),ar=lang==='ar',marker=useId().replaceAll(':','');
  const [selected,setSelected]=useState<string|null>(null),[zoom,setZoom]=useState(1);
  const steps=busy||error?progress?.steps??[]:summary?.steps??[];
  const nodes:WorkNode[]=steps.map((step,i)=>({id:`step-${i}`,title:step.title,detail:('error' in step&&step.error?`${step.error}\n`:'')+step.why,tool:step.tool,state:step.ok?'done':'failed'}));
  if(busy) nodes.push({id:'working',title:ar?'باري يعمل…':'Barry is working…',detail:status,tool:'In progress',state:'working'});
  else if(error) nodes.push({id:'error',title:ar?'تعذر إكمال الطلب':'Request interrupted',detail:error,tool:'Needs attention',state:'failed'});
  else if(summary) nodes.push({id:'answer',title:summary.stopped==='step_limit'?'Partial findings':ar?'الإجابة جاهزة':'Answer prepared',detail:summary.stopped==='step_limit'?'The work is incomplete.':'Ready for your review. Human verification is still required.',tool:'Response',state:summary.stopped==='step_limit'?'paused':'done'});
  const {width,height,center,positions,rings}=workMapLayout(nodes.length);
  const focused=nodes.find(n=>n.id===selected)??nodes.at(-1);
  return <section className="work-web" aria-label={ar?'خريطة عمل باري':'Barry’s work map'}>
    <div className="web-toolbar"><h2>{ar?'خريطة العمل':'Work map'}<span>{steps.length} {ar?'خطوات مسجلة':'recorded steps'}</span></h2><div className="web-controls">
      <button onClick={()=>setZoom(z=>Math.max(.6,+(z-.2).toFixed(1)))} disabled={zoom<=.6} aria-label="Zoom out work map"><Minus size={14}/></button>
      <button onClick={()=>setZoom(1)} aria-label="Fit work map"><Maximize2 size={14}/></button>
      <button onClick={()=>setZoom(z=>Math.min(2,+(z+.2).toFixed(1)))} disabled={zoom>=2} aria-label="Zoom in work map"><Plus size={14}/></button>
      <button className="web-details-button" onClick={onInspect}>{ar?'التفاصيل':'Details'}<ArrowUpRight size={13}/></button>
    </div></div>
    <div className="web-canvas" tabIndex={0} role="region" aria-label="Scrollable work diagram">
      <div className="web-diagram" style={{width:`${zoom*100}%`,minWidth:780*zoom,height:height*zoom}}>
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="web-links" aria-hidden="true">
          <defs><marker id={marker} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6" fill="#5d7955"/></marker></defs>
          <g className="web-silk" fill="none">{Array.from({length:rings*2},(_,ring)=><ellipse key={ring} cx={center.x} cy={center.y} rx={145+ring*85} ry={65+ring*60}/>)}{positions.map((p,i)=><path key={i} d={`M${center.x},${center.y}L${p.x},${p.y}`}/>)}</g>
          <g fill="none" className="web-sequence">{positions.slice(1).map((p,i)=><path key={i} markerEnd={`url(#${marker})`} d={`M${positions[i].x},${positions[i].y} Q${center.x},${center.y} ${p.x},${p.y}`}/>)}</g>
        </svg>
        <div className="web-center web-barry"><BarryAvatar size="xl" state={busy?'reading':'idle'} decorative/><strong>Barry</strong><span>{busy?'Connecting the dots':'Every step, in view'}</span></div>
        {nodes.map((node,i)=><div key={node.id} className="web-node-position" style={{left:`${positions[i].x/width*100}%`,top:`${positions[i].y/height*100}%`}}><button className={`web-knot web-knot-${node.state} ${focused?.id===node.id?'web-knot-selected':''}`} aria-label={`${i+1}. ${node.title}. ${node.state}`} aria-pressed={focused?.id===node.id} onClick={()=>setSelected(node.id)}>
          <span className="web-knot-state">{node.state==='done'?<Check size={14}/>:node.state==='failed'?<CircleAlert size={14}/>:<Clock3 size={14}/>}</span><span className="web-knot-text"><span>{String(i+1).padStart(2,'0')} · {node.tool.replaceAll('_',' ')}</span><strong dir="auto">{node.title}</strong></span>
        </button></div>)}
      </div>
    </div>
    <div className="web-caption" aria-live="polite"><div className="min-w-0"><p dir="auto">{focused?.title??'Send a request. The map unfolds as Barry works.'}</p><span dir="auto">{focused?.detail||request||'Each numbered card is a recorded step. Select one to see its result.'}</span></div><span className={`web-state web-state-${focused?.state??'idle'}`}>{busy?'Working':error?'Interrupted':summary?.stopped==='step_limit'?'Incomplete':summary?'For review':'Ready'}</span></div>
  </section>;
}
