import {partsOf,tidyThumb} from './assembly.mjs';
import {copyMix,checked} from './mix.mjs';
import {validate} from './model.mjs';

const eps=1e-7;
// A cut list maps output positions back to the original sequence. Gaps occupy
// their own slots so hidden handles in a long take are never lost on reorder.
function editPlan(src,cues,order,cut){
 const spans=[],next=[];
 let old=0,pos=0;
 function push(a,b){
  if(b-a<=eps)return;
  const p=spans.at(-1);
  if(p&&Math.abs(p.b-a)<eps)p.b=b;
  else spans.push({a,b,pos});
  pos+=b-a;
 }
 for(const [i,slot] of [...cues].sort((a,b)=>a.a-b.a).entries()){
  push(old,slot.a);old=slot.b;
  const cue=order[i];
  const range=cut?.id===cue.id?cut:cue;
  if(range.remove)continue;
  if(!Number.isFinite(range.a)||!Number.isFinite(range.b)||range.a<cue.a-eps||range.b>cue.b+eps||range.b-range.a<.8/src.fps)throw Error('裁剪范围必须在本幕内并至少保留一帧。');
  const offset=pos-range.a;
  next.push(tidyThumb({...cue,a:pos,b:pos+range.b-range.a,cover:cue.cover+offset}));
  push(range.a,range.b);
 }
 push(old,src.duration);
 validate(next,pos,src.fps);
 return {spans,next,duration:pos};
}
// Intersect sorted intervals with each edit, preserving file-local offsets.
function remap(rows,spans,map){
 const out=[];
 for(const s of spans){
  let lo=0,hi=rows.length;
  while(lo<hi){
   const i=(lo+hi)>>1;
   if(rows[i].b<=s.a+eps)lo=i+1;else hi=i;
  }
  for(let i=lo;i<rows.length&&rows[i].a<s.b-eps;i++){
   const r=rows[i],a=Math.max(s.a,r.a),b=Math.min(s.b,r.b);
   if(b-a>eps)out.push(map(r,s.pos+(a-s.a),b-a,a-r.a));
  }
 }
 return out;
}
function rebuild(src,cues,wave,order,cut,focus){
 const {spans,next,duration}=editPlan(src,cues,order,cut);
 let t=0;
 const source=partsOf(src).map(p=>({...p,a:t,b:t+=p.duration}));
 const parts=[];
 for(const p of remap(source,spans,({visual,audio,offset,mute},_,duration,skip)=>({visual,audio,mute,duration,offset:offset+skip}))){
  const last=parts.at(-1);
  if(last&&last.visual===p.visual&&last.audio===p.audio&&last.mute===p.mute&&Math.abs(last.offset+last.duration-p.offset)<eps)last.duration+=p.duration;
  else parts.push(p);
 }
 if(parts.length>4000)throw Error('本次剪辑将超过 4000 个素材片段。');
 const mix=copyMix(src.mix);
 mix.silent=remap(mix.silent,spans,(_,a,d)=>({a,b:a+d}));
 for(let i=1;i<mix.silent.length;i++){
  const s=mix.silent[i];if(s.a<mix.silent[i-1].b)s.a=mix.silent[i-1].b;
 }
 for(const track of mix.tracks){
  const intervals=track.clips.map(c=>({...c,b:c.a+c.duration}));
  track.clips=remap(intervals,spans,({file,offset,mute},a,duration,skip)=>({file,mute,a,duration,offset:offset+skip}));
 }
 checked(mix,duration);
 const n=wave.length?Math.max(1,Math.round(wave.length*duration/src.duration)):0;
 let j=0;
 const outline=Array.from({length:n},(_,i)=>{
  const at=(i+.5)*duration/n;
  while(j+1<spans.length&&spans[j+1].pos<=at)j++;
  const s=spans[j];
  return wave[Math.min(wave.length-1,Math.floor((at-s.pos+s.a)/src.duration*wave.length))]||0;
 });
 return {parts,cues:next,mix,wave:outline,index:Math.min(next.length-1,focus)};
}
export function reorder(src,cues,wave,from,to){
 if(!cues[from]||!cues[to])throw Error('请选择有效场次。');
 const order=cues.slice();
 order.splice(to,0,...order.splice(from,1));
 return rebuild(src,cues,wave,order,null,to);
}
export function trimCue(src,cues,wave,index,range){
 if(!cues[index]||range.remove&&cues.length===1)throw Error('请至少保留一幕。');
 return rebuild(src,cues,wave,cues,{...range,id:cues[index].id},index);
}
