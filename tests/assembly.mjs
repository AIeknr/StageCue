import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pair,unbound,fromBank,combine,mergeList,splitList} from '../app/assembly.mjs';
import {bind,scene} from '../app/model.mjs';
const bank=()=>[
 {name:'01.png',key:'still',kind:'image'},
 {name:'10.mov',key:'video',kind:'video',duration:5},
 {name:'side.mp3',key:'music',kind:'audio',duration:9},
 {name:'01.wav',key:'sound',kind:'audio',duration:3},
];
test('同名音画配对，独立音频保留为一幕',()=>{
 const files=bank();pair(files,'auto');
 assert.equal(files[0].track,'sound');
 assert.equal(unbound(files).length,3);
 const a=fromBank(files,8);
 assert.deepEqual(a.cues.map(c=>[c.a,c.b]),[[0,3],[3,8],[8,17]]);
 assert.equal(a.parts[2].visual,null);
 assert.equal(a.parts[2].audio.name,'side.mp3');
});
test('按顺序和独立成幕，图片采用自定义秒数',()=>{
 const files=bank();pair(files,'order');
 assert.deepEqual(fromBank(files,4).parts.map(v=>v.duration),[9,3]);
 pair(files,'none');files[0].seconds=12;
 assert.deepEqual(fromBank(files,4).parts.map(v=>v.duration),[12,5,9,3]);
});
test('连续合并保留末幕动作，跨选和重复索引无效，分幕后可恢复',()=>{
 const a=[scene(0,4,0),scene(5,10,1),{...scene(14,19,2),end:'black'}];
 assert.throws(()=>mergeList(a,[0,2]));
 assert.throws(()=>mergeList(a,[0,0]));
 const b=mergeList(a,[2,1]);
 assert.equal(b[1].end,'black');assert.equal(b[1].b,19);assert.equal(a[1].b,10);
 assert.throws(()=>splitList(b,1,19,25));
 const c=splitList(b,1,11,25);
 assert.equal(c[1].end,'hold');assert.equal(c[2].end,'black');
 assert.deepEqual(mergeList(c,[1,2]),b);
});
test('追加时保留原时长、原顺序与未使用的尾部',()=>{
 const first={video:bank()[1],duration:5,fps:25},next=fromBank(bank(),4);
 const result=combine(first,[scene(2,4,4),scene(0,2,0)],next,next.cues);
 assert.deepEqual(result.cues.map(c=>c.a),[2,0,5,9,14,23]);
 assert.equal(result.cues[2].id,5);assert.equal(result.parts[0].duration,5);
 assert.equal(next.cues[0].a,0);
});
test('整片手动分幕保留短音轨结尾之后的画面',()=>{
 assert.equal(bind([0,11],[],11,'one',new Uint8Array(1100),6,25,-40)[0].b,11);
});
