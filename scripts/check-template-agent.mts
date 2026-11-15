// Live-provider smoke check with an in-memory FAKE case: no database writes or uploads.
import assert from 'node:assert/strict';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { loadConfig } from '../lib/config/load.ts';
import { liveProviders } from '../lib/llm/providers.ts';
import { askBarry } from '../lib/agent/loop.ts';
import { createMemoryStore } from '../lib/agent/store.ts';
import { ok } from '../lib/result.ts';
const loaded=await loadConfig(path.join(process.cwd(),'config'));
assert.ok(loaded.ok,loaded.ok?'':loaded.error);
const caseId=randomUUID();
const store=createMemoryStore({case:{id:caseId,reference:'FAKE-TEMPLATE-CHECK',clientName:'FAKE demo client',summary:'FAKE drafting test',status:'QUEUED',mo3amleType:null},documents:[],memory:{messages:[{role:'lawyer',body:'Company name: FAKE Cedar. Company activity: FAKE consulting.',createdAt:'',detail:{}}],items:[]}});
store.startRun=async (_id,modelLabel)=>{const id=randomUUID();store.runs.push({id,modelLabel,totals:null});return ok(id);};
store.loadDocumentBytes=async()=>{throw new Error('No scans should be opened.');};
const result=await askBarry(caseId,'Prepare the Beirut company registration application using the supplied PDF template and the company details I already gave. Leave everything else blank. Give me the PDF and JSON for lawyer review.',{config:loaded.value,providers:liveProviders(),store});
if(!result.ok) {console.error(result.error);console.log(JSON.stringify({usage:store.runs[0]?.totals,tools:store.audits.filter(e=>e.eventType==='barry_step').map(e=>e.detail.tool)}));process.exitCode=1;} else {
  const artifact=result.value.artifacts.find(a=>a.kind==='template_document');
  assert.ok(artifact?.kind==='template_document','Agent should select and fill an actual supplied PDF.');
  assert.equal(artifact.document.templateId,'company_registration');
  assert.equal(artifact.document.fields.find(f=>f.key==='company_name')?.value,'FAKE Cedar');
  assert.equal(store.approvals.length,0);assert.equal(store.statusChanges.length,0);
  console.log(JSON.stringify({template:artifact.document.templateId,steps:result.value.steps.map(s=>({tool:s.tool,ok:s.ok})),usage:result.value.usage,answer:result.value.answer},null,2));
}
