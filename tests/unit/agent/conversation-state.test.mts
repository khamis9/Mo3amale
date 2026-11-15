import { test } from "node:test";
import assert from "node:assert/strict";
import { groundedState, previousConversationState, type ConversationState } from "../../../lib/agent/conversation-state.ts";

const prior: ConversationState = { goal: "FAKE matter", facts: [{ key: "client", value: "FAKE Yasser", quote: "FAKE Yasser" }], missing_information: ["Address"], research_needed: false, queries: [] };
test("durable user facts survive outside the recent-turn window and invented facts are dropped", () => {
  const memory = { messages: [{ role: "barry" as const, body: "", createdAt: "", detail: { matterState: prior } }], items: [] };
  const next = groundedState({ ...prior, facts: [{ key: "capital", value: "3k dollars", quote: "3k dollars" }, { key: "nationality", value: "Lebanese", quote: "Lebanese" }] }, memory, "3k dollars");
  assert.equal(next.facts.length, 2);
  assert.equal(next.facts[0].value, "FAKE Yasser");
  assert.equal(next.facts.some((f) => f.key === "nationality"), false);
  assert.equal(previousConversationState(memory)?.goal, "FAKE matter");
});
test('a quoted relationship map keeps client and deceased separate; invented people and edges are rejected',()=>{
  const text='FAKE client has two brothers. His dad passed away.';
  const plan:ConversationState={...prior,people:[{id:'client',role:'client',label:'Living client',quote:'FAKE client has two brothers.'},{id:'dad',role:'deceased',label:"Client’s father",quote:'His dad passed away.'},{id:'invented',role:'other',label:'Invented daughter',quote:'He had a daughter.'}],relationships:[{subject:'client',relation:'child_of',object:'dad',quote:'His dad passed away.'},{subject:'invented',relation:'child_of',object:'dad',quote:'He had a daughter.'}],ambiguities:['Two brothers plus client differs from later two sons.']};
  const state=groundedState(plan,{messages:[],items:[]},text);
  assert.equal(state.people?.find(p=>p.role==='deceased')?.id,'dad');
  assert.equal(state.people?.find(p=>p.role==='client')?.id,'client');
  assert.equal(state.people?.length,2);assert.equal(state.relationships?.length,1);
});
