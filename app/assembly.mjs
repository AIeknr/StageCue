import {scene,validate} from './model.mjs';
export const stem=s=>s.replace(/\.[^.]+$/,'');
export function pair(bank,method){
 const shots=bank.filter(f=>f.kind!=='audio'),sounds=bank.filter(f=>f.kind==='audio');
 const match=s=>stem(s).normalize('NFC').toLowerCase().trim();
 if(method!=='auto')for(const item of shots)item.track=null;
 const free=sounds.filter(f=>!shots.some(g=>g.track===f.key));
 if(method==='none')return;
 for(const item of shots){
   if(item.track||item.unpaired&&method==='auto')continue;
   const index=method==='order'?0:free.findIndex(f=>match(f.name)===match(item.name));
   if(index>=0&&free[index]){item.track=free.splice(index,1)[0].key;item.unpaired=false;item.mute=false}
 }
}
export const unbound=bank=>{
 const used=new Set(bank.map(f=>f.track));return bank.filter(f=>!used.has(f.key));
};
export function lengthOf(f,sound,stillTime){
 if(sound)return sound.duration;
 if(f.kind==='image')return f.seconds||stillTime;
 return f.duration;
}
export function fromBank(bank,stillTime){
 const items=unbound(bank);
 const sounds=new Map(bank.filter(f=>f.kind==='audio').map(f=>[f.key,f]));
 let offset=0;
 const parts=[],cues=[];
 for(const f of items){
   const audio=f.kind==='audio'?f:sounds.get(f.track),visual=f.kind==='audio'?null:f;
   const duration=lengthOf(f,audio,stillTime);
   if(!Number.isFinite(duration)||duration<.032)throw Error('素材时长有误，请检查 '+f.name);
   parts.push({visual,audio,duration,mute:!!f.mute});
   const name=(f.title||stem(f.name)).slice(0,80);
   cues.push(scene(offset,offset+duration,cues.length,name));offset+=duration;
 }
 validate(cues,offset,25);return {parts,cues};
}
export function combine(original,base,additional,list){
 const material=s=>s.parts||[{visual:s.video,audio:s.audio,duration:s.duration}];
 const parts=[...material(original),...material(additional)];
 let id=Math.max(...base.map(c=>c.id))+1;
 const cues=[...base,...list.map(c=>({...c,id:id++,a:c.a+original.duration,b:c.b+original.duration}))];
 return {parts,cues:validate(cues,original.duration+additional.duration,original.fps)};
}
export function mergeList(cues,chosen){
 const sorted=[...new Set(chosen)].sort((a,b)=>a-b);
 const rows=sorted.map(i=>cues[i]);
 if(rows.length<2||rows.some((c,i)=>!c||i>0&&(c.a<=rows[i-1].a||sorted[i]!==sorted[i-1]+1)))throw Error('请选择原片中按时间连续排列的片段。');
 const lo=sorted[0],hi=sorted.at(-1);
 const merged={...cues[lo],b:cues[hi].b,end:cues[hi].end};
 return [...cues.slice(0,lo),merged,...cues.slice(hi+1)];
}
export function splitList(cues,i,at,fps){
 const c=cues[i];
 if(at-c.a<.99/fps||c.b-at<.99/fps)throw Error('请在片段中间定位分幕点。');
 const id=Math.max(...cues.map(x=>x.id))+1;
 return [...cues.slice(0,i),{...c,b:at,end:'hold'},{...c,id,a:at,color:scene(0,1,id).color,name:c.name.slice(0,28)+' · 后段'},...cues.slice(i+1)];
}
