import {Input,ALL_FORMATS,CustomSource,CanvasSink,AudioBufferSink} from './vendor/media.mjs';

import {upper,views,end,audible,audibleTrack,mixFiles} from './mix.mjs';
const chunk=4*1024*1024;
export async function read(info,first=0,last=info.size){
 if(last-first<=chunk)return new Uint8Array(await host.read(info.key,first,last));
 const data=new Uint8Array(last-first);
 for(let i=first;i<last;i+=chunk)data.set(new Uint8Array(await host.read(info.key,i,Math.min(last,i+chunk))),i-first);
 return data;
}
function input(info){
 return new Input({formats:ALL_FORMATS,source:new CustomSource({getSize:()=>info.size,
  read:(a,b)=>read(info,a,b),prefetchProfile:'fileSystem',maxCacheSize:24*1024*1024})});
}
async function bitmap(visual){
 const bytes=await read(visual);
 const bmp=await createImageBitmap(new Blob([bytes]));
 try{
  const s=Math.min(1,4096/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(bmp.width*s));c.height=Math.max(1,Math.round(bmp.height*s));
  c.getContext('2d',{alpha:false}).drawImage(bmp,0,0,c.width,c.height);return c;
 }finally{bmp.close()}
}
export async function source(video,audio,options={}){
 const image=video?.kind==='image',vi=video&&!image?input(video):null,ai=audio?input(audio):vi;
 let fixed;
 function close(){vi?.dispose();if(ai!==vi)ai?.dispose();fixed=null}
 try{
   const vt=vi?await vi.getPrimaryVideoTrack():null;
   if(vi&&(!vt||!await vt.canDecode()))throw Error('无法解码画面。建议使用 H.264 MP4。');
   const at=ai&&!options.mute?await ai.getPrimaryAudioTrack():null;
   if((audio&&!options.mute&&!at)||(at&&!await at.canDecode()))throw Error('无法解码这条音轨。建议使用 PCM WAV 或 AAC。');
   if(!vt){
     if(image)fixed=await bitmap(video);
     else{fixed=document.createElement('canvas');fixed.width=1280;fixed.height=720;fixed.getContext('2d',{alpha:false}).fillRect(0,0,1280,720)}
   }
   const [w,h,videoEnd,start,stats]=vt?await Promise.all([vt.getDisplayWidth(),vt.getDisplayHeight(),vt.computeDuration(),vt.getFirstTimestamp(),vt.computePacketStats(160)]):[fixed.width,fixed.height,0,0,{averagePacketRate:25}];
   const audioEnd=at?await at.computeDuration():0;
   if(at&&(!Number.isFinite(audioEnd)||audioEnd<=0))throw Error('无法读取音频时长。');
   const rate=stats.averagePacketRate,fps=Number.isFinite(rate)&&rate>=1&&rate<=240?Math.round(rate*1000)/1000:25;
   const duration=options.duration||(image?(audioEnd||5):vt?(options.extend&&audio?Math.max(videoEnd,audioEnd):videoEnd):audioEnd);
   if(!Number.isFinite(duration)||duration<=0)throw Error('没有可读取的素材时长。');
   return {video,audio,extended:!!options.extend,vt,at,w,h,start,duration,videoEnd,fps,audioEnd,fixed,dispose:close};
 }catch(e){close();throw e}
}
export function allFiles(src){
 if(!src)return [];
 const list=src.parts?.length?src.parts.flatMap(p=>[p.visual,p.audio]):[src.video,src.audio];
 return [...new Map([...list,...mixFiles(src.mix)].filter(Boolean).map(f=>[f.key,f])).values()];
}
// At most three idle demuxers. Concurrent PGM/PVW and thumbnails acquire temporary leases.
export function sequence(parts,rate=25){
 if(!Array.isArray(parts)||!parts.length||parts.length>4000)throw Error('请保留 1 至 4000 个素材片段。');
 let duration=0,closed=false;const cache=new Map();
 const spans=parts.map((p,id)=>{
   if(!Number.isFinite(p.duration)||p.duration<=0||(!p.audio&&!p.visual))throw Error('素材片段时长无效。');
   const offset=p.offset??0;
   if(!Number.isFinite(offset)||offset<0)throw Error('片段原始时间无效。');
   const a=duration;duration+=p.duration;return {...p,offset,id,a,b:duration};
 });
 function trim(){
   for(const [i,e] of cache){
     if(!closed&&cache.size<=3)break;
     if(e.refs)continue;
     cache.delete(i);e.loading.then(v=>v.dispose()).catch(()=>{});
   }
 }
 async function borrow(p){
   if(closed)throw Error('工程已关闭。');
   let entry=cache.get(p.id);
   if(!entry)entry={refs:0,loading:source(p.visual,p.audio,{duration:p.duration+p.offset})};
   entry.refs++;cache.delete(p.id);cache.set(p.id,entry);trim();
   try{
     const src=await entry.loading;
     if(closed)throw Error('工程已关闭。');
     return {src,release:()=>{entry.refs--;trim()}};
   }catch(e){cache.delete(p.id);entry.loading.then(v=>v.dispose()).catch(()=>{});throw e}
 }
 return {parts:spans,borrow,fps:Number.isFinite(rate)&&rate>=1&&rate<=240?rate:25,w:0,h:0,duration,
   dispose(){closed=true;trim()}};
}
function dark(width){
 const c=document.createElement('canvas');c.width=width||1280;c.height=Math.round(c.width*9/16);
 c.getContext('2d',{alpha:false}).fillRect(0,0,c.width,c.height);return c;
}
export async function still(src,at,width){
 const c=upper(src.mix,Math.min(at,src.duration-1e-7));
 if(c){
   const temp=await source(c.file,null,{mute:true});
   try{return await rawStill(temp,Math.max(0,at-c.a+c.offset),width)}finally{temp.dispose()}
 }
 return src.mix?.hidden?dark(width):rawStill(src,at,width);
}
export async function rawStill(src,at,width){
 if(src.parts){
   const p=src.parts.find(p=>at<p.b-1e-7)||src.parts.at(-1);
   const lease=await src.borrow(p);
   try{return await still(lease.src,Math.max(0,at-p.a)+p.offset,width)}finally{lease.release()}
 }
 if(!src.vt){
   if(!width)return src.fixed;
   const c=document.createElement('canvas');c.width=width;c.height=Math.round(width*9/16);
   const s=Math.min(c.width/src.w,c.height/src.h);
   c.getContext('2d',{alpha:false}).drawImage(src.fixed,(c.width-src.w*s)/2,(c.height-src.h*s)/2,src.w*s,src.h*s);
   return c;
 }
 const sink=new CanvasSink(src.vt,width?{width,height:Math.round(width*9/16),fit:'contain'}:{});
 const item=await sink.getCanvas(Math.max(src.start,Math.min(at,src.videoEnd-.00001)));
 if(!item)throw Error('读取画面失败，检查素材和标记。');
 return item.canvas;
}
async function* stream(media,a,b,picture){
 const spans=media.parts||[{a:0,b:media.duration}];
 for(const p of spans){
   if(p.b<=a+1e-7||p.a>=b-1e-7)continue;
   if(!picture&&media.parts&&(p.mute||(!p.audio&&p.visual?.kind==='image')))continue;
   const origin=p.a-(p.offset||0),start=Math.max(a,p.a)-origin,end=Math.min(b,p.b)-origin;
   const lease=media.parts?await media.borrow(p):null,src=lease?.src||media;
   try{
     if(picture){
       let sent=false;
       if(src.vt&&src.start<end&&start<src.videoEnd){
         const out=new CanvasSink(src.vt,{poolSize:7});
         for await(const item of out.canvases(Math.max(start,src.start),Math.min(end,src.videoEnd))){
           if(item.timestamp>=end-1e-7)break;
           sent=true;
           yield {...item,timestamp:origin+Math.max(item.timestamp,start)};
         }
       }
       if(!sent)yield {canvas:await rawStill(src,start),timestamp:origin+start,duration:end-start};
     }else if(src.at&&start<src.audioEnd){
       const stop=Math.min(end,src.audioEnd);
       for await(const v of new AudioBufferSink(src.at).buffers(start,stop)){
         if(v.timestamp>=stop)break;
         yield {...v,timestamp:origin+v.timestamp,lower:origin+start,upper:origin+stop};
       }
     }
   }finally{lease?.release()}
 }
}

async function* pictureStream(src,a,b){
 for(const s of views(src.mix,a,b)){
   if(!s.clip){
     if(src.mix?.hidden)yield {timestamp:s.a,duration:s.b-s.a,canvas:dark()};
     else yield* stream(src,s.a,s.b,true);
     continue;
   }
   const c=s.clip,origin=c.a-c.offset;
   const clip=await source(c.file,null,{duration:c.offset+c.duration,mute:true});
   try{
     for await(const f of stream(clip,s.a-origin,s.b-origin,true))yield {...f,timestamp:origin+f.timestamp};
   }finally{clip.dispose()}
 }
}
async function* baseAudio(src,a,b){
 for(const r of audible({silent:src.mix?.silent},a,b))yield* stream(src,r.a,r.b,false);
}
async function* extraAudio(t,a,b){
 for(const c of t.clips){
   if(c.mute||c.file.kind==='image'||end(c)<=a||c.a>=b)continue;
   const origin=c.a-c.offset,start=Math.max(a,c.a)-origin,stop=Math.min(b,end(c))-origin;
   const clip=await source(c.file.kind==='video'?c.file:null,c.file.kind==='audio'?c.file:null,{duration:c.duration+c.offset});
   try{
     for await(const f of stream(clip,start,stop,false)){
       yield {...f,timestamp:origin+f.timestamp,lower:origin+f.lower,upper:origin+f.upper};
     }
   }finally{clip.dispose()}
 }
}
export async function thumbnail(src,at,width=320,raw=false){
 const frame=await (raw?rawStill:still)(src,at,width);
 if(frame.toDataURL)return frame.toDataURL('image/jpeg',.79);
 const b=await frame.convertToBlob({type:'image/jpeg',quality:.79});
 return await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=fail;reader.readAsDataURL(b)});
}
// The stage always receives an immutable copy of the last accepted frame, never a decoder surface.
export function paint(canvas,frame){
 if(!frame||!canvas)return;
 if(canvas.width!==frame.width||canvas.height!==frame.height){canvas.width=frame.width;canvas.height=frame.height}
 canvas.getContext('2d',{alpha:false}).drawImage(frame,0,0);
}
export class Deck{
 constructor(src,a,b){
  this.src=src;this.a=a;this.b=b;this.aborted=false;this.nodes=new Set();
  this.frames=[];this.startTime=null;this.endTime=null;
  this.v=pictureStream(src,a,b);
  this.voices=[];
  const voice=(iter,index)=>this.voices.push({iter,index,queue:[],busy:false});
  if(src.parts||src.at)voice(baseAudio(src,a,b),-1);
  src.mix?.tracks.forEach((t,i)=>{
    if(t.clips.some(c=>!c.mute&&c.file.kind!=='image'&&end(c)>a&&c.a<b))voice(extraAudio(t,a,b),i);
  });
  this.ready=this.prime();
  this.ready.catch(()=>{});
 }
 async prime(){
  await Promise.all([this.videoStep(1),this.audioStep(this.a+.20)]);
  if(this.aborted)return;
  if(!this.frames.length)this.frames.push({canvas:await still(this.src,this.a),timestamp:this.a});
  this.first=this.frames[0].canvas;
  this.queueVideo();
 }
 async videoStep(limit=3){
  while(!this.aborted&&this.v&&this.frames.length<limit){
   const iter=this.v,item=await iter.next();
   if(this.aborted||iter!==this.v)return;
   if(item.done||item.value.timestamp>=this.b-.000001){this.v=null;break}
   this.frames.push(item.value);
  }
 }
 async pump(v,until){
  while(!this.aborted&&v.iter&&(!v.queue.length||v.queue.at(-1).timestamp<until)){
   const item=await v.iter.next();
   if(this.aborted)return;
   if(item.done||item.value.timestamp>=this.b){v.iter=null;break}
   v.queue.push(item.value);
  }
 }
 async audioStep(until){await Promise.all(this.voices.map(v=>this.pump(v,until)))}
 refreshVideo(at){
   this.v?.return().catch(()=>{});this.v=pictureStream(this.src,at,this.b);
   this.frames=[];this.lastEnd=0;this.queueVideo();
 }
 levels(initial=false){
   const m=this.src.mix;
   for(const v of this.voices)if(v.output){
     const gain=audibleTrack(m,v.index<0?m:m.tracks[v.index])?1:0;
     if(initial)v.output.gain.value=gain;
     else v.output.gain.setTargetAtTime(gain,this.context.currentTime,.006);
   }
 }
 queueVideo(){
  if(!this.v||this.busyV||this.aborted)return;
  this.busyV=true;
  this.videoStep().catch(err=>this.failure=err).finally(()=>this.busyV=false);
 }
 queueAudio(until){
  for(const v of this.voices){
   if(!v.iter||v.busy||this.aborted||v.queue.at(-1)?.timestamp>=until)continue;
   v.busy=true;
   this.pump(v,until).catch(err=>this.failure=err).finally(()=>v.busy=false);
  }
 }
 start(context,dest,when=context.currentTime+.028){
  this.context=context;this.dest=dest;
  this.startTime=when;this.endTime=this.startTime+(this.b-this.a);
  for(const v of this.voices){v.output=context.createGain();v.output.connect(dest)}
  this.levels(true);
  this.schedule(this.a);
 }
 schedule(now){
  for(const {queue,output} of this.voices)while(queue.length&&queue[0].timestamp<now+.34){
    const {buffer,timestamp,lower,upper}=queue.shift();
    const start=Math.max(timestamp,lower,this.a,this.context.currentTime-this.startTime+this.a);
    const stop=Math.min(timestamp+buffer.duration,upper,this.b);
    if(stop<=start)continue;
    const node=this.context.createBufferSource();
    node.buffer=buffer;node.connect(output);this.nodes.add(node);
    node.onended=()=>{node.disconnect();this.nodes.delete(node)};
    node.start(this.startTime+(start-this.a),Math.max(0,start-timestamp),stop-start);
    node.stop(this.startTime+(stop-this.a));
  }
  this.queueAudio(now+.68);
 }
 step(){
  if(this.failure)throw this.failure;
  const now=Math.min(this.b,this.a+Math.max(0,this.context.currentTime-this.startTime));
  this.schedule(now);let frame;
  while(this.frames.length&&this.frames[0].timestamp<=now+.00001){
    const f=this.frames.shift();frame=f.canvas;this.last=f.timestamp;this.lastEnd=f.timestamp+f.duration;
  }
  this.queueVideo();
  return {now,frame,done:this.context.currentTime>=this.endTime};
 }
 stop(){
  this.aborted=true;
  for(const n of this.nodes){try{n.stop();n.disconnect()}catch{}}
  this.nodes.clear();this.v?.return().catch(()=>{});for(const v of this.voices){v.iter?.return().catch(()=>{});v.queue=[];v.iter=null;v.output?.disconnect()}
  this.v=null;this.frames=[];this.voices=[];
 }
}
function check(signal){if(signal?.aborted)throw Error('已取消分析')}
export async function measureAudio(src,signal,progress){
 const bins=Math.ceil(src.duration*100);
 if(!src.at&&!src.parts)return new Uint8Array(bins);
 const hist=new Float32Array(bins),n=new Uint32Array(bins),peak=new Float32Array(bins);

 let prev=-1;
 for await(const {buffer,timestamp,lower,upper} of stream(src,0,src.duration,false)){
  check(signal);
  const rate=buffer.sampleRate,len=buffer.length;
  for(let j=0;j<buffer.numberOfChannels;j++){
   const ch=buffer.getChannelData(j);
   const first=Math.max(0,Math.ceil((lower-timestamp)*rate)),last=Math.min(len,Math.ceil((upper-timestamp)*rate));
   for(let i=first;i<last;i++){
     const idx=Math.floor((timestamp+i/rate)*100+.000001);
     if(idx>=0&&idx<bins){hist[idx]+=ch[i]*ch[i];n[idx]++;peak[idx]=Math.max(peak[idx],Math.abs(ch[i]))}
   }
  }
  const pct=Math.floor(100*timestamp/src.duration);
  if(pct>prev){progress(pct);prev=pct}
 }
 const db=new Uint8Array(bins);
 for(let i=0;i<bins;i++)if(n[i])db[i]=Math.max(0,Math.min(100,Math.round(100+10*Math.log10(hist[i]/n[i]+1e-10))));
 db.amplitude=peak;
 return db;
}
function diff(a,b){
 let sum=0,h=0;
 for(let i=0;i<a.data.length;i++)sum+=Math.abs(a.data[i]-b.data[i]);
 for(let i=0;i<64;i++)h+=Math.abs(a.hist[i]-b.hist[i]);
 return .64*sum/(32*18*3*255)+.36*h/(32*18*2);
}
export async function measureVideo(src,signal,progress,fast=false){
 if(!src.vt)return [];
 function* stamps(){for(let t=src.start;t<src.videoEnd;t+=.2)yield t}
 const sink=new CanvasSink(src.vt,{width:32,height:18,fit:'fill',poolSize:2});
 const small=document.createElement('canvas');small.width=32;small.height=18;
 const g=small.getContext('2d',{willReadFrequently:true,alpha:false});
 let last=null,old=null,prior=0,flashBack=false,prev=-1,dark=null;const edges=[];
 const iterator=fast?sink.canvasesAtTimestamps(stamps()):sink.canvases(0,src.videoEnd);
 for await(const sample of iterator){
   check(signal);if(!sample||sample.timestamp===last?.t)continue;
   const {canvas,timestamp}=sample;
   g.drawImage(canvas,0,0);const data=g.getImageData(0,0,32,18).data;
   const hist=new Uint16Array(64);let light=0;
   for(let i=0;i<data.length;i+=4){
     hist[(data[i]>>6)*16+(data[i+1]>>6)*4+(data[i+2]>>6)]++;
     light+=.213*data[i]+.715*data[i+1]+.072*data[i+2];
   }
   light/=576;
   const frame={data,hist,t:timestamp},d=last?diff(last,frame):0;
   const flash=old&&prior>.065&&diff(old,frame)<prior*.5;
   if(old&&prior>.065&&!flash&&!flashBack)edges.push([last.t,prior]);
   if(light<7&&dark===null)dark=timestamp;
   if(light>=12&&dark!==null){if(timestamp-dark>.14&&dark>.1)edges.push([timestamp,.35]);dark=null}
   flashBack=flash;old=last;last=frame;prior=d;
   const pct=Math.floor(100*timestamp/src.videoEnd);
   if(pct>prev){progress(pct);prev=pct;await new Promise(r=>setTimeout(r,0))}
 }
 return edges;
}

/** A bounded, zoom-dependent min/max envelope. Seek into only the visible region. */
export async function detailEnvelope(src,a,b,count,signal){
 const lo=new Float32Array(count),hi=new Float32Array(count),per=count/(b-a);
 for await(const {buffer,timestamp,lower,upper} of stream(src,a,b,false)){
  check(signal);
  const rate=buffer.sampleRate,n=Math.min(buffer.length,Math.ceil((upper-timestamp)*rate));
  for(let j=0;j<buffer.numberOfChannels;j++){
   const ch=buffer.getChannelData(j);
   for(let i=Math.max(0,Math.ceil((lower-timestamp)*rate));i<n;i++){
    const k=Math.floor((timestamp-a+i/rate)*per);
    if(k>=0&&k<count){const s=ch[i];if(s<lo[k])lo[k]=s;if(s>hi[k])hi[k]=s}
   }
  }
 }
 return {lo,hi,a,b,per};
}
