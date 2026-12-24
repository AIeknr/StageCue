const eps=1e-7;
export const end=c=>c.a+c.duration;
export const mixFiles=m=>m?.tracks?.flatMap(t=>t.clips.map(c=>c.file))||[];
export function copyMix(m){
 return {solo:!!m?.solo,hidden:!!m?.hidden,mute:!!m?.mute,silent:(m?.silent||[]).map(x=>({...x})),tracks:(m?.tracks||[]).map(t=>({...t,clips:t.clips.map(c=>({...c}))}))};
}
export function serialize(m){
 return {...m,tracks:m.tracks.map(t=>({...t,clips:t.clips.map(({file,...c})=>({...c,key:file.key,sourceDuration:file.duration}))}))};
}
export const mutedAt=(m,at)=>!!m?.silent?.some(s=>s.a<=at&&at<s.b);
export function silence(m,a,b,on){
 const outside=[];
 for(const s of m.silent){
   if(s.b<=a||s.a>=b){outside.push(s);continue}
   if(s.a<a)outside.push({a:s.a,b:a});
   if(s.b>b)outside.push({a:b,b:s.b});
 }
 if(on)outside.push({a,b});
 const compact=[];
 for(const s of outside.sort((x,y)=>x.a-y.a)){
   const prev=compact.at(-1);
   if(prev&&s.a<=prev.b+eps)prev.b=Math.max(prev.b,s.b);else compact.push(s);
 }
 m.silent=compact;
}
export function audibleTrack(m,t=m){
 return !t?.mute&&(!(m?.solo||m?.tracks?.some(x=>x.solo))||!!t?.solo);
}
export function audible(m,a,b){
 if(!audibleTrack(m))return [];
 const out=[];
 for(const s of m?.silent||[]){
   if(s.b<=a)continue;
   if(s.a>=b)break;
   if(s.a>a)out.push({a,b:s.a});
   a=s.b;
 }
 if(a<b)out.push({a,b});
 return out;
}
export function checked(m,d){
 if(!m)return copyMix();
 if(!Array.isArray(m.silent)||m.silent.length>20000||!Array.isArray(m.tracks)||m.tracks.length>64)throw Error('轨道数据超出范围。');
 let last=0,count=0;
 for(const s of m.silent){
   if(!Number.isFinite(s.a)||!Number.isFinite(s.b)||s.a<last||s.b<=s.a||s.b>d+.0001)throw Error('主轨静音位置有误。');
   last=s.b;
 }
 for(const t of m.tracks){
   if(!['audio','video'].includes(t.kind)||!Array.isArray(t.clips)||(count+=t.clips.length)>8000)throw Error('无法读取轨道，请检查轨道类型与片段数量。');
   last=0;
   for(const c of t.clips.sort((x,y)=>x.a-y.a)){
     if(!c.file||!(t.kind==='audio'?c.file.kind==='audio':['image','video'].includes(c.file.kind)))throw Error('这条轨道不支持该素材类型。');
     if(![c.a,c.duration,c.offset].every(Number.isFinite)||c.offset<0||c.a<0||c.duration<=0||end(c)>d+.0001)throw Error('片段超出主时间线，请调整起点或时长。');
     if(c.a<last-eps)throw Error('同轨片段不能重叠，请移至空白处或新增轨道。');
     last=end(c);
   }
 }
 return m;
}
// Insertions on the master ripple other clips, splitting an intersected file at its source offset.
export function ripple(m,at,delta){
 const mix=copyMix(m);
 mix.silent=mix.silent.flatMap(s=>s.b<=at?s:s.a>=at?{a:s.a+delta,b:s.b+delta}:[{a:s.a,b:at},{a:at+delta,b:s.b+delta}]);
 for(const t of mix.tracks)t.clips=t.clips.flatMap(c=>{
   if(end(c)<=at+eps)return c;
   if(c.a>=at-eps)return {...c,a:c.a+delta};
   return [{...c,duration:at-c.a},{...c,a:at+delta,duration:end(c)-at,offset:c.offset+at-c.a}];
 });
 return mix;
}
export function newTrack(m,kind){
 const t={kind,solo:false,hidden:false,mute:false,clips:[]};m.tracks.push(t);return t;
}
export function toFreeTrack(m,c,kind='audio'){
 const t=m.tracks.find(t=>t.kind===kind&&!t.mute&&!t.hidden&&!t.clips.some(x=>x.a<end(c)-eps&&end(x)>c.a+eps))||newTrack(m,kind);
 t.clips.push(c);return m.tracks.indexOf(t);
}
export function addClips(m,i,files,at,d){
 const t=m.tracks[i];
 if(!t)throw Error('轨道已移除。');
 const added=[];
 for(const f of files){
   if(!Number.isFinite(f.duration)||f.duration<=0)throw Error('无法读取时长。');
   const next=Math.min(d,...t.clips.filter(x=>x.a>=at).map(x=>x.a));
   const duration=Math.min(next-at,f.kind==='image'?5:f.duration);
   if(duration<.001||t.clips.some(x=>x.a<at&&end(x)>at+eps))throw Error('此处空间不足，请换一个位置或添加轨道。');
   const c={file:f,a:at,duration,offset:0,mute:false};
   t.clips.push(c);added.push(c);at=end(c);
 }
 return added;
}
export const numberOf=(m,i)=>(m.tracks[i].kind==='audio'?'A':'V')+(2+m.tracks.slice(0,i).filter(t=>t.kind===m.tracks[i].kind).length);
export function upper(m,at){
 for(let i=(m?.tracks?.length||0)-1;i>=0;i--){
   const t=m.tracks[i];if(t.kind!=='video'||t.hidden)continue;
   const c=t.clips.find(c=>c.a<=at&&end(c)>at);
   if(c)return c;
 }
 return null;
}
export function views(m,a,b){
 // Replace covered spans, retaining the original in-point of the revealed shot.
 let spans=[{a,b,clip:null}];
 for(const t of m?.tracks||[]){
   if(t.kind!=='video'||t.hidden)continue;
   let prev=0;const merged=[];
   for(const s of spans){
     let x=s.a;
     while(prev<t.clips.length&&end(t.clips[prev])<=x)prev++;
     for(let i=prev;i<t.clips.length&&t.clips[i].a<s.b;i++){
       const c=t.clips[i];
       if(c.a>x)merged.push({...s,a:x,b:c.a});
       x=Math.min(s.b,end(c));
       merged.push({a:Math.max(s.a,c.a),b:x,clip:c});
     }
     if(x<s.b)merged.push({...s,a:x});
   }
   spans=merged;
 }
 const result=[];
 for(const s of spans){
   if(s.b-s.a<eps)continue;
   if(result.length&&result.at(-1).clip===s.clip)result.at(-1).b=s.b;else result.push(s);
 }
 return result;
}
// Resolve a right click to the intersection of a source part and an authored cue.
export function baseClip(src,cue,at){
 const p=src.parts?.find(p=>at>=p.a&&at<p.b)||(!src.parts?{a:0,b:src.duration,visual:src.video,audio:src.audio}:null);
 if(!p)return null;
 const a=Math.max(cue.a,p.a),b=Math.min(cue.b,p.b);
 return {a,duration:b-a,offset:(p.offset||0)+a-p.a,file:p.audio||(p.visual?.kind==='video'?p.visual:null),visual:p.visual,mute:!!p.mute};
}
