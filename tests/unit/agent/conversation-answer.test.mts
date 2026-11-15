import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ResearchAnswerSchema, boundedReply } from '../../../lib/agent/conversation-answer.ts';
test('a useful reply exceeding 1200 characters remains valid without a repair model call',()=>{
  const text='A substantive explanation. '.repeat(70);
  assert.ok(text.length>1200);
  assert.equal(ResearchAnswerSchema.parse({text,research_notes:[]}).text,text);
  assert.equal(boundedReply(text,[],''),text.trim());
});
test('long prose fits the persisted limit without clipping source quotations or client questions',()=>{
  const note='**Source for review**\n'+'Quoted source text. '.repeat(50),tail='**Client information**\n- Confirm whether two sons is the total or additional.';
  const result=boundedReply('Long paragraph. '.repeat(1300),[note,note,note,note],tail);
  assert.ok(result.length<=10000);
  assert.ok(result.includes(note));assert.ok(result.endsWith(tail));
  assert.match(result,/Long reply shortened/);
});
