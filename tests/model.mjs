import test from 'node:test';
import assert from 'node:assert/strict';
import {markers,seconds,tc,scene,validate,groupAudio,cutList,bind,csv} from '../app/model.mjs';
import {stock} from '../app/sample.mjs';
const db=new Uint8Array(900);
db.fill(77,10,170);db.fill(77,205,300);db.fill(69,515,614);
const measured=groupAudio(db,.7,'auto',9);
test('短停顿仍在同一幕，长静音独立分组',()=>{
 assert.deepEqual(measured.parts,[[.05,3.12],[5.1,6.26]]);
 assert.equal(groupAudio(db,.35,-42,9).parts.length,3);
 assert.equal(groupAudio(new Uint8Array(1000)).parts.length,0);
});
test('一列入点会跳过静音，已写的停点优先',()=>{
 const clips=markers('0\n5',9,25,db,measured.gate);
 assert.deepEqual(clips.map(c=>[c.a,c.b]),[[0,3.08],[5,6.24]]);
 assert.deepEqual(markers('0,4.12,第一场\n5,9,第二场',9,25,db).map(c=>c.b),[4.12,9]);
 assert.equal(bind([0,9],[],9,'picture',db,5.9,25,measured.gate)[0].b,5.9);
 assert.equal(bind([0,9],[],9,'fixed',db,5.9,25,measured.gate)[0].b,9);
});
test('非丢帧时间码、毫秒和标记对',()=>{
 for(const rate of [25,23.976,29.97,50,60])for(const i of [0,1,231,1503,883992])assert.equal(seconds(tc(i/rate,rate),rate),i/rate);
 assert.equal(seconds('01:23:20.600'),5000.6);
 assert(Number.isNaN(seconds('00:00:00:25')));
 assert.deepEqual(markers('GO 00:00:00:03 星空\nHOLD 2.5\nGO 5.2 晨光\nHOLD 7.25',9,25,null).map(c=>[c.name,c.a,c.b]),[['星空',.12,2.5],['晨光',5.2,7.25]]);
});
test('SRT 与 TSV',()=>{
 assert.equal(markers('1\n00:00:01,000 --> 00:00:02,500\n灯暗。',9,25)[0].line,'灯暗。');
 assert.equal(markers('开始\t停点\t场名\n1\t2\tA B',9,25)[0].name,'A B');
});
test('顺序重排后 CSV 保留时间、台词、联动方式',()=>{
 const doc=structuredClone(stock).reverse();doc[0].name='谢幕, "再会"';doc[2].end='auto';
 const data=markers(csv(doc),60,25);
 assert.deepEqual(data.map(({id,color,...c})=>c),doc.map(({id,color,...c})=>c));
});
test('重叠、空幕和超范围标记应拒绝',()=>{
 assert.throws(()=>markers('1,4\n3,5',9,25));
 assert.throws(()=>markers('6,14',9,25));
 assert.throws(()=>markers('HOLD 2',9,25));
 assert.throws(()=>validate([scene(5,5,0)],9,25));
 assert.throws(()=>validate([scene(1,5,0),scene(5,8,0)],9,25));
});
test('合并短时间内的重复换景并保留最强边界',()=>{
 assert.deepEqual(cutList([[.1,.3],[1,.22],[1.2,.45],[3,.12],[8.96,.33]],9),[0,1.2,9]);
});
