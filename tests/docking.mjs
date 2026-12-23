import test from 'node:test';
import assert from 'node:assert/strict';
import {preset,sizeTree,valid,dock,snapped,ids,direction} from '../app/docking.mjs';
function check(l,w,h){
 const boxes=Object.values(l.boxes);
 for(let i=0;i<boxes.length;i++){
   const r=boxes[i];assert(r.w>0&&r.h>0&&r.x>=0&&r.y>=0&&r.x+r.w<=w&&r.y+r.h<=h);
   for(const b of boxes.slice(i+1))assert(r.x>=b.x+b.w||b.x>=r.x+r.w||r.y>=b.y+b.h||b.y>=r.y+r.h);
 }
}
for(const mode of ['edit','show']){
 test(mode+' 无重叠、无越界、面板不会丢失',()=>{
  const base=preset(mode);
  for(const [w,h,g] of [[862,444,7],[1170,600,10],[1500,850,13],[3400,1300,13]]){
   check(sizeTree(base,mode,w,h,g),w,h);
   for(const a of ids(base))for(const b of ids(base))for(const edge of ['left','right','top','bottom','center']){
    const t=dock(base,a,b,edge);
    assert(valid(t,mode));
    const result=sizeTree(t,mode,w,h,g);
    if(result)check(result,w,h);
   }
  }
 });
}
test('中心与边缘识别，分栏临界值自动吸附，拒绝无效布局',()=>{
 assert.equal(direction(.5,.5),'center');assert.equal(direction(.01,.4),'left');
 assert.equal(direction(.8,.99),'bottom');
 const handle={node:{base:.32},space:900,lo:200,hi:750};
 assert.equal(snapped(handle,455),.5);
 assert.equal(snapped(handle,20),200/900);
 assert(!valid({axis:'x',k:.5,a:'program',b:'program'},'show'));
});
