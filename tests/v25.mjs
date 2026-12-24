import test from 'node:test';
import assert from 'node:assert/strict';
import {clock,nextTrack} from '../app/music.mjs';
import {preset,sizeTree,upgradeShow,valid} from '../app/docking.mjs';
import {makeScrubber} from '../app/scrub.mjs';

test('A track stops by default. Only continuous mode advances, repeat stays local',()=>{
 assert.equal(nextTrack(-1,0,2),null);
 assert.equal(nextTrack(0,3,0),null);
 assert.equal(nextTrack(0,3,1),1);
 assert.equal(nextTrack(2,3,1),null);
 assert.equal(nextTrack(0,1,1),null);
 assert.equal(nextTrack(0,1,2),0);
 assert.equal(nextTrack(2,3,2),2);
});

test('Music time labels agree for fractional metadata, long tracks, short tracks and end',()=>{
 assert.deepEqual(clock(0,60.002),{elapsed:'00:00',total:'01:00',left:'01:00'});
 assert.deepEqual(clock(18.55,60.002),{elapsed:'00:18',total:'01:00',left:'00:42'});
 assert.deepEqual(clock(60.002,60.002),{elapsed:'01:00',total:'01:00',left:'00:00'});
 assert.deepEqual(clock(3600,3601.08),{elapsed:'01:00:00',total:'01:00:01',left:'00:01'});
 assert.equal(clock(.11,.3).left,'00:01');
 assert.equal(clock(0,0).left,'00:00');
});

test('2.4 swaps and splits survive adding the right dock once',()=>{
 const tree=preset('show');
 tree.a.a.b=tree.a.a.b.a;
 Object.assign(tree.a.a.b.a,{a:'preview',b:'program',k:.45});
 assert.equal(valid(tree,'show',true),true);
 const migrated=upgradeShow(tree);
 assert(valid(migrated,'show'));
 assert.equal(migrated,upgradeShow(migrated));
 for(const [w,h] of [[865,480],[1880,960]]){
  const {boxes:b}=sizeTree(migrated,'show',w,h,6);
  assert(b.preview.x<b.program.x&&b.preview.w<b.program.w);
  assert(b.music.x>b.program.x&&b.music.x>b.prompt.x);
  assert.equal(b.music.y,b.preview.y);
  assert.equal(b.music.y+b.music.h,b.prompt.y+b.prompt.h);
  assert.equal(b.timeline.w,w);
 }
});

test('Decode one request, retain newest target, suppress obsolete and canceled frames',async()=>{
 const jobs=[],painted=[],src={},a={},b={};
 const scrub=makeScrubber({
   read:(_,at)=>new Promise(done=>jobs.push({done,at})),
   display:f=>painted.push(f),valid:s=>s===src,nearby:()=>null
 });
 for(let i=0;i<100;i++)scrub.move(src,i,a);
 assert.equal(jobs.length,1);
 jobs[0].done('visible while moving');await Promise.resolve();
 assert.equal(jobs[1].at,99);
 scrub.move(src,101,b);
 jobs[1].done('old scene');await Promise.resolve();
 assert.equal(jobs[2].at,101);
 scrub.move(src,100,b);
 jobs[2].done('old direction');await Promise.resolve();
 assert.equal(jobs[3].at,100);
 scrub.cancel();jobs[3].done('released');await Promise.resolve();
 assert.deepEqual(painted,['visible while moving']);
});

test('Filmstrip is immediate and idle seek refines with source resolution',async()=>{
 const painted=[],src={};
 const scrub=makeScrubber({read:async(_,at,w)=>[at,w],display:f=>painted.push(f),valid:s=>s===src,nearby:()=>'proxy'});
 scrub.move(src,13,{});
 assert.deepEqual(painted,['proxy']);
 await new Promise(r=>setTimeout(r,170));scrub.cancel();
 assert.deepEqual(painted,['proxy',[13,720],[13,undefined]]);
});

