import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {chord,profiles} from '../app/keys.mjs';
import {addMarker,insertParts,tidyThumb,spliceWave} from '../app/assembly.mjs';
import {scene} from '../app/model.mjs';
import {exportFolder,verifyFolder,clean} from '../app/travel.cjs';

test('five shortcut profiles have distinct actions, Cmd/Ctrl and shifted punctuation',()=>{
 assert.equal(Object.keys(profiles).length,5);
 for(const map of Object.values(profiles)){
  assert.equal(Object.keys(map).length,19);assert.equal(new Set(Object.values(map)).size,19);
 }
 assert.equal(chord({key:'B',metaKey:true}),profiles['剪映'].split);
 assert.equal(chord({key:'k',ctrlKey:true}),profiles['Premiere Pro'].split);
 assert.equal(chord({key:'+',code:'Equal',shiftKey:true}),'=');
 assert.equal(chord({key:'†',code:'KeyT',altKey:true}),'alt+t');
 assert.equal(chord({key:'Control',ctrlKey:true}),'');
});

test('manual marker splits without moving the cover, edits at start, rejects overlap',()=>{
 const rows=[{...scene(0,10,0),cover:7,end:'auto'},scene(10,15,1)];
 const {list,index}=addMarker(rows,0,4,25,{name:'第二景',actor:'甲',line:'开门'},15);
 assert.equal(index,1);assert.equal(list[0].end,'hold');assert.equal(list[0].cover,undefined);
 assert.equal(list[1].cover,7);assert.equal(list[1].name,'第二景');assert.equal(list[1].actor,'甲');
 assert.equal(list[1].a,4);assert.equal(list[1].end,'auto');
 const edit=addMarker(list,1,4,25,{b:7},15);
 assert.equal(edit.list.length,3);assert.equal(edit.list[1].cover,undefined);
 assert.throws(()=>addMarker(list,1,4,25,{b:10.1},15),/重叠/);
 assert.equal(rows[0].cover,7);assert.equal(rows[0].b,10);
 assert.equal(tidyThumb({...rows[0],cover:Infinity}).cover,undefined);
});

test('insert at cue boundary keeps source offsets, order, IDs and covers after repeated insertions',()=>{
 const src={duration:10,fps:25,parts:[{visual:'v',audio:'a',duration:10,offset:5}]};
 const cues=[{...scene(4,10,7),cover:8},scene(0,4,4)];
 const add={parts:[{visual:'img',duration:3}],cues:[scene(0,3,0)]};
 assert.throws(()=>insertParts(src,cues,add,2,0),/分幕/);
 const a=insertParts(src,cues,add,4,0);
 assert.deepEqual(a.parts.map(p=>[p.duration,p.offset||0]),[[4,5],[3,0],[6,9]]);
 assert.deepEqual(a.cues.map(c=>[c.a,c.b,c.id]),[[4,7,8],[7,13,7],[0,4,4]]);
 assert.equal(a.cues[1].cover,11);
 const b=insertParts({...src,parts:a.parts,duration:13},a.cues,add,7,1);
 assert.equal(b.parts.at(-1).offset,9);
 assert.equal(b.cues[2].cover,14);assert.equal(cues[0].cover,8);
});

test('waveform insertion preserves surrounding peaks and aligns incoming silence',()=>{
 const w=spliceWave([10,30,100,50],4,[0,2],2,2);
 assert.equal(w.length,600);assert.deepEqual([50,150,250,350,450,550].map(i=>w[i]),[10,30,0,2,100,50]);
 assert.equal(spliceWave([30],3600,[80],600,3600).length,65000);
});

async function fixture(t){
 const parent=await fs.mkdtemp(path.join(os.tmpdir(),'stagecue-'));
 t.after(()=>fs.rm(parent,{recursive:true,force:true}));
 const entries=new Map();
 for(const id of ['a','b']){
  const file=path.join(parent,id);await fs.writeFile(file,id.repeat(3));
  entries.set(id,{file,size:3,name:'音效.wav'});
 }
 const controller=new AbortController();
 return {parent,entries,format:(doc,ref)=>({media:{items:doc.keys.map(ref)}}),doc:{name:'晚场 *?',keys:['a','b','a']},signal:controller.signal,controller,progress:()=>{}};
}
test('portable folder disambiguates same names and deduplicates sources, no host paths or overwrite',async t=>{
 const opts=await fixture(t);
 const first=await exportFolder(opts),second=await exportFolder(opts);
 assert.notEqual(first.folder,second.folder);assert.equal(first.count,2);assert.equal(first.total,6);
 const text=await fs.readFile(first.file,'utf8');assert(!text.includes(opts.parent));
 const {items}=JSON.parse(text).media;assert.deepEqual(items[0],items[2]);assert.notEqual(items[0].path,items[1].path);
 assert.equal(clean('CON.txt'),'Xdd ProMax');assert.equal(clean('a/b:c?. '),'a_b_c_');
 assert.deepEqual(await verifyFolder(first.file,opts.progress,opts.signal),{bad:[],count:2});
});

test('detect same-size corruption, missing file and incomplete checksum manifest',async t=>{
 const opts=await fixture(t),out=await exportFolder(opts);
 const dir=path.join(out.folder,'Media'),files=(await fs.readdir(dir)).sort();
 await fs.writeFile(path.join(dir,files[0]),'xyz');await fs.unlink(path.join(dir,files[1]));
 assert.deepEqual((await verifyFolder(out.file,opts.progress,opts.signal)).bad,files);
 const manifest=path.join(out.folder,'SHA256SUMS.txt');
 await fs.writeFile(manifest,(await fs.readFile(manifest,'utf8')).split('\n')[0]);
 await assert.rejects(verifyFolder(out.file,opts.progress,opts.signal),/不一致/);
});

test('cancelled and failed copies leave no partial folder or changed original',async t=>{
 const opts=await fixture(t);
 assert.equal(await exportFolder({...opts,progress:()=>opts.controller.abort()}),null);
 assert.deepEqual((await fs.readdir(opts.parent)).sort(),['a','b']);
 opts.entries.get('b').size=5;
 await assert.rejects(exportFolder({...opts,signal:new AbortController().signal}),/改变/);
 assert.deepEqual((await fs.readdir(opts.parent)).sort(),['a','b']);
 assert.equal(await fs.readFile(opts.entries.get('a').file,'utf8'),'aaa');
});
