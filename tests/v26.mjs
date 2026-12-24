import test from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import storage from '../app/storage.cjs';
import {copyMix,newTrack,toFreeTrack,checked,ripple,views,upper,baseClip,silence,audible,audibleTrack,serialize,mixFiles,numberOf,addClips} from '../app/mix.mjs';
const wav={name:'测试.wav',key:'W',kind:'audio',duration:10},mp4={name:'画面.mp4',key:'V',kind:'video',duration:12};
const clip=(a,duration,file=mp4,offset=0)=>({a,duration,file,offset,mute:false});

test('top picture covers only its occupied range, revealing the correct underlying frame',()=>{
 const m=copyMix(),v=newTrack(m,'video'),still=newTrack(m,'video');
 const c=clip(2,6),d=clip(4,2);
 v.clips.push(c);still.clips.push(d);
 assert.equal(upper(m,4),d);assert.equal(upper(m,6),c);assert.equal(upper(m,8),null);
 assert.deepEqual(views(m,1,9).map(s=>[s.a,s.b,s.clip]),[[1,2,null],[2,4,c],[4,6,d],[6,8,c],[8,9,null]]);
 still.hidden=true;assert.equal(upper(m,4),c);
 assert.deepEqual(views(m,4,7),[{a:4,b:7,clip:c}]);
 v.hidden=true;assert.equal(upper(m,5),null);
});
test('multiple SOLO switches, explicit mute wins, visibility does not change audio',()=>{
 const m=copyMix(),a=newTrack(m,'audio'),v=newTrack(m,'video');
 const levels=()=>[m,a,v].map(t=>audibleTrack(m,t));
 v.hidden=true;assert.deepEqual(levels(),[true,true,true]);
 a.solo=true;assert.deepEqual(levels(),[false,true,false]);
 m.solo=true;assert.deepEqual(levels(),[true,true,false]);
 a.mute=true;assert.deepEqual(levels(),[true,false,false]);
 assert.equal(numberOf(m,0),'A2');assert.equal(numberOf(m,1),'V2');
});
test('intersections preserve source offsets and do not mute a neighboring cue',()=>{
 const src={parts:[{visual:mp4,a:3,b:17,offset:14}]};
 const c=baseClip(src,{a:6,b:19},8);assert.equal(c.offset,17);assert.equal(c.duration,11);
 const m=copyMix();
 silence(m,6,17,true);silence(m,2,5,true);silence(m,5,7,true);silence(m,5,11,false);
 assert.deepEqual(audible(m,0,20),[{a:0,b:2},{a:5,b:11},{a:17,b:20}]);
 assert.deepEqual(audible(m,12,16),[]);
 assert.deepEqual(audible(m,10,12),[{a:10,b:11}]);
});
test('master insertion splits overlapping layers, ripple preserves source time, undo snapshot is isolated',()=>{
 const m=copyMix();silence(m,3,7,true);
 toFreeTrack(m,clip(2,6,wav,1));toFreeTrack(m,clip(8,1,wav));toFreeTrack(m,clip(4,1,wav));
 assert.equal(m.tracks.length,2);
 const r=checked(ripple(m,5,4),20);
 assert.deepEqual(r.tracks[0].clips.map(c=>[c.a,c.duration,c.offset]),[[2,3,1],[9,3,4],[12,1,0]]);
 assert.deepEqual(r.silent,[{a:3,b:5},{a:9,b:11}]);
 assert.equal(m.tracks[0].clips.length,2);
 assert.equal(serialize(m).tracks[0].clips[0].key,wav.key);
 assert.equal(mixFiles(m).length,3);
});
test('clip insertion respects the end of the master and forbids overlaps',()=>{
 const m=copyMix();const a=newTrack(m,'audio');
 addClips(m,0,[wav],3,5);assert.equal(a.clips[0].duration,2);
 assert.throws(()=>addClips(m,0,[wav],4,5));
 a.clips.push(clip(2,2,wav));assert.throws(()=>checked(m,5));
 a.clips=[clip(0,2)];assert.throws(()=>checked(m,5));
});
test('managed copies de-duplicate matching bytes, preserve colliding originals and reject a directory symlink',async t=>{
 const root=await fs.mkdtemp(path.join(tmpdir(),'sc-managed-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const project=path.join(root,'project.stagecue'),rows=new Map();
 for(const [key,content] of [['one','ABCD'],['two','ABCE'],['three','ABCD']]){
   const file=path.join(root,key);await fs.writeFile(file,content);
   rows.set(key,{file,key,name:'同名.mp4',kind:'video',size:4});
 }
 await storage.adopt(rows,[...rows.keys()],project);
 assert.equal(rows.get('one').file,rows.get('three').file);
 assert.notEqual(rows.get('one').file,rows.get('two').file);
 assert.equal(await fs.readFile(rows.get('two').file,'utf8'),'ABCE');
 assert.equal(await fs.readFile(path.join(root,'one'),'utf8'),'ABCD');
 await storage.adopt(rows,[...rows.keys()],project);
 assert.equal((await fs.readdir(path.join(root,'Media'))).length,2);
 const other=path.join(root,'other');await fs.mkdir(other);
 await fs.symlink(root,path.join(other,'Media'),'junction');
 await assert.rejects(storage.folder(path.join(other,'other.stagecue')));
});
test('WAV header, no-clobber finalization, cancellation and offline fallback',async t=>{
 const root=await fs.mkdtemp(path.join(tmpdir(),'sc-audio-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const project=path.join(root,'test.stagecue'),dir=await storage.folder(project);
 const file=path.join(dir,'cut.mp4'),origin=path.join(root,'cut.mp4');
 await fs.writeFile(file,'test');
 const entries=new Map([['src',{key:'src',file,origin,kind:'video',size:4,name:'cut.mp4'}]]);
 const handlers={};
 const jobs=storage.extraction({handle:(k,v)=>handlers[k]=v,entries,catalog:{lookup:()=>project},
   media:async(file,kind)=>{const row={file,kind,key:'wav',name:path.basename(file),size:(await fs.stat(file)).size};entries.set('wav',row);return {...row}}});
 const open=()=>handlers.wavStart('src','token',48000,2,2);
 const one=await open();assert(jobs.active());await handlers.wavCancel(one);
 assert.equal(jobs.active(),false);assert.deepEqual(await fs.readdir(dir),['cut.mp4']);
 const bad=await open();await assert.rejects(handlers.wavFinish(bad));assert.equal(jobs.active(),false);
 const collision=path.join(dir,'cut - 分离音频.wav');await fs.writeFile(collision,'keep');
 const two=await open();await handlers.wavWrite(two,new Uint8Array(12));
 const {info,fallback}=await handlers.wavFinish(two);
 assert(fallback);assert.equal(info.name,'cut - 分离音频 (2).wav');
 assert.equal(await fs.readFile(collision,'utf8'),'keep');
 const h=await fs.readFile(entries.get('wav').file);
 assert.equal(h.length,56);assert.equal(h.readUInt32LE(24),48000);assert.equal(h.readUInt16LE(34),24);
 assert.equal(h.readUInt16LE(22),2);assert.equal(h.readUInt32LE(40),12);
});


import {withIds} from '../app/music.mjs';
import {splitList} from '../app/assembly.mjs';
import {scene} from '../app/model.mjs';
test('playlist rows receive stable distinct IDs, even for repeated files or invalid legacy IDs',()=>{
 const old=[{key:'a',musicId:'safe_1'},{key:'a',musicId:'safe_1'},{key:'b',musicId:'"<x>'},{key:'c'}];
 const items=withIds(old);
 assert.equal(new Set(items.map(t=>t.musicId)).size,4);
 assert.equal(items[0].musicId,'safe_1');assert.equal(old[3].musicId,undefined);
 assert.ok(items.every(t=>/^[a-zA-Z0-9_-]{1,80}$/.test(t.musicId)));
 assert.deepEqual(withIds(items.toReversed()),items.toReversed());
});
test('splitting a scene does not retrigger the original song on its second half',()=>{
 const c={...scene(0,10,0),musicId:'same'};
 const [left,right]=splitList([c],0,3,25);
 assert.equal(left.musicId,'same');assert.equal(right.musicId,undefined);
});
