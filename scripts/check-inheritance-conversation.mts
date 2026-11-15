// Replay the reported failed follow-up against the configured provider with an in-memory FAKE matter.
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadConfig } from '../lib/config/load.ts';
import { liveProviders } from '../lib/llm/providers.ts';
import { createMemoryStore } from '../lib/agent/store.ts';
import { quickConversation } from '../lib/agent/conversation.ts';
import { createLegalResearch } from '../lib/law/research.ts';
import { ConversationStateSchema } from '../lib/agent/conversation-state.ts';
const config=await loadConfig(path.join(process.cwd(),'config'));assert.ok(config.ok);
const original='the client is a shia man with 2 brothers , his dad passed away and he was married to two woman including his Mom, whats the inheritance';
const badAnswer='I can help structure the inheritance calculation for this Shia male decedent.\nClient information to confirm:\n- Are the 2 brothers full brothers (same father and mother), paternal half-brothers, or maternal half-brothers?\n- Does the decedent have any children (sons or daughters)?\n- Is the father alive or deceased?\n- Are there any other living parents or siblings?';
const store=createMemoryStore({case:{id:'fake-inheritance',reference:'FAKE-INHERITANCE',clientName:'FAKE demo client',summary:original,status:'QUEUED',mo3amleType:null},documents:[],memory:{messages:[{role:'lawyer',body:original,createdAt:'',detail:{}},{role:'barry',body:badAnswer,createdAt:'',detail:{}}],items:[]}});
const result=await quickConversation('fake-inheritance','- Yes full brothers\n- two sons\n- deceased ofcourse,\n- No',{config:config.value,providers:liveProviders(),store,legalResearch:createLegalResearch({url:process.env.RAG_RETRIEVAL_URL})});
if(!result.ok) {console.error(result.error);console.log(JSON.stringify({usage:store.runs[0]?.totals}));process.exitCode=1;} else {
  const state=ConversationStateSchema.parse(store.messages.at(-1)?.detail.matterState);
  assert.match(state.people?.find(p=>p.role==='deceased')?.label??'',/father|dad/i,'The father is the deceased.');
  assert.ok(state.people?.some(p=>p.role==='client'),'Client remains distinct.');
  assert.ok(state.ambiguities?.some(a=>/two|three|2|3/i.test(a)),'Conflicting child counts need clarification.');
  assert.ok(result.value.sources.some(s=>s.url?.includes('sistani.org')),'Primary religious references should be discoverable.');
  assert.ok(!result.value.sources.some(s=>/لغير المحمديين|بحري/.test(s.title)),'Inapplicable sources must be excluded.');
  assert.ok(result.value.answer.length<=10000);
  console.log(JSON.stringify({people:state.people,ambiguities:state.ambiguities,missing:state.missing_information,steps:result.value.steps,usage:result.value.usage,answer:result.value.answer},null,2));
}
