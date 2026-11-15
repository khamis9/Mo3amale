import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workMapLayout } from '../../../lib/queries/work-map.ts';
test('all command cards stay inside their canvas at every supported run length',()=>{
  for(let count=0;count<=20;count++) {
    const {width,height,positions}=workMapLayout(count);
    for(const p of positions) {
      assert.ok(p.x-95>=0&&p.x+95<=width,`horizontal clipping at ${count}`);
      assert.ok(p.y-40>=0&&p.y+40<=height,`vertical clipping at ${count}`);
    }
  }
});
