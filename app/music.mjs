import {source,Deck} from './media.mjs';
import {fmt,short} from './model.mjs';

const modes=['单曲停','顺序播','单曲循环'];
export function nextTrack(index,count,mode){
 if(index<0||index>=count)return null;
 if(mode===2)return index;
 return mode===1&&index+1<count?index+1:null;
}
export function clock(position,duration){
 // Quantize the endpoints once. In particular AAC padding must not add a
 // second to the countdown while the total time still reads 01:00.
 const total=duration>0?Math.max(1,Math.round(duration)):0;
 const elapsed=position>=duration?total:Math.max(0,Math.min(Math.floor(position),total-1));
 return {elapsed:short(elapsed),total:short(total),left:short(total-elapsed)};
}

export function withIds(files){
 const seen=new Set();
 return files.map(f=>{
   let id=f.musicId;
   if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||seen.has(id))id=crypto.randomUUID();
   seen.add(id);return {...f,musicId:id};
 });
}
export function accompaniment({$,esc,icon,dirty,changed,addFiles,fail,tip,audio,cues,confirmRemoval}){
 let tracks=[],index=-1,level=.8,mode=0,muted=false,time=0,status='stopped',run=null,drag=-1,resume=false;
 const list=$('musicList'),panel=$('music');
 let standby=null;
 const find=id=>id?tracks.find(f=>f.musicId===id):null;
 function tags(){
   const links=new Map();
   cues().forEach((c,i)=>{
     if(!c.musicId)return;
     if(!links.has(c.musicId))links.set(c.musicId,[]);
     links.get(c.musicId).push(fmt(i+1));
   });
   for(const el of list.querySelectorAll('[data-music-id]')){
     const ids=links.get(el.dataset.musicId)||[];
     el.textContent=ids.length?' · '+(ids.length>2?ids.length+' 幕关联':'第 '+ids.join('、')+' 幕'):'';
     el.title=ids.length?'关联场次 '+ids.join('、'):'';
   }
 }
 const current=()=>tracks[index];
 const duration=()=>current()?.duration||0;
 const active=()=>status==='playing'||status==='loading';
 const name=f=>f.name.replace(/\.[^.]+$/,'');
 const seek=$('musicSeek');
 function tick(){
   const d=duration(),c=clock(time,d);
   seek.max=d||1;seek.value=time;seek.disabled=!current();
   seek.style.setProperty('--fill',(d?100*time/d:0)+'%');
   $('musicTime').textContent=c.elapsed;$('musicDuration').textContent=c.total;
   $('musicLeft').textContent='剩余 '+c.left;
   panel.querySelector('.musicTimes').classList.toggle('long',Math.round(d)>=3600);
 }
 function volume(){
   if(run?.gain)run.gain.gain.setTargetAtTime(muted?0:level,run.gain.context.currentTime,.012);
   $('musicGain').value=Math.round(level*100);
   $('musicPercent').textContent=Math.round(level*100)+'%';
   $('musicMute').innerHTML=icon(muted?'mute':'volume');
   $('musicMute').setAttribute('aria-pressed',String(muted));$('musicMute').title=muted?'恢复伴奏声音':'仅静音伴奏';
 }
 function controls(){
   const f=current(),live=active();
   const label={loading:'载入中',stopped:'待命',playing:'播放中',paused:'已暂停',ended:'已结束'}[status];
   panel.dataset.status=status;
   $('musicState').textContent=label;$('musicName').textContent=f?name(f):'未选择伴奏';$('musicName').title=f?.name||'';
   $('musicPlay').innerHTML=icon(live?'pause':'play');
   $('musicPlay').title=live?'暂停伴奏':status==='paused'?'继续伴奏':status==='ended'?'重播伴奏':'播放伴奏';
   $('musicPlay').setAttribute('aria-label',$('musicPlay').title);
   $('musicPlay').disabled=$('musicStop').disabled=!f;
   $('musicPrev').disabled=index<=0;$('musicNext').disabled=!f||index+1>=tracks.length;
   $('musicMode').textContent=modes[mode];
   $('musicMode').title=['单曲结束后停止，点击改为顺序播放','顺序播放到列表末尾，点击改为单曲循环','单曲循环，点击改为单曲结束停止'][mode];
   $('musicMode').classList.toggle('on',mode!==0);
   tick();volume();
 }
 function render(reveal=false){
   const old=list.scrollTop;
   $('musicCount').textContent=tracks.length;
   list.innerHTML=tracks.length?tracks.map((f,i)=>`<div class="musicRow ${i===index?'picked':''}" data-track="${i}" draggable="true" title="${esc(f.name)} · 拖动重排">
     <button class="musicQuick" data-toggle title="${i===index&&active()?'暂停':'播放'}"><span>${fmt(i+1)}</span>${icon(i===index&&active()?'pause':'play')}</button>
     <button class="musicSelect" data-select title="选曲，等待播放 · ${esc(f.name)}"><b>${esc(name(f))}</b><small>${clock(0,f.duration||0).total}<span data-music-id="${f.musicId}"></span></small></button>
     <button class="musicRemove" data-remove title="从伴奏列表移除，保留素材">${icon('close')}</button>
    </div>`).join(''):`<button id="musicEmpty">${icon('music')}<strong>拖入伴奏音频</strong><small>点击添加 · 支持多选</small></button>`;
   tags();list.scrollTop=old;
   if(reveal)list.querySelector('.picked')?.scrollIntoView({block:'nearest'});
   controls();
 }
 function dispose(old){
   if(!old)return;
   clearInterval(old.timer);old.player?.stop();old.gain?.disconnect();old.src?.dispose();
 }
 function release(){const old=run;run=null;dispose(old)}
 function clearStandby(){const old=standby;standby=null;dispose(old)}
 // Standby has no audio destination. Only the accepted on-air command connects it.
 function prime(id){
   const f=find(id);
   if(standby&&standby.f===f)return standby;
   clearStandby();
   if(!f)return null;
   const job=standby={f};
   job.ready=(async()=>{
     const src=await source(null,f);
     if(job!==standby){src.dispose();return}
     job.src=src;f.duration=src.duration;
     job.player=new Deck(src,0,src.duration);
     await job.player.ready;
   })().catch(e=>{job.error=e});
   return job;
 }
 function begin(job,ctx,master,when){
   const player=job.player;
   const gain=job.gain=ctx.createGain();gain.gain.value=muted?0:level;gain.connect(master);
   player.start(ctx,gain,when);status='playing';render(true);
   job.timer=setInterval(()=>{
     if(run!==job)return;
     try{
       const {now,done}=player.step();time=now;
       if(!done){tick();return}
       release();status='ended';time=duration();
       const next=nextTrack(index,tracks.length,mode);
       if(next===null){render();return}
       index=next;time=0;play();
     }catch(err){stop();fail(err)}
   },35);
 }
 function launch(job,ctx,master,when){
   if(!job||job!==standby)return;
   const i=tracks.indexOf(job.f);
   if(i<0||job.error||!job.player){
     clearStandby();tip('伴奏无法播放，请检查 '+job.f.name,5500);return;
   }
   standby=null;release();resume=false;index=i;time=0;run=job;
   try{begin(job,ctx,master,when)}catch(err){stop();fail(err)}
 }
 function pause(){
   resume=false;
   if(!active())return;
   const d=run?.player;
   if(d?.context)time=Math.min(duration(),d.a+Math.max(0,d.context.currentTime-d.startTime));
   release();status='paused';render();
 }
 function stop(){
   release();resume=false;time=0;status='stopped';render();
 }
 function select(i){
   if(!tracks[i])return;
   index=i;stop();list.querySelector('.picked')?.scrollIntoView({block:'nearest'});
 }
 async function play(){
   if(!current()||active())return;
   resume=false;
   const f=current(),job=run={};
   status='loading';render(true);
   try{
     const {ctx,master}=await audio();if(run!==job)return;
     const src=await source(null,f);
     if(run!==job){src.dispose();return}
     job.src=src;f.duration=src.duration;
     if(time>=src.duration-.001)time=0;
     const player=job.player=new Deck(src,time,src.duration);
     await player.ready;if(run!==job)return;
     begin(job,ctx,master);
   }catch(err){if(run===job){stop();fail(err)}}
 }
 const toggle=()=>active()?pause():play();
 function remove(i,confirmed=false){
   const f=tracks[i];if(!f)return;
   if(!confirmed&&cues().some(c=>c.musicId===f.musicId)){
     return confirmRemoval(f,()=>{const pos=tracks.indexOf(f);if(pos!==-1)remove(pos,true)});
   }
   if(standby?.f===f)clearStandby();
   if(i===index){release();resume=false;time=0;status='stopped'}
   tracks.splice(i,1);
   if(i<index)index--;
   index=Math.min(index,tracks.length-1);
   dirty();changed(f.musicId);render();
 }
 function move(i,j){
   if(i===j||!tracks[i]||!tracks[j])return;
   tracks.splice(j,0,tracks.splice(i,1)[0]);
   if(index===i)index=j;
   else if(i<index&&j>=index)index--;
   else if(i>index&&j<=index)index++;
   dirty();render();changed();
 }
 function append(rows){
   const sounds=rows.filter(f=>f.kind==='audio').map(f=>({...f,musicId:crypto.randomUUID()}));
   if(!sounds.length)return tip('伴奏列表只接收音频，其他文件已保留在素材箱。');
   if(tracks.length+sounds.length>4000)return tip('一个工程最多 4000 首伴奏。');
   tracks.push(...sounds);if(index===-1)index=0;
   dirty();render();changed();tip('已添加 '+sounds.length+' 首伴奏。');return sounds;
 }
 list.onclick=e=>{
   if(e.target.closest('#musicEmpty'))return addFiles();
   const row=e.target.closest('[data-track]');if(!row)return;
   const i=+row.dataset.track;
   if(e.target.closest('[data-remove]'))return remove(i);
   if(e.target.closest('[data-toggle]')){if(i!==index)select(i);return toggle()}
   if(i!==index)select(i);
 };
 list.ondragstart=e=>{
   const row=e.target.closest('[data-track]');if(!row)return;
   drag=+row.dataset.track;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-stagecue-music',String(drag));
 };
 const clean=()=>list.querySelectorAll('.dropAt').forEach(el=>el.classList.remove('dropAt'));
 list.ondragover=e=>{
   if(drag<0)return;
   e.preventDefault();clean();e.target.closest('[data-track]')?.classList.add('dropAt');
 };
 list.ondrop=e=>{
   if(drag<0)return;
   e.preventDefault();clean();const i=drag;drag=-1;
   move(i,+(e.target.closest('[data-track]')?.dataset.track??tracks.length-1));
 };
 list.ondragend=()=>{drag=-1;clean()};
 $('musicAdd').onclick=addFiles;
 $('musicPrev').onclick=()=>select(index-1);$('musicNext').onclick=()=>select(index+1);
 $('musicPlay').onclick=toggle;$('musicStop').onclick=stop;
 $('musicMode').onclick=()=>{mode=(mode+1)%modes.length;controls();dirty()};
 $('musicMute').onclick=()=>{muted=!muted;volume()};
 $('musicGain').oninput=e=>{level=+e.target.value/100;volume();dirty()};
 seek.oninput=()=>{
   const pos=Number(seek.value);
   if(active()){pause();resume=true}
   time=Math.max(0,Math.min(pos,duration()));status='paused';controls();
 };
 seek.onchange=()=>{seek.blur();if(resume)play()};
 seek.onpointercancel=()=>{resume=false};
 function load(data={}){
   clearStandby();release();resume=false;drag=-1;
   tracks=withIds(data.tracks||[]);index=tracks.length?0:-1;
   level=Number.isFinite(data.level)?Math.min(1,Math.max(0,data.level)):.8;
   mode=[0,1,2].includes(data.mode)?data.mode:0;
   muted=false;time=0;status='stopped';render();
 }
 const snapshot=()=>({tracks:[...tracks],mode,level});
 return {append,pause,stop,load,snapshot,find,prime,launch,clearStandby,tags,items:()=>tracks,
   pack:()=>({mode,level,tracks:tracks.map(f=>({key:f.key,duration:f.duration,musicId:f.musicId}))})};
}
