import test from 'node:test';
import assert from 'node:assert/strict';
import {following,stepTarget,mainAction} from '../app/transport.mjs';

test('GO prepares only, manual mode starts and resumes the current cue even at the last cue',()=>{
 for(const phase of ['armed','playing','paused','holding']){
   assert.equal(mainAction(false,phase,false,true),'go');
   assert.equal(mainAction(false,phase,false,false),'end');
 }
 assert.equal(mainAction(true,'armed',false,false),'play');
 assert.equal(mainAction(true,'playing',false,false),'pause');
 assert.equal(mainAction(true,'paused',false,false),'resume');
 assert.equal(mainAction(true,'paused',true,false),'repeat');
 assert.equal(mainAction(true,'holding',true,true),'repeat');
});

test('standby navigation and on-air navigation have independent anchors',()=>{
 const s={count:6,current:3,previewCursor:1,manual:false};
 assert.equal(stepTarget(s,-1),0);
 assert.equal(stepTarget(s,1),2);
 assert.equal(stepTarget({...s,manual:true},1),4);
 assert.equal(stepTarget({...s,manual:true,pending:2},-1),1);
 assert.equal(stepTarget({...s,manual:true,pending:0},1),1);
});

test('no wrap at either edge, including single-scene performances',()=>{
 for(const manual of [true,false])for(const count of [1,2,100,4000]){
  assert.equal(stepTarget({count,current:0,manual},-1),null);
  assert.equal(stepTarget({count,current:count-1,manual},1),null);
  assert.equal(following(count-1,count),null);
  if(count>1)assert.equal(following(0,count),1);
 }
});
