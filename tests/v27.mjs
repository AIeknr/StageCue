import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reorder,trimCue} from '../app/splice.mjs';
import {scene} from '../app/model.mjs';
import {copyMix,checked} from '../app/mix.mjs';
import {createRequire} from 'node:module';
import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const {deepEqual:eq}=assert;
const video={key:'v',kind:'video'},audio={key:'a',kind:'audio'},wave=Array.from({length:12},(_,i)=>i);
function setup(){
 const src={duration:12,video,audio,fps:25,mix:copyMix()};
 const cues=[{...scene(1,4,1),cover:2,musicId:'song'},scene(5,11,2)];
 src.mix.silent=[{a:3,b:7}];
 src.mix.tracks=[{kind:'audio',solo:true,clips:[{a:2,duration:6,offset:3,file:audio,mute:true}]}];
 return {src,cues};
}
test('moving a cue keeps source offsets, gap material, cover, music, overlay slices, silence and waveform aligned',()=>{
 const {src,cues}=setup();
 const out=reorder(src,cues,wave,1,0);
 eq(out.cues.map(c=>[c.id,c.a,c.b]),[[2,1,7],[1,8,11]]);
 eq([out.cues[1].cover,out.cues[1].musicId],[9,'song']);
 eq(out.wave,[0,5,6,7,8,9,10,4,1,2,3,11]);
 eq(out.parts.map(p=>[p.offset,p.duration]),[[0,1],[5,6],[4,1],[1,3],[11,1]]);
 eq(out.mix.silent,[{a:1,b:3},{a:7,b:8},{a:10,b:11}]);
 eq(out.mix.tracks[0].clips.map(c=>[c.a,c.duration,c.offset]),[[1,3,6],[7,1,5],[9,2,3]]);
 assert(out.mix.tracks[0].solo&&out.mix.tracks[0].clips.every(c=>c.mute));
 eq(src.mix.silent,[{a:3,b:7}]);eq(cues[0].a,1);
 const back=reorder({...src,parts:out.parts,mix:out.mix},out.cues,out.wave,0,1);
 eq(back.wave,wave);eq(back.parts.length,1);
});
test('trim one cue across two source files, shifting the rest of the timeline once',()=>{
 const {src,cues}=setup();
 src.parts=[{visual:video,duration:2,offset:8},{audio,duration:10,offset:16}];
 const out=trimCue(src,cues,wave,0,{a:1.5,b:2.5});
 eq(out.parts.map(p=>[p.offset,p.duration]),[[8,1],[9.5,.5],[16,.5],[18,8]]);
 eq(out.cues.map(c=>[c.a,c.b]),[[1,2],[3,9]]);
 eq(out.cues[0].cover,1.5);eq(out.mix.tracks[0].clips.map(c=>[c.a,c.duration,c.offset]),[[1.5,.5,3],[2,4,5]]);
 eq(out.wave.length,10);checked(out.mix,10);
 assert.throws(()=>trimCue(src,cues,wave,0,{a:-1,b:2}));assert.throws(()=>trimCue(src,cues,wave,0,{a:2,b:2}));
});
test('cutting an entire scene retains gaps, prevents deleting the final cue',()=>{
 const {src,cues}=setup(),out=trimCue(src,cues,wave,0,{remove:true});
 eq(out.wave,[0,4,5,6,7,8,9,10,11]);eq(out.cues[0].a,2);
 assert.throws(()=>trimCue(src,[cues[0]],wave,0,{remove:true}));
});
test('reordering older list-only projects also conforms their timeline, including non-integer frame boundaries',()=>{
 const src={duration:99.91,video,fps:29.97,mix:copyMix()};
 const cues=Array.from({length:57},(_,i)=>scene(i*1.753,i*1.753+1.50,i));
 const o=reorder(src,cues.reverse(),[],0,3);
 eq(o.cues[3].id,56);eq(o.cues[0].id,55);
 assert(Math.abs(o.parts.reduce((s,p)=>s+p.duration,0)-src.duration)<1e-8);
 assert(o.cues.every((c,i)=>!i||c.a>=o.cues[i-1].b));
});
test('tray toggles hiding, restore, release projection and explicit quit with a Windows tray adapter',()=>{
 const app=new EventEmitter(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'xdd-tray-'));
 app.getPath=()=>dir;
 const saved=Object.getOwnPropertyDescriptor(process,'platform');
 let tray,items,open=true,closed=false,active=true;
 const handlers={};
 class Tray extends EventEmitter{
  constructor(){super();tray=this}
  isDestroyed(){return false} setToolTip(){} setContextMenu(m){items=m}
 }
 try{
  Object.defineProperty(process,'platform',{value:'win32'});
  const win={hide(){open=false},show(){open=true},focus(){},isDestroyed:()=>false,isMinimized:()=>false,close(){closed=!ctrl.hide()}};
  const ctrl=createRequire(import.meta.url)('../app/tray.cjs')({app,Tray,Menu:{buildFromTemplate:v=>v},nativeImage:{createFromPath:()=>({isEmpty:()=>false,resize:()=>1})},name:'响当当ProMax',win,handle:(k,f)=>handlers[k]=f,active:()=>active,withdraw:()=>{active=false}});
  assert(items[2].checked);assert(ctrl.hide());assert(!open&&active);tray.emit('click');assert(open);
  items[2].click({checked:false});assert(!ctrl.hide());handlers.background();assert(!open&&active);tray.emit('click');assert(open);
  items[2].click({checked:true});assert(ctrl.hide());assert(!open&&active);items[4].click();assert(!active);items[5].click();assert(closed);
 }finally{Object.defineProperty(process,'platform',saved);fs.rmSync(dir,{recursive:true,force:true})}
});
