import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeResearch } from '../../../lib/law/research-routing.ts';
import { createLegalResearch } from '../../../lib/law/research.ts';
const passages=[{id:'wrong-community',title:'قانون الأرث لغير المحمديين · المادة 15',text:'Unrelated rule'},{id:'wrong-topic',title:'قانون التجارة البحرية · المادة 2',text:'Ships'},{id:'right-reference',title:'إرث جعفري · طبقات القرابة',text:'Reference lead'}];
test('Shia inheritance never receives non-Muslim inheritance rules or maritime matches',()=>{
  const result=routeResearch('الإرث الشيعي الجعفري في لبنان',passages);
  assert.deepEqual(result.passages.map(p=>p.id),['right-reference']);
  assert.equal(result.warnings.length,2);
  assert.equal(routeResearch('inheritance of a non-Muslim in Lebanon',passages).passages.some(p=>p.id==='wrong-community'),true);
});
test('catalog recovery explicitly reports local index failure and retains primary-reference scope',async()=>{
  const search=createLegalResearch({url:'http://127.0.0.1:4318/search',fetcher:(async()=>{throw new Error('private upstream payload');}) as typeof fetch})!;
  const result=await search('الإرث الجعفري للزوجتين والأبناء');
  assert.ok(result.ok);
  assert.equal(result.value.retrievalStatus,'unavailable');
  assert.equal(result.value.passages.length,2);
  assert.ok(result.value.warnings?.some(w=>/unavailable/.test(w)));
  assert.ok(result.value.passages.every(p=>p.scope?.includes('not Lebanese legislation')));
  assert.doesNotMatch(JSON.stringify(result),/private upstream/);
});
