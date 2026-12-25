import {recentCards} from './recent.mjs';
import {clipEditor} from './clip-editor.mjs';
import {following,stepTarget,mainAction,renderPad} from './transport.mjs';
import {copyMix,serialize,checked,ripple,silence} from './mix.mjs';
import {createTracks} from './layers.mjs';
import {lockTime} from './time-lock.mjs';
import {accompaniment} from './music.mjs';
import {makeScrubber} from './scrub.mjs';
import {makeBin} from './bin.mjs';
import {partsOf,tidyThumb,spliceWave} from './assembly.mjs';
import {markerDialog} from './marker.mjs';
import {createTimeline} from './timeline.mjs';
import {shortcuts,chord} from './keys.mjs';
import {setupLayout} from './layout.mjs';
import {icon} from './icons.mjs';
import {stock} from './sample.mjs';
import {openImport} from './importer.mjs';
import {source,still,thumbnail,paint,Deck,measureAudio,allFiles,sequence} from './media.mjs';
import {scene,validate,tc,seconds,short,fmt,csv,peaks} from './model.mjs';
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const copy=x=>({...x}),canvas=()=>document.createElement('canvas');
const program=canvas(),review=canvas(),preview=canvas();
const isEdit=()=>mode==='edit',active=()=>scenes[isEdit()?selected:current],timecode=t=>tc(t,media?.fps||25);
const emptyFX=[null,null,null,null],thumbnails=new Map(),undoList=[];
let media=null,scenes=[],defaults=[],effects=[...emptyFX],title='',wave=[],mode='show',current=0,next=0,selected=0,t=0,phase='armed';
const transportPreference='StageCue.show.spaceMode';
let manual=false,previewCursor=null,jumpRequest=null;
try{manual=localStorage.getItem(transportPreference)==='play'}catch{}
let ctx,master,muted=false,gain=.8,deck=null,ready=null,rev=0,snap=0,previewReady=false,saved=null,mod=false,formDirty=false,changes=0;
let overlay=null,outCanvas=null,showID=null,blackout=false,cueBlack=false,deviceList=[],powerBusy=false,thumbRevision=0,quickKey=false;
let autoTimer,autoWriting=Promise.resolve(),loadingProject=false,ime=false;
let cancelDialog=null,dragged=null,busy=false;
const fxButtons=[['bell','钟声',27.1,3.2],['knock','敲门',38.49,1.15],['wind','风声',34,4.35],['walk','脚步',20.15,3.05]];
const fxNodes=new Map(),fxBuffers=new Map();
const redoList=[];
const keys=shortcuts({$,esc,tip,modal,mac:host.mac});
const layers=createTracks({$,esc,icon,modal,closeDialog,tip,fail,
 get:()=>({src:media,cues:scenes,t,edit:isEdit(),busy,project,phase}),bin:()=>bin,save,
 guard:()=>!busy&&isEdit()&&commit()&&protect(),
 apply:applyMix,editMaster:(...args)=>editor.edit(...args),seek:x=>seekPointer({clientX:x}),lock:v=>{busy=v}
});
const tracks=createTimeline({$,esc,layers,wheel:keys.wheel,get:()=>({src:media,cues:scenes,t,active:media&&active(),edit:isEdit(),wave,playing:phase==='playing'})});
const proxyImages=new Map();
function scrubProxy(src,at,cue){
 const current=tracks.proxyAt(src,at,cue);
 if(current||!cue||src.mix?.hidden||src.mix?.tracks?.some(t=>t.kind==='video'))return current;
 const cover=coverTime(cue),url=thumbnails.get(cover);
 if(!url||Math.abs(cover-at)>2.5||at<cue.a||at>=cue.b)return null;
 if(src.parts&&!src.parts.some(p=>at>=p.a&&at<p.b&&cover>=p.a&&cover<p.b))return null;
 let img=proxyImages.get(url);
 if(!img){
   img=new Image();img.src=url;proxyImages.set(url,img);
   if(proxyImages.size>20)proxyImages.delete(proxyImages.keys().next().value);
 }
 return img.complete&&img.naturalWidth?img:null;
}
const scrubber=makeScrubber({read:still,display:frame=>paint(review,frame),nearby:scrubProxy,valid:src=>isEdit()&&src===media&&phase==='paused'});
const music=accompaniment({$,esc,icon,tip,fail,dirty,cues:()=>scenes,confirmRemoval,changed:musicChanged,
 addFiles:()=>bin.collect(()=>host.collect('music'),'music'),
 audio:async()=>{await initSound();return {ctx,master}}});
const bin=makeBin({$,icon,modal,esc,tip,fail,dirty,adopt,layers,assign:assignFx,addMusic:music.append,
 get:()=>({src:media,cues:scenes,effects,music:music.items()}),
 select:i=>{
   if(phase==='playing'||phase==='loading')return tip('请先暂停播放再定位。');
   if(!isEdit()&&showID&&manual){
     tracks.focus(scenes[i]);stamp(i);tip('已定位时间线，大屏保持不变。');return;
   }
   if(!isEdit()&&!showID)setMode('edit');
   choose(i);tracks.focus(scenes[i]);
   if(!isEdit())tip('已定位到预备幕，当前大屏不变。');
 },
 protect:()=>!busy&&protect()&&commit(),
 install:installParts});
function timeline(){tracks.render()}
function applyMix(nextMix,op='structure',at=null){
 if(busy||!media||phase==='loading')return tip('正在载入，请稍后再试。');
 const structural=op==='structure',visual=op==='hidden'||structural;
 if(structural&&(!isEdit()||!protect()))return;
 if(!commit())return;
 checked(nextMix,media.duration);
 if(isEdit())history();else dirty();
 media.mix=nextMix;
 if(structural){
   cancelRun();cancelPrime();phase='paused';
   if(at!==null)t=clamp(at,0,media.duration);
   const ix=scenes.findIndex(c=>t>=c.a&&t<c.b);if(ix>=0)selected=ix;
   if(!showID){saved={id:active().id,position:t,state:'paused'};current=selected;next=selected}
 }else{
   deck?.levels();
   if(visual&&phase==='playing')deck?.refreshVideo(t);
   if(visual&&phase!=='playing'&&deck){cancelRun()}
 }
 if(visual){
   thumbnails.clear();updateThumbnails();
   if(phase!=='playing'){
     const pos=Math.min(t,media.duration-.0001,phase==='holding'?active().b-.0001:Infinity);
     if(structural&&!showID){
       const m=media,v=m.mix;
       still(m,pos).then(frame=>{if(media===m&&m.mix===v&&isEdit()&&!showID)paint(program,frame)}).catch(fail);
     }
     seekFrame(pos);
   }
   if(!isEdit())prepare();
 }
 if(structural){draw();reveal()}else{timeline();if(isEdit())$('undo').disabled=false}
 return true;
}
function snapshot(){
 return {mix:copyMix(media.mix),cues:scenes.map(copy),selected,material:media.parts?{parts:partsOf(media),rate:media.fps}:{video:media.video,audio:media.audio,extend:media.extended},revision:materialRev,wave,defaults};
}
let materialRev=0,revisionId=0;
async function installParts({parts,cues,index,at,incomingParts}){
 if(busy||!protect()||!commit())return;
 const expanded=sequence(parts,media.fps);
 expanded.mix=checked(ripple(media.mix,at,expanded.duration-media.duration),expanded.duration);
 normalizeMutes(expanded);
 busy=true;
 let controller=new AbortController(),accepted=false;
 modal('插入素材','<p>正在更新音画和波形…</p><progress id="insertProgress" max="100" value="0"></progress>',null,'取消',()=>controller.abort());
 try{
  const audioSrc=wave.length?sequence(incomingParts,media.fps):expanded;
  let values;
  try{
   const peaksNew=peaks(await measureAudio(audioSrc,controller.signal,n=>{if($('insertProgress'))$('insertProgress').value=n}));
   values=wave.length?spliceWave(wave,media.duration,peaksNew,audioSrc.duration,at):peaksNew;
  }finally{if(audioSrc!==expanded)audioSrc.dispose()}
  if(controller.signal.aborted)return;
  const first=await still(expanded,cues[index].a);
  if(controller.signal.aborted)return;
  if(!isEdit())setMode('edit');
  cancelRun();cancelPrime();history();
  const old=media;
  media=expanded;accepted=true;old.dispose();materialRev=++revisionId;
  scenes=cues;wave=values;selected=index;t=cues[index].a;defaults=cues.map(copy);
  current=0;saved={id:active().id,position:t,state:'armed'};next=selected;
  phase='paused';paint(review,first);paint(program,first);thumbnails.clear();
  draw();tracks.focus(active());reveal();updateThumbnails();tip('已插入，Ctrl / ⌘ + Z 可撤销。');
 }catch(e){if(!controller.signal.aborted)fail(e)}
 finally{if(!accepted)expanded.dispose();if($('insertProgress'))closeDialog();busy=false}
}
async function rewind(redo=false){
 if(!isEdit()||busy)return;
 const from=redo?redoList:undoList,to=redo?undoList:redoList;
 const prev=from.at(-1);if(!prev)return;
 const changed=materialRev!==prev.revision;
 if(changed&&showID)return tip('请先关闭投影再撤销主时间线编辑。');
 busy=true;
 try{
  let src=media;
  if(changed){
   const m=prev.material;
   src=m.parts?sequence(m.parts,m.rate):await source(m.video,m.audio,{extend:m.extend});
  }
  cancelRun();phase='paused';to.push(snapshot());from.pop();
  if(changed){
   media.dispose();media=src;materialRev=prev.revision;wave=prev.wave;defaults=prev.defaults;
   thumbnails.clear();current=0;
  }
  media.mix=copyMix(prev.mix);thumbnails.clear();cancelPrime();
  bin.add(allFiles(media));scenes=prev.cues;selected=prev.selected;formDirty=false;t=active().a;
  if(changed){saved={id:active().id,position:t,state:'armed'};next=selected;paint(program,await still(media,t))}
  dirty();draw();seekFrame(t);reveal();updateThumbnails();
 }catch(e){fail(e)}finally{busy=false}
}
function setCover(reset=false){
 if(!isEdit()||!commit())return;
 const c=active();cancelRun();phase='paused';history();
 if(reset)delete c.cover;else c.cover=clamp(t,c.a,c.b-.0001);
 draw();updateThumbnails();tip(reset?'已恢复入点缩略图。':'已设置本幕缩略图，播放入点保持不变。');
}
function createMark(){
 if(!isEdit()||!commit())return;
 if(phase==='playing')toggle();if(phase==='loading')return;
 markerDialog({bindMusic,cues:scenes,i:selected,time:t,src:media,esc,tip,save:({list,index})=>change(()=>{scenes=list;selected=index})});
}
async function checkTravel(){
 if(!protect()||!project?.canCheck)return;
 modal('核对演出包素材','<p id="travelPhase">正在读取校验清单…</p><progress id="travelPercent" max="100" value="0"></progress>',null,'停止核对',()=>host.cancelTravel());
 const el=$('travelPhase');
 try{
  const out=await host.checkTravel(project.token);
  if(!el.isConnected||!out)return;
  const affected=out.bad.slice(0,8).map(esc).join('<br>');
  modal(out.bad.length?'发现缺失或损坏的素材':'演出包素材校验通过',out.bad.length?`<p id="verifyBad">共 ${out.bad.length} 份异常，请重新复制后再使用。</p><p>${affected}</p>`:`<p id="verifyOk">打包清单中的 ${out.count} 份素材与导出时一致。请另行测试投影与音频设备。</p>`);
 }catch(e){if(el.isConnected){closeDialog();fail(e)}}
}
function exportTravel(){
 if(!protect()||!commit())return;
 const inUse=[...new Set([...allFiles(media),...effects,...music.items()].filter(Boolean).map(f=>f.identity||f.key))];
 const extras=bin.items().filter(f=>!inUse.includes(f.identity||f.key));
 modal('打包演出工程',`<div class="exportIntro"><b>${esc(title)}</b><p>${scenes.length} 幕　·　${inUse.length} 份源文件　·　${effects.filter(Boolean).length} 个外部音效　·　${music.items().length} 首伴奏</p>
  <p>复制完整源文件，保留缩略图、场次、台词、音效和伴奏列表，并逐个校验。请把生成的整个文件夹带到播放电脑，用 响当当ProMax 打开其中的工程。</p>
  <label class="optional"><input type="checkbox" id="withUnused" ${extras.length?'':'disabled'}>同时携带素材箱中另外 ${extras.length} 份文件</label>
  <small>打包时会收齐各轨道素材。原工程与本机快捷键不变。</small></div>
  <div id="travelStatus" hidden><p id="travelPhase">准备复制…</p><progress max="100" value="0" id="travelPercent"></progress><button id="travelStop">停止打包</button></div>`,async()=>{
    const btn=$('ok');if(btn.disabled)return false;
    btn.disabled=$('closeModal').disabled=$('cancel').disabled=true;$('tips').classList.add('committing');
    $('travelStatus').hidden=false;$('travelStop').onclick=()=>host.cancelTravel();
    const data=pack();if(!$('withUnused').checked)data.bin=[];
    try{
     const out=await host.travel(data);
     if(!out){tip('已取消打包。');return false}
     closeDialog();modal('演出包校验通过',`<p>已打包 ${out.count} 份文件，合计 ${(out.total/1048576).toFixed(1)} MB。</p><p class="travelPath">${esc(out.folder)}</p><p>复制整个文件夹。播放电脑需重新确认投影屏幕和音频设备。</p><button id="travelReveal">在文件夹中显示</button>`);
     $('travelReveal').onclick=()=>host.revealTravel();return false;
    }catch(e){fail(e);return false}
    finally{
     $('tips').classList.remove('committing');
     if($('travelStatus')){$('travelStatus').hidden=true;btn.disabled=$('closeModal').disabled=$('cancel').disabled=false}
    }
 },'选择位置并打包');
}
host.onprogress(p=>{if($('travelPhase')){$('travelPhase').textContent=p.index+' / '+p.count+'　'+p.name;$('travelPercent').value=p.percent}});

const layout=setupLayout($,tip,()=>{if(media){timeline();tick()}});
function tip(message,ms=3000){
 clearTimeout(tip.timer);$('toast').textContent=message;$('toast').hidden=false;tip.timer=setTimeout(()=>$('toast').hidden=true,ms);
}
function fail(e){
 const msg=String(e?.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'');
 console.error(msg);tip(msg,5600);
}
window.addEventListener('unhandledrejection',e=>{e.preventDefault();fail(e.reason)});
function closeDialog(){
 const f=cancelDialog;cancelDialog=null;$('veil').hidden=true;$('tips').innerHTML='';f?.();
}
function modal(name,html,fn=null,cta='知道了',onCancel=null){
 if(!$('veil').hidden)closeDialog();
 cancelDialog=onCancel;$('veil').hidden=false;
 $('tips').innerHTML=`<div class="modalTitle flex"><h2>${esc(name)}</h2><span class="space"></span><button id="closeModal">${icon('close')}</button></div>${html}<div class="actions flex">${fn?'<button id="cancel">取消</button>':''}<button class="primary" id="ok">${esc(cta)}</button></div>`;
 $('closeModal').onclick=closeDialog;if(fn)$('cancel').onclick=closeDialog;
 $('ok').onclick=async()=>{try{if(!fn||await fn()!==false)closeDialog()}catch(e){fail(e)}};
}
async function confirmReplace(fn){
 if(project&&mod&&media){if(!await flush())return}
 if(!mod)return fn();
 modal('当前演出有未保存的修改','<p>载入新演出会替换当前编排。需要保留时请先取消并保存。</p>',()=>{closeDialog();fn();return false},'继续');
}
function dirty(flag=true){
 mod=flag;changes++;host.dirty(flag);
 $('projectName').textContent=(flag?'• ':'')+title;
 $('projectName').title='更改演出名称 · '+title;
 clearTimeout(autoTimer);
 if(!flag){status(project?'已保存':'示例 · 请另存');return}
 if(!project||loadingProject){status('请先保存工程');return}
 status('待保存');
 autoTimer=setTimeout(()=>flush(),650);
}
function protect(){
 if(showID){tip('请先关闭投影再更换整部演出。');return false}
 if(phase==='playing'||phase==='loading'){tip('请先暂停当前片段。');return false}
 return true;
}
function history(){
 undoList.push(snapshot());redoList.length=0;
 while(undoList.length>40)undoList.shift();
 dirty();
}
function renderOutput(){
 if(!outCanvas||!overlay||overlay.closed)return;
 if(blackout||!media){
    const g=outCanvas.getContext('2d',{alpha:false});g.fillStyle='black';g.fillRect(0,0,outCanvas.width,outCanvas.height);
 }else paint(outCanvas,program);
}
function screens(s){
 const prev=$('devices').value,prior=showID;
 showID=s.active;deviceList=s.items;quickKey=!!s.emergency;
 $('devices').innerHTML=s.items.length?s.items.map((d,i)=>`<option value="${esc(d.id)}">${esc(d.label)} · ${d.bounds.width}×${d.bounds.height}</option>`).join(''):'<option value="">未连接扩展屏</option>';
 if(showID)$('devices').value=showID;else if(s.items.some(x=>x.id===prev))$('devices').value=prev;
 $('devices').disabled=!!showID;
 if(prior&&!showID){if(!s.standby)overlay=outCanvas=null;blackout=cueBlack=false;tip('已撤下 响当当ProMax 输出窗口。')}
 $('power').classList.toggle('on',!!showID);
 $('power').title=showID?'关闭投影，交还下层画面':'接管选定的扩展屏';
 if(media){controls();if(!isEdit()){monitors();tick()}}
}
async function power(){
 if(powerBusy)return;
 if(showID){powerBusy=true;try{screens(await host.project(''))}finally{powerBusy=false}return}
 if(isEdit()||!media||inHome()||layout.active()){tip('请先进入演出模式，再打开投影。');return}
 const id=$('devices').value;
 if(!id){tip('请将外接显示器设为扩展桌面，控制台留在操作屏。',4500);return}
 powerBusy=true;
 try{
    const reuse=await host.arm(id,!!(outCanvas&&overlay&&!overlay.closed));
    if(!reuse)overlay=window.open('about:blank','StageCueOutput');
    if(!overlay)throw Error('无法建立大屏窗口。');
    const doc=overlay.document;doc.title='响当当ProMax 投影';doc.documentElement.style.cssText='background:#000;overflow:hidden;cursor:none';
    doc.body.style.cssText='margin:0;background:#000;overflow:hidden';
    if(!reuse)outCanvas=doc.createElement('canvas');
    outCanvas.style.cssText='display:block;width:100vw;height:100vh;object-fit:contain;background:#000';
    if(!reuse)doc.body.replaceChildren(outCanvas);renderOutput();
    screens(await host.project(id));
    if(showID)tip('投影已开启。'+(quickKey?'紧急撤下快捷键为 Ctrl / ⌘ + Alt + Shift + P。':'在控制台按 Esc 撤下。'));
 }catch(e){await host.project('').catch(()=>{});outCanvas=overlay=null;fail(e)}
 finally{powerBusy=false}
}
function black(){
 if(!showID&&!blackout){tip('尚未开启投影。');return}
 cueBlack=false;blackout=!blackout;renderOutput();controls();if(!isEdit()){monitors();tick()}
}
function gainUpdate(){
 if(master)master.gain.setTargetAtTime(muted?0:gain,ctx.currentTime,.01);
}
function mute(){muted=!muted;gainUpdate();controls()}
async function initSound(){
 if(!ctx){
   ctx=new AudioContext({latencyHint:'interactive'});master=ctx.createGain();master.gain.value=muted?0:gain;master.connect(ctx.destination);
 }
 if(ctx.state!=='running')await ctx.resume()
}
let fxPrefs=[];
const fxName=i=>effects[i]?.name||(fxPrefs[i]?.sample?fxButtons[i][1]:'');
function markPlaying(i,on){
 for(const el of document.querySelectorAll('[data-fx-slot="'+i+'"]'))el.classList.toggle('playing',on);
 const audition=$('fxT'+i);if(audition)audition.textContent=on?'停止':'试听';
}
function endFx(i){
 const run=fxNodes.get(i);if(!run)return;
 fxNodes.delete(i);cancelAnimationFrame(run.raf);run.player?.stop();
 run.src?.dispose();run.gain?.disconnect();markPlaying(i,false);
}
function stopFx(){for(const i of [...fxNodes.keys()])endFx(i)}
async function fire(i,fromKey=false){
 if(fxNodes.has(i)){endFx(i);return}
 const f=effects[i];
 if(!fxName(i)){
   if(!fromKey)return bin.collect(()=>host.collect('sounds'),'fx',i);
   return tip('音效 '+(i+1)+' 为空。点击或拖入音频即可设置。');
 }
 const run={};fxNodes.set(i,run);markPlaying(i,true);
 const current=()=>fxNodes.get(i)===run;
 try{
  await initSound();if(!current())return;
  run.gain=ctx.createGain();run.gain.gain.value=fxPrefs[i].gain;run.gain.connect(master);
  if(f){
    const src=await source(null,f);
    if(!current()){src.dispose();return}
    run.src=src;
    const player=run.player=new Deck(src,0,src.duration);
    await player.ready;if(!current())return;
    player.start(ctx,run.gain);
    const pump=()=>{
      if(!current())return;
      try{if(player.step().done)endFx(i);else run.raf=requestAnimationFrame(pump)}
      catch(e){endFx(i);fail(e)}
    };pump();
  }else{
    if(!fxBuffers.has('sample'))fxBuffers.set('sample',await ctx.decodeAudioData(await (await fetch('./assets/effects.mp3')).arrayBuffer()));
    if(!current())return;
    const node=run.player=ctx.createBufferSource();node.buffer=fxBuffers.get('sample');node.connect(run.gain);
    node.onended=()=>{if(current())endFx(i)};
    node.start(0,fxButtons[i][2],fxButtons[i][3]);
  }
 }catch(e){if(current()){endFx(i);fail(e)}}
}
function assignFx(i,rows){
 const sounds=rows.filter(f=>f.kind==='audio');
 if(!sounds.length)return tip('请拖入音频文件。其他素材已留在素材箱。');
 const n=Math.min(4-i,sounds.length);
 sounds.slice(0,n).forEach((file,j)=>{endFx(i+j);effects[i+j]=file;fxPrefs[i+j]={sample:false,gain:1}});
 dirty();board();bin.refresh();if($('fxfiles'))fxSettings();
 tip('已设置 '+n+' 个音效。'+(rows.length>n?'其余文件保留在素材箱。':''));
}
function board(){
 for(const [el,prefix] of [[$('fx'),'f'],[$('fxEdit'),'ef']]){
   el.innerHTML=fxButtons.map(([ico],i)=>{
    const n=fxName(i);
    return `<button data-fx-slot="${i}" id="${prefix+i}" class="${n?'':'empty'} ${fxNodes.has(i)?'playing':''}" title="${esc(n||'添加音频')} · 拖入音频，右键设置">${icon(n?(effects[i]?'sound':ico):'add')}<span>${esc(n?n.replace(/\.[^.]*$/,''):'添加')}</span> <kbd>${i+1}</kbd></button>`;
   }).join('');
   fxButtons.forEach((_,i)=>{
    $(prefix+i).onclick=()=>fire(i);
    $(prefix+i).oncontextmenu=e=>{e.preventDefault();soundboard()};
   });
 }
}
function fxSettings(){
 $('fxfiles').innerHTML=fxButtons.map((_,i)=>`<div class="fxLine" data-fx-slot="${i}">
   <kbd>${i+1}</kbd><div><strong>${esc(fxName(i)||'拖入音频')}</strong><input aria-label="音效 ${i+1} 音量" id="fxV${i}" type="range" min="0" max="100" value="${Math.round(fxPrefs[i].gain*100)}"></div>
   <button id="fxT${i}" ${fxName(i)?'':'disabled'}>${fxNodes.has(i)?'停止':'试听'}</button>
   <button id="fxA${i}">选择</button><button id="fxR${i}" ${fxName(i)?'':'disabled'}>清空</button>
  </div>`).join('');
 fxButtons.forEach((_,i)=>{
  $('fxT'+i).onclick=()=>fire(i);
  $('fxA'+i).onclick=()=>bin.collect(()=>host.collect('sounds'),'fx',i);
  $('fxR'+i).onclick=()=>{endFx(i);effects[i]=null;fxPrefs[i]={gain:1,sample:false};dirty();board();fxSettings();bin.refresh()};
  $('fxV'+i).oninput=e=>{
    const value=fxPrefs[i].gain=+e.target.value/100;
    const channel=fxNodes.get(i)?.gain;if(channel)channel.gain.setTargetAtTime(value,ctx.currentTime,.01);
    dirty();
  };
 });
}
function soundboard(){
 modal('主音量与临时音效',`<div class="volRow"><span>总音量</span><input id="gain" type="range" min="0" max="100" value="${gain*100}"><samp id="gainText">${Math.round(gain*100)}%</samp></div>
 <p>可拖入音频或多选文件，从所选槽位起依次替换。数字键 1–4 触发，再按停止。试听走当前音频输出。</p><div id="fxfiles"></div>`);
 $('gain').oninput=e=>{gain=e.target.value/100;gainUpdate();$('gainText').textContent=e.target.value+'%'};
 fxSettings();
}
function route(frame){
 const target=isEdit()?review:program;
 paint(target,frame);if(!isEdit()&&showID)renderOutput();
}
function cancelRun(){scrubber.cancel();rev++;snap++;jumpRequest=null;deck?.stop();deck=null}
function cancelPrime(){ready?.stop();ready=null;previewReady=false}
function primeMusic(){
 const target=manual&&phase==='armed'?current:next;
 music.prime(!isEdit()&&media&&target!==null?scenes[target]?.musicId:null);
}
function prepare(){
 cancelPrime();primeMusic();
 if(next===null||isEdit()||!media)return;
 const c=scenes[next];if(!c)return;
 const p=ready=new Deck(media,c.a,c.b);
 p.ready.then(()=>{
   if(p!==ready||p.aborted)return;
   paint(preview,p.first);previewReady=true;
   if(!isEdit()){monitors();tick()}
 }).catch(e=>{if(p===ready){cancelPrime();fail(e)}});
}
function pad(){
 renderPad({$,icon,esc,fmt,manual,phase,cues:scenes,current,next,previewCursor,jump:jumpRequest,atEnd:t>=active().b-.001});
}
function setTransport(useManual){
 if(isEdit()||manual===useManual||phase==='loading'||busy||layout.active())return;
 manual=useManual;previewCursor=null;
 try{localStorage.setItem(transportPreference,manual?'play':'go')}catch{tip('未能保存播放模式，本次切换仍然生效。')}
 // Keep PGM and its running audio untouched. Only the standby monitor changes.
 next=!manual&&phase==='armed'?current:following(current,scenes.length);
 cancelPrime();draw(false);prepare();reveal();
}
function navigate(delta){
 if(isEdit()||busy||layout.active())return;
 const i=stepTarget({manual,current,previewCursor,pending:jumpRequest?.index,count:scenes.length},delta);
 if(i!==null)choose(i);
}
function takePrepared(c){
 if(!ready||ready.a!==c.a||ready.b!==c.b)return null;
 const p=ready;ready=null;previewReady=false;return p;
}
// Display the new first frame without starting the Web Audio clock.
// Repeated navigation cancels the previous decoder. A fast Space belongs to this jump only.
async function armCue(index){
 if(!manual||isEdit()||!scenes[index]||busy||(phase==='loading'&&!jumpRequest))return;
 const c=scenes[index],cached=takePrepared(c);
 cancelRun();cancelPrime();
 const request=jumpRequest={index,play:false};
 phase='loading';pad();
 try{
   const p=deck=cached||new Deck(media,c.a,c.b);
   await p.ready;
   if(jumpRequest!==request||p.aborted)return;
   jumpRequest=null;current=index;t=c.a;phase='armed';next=following(index,scenes.length);
   if(cueBlack)blackout=cueBlack=false;
   route(p.first);draw(false);reveal();prepare();
   if(request.play)primaryAction();
 }catch(err){
   if(jumpRequest!==request)return;
   cancelRun();phase='paused';draw(false);prepare();fail(err);
 }
}
function primaryAction(){
 if(isEdit())return toggle();
 if(!manual)return go();
 if(jumpRequest){jumpRequest.play=!jumpRequest.play;pad();return}
 if(phase==='loading')return;
 const action=mainAction(true,phase,t>=active().b-.001,next!==null);
 if(action==='pause'||action==='resume')return toggle();
 start(active().a,current);
}
async function start(position,idx=null){
 const switching=idx!==null,c=switching?scenes[idx]:active();
 // A silent armed deck can be started directly without decoding its opening twice.
 const armed=switching&&idx===current&&phase==='armed'&&deck&&!deck.context&&deck.a===position&&deck.b===c.b;
 const d=armed?deck:switching?takePrepared(c):null;
 if(armed)deck=null;
 cancelRun();const id=rev;
 const at=clamp(position,c.a,c.b-.001);
 const intro=!isEdit()&&c.musicId&&(switching||at===c.a)?music.prime(c.musicId):null;
 phase='loading';const run=deck=d||new Deck(media,at,c.b);
 if(!isEdit())pad();
 try{
   await Promise.all([initSound(),run.ready,intro?.ready]);if(id!==rev||run.aborted)return;
   if(switching){
     current=idx;previewCursor=null;next=following(idx,scenes.length);
     if(cueBlack)blackout=cueBlack=false;
     if(blackout&&showID)tip('黑场保持中，按 B 恢复大屏。');
     else if(!showID)blackout=false;
   }
   t=at;phase='playing';route(run.first);
   draw(false);
   const when=ctx.currentTime+.04;
   run.start(ctx,master,when);
   if(intro)music.launch(intro,ctx,master,when);
   if(switching){
     if(!ready||ready.a!==scenes[next]?.a||ready.b!==scenes[next]?.b)prepare();
     else primeMusic();
     reveal();
   }
 }catch(err){if(id===rev){cancelRun();phase='paused';fail(err);draw(false);if(switching)prepare()}}
}
function go(){
 if(isEdit())return toggle();
 if(next==null||phase==='loading'||!scenes[next])return;
 start(scenes[next].a,next)
}
function toggle(){
 if(phase==='loading')return;
 if(phase==='playing'){cancelRun();phase='paused';draw(false)}
 else if(phase==='armed')primaryAction();
 else{const c=active();start(t<c.a||t>=c.b-.001?c.a:t)}
}
function stop(){
 const interrupted=!!jumpRequest;
 cancelRun();stopFx();music.stop();phase='paused';draw(false);if(interrupted)prepare();tip('已停音并保持当前画面。')
}
function finish(){
 const c=active(),trailing=deck?.lastEnd;
 cancelRun();t=c.b;phase='holding';
 if(!isEdit()&&!c.musicId){
   if(c.end==='auto'&&next!==null&&$('veil').hidden){go();return}
   if(c.end==='black'&&!blackout){blackout=cueBlack=true;renderOutput()}
 }
 if(!trailing||trailing<c.b-.002)seekFrame(c.b-.0001);
 draw(false);
}
function advance(){
 if(phase!=='playing'||!deck)return;
 try{
   const {now,frame,done}=deck.step();t=now;
   if(frame)route(frame);
   if(done)finish();else tick();
 }catch(e){stop();fail(e)}
}
let lastFrame=0;
function raf(){lastFrame=performance.now();advance();requestAnimationFrame(raf)}
requestAnimationFrame(raf);
setInterval(()=>{if(phase==='playing'&&performance.now()-lastFrame>=20)advance()},15);
async function seekFrame(pos){
 const id=++snap,src=media;
 try{const image=await still(src,pos);if(id===snap&&media===src)route(image)}
 catch(e){if(id===snap)fail(e)}
}
function moveTo(val){
 if(!isEdit())return;
 cancelRun();phase='paused';const c=active();
 t=clamp(Math.round(val*media.fps)/media.fps,c.a,c.b);
 seekFrame(Math.min(t,c.b-.0001));tracks.center(t);tick();$('playTest').innerHTML=icon('play');
}
function choose(i){
 if(i<0||i>=scenes.length)return;
 if(isEdit()){
   if(!commit())return;
   cancelRun();selected=i;t=active().a;phase='paused';draw();seekFrame(t);
 }else{
   if(manual)return armCue(i);
   if(phase==='loading')return;
   previewCursor=i;next=i;cancelPrime();draw(false);prepare();
 }
 reveal();
}
function setMode(m){
 if(mode===m||!media||phase==='loading')return;
 layout.finish();
 if(isEdit()&&!commit())return;
 cancelRun();stopFx();cancelPrime();
 if(m==='edit'){
   music.clearStandby();music.pause();
   saved={id:scenes[current].id,position:t,state:phase==='playing'?'paused':phase};
   selected=current;phase='paused';mode=m;paint(review,program);
   if(showID)tip('大屏保持原画面。编辑预览音频仍会从当前设备播放。',5000);
 }else{
   mode=m;const i=scenes.findIndex(c=>c.id===saved?.id);
   current=Math.max(0,i);
   t=i<0?scenes[0].a:clamp(saved.position,scenes[current].a,scenes[current].b);
   phase=i<0?'armed':saved.state;
   previewCursor=!manual&&selected!==current?selected:null;
   next=manual?following(current,scenes.length):selected!==current||phase==='armed'?selected:following(current,scenes.length);
   if(!showID&&(i<0||media.mix?.tracks.length||media.mix?.hidden))seekFrame(phase==='holding'?Math.max(active().a,t-.0001):t);
 }
 draw();prepare();reveal()
}

function list(){
 music.tags();
 $('listTitle').textContent=isEdit()?'场次编排':'演出顺序';
 $('lock').innerHTML=isEdit()?icon('grip')+'拖动重排':icon('lock')+'顺序锁定';
 $('total').textContent=fmt(scenes.length);
 $('scenes').style.gridTemplateRows='repeat('+scenes.length+',minmax(var(--cue-h), 1fr))';
 const oldScroll=$('scenes').scrollTop;
 $('scenes').innerHTML=scenes.map((c,i)=>{
   const now=current===i,up=next===i,cl=isEdit()?(i===selected?'picked':''):now?('current'+(phase==='playing'?' running':'')):up?'upnext':'';
   const sub=isEdit()?`${short(c.a)} – ${short(c.b)}`:short(c.b-c.a);
   const state=now&&phase==='armed'?'待命':now?(phase==='playing'?'播放中':phase==='holding'?'已定格':'已暂停'):up?'下一幕':i<current?'已播完':c.musicId?'伴奏联动':c.end==='auto'?'自动衔接':c.end==='black'?'结束黑场':'等待触发';
   const end=now&&phase==='armed'&&!isEdit()?icon('arrow'):isEdit()?icon('grip'):now?icon(phase==='playing'?'sound':'pause'):up?icon('arrow'):i<current?icon('check'):'';
   return `<div role="button" tabindex="0" data-index="${i}" draggable="${isEdit()}" class="scene ${cl}" title="${isEdit()?'编辑并预览':manual?'切至首帧待命':'准备切入'} · ${esc(c.name)}">
    <span class="seq">${fmt(i+1)}</span>${art(c,'thumb')}<div class="desc"><strong>${esc(c.name)}</strong><small><span class="mono">${sub}</span>${c.musicId?'<span class="cueNote" title="随幕播放 · '+esc(music.find(c.musicId)?.name)+'">♫</span>':''}${isEdit()?'':'<span>·</span>'+state}</small></div><div class="endIcon">${end}</div></div>`
 }).join('');
 $('scenes').scrollTop=oldScroll;
}
function monitors(){
 if(isEdit()||!media)return;
 const v=active(),n=next==null?null:scenes[next],h=phase==='holding';
 const hidden=blackout;
 let label=phase==='armed'&&!blackout?'首帧待命':blackout?'黑场':phase==='playing'?'播放中':h?'尾帧定格':phase==='loading'?'载入中':'已暂停';
 if($('tips').classList.contains('importer')&&$('tips').classList.contains('committing'))label='导入中';
 $('program').innerHTML=`<div class="monitorhead"><div class="indicator">PGM</div><em></em><span class="num">${fmt(current+1)}</span><h2>${esc(v.name)}</h2><span class="space"></span><span class="mstate ${hidden?'neutral':phase==='playing'?'run':''}">${icon(hidden?'black':phase==='playing'?'play':'pause')}${label}</span></div>
 <div class="art" id="pgmFrame"></div>
 <div class="under">${icon('volume')}<span class="mono" id="elapsed"></span><div class="progress"><b id="bar"></b></div><div class="remaining"><small>剩余</small><span id="left" class="mono"></span></div></div>`;
 $('preview').innerHTML=`<div class="monitorhead"><div class="indicator">PVW</div><em></em><span class="num">${n?fmt(next+1):''}</span><h2>${n?esc(n.name):manual?'无下一幕':'演出结束'}</h2><span class="space"></span>${n&&!previewReady?'<span class="mstate neutral">预载中</span>':n?'<span class="mstate ready">'+icon('check')+'已就绪</span>':''}</div>
 ${n?'<div class="art" id="pvwFrame"></div>':`<div class="art dark"><div id="shadeText">${manual?'当前已是最后一幕':'从提示单选择下一幕'}</div></div>`}
 <div class="under">${icon('flag')}<small>入点</small><span class="mono">${n?timecode(n.a):'—'}</span><span class="space"></span><span class="remaining">${icon('clock')}<small>时长</small><span class="mono">${n?short(n.b-n.a):'—'}</span></span></div>`;
 if(!hidden)$('pgmFrame').append(program);
 if(n&&previewReady)$('pvwFrame').append(preview);
 if(n&&!previewReady)$('pvwFrame').innerHTML=art(n,'loadingStill');
 const waiting=manual&&(phase==='armed'||phase==='paused');
 const cue=waiting?v:n;
 const verb=!manual?'时按 GO':waiting?'时按空格':!v.musicId&&v.end==='auto'?' · 自动衔接':'';
 const txt=cue?(cue.trigger==='动作完成'?cue.line:'“'+cue.line+'”'):'本幕为最后一幕';
 $('line').style.setProperty('--line-size',txt.length>65?'15px':txt.length>32?'18px':'23px');
 $('line').textContent=txt;$('line').title=txt;
 const linkedSong=music.find(cue?.musicId);
 const detail=linkedSong?'<span class="linkedTitle" title="'+esc(linkedSong.name)+'">♫ '+esc(linkedSong.name.replace(/\.[^.]+$/,''))+'</span> · 尾帧定格':!manual||waiting?(cue?.end==='auto'?'播完自动衔接':cue?.end==='black'?'播完切至黑场':'音频结束后定格'):!v.musicId&&v.end==='auto'?'本幕结束自动衔接':'选下一幕，再按空格';
 const focus=cue||v,here=waiting||!cue,idx=here?current:next;
 $('what').classList.toggle('isHere',here);
 $('what').innerHTML=`<span class="cueBadge">${here?'当前幕':'下一幕'}</span><b>${fmt(idx+1)}</b><strong>${esc(focus.name)}</strong>`;
 $('what').title=focus.name;
 $('role').innerHTML=cue?`${icon('quote')}<b>${esc(cue.actor)}</b><span>·</span>${cue.trigger}${verb}<span>·</span>${detail}`:icon('check')+(manual?'可用上一幕返回，或点重播本幕。':'需要重演时，点选左侧场次。');
 $('what').parentElement.scrollTop=0;
 pad();
 $('pauseMain').innerHTML=phase==='playing'?icon('pause')+'暂停':phase==='holding'?icon('hold')+'定格中':icon('play')+'继续';
 $('pauseMain').disabled=phase==='loading'||phase==='holding'||phase==='armed'; if(phase==='armed')$('pauseMain').innerHTML=icon('pause')+'待命';
}

function controls(){
 $('modeEdit').classList.toggle('chosen',isEdit());$('modeShow').classList.toggle('chosen',!isEdit());
 $('desk').dataset.mode=mode;layout.mode(mode);$('power').classList.toggle('on',!!showID);
 $('black').disabled=!showID&&!blackout;$('black').classList.toggle('on',blackout);
 $('black').innerHTML=icon('black')+(blackout?'恢复':'黑场')+' <kbd>B</kbd>';
 $('mute').classList.toggle('on',muted);$('mute').innerHTML=icon(muted?'mute':'volume')+(muted?'恢复声音':'静音');
 $('listen').innerHTML=icon(muted?'mute':'volume');
}
function draw(form=true){
 controls();list();timeline();bin.refresh();
 if(!isEdit())monitors();
 else{
    const c=active();
    $('size').textContent=media.parts?media.parts.length+' 个片段':media.vt?media.w+' × '+media.h:'纯音频';
    $('fps').textContent=media.fps.toFixed(2).replace(/\.00$/,'')+' FPS';
    $('undo').disabled=!undoList.length;$('redo').disabled=!redoList.length;
    $('autoCover').disabled=!Number.isFinite(c.cover);
    $('setCover').classList.toggle('pinned',Number.isFinite(c.cover));
    $('frame').replaceChildren(review);
    $('playTest').innerHTML=icon(phase==='playing'?'pause':'play');
    $('audition').textContent=fmt(selected+1)+'  ·  '+c.name;
    if(form)fill(c);
 }
 tick();
}
function confirmRemoval(f,proceed){
 const ids=scenes.flatMap((c,i)=>c.musicId===f.musicId?[fmt(i+1)]:[]);
 const impacted=ids.length>12?ids.slice(0,12).join('、')+' 等 '+ids.length+' 幕':ids.join('、')+' 幕';
 modal('移除已关联的伴奏',`<p>「${esc(f.name)}」用于第 ${impacted}。</p><p>移除后，这些场次将解除关联并恢复原有结束动作。素材箱和磁盘中的文件都会保留。</p>`,()=>{proceed()},'移除并解除关联');
}
function musicChanged(removed){
 if(removed){
   for(const arr of [scenes,defaults,...[...undoList,...redoList].flatMap(x=>[x.cues,x.defaults])]){
     for(const c of arr||[])if(c.musicId===removed)delete c.musicId;
   }
 }
 bin.refresh();
 if(isEdit())renderMusic($('cueMusic'),$('end'),$('cueMusic').value);
 if(removed&&media){
   list();
   if(!isEdit()){monitors();tick()}
 }
}
function musicEnd(select,ending){
 const linked=!!select.value;
 if(!ending.dataset.labels)ending.dataset.labels=JSON.stringify([...ending.options].map(o=>o.textContent));
 const labels=JSON.parse(ending.dataset.labels);
 [...ending.options].forEach((o,i)=>o.textContent=linked&&o.selected?'尾帧定格，伴奏继续':labels[i]);
 ending.disabled=linked;
 select.closest('.cueMusic').classList.toggle('linked',linked);
 if(ending===$('end'))$('endCaption').textContent=linked?'画面结束后':'音频结束后';
 select.title=linked?select.selectedOptions[0].textContent:'不触发新伴奏，已播放的音乐保持原状态';
}
function renderMusic(select,ending,id,items=music.items()){
 const options=items.map((f,i)=>new Option(fmt(i+1)+' · '+f.name+(f.duration?'  ·  '+short(f.duration):''),f.musicId));
 select.replaceChildren(new Option('不关联 · 保持当前伴奏',''),...options);
 select.value=items.some(f=>f.musicId===id)?id:'';
 musicEnd(select,ending);
}
function bindMusic(select,add,ending,id,draft=null){
 renderMusic(select,ending,id,draft?.items());
 select.oninput=()=>musicEnd(select,ending);
 select.onchange=()=>{
   musicEnd(select,ending);
   if(select===$('cueMusic')){
     if(!formDirty&&select.value!==(active().musicId||'')){formDirty=true;dirty()}
     commit(true);
   }
 };
 add.onclick=async()=>{
   const src=media,cue=active()?.id;
   const accept=select.closest('dialog')?.querySelector('#mkAccept');
   if(accept)accept.disabled=true;
   add.disabled=true;
   try{
     const rows=draft?await draft.import():await bin.collect(()=>host.collect('music'),'music');
     if(!rows?.length||!select.isConnected||(!draft&&(!isEdit()||src!==media||active().id!==cue)))return;
     renderMusic(select,ending,rows[0].musicId,draft?.items());
     select.dispatchEvent(new Event('input',{bubbles:true}));
     select.dispatchEvent(new Event('change',{bubbles:true}));
     if(!draft)tip((rows.length>1?'已添加 '+rows.length+' 首，已选第一首':'已添加到演出伴奏列表')+' · '+rows[0].name);
   }finally{add.disabled=false;if(accept)accept.disabled=false}
 };
}
function fill(c){
 $('editNumber').textContent='CUE '+fmt(selected+1);
 $('apply').innerHTML=icon('check')+(project?'立即保存':'应用修改');
 for(const f of ['name','actor','end','trigger'])$(f).value=c[f];
 bindMusic($('cueMusic'),$('cueMusicAdd'),$('end'),c.musicId);
 $('inPoint').value=timecode(c.a);$('outPoint').value=timecode(c.b);
 $('dialogue').value=c.line;$('duration').textContent='时长 '+timecode(c.b-c.a);
 formDirty=false;
}
function tick(){
 if(phase==='playing'&&t<active().b)tracks.center(t);
 $('needle').style.left=(100*t/media.duration)+'%';$('tc').textContent=timecode(t);
 if(isEdit())$('locator').textContent=timecode(t);
 else{
   const c=active(),fraction=clamp((t-c.a)/(c.b-c.a),0,1);
   $('elapsed').textContent=short(Math.max(0,t-c.a));$('left').textContent=short(Math.ceil(Math.max(0,c.b-t)));$('bar').style.width=(100*fraction)+'%';
 }
 
}

function art(c,cls=''){
 const key=cls==='loadingStill'?c.a:coverTime(c);
 return `<div class="art ${cls}" data-shot="${key}" style="background-image:url(${thumbnails.get(key)||''})"></div>`;
}
function coverTime(c){return Number.isFinite(c.cover)&&c.cover>=c.a&&c.cover<c.b?c.cover:c.a}
async function updateThumbnails(){
 const src=media,serial=++thumbRevision;
 for(const c of scenes){
   if(media!==src||serial!==thumbRevision)return;
   const at=coverTime(c);if(thumbnails.has(at))continue;
   try{
     const frame=await thumbnail(src,at,384);
     if(media!==src||serial!==thumbRevision)return;
     thumbnails.set(at,frame);
     document.querySelectorAll('[data-shot="'+at+'"]').forEach(n=>n.style.backgroundImage='url('+frame+')');
   }catch{if(media!==src)return}
 }
}
function reveal(){
 const index=isEdit()?selected:manual?current:(next??current);
 $('scenes').querySelector('[data-index="'+index+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
 const x=t/media.duration*$('lane').clientWidth;
 if(x<$('scroll').scrollLeft||x>$('scroll').scrollLeft+$('scroll').clientWidth)$('scroll').scrollLeft=Math.max(0,x-$('scroll').clientWidth*.3);
}
function stamp(i){
 const el=$('scenes').querySelector('[data-index="'+i+'"]');
 if(el)el.scrollIntoView({block:'nearest'});
}
function commit(quiet=false){
 if(!formDirty||!isEdit())return true;
 const c=active(),a=$('inPoint').value.trim()===timecode(c.a)?c.a:seconds($('inPoint').value,media.fps),b=$('outPoint').value.trim()===timecode(c.b)?c.b:seconds($('outPoint').value,media.fps);
 const candidate={...c,a,b,name:$('name').value.trim()||c.name,line:$('dialogue').value,actor:$('actor').value.trim(),end:$('end').value,musicId:$('cueMusic').value||undefined,trigger:$('trigger').value};
 try{validate(scenes.map(x=>x===c?candidate:x),media.duration,media.fps)}
 catch(e){status('时间范围无效',true);if(!quiet)tip(e.message,5000);return false}
 if(phase==='playing'&&(a!==c.a||b!==c.b)){cancelRun();phase='paused';$('playTest').innerHTML=icon('play')}
 history();scenes[selected]=tidyThumb(candidate);formDirty=false;updateThumbnails();
 $('audition').textContent=fmt(selected+1)+'  ·  '+candidate.name;
 list();timeline();return true;
}
function apply(){
 if(!commit())return;
 cancelRun();phase='paused';t=clamp(t,active().a,active().b);
 draw();seekFrame(Math.min(t,active().b-.0001));
 if(project)save();else tip('已应用。请先保存示例副本以开启自动保存。');
}
function mark(which){
 if(!isEdit())return;
 const x=which==='i'?'inPoint':'outPoint',old=$(x).value;
 $(x).value=timecode(t);formDirty=true;
 if(!commit()){$(x).value=old;return}
 cancelRun();phase='paused';draw();tip(which==='i'?'已设定入点':'已设定停点');
}
function uid(){return Math.max(-1,...scenes.map(c=>c.id))+1}
function change(fn){
 if(!isEdit()||!commit())return;
 cancelRun();phase='paused';history();
 try{
   fn();scenes.forEach(tidyThumb);validate(scenes,media.duration,media.fps);
   t=active().a;draw();seekFrame(t);reveal();updateThumbnails();
 }catch(e){undo();fail(e)}
}
function undo(){return rewind()}
function split(){
 const c=active();
 if(t-c.a<1/media.fps||c.b-t<1/media.fps)return tip('在时间线上点选本幕中间的位置，再点分幕。');
 const at=t;change(()=>{
   const v=active(),id=uid();
   scenes.splice(selected+1,0,{...v,a:at,id,musicId:undefined,color:scene(0,1,id).color,name:v.name.slice(0,29)+' · 后段'});
   v.b=at;v.end='hold';selected++;
 });
}
function merge(){
 change(()=>{
   const c=active(),right=scenes.filter(x=>x.a>c.a).sort((x,y)=>x.a-y.a)[0];
   if(!right)throw Error('原片中没有后一幕。');
   c.b=right.b;scenes=scenes.filter(x=>x!==right);selected=scenes.indexOf(c);
 });
}
function insert(){
 if(!commit())return;
 let s=0,gaps=[];
 for(const c of [...scenes].sort((a,b)=>a.a-b.a)){if(c.a-s>=1/media.fps)gaps.push([s,c.a]);s=c.b}
 if(media.duration-s>=1/media.fps)gaps.push([s,media.duration]);
 const g=gaps.find(x=>x[0]>=t-.00001)||gaps[0];
 if(!g)return tip('时间线已全部覆盖。请使用分幕或先调整片段边界。');
 modal('新增场次',`<p>从尚未使用的素材中新增一幕。</p><select id="gapPick">${gaps.map(([a,b],i)=>`<option value="${i}" ${a===g[0]?'selected':''}>${timecode(a)} — ${timecode(b)}</option>`).join('')}</select>`,()=>{
   const [a,b]=gaps[+$('gapPick').value];change(()=>{const c=scene(a,b,uid());scenes.splice(++selected,0,c)});
 },'新增');
}
const editor=clipEditor({$,modal,esc,fail,tip,
 get:()=>({src:media,cues:scenes,wave,edit:isEdit()}),
 ready:()=>isEdit()&&!busy&&protect()&&commit(),
 async apply(result,message){
  if(!isEdit()||busy||!protect())return false;
  const {parts,cues,index,mix}=result;
  const nextMedia=sequence(parts,media.fps);
  nextMedia.mix=mix;
  busy=true;
  const before=media;
  try{
    const frame=await still(nextMedia,cues[index].a);
    if(media!==before||!isEdit()||showID||phase==='playing')return false;
    history();cancelRun();cancelPrime();
    media=nextMedia;materialRev=++revisionId;before.dispose();
    scenes=cues;defaults=scenes.map(copy);wave=result.wave;
    current=selected=next=index;t=active().a;phase='paused';formDirty=false;
    saved={id:active().id,position:t,state:'armed'};previewCursor=null;
    thumbnails.clear();paint(review,frame);paint(program,frame);
    draw();reveal();updateThumbnails();tip(message+'，Ctrl / ⌘ + Z 可撤销。');return true;
  }catch(e){fail(e);return false}
  finally{if(media!==nextMedia)nextMedia.dispose();busy=false}
 }});
const move=editor.move;
$('trimMaster').onclick=()=>editor.edit(selected);
function seekPointer(e,drag=false){
 if(busy||!media||!$('veil').hidden||layout.active())return;
 const lane=$('lane').getBoundingClientRect();
 if(!isEdit()){
   if(!drag){const target=e.target.closest('.clip');if(target)choose(+target.dataset.index)}
   return;
 }
 const raw=clamp((e.clientX-lane.left)*media.duration/lane.width,0,media.duration);
 const pos=clamp(Math.round(raw*media.fps)/media.fps,0,media.duration);
 const at=Math.min(pos,media.duration-.0001);
 const i=scenes.findIndex(c=>at>=c.a&&at<c.b);
 const changed=i>=0&&i!==selected;
 if(changed&&!commit())return;
 if(!drag)cancelRun();
 if(changed)selected=i;
 phase='paused';t=pos;
 if(changed){draw();stamp(i)}
 else{tick();$('playTest').innerHTML=icon('play')}
 // Gaps between markers still carry source frames, so preview through them as well.
 if(drag)scrubber.move(media,at,i>=0?active():null);
 else seekFrame(at);
}
function pack(){
 return {name:title,mix:serialize(media.mix),music:music.pack(),bin:bin.items().map(f=>f.key),fxPrefs,video:media.video?.key||null,audio:media.audio?.key||null,extended:media.extended,rate:media.fps,
 parts:media.parts?.map(p=>({visual:p.visual?.key,audio:p.audio?.key,duration:p.duration,offset:p.offset||0,mute:p.mute})),effects:effects.map(f=>f?.key||null),scenes,wave};
}
function status(text,error=false){
 $('saveState').textContent=text;$('saveState').classList.toggle('warn',error);
 $('saveState').title=text;
}
function updateIds(items,updates){
 const map=new Map((updates||[]).map(x=>[x.key,x.identity]));
 for(const f of items)if(f&&map.has(f.key))f.identity=map.get(f.key);
}
async function adopt(items,dest=project){
 if(!dest||!items.length)return;
 const ids=await host.adopt(items.map(f=>f.key),dest.token);
 updateIds(items,ids);
}
host.oncopying(({index,count,name})=>{
 const msg='正在复制到工程　'+index+' / '+count+'　'+name;
 if($('intakeProgress')&&!$('intakeProgress').hidden){
   $('intakeProgress').querySelector('span').textContent=msg;
   $('intakeProgress').querySelector('progress').value=Math.floor(100*(index-1)/Math.max(1,count));
 }
 else if(count>1||index===1)tip(msg,1400);
});
function queueSave(copy,automatic){
 const source=media;
 const task=async()=>{
   if(source!==media||!media||loadingProject)return false;
   if(automatic&&(!project||!mod))return !mod;
   if(ime||!commit(automatic))return false;
   clearTimeout(autoTimer);
   const version=changes;
   status('保存中…');
   try{
    const file=await host.save({...pack(),auto:automatic,token:copy?null:project?.token});
    if(!file){status(mod?'未保存':'已取消');return false}
    if(source!==media)return false;
    updateIds([...bin.items(),...allFiles(media),...effects,...music.items()],file.updated);
    project=file;
    if(changes===version)dirty(false);
    if(!automatic)tip('演出已保存。');
    return true;
   }catch(e){
    status('保存失败',true);tip('保存失败，请另存副本。'+e.message,7000);return false;
   }
 };
 autoWriting=autoWriting.then(task,task);
 return autoWriting;
}
function flush(){
 if(!mod)return autoWriting.then(()=>true);
 if(!project)return Promise.resolve(false);
 return queueSave(false,true);
}
function save(copy=false){return queueSave(copy,false)}
host.onflush(async()=>{
 try{if(document.activeElement?.dataset?.timeLock)document.activeElement.blur();await flush()}
 finally{host.flushed()}
});
function normalizeMutes(src){
 for(const p of src.parts||[])if(p.mute){
   silence(src.mix,p.a,p.b,true);p.mute=false;
 }
}
async function exportMarks(){
 if(!media||!commit())return;
 if(await host.exportMarks(title,csv(scenes)))tip('已导出 CSV 标记。')
}
async function releaseFiles(items){
 for(const item of items.filter(Boolean))await host.release(item.key);
}
async function loadProject(src,cues,name,values,fx=[],demo=false,modified=false,valid=()=>true,extra=[],prefs=[],soundtrack={}){
 validate(cues,src.duration,src.fps);
 src.mix=checked(src.mix,src.duration);normalizeMutes(src);
 const showcase=demo&&!manual;
 const at=showcase?cues[2].b-.0001:cues[0].a;
 const image=await still(src,at);
 if(!valid())return;
 clearTimeout(autoTimer);loadingProject=true;
 cancelRun();cancelPrime();stopFx();
 const old=media,oldfx=effects,oldBin=bin.items();
 media=src;title=String(name||'未命名演出').slice(0,50);
 scenes=cues.map(c=>tidyThumb(copy(c)));defaults=scenes.map(copy);undoList.length=redoList.length=0;materialRev=++revisionId;
 previewCursor=null;current=showcase?2:0;next=manual?following(current,cues.length):showcase?3:0;selected=current;phase=showcase?'holding':'armed';mode='show';saved=null;
 effects=emptyFX.map((_,i)=>fx[i]||null);fxBuffers.clear();
 fxPrefs=emptyFX.map((_,i)=>({sample:!effects[i]&&(demo||prefs?.[i]?.sample===true),gain:clamp(Number.isFinite(prefs?.[i]?.gain)?prefs[i].gain:1,0,1)}));
 music.load(soundtrack);
 for(const c of [...scenes,...defaults])if(c.musicId&&!music.find(c.musicId))delete c.musicId;
 bin.init([...allFiles(media),...effects,...music.items(),...extra]);tracks.reset();
 t=showcase?cues[2].b:at;blackout=cueBlack=false;formDirty=false;
 wave=Array.isArray(values)&&values.length<=65000&&values.every(v=>Number.isFinite(v)&&v>=0&&v<=100)?values:[];
 thumbnails.clear();paint(program,image);host.title(title);
 dirty(modified);loadingProject=false;board();draw();prepare();reveal();updateThumbnails();
 if(old){
    old.dispose();
    const liveKeys=new Set([...allFiles(media),...effects,...bin.items()].filter(Boolean).map(x=>x.key));
    releaseFiles([...allFiles(old),...oldfx,...oldBin].filter(x=>x&&!liveKeys.has(x.key)));
 }
}
async function openProject(demo=false,recentFile=null){
 if(media&&!protect())return;
 let info,src;busy=true;
 try{
   info=await(demo?host.demo():host.open(recentFile));
   if(!info)return;
   if(info.empty){busy=false;await emptyProject(info);return}
   src=info.parts?.length?sequence(info.parts,info.rate):await source(info.video,info.audio,{extend:info.extended});
   src.mix=checked(info.mix,src.duration);
   const data=demo?peaks(await measureAudio(src,null,()=>{})):info.wave;
   await loadProject(src,demo?stock:info.scenes,demo?'伯利恒之夜':info.name,data,info.effects,demo,false,()=>true,info.bin||[],info.fxPrefs,info.music);
   if(info.missing)tip('有 '+info.missing+' 份未使用的素材离线，请从素材箱重新添加。');
   project=info.project||null;status(project?'已保存':'示例 · 请另存');layout.finish();leaveHome();
 }catch(e){
   if(src!==media){
    src?.dispose();if(info)releaseFiles([...allFiles(info),...info.effects||[],...info.bin||[],...info.music?.tracks||[]]);
   }
   fail(e);
   if(!media&&!inHome())modal('素材无法载入','<p>'+esc(e.message)+'</p>',()=>{closeDialog();importPanel();return false},'选择其他素材');
 }finally{busy=false}
}
let trayReady=false;
host.trayReady().then(v=>{trayReady=v});
function fileMenu(){
 modal('演出文件',`<div class="tiles">
  <button data-act="home">${icon('folder')}工程目录</button>
  <button data-act="new">${icon('add')}新建工程</button>
  <button data-act="import">${icon('add')}导入素材</button>
  <button data-act="open">${icon('folder')}打开演出</button>
  <button data-act="saveAs">${icon('save')}保存演出副本</button>
  <button data-act="travel" class="packageAction">${icon('folder')}打包演出工程</button>
  ${project?.canCheck?'<button data-act="check">'+icon('check')+'校验演出包素材</button>':''}
  <button data-act="keys">${icon('gear')}快捷键设置</button>
  <button data-act="export">${icon('flag')}导出标记 CSV</button>
  <button data-act="demo">${icon('reset')}载入示例</button>
  ${trayReady?'<button data-act="background">'+icon('monitor')+'后台运行</button>':''}
  <button data-act="rename">${icon('edit')}修改演出名称</button>
  </div>${project?'<button id="revealProject">在文件夹中显示工程</button>':''}<p>${media?.parts?'多素材序列　'+media.parts.length+' 个片段 · '+allFiles(media).length+' 个文件':'视频　'+esc(media?.video?.name||'无画面')+'<br>音频　'+esc(media?.audio?.name||(media?.at?'视频内嵌音轨':'无声视频'))}<br>新导入的素材默认复制到工程 Media 目录。换电脑可用“打包演出工程”。</p>`);
 if($('revealProject'))$('revealProject').onclick=()=>host.reveal(project.token);
 $('tips').querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>{closeDialog();menu(b.dataset.act)});
}
function rename(){
 modal('演出名称',`<input id="showName" maxlength="50" value="${esc(title)}">`,()=>{
    title=$('showName').value.trim()||title;dirty();host.title(title);
 },'确定');$('showName').select();
}

function importPanel(empty=null){
 if(!protect())return;
 layout.finish();
 openImport({$,icon,esc,modal,tip,empty,bindMusic,playlist:empty?[]:music.items(),finished:()=>{if(media&&!isEdit()){monitors();tick()}},appendDefault:!!project&&!empty,existing:media,oldScenes:scenes,activeFiles:()=>[...allFiles(media),...bin.items(),...effects.filter(Boolean)],releaseFiles,markerKey:keys.markerText(),
   async apply(src,cues,name,values,valid,append,extras=[],songs=[]){
     const soundtrack=append?music.snapshot():{tracks:[]};
     soundtrack.tracks.push(...songs);
     extras=[...extras,...songs];
     const dest=append?project:empty?.project||null;
     if(append)src.mix=copyMix(media.mix);
     if(dest)await adopt([...allFiles(src),...extras],dest);
     await loadProject(src,cues,append?title:(empty?.name||name),values,append?effects:[],false,true,valid,append?[...bin.items(),...extras]:extras,append?fxPrefs:[],soundtrack);
     if(!valid())return;
     project=dest;leaveHome();
     if($('intakeProgress'))$('intakeProgress').querySelector('span').textContent='正在保存工程…';
     if(project&&!append){
       const stamp=changes;
       try{
         const initial=await host.save({...pack(),token:project.token,initial:true});
         if(initial&&stamp===changes){project=initial;dirty(false)}
       }catch(e){tip('已载入素材，但首次保存失败。请另存副本。'+e.message,6600);return}
     }
     if(!project){if(!await save()){tip('尚未选择工程位置。请先保存工程以复制素材并开启自动保存。',6000);return}}
     else if(append){if(!await flush())return}
     tip('已完成导入和保存，共 '+scenes.length+' 幕。按空格从第一幕开始。');
   }});
}
function menu(code){
 if(document.activeElement?.dataset?.timeLock&&['save','saveAs','travel','export'].includes(code))document.activeElement.blur();
 if($('markerSetup'))return;
 if(code==='undo'||code==='redo'){
   if(document.activeElement?.matches('input,textarea,[contenteditable=true]'))document.execCommand(code);
   else if(!$('veil').hidden){if(code==='undo'&&$('rUndo')&&!$('reviewPanel').hidden)$('rUndo').click()}
   else if(media&&isEdit()&&!inHome())rewind(code==='redo');
   return;
 }
 if(code==='power'&&showID){power();return}
 if(!$('veil').hidden||busy)return;
 if(code==='home')return home();
 if(code==='background')return host.background();
 if(code==='new'){if(protect())confirmReplace(makeProject);return}
 if(code==='open'||code==='demo'){if(protect())confirmReplace(()=>openProject(code==='demo'));return}
 if(inHome())return;
 if(code==='import'){if(protect()&&commit())confirmReplace(importPanel);return}
 if(!media)return;
 ({travel:exportTravel,check:checkTravel,keys:keys.open,save,saveAs:()=>save(true),export:exportMarks,rename,power})[code]?.();
}
function help(){
 modal('响当当ProMax　现场操作 · 2.7.1',`<p><strong>剪辑</strong>　拖动画面或左侧场次可同步排序。拖动两端裁剪，拖动时间尺或波形预览。右键可剪掉整幕。双击左上角标志返回工程目录。右键素材箱中的素材可单独删除，磁盘文件会保留。</p><p><strong>后台</strong>　默认关闭窗口后仍继续播放和投影。可在 Windows 托盘或 Mac 菜单栏恢复窗口、取消“关闭窗口时留在后台”，或选择“退出响当当ProMax”。</p><p><strong>导入</strong>　单个素材和文件夹选「基础素材」，同名音频自动与画面配对。长视频或整场音轨选「解析成品」，先试听切点，可勾选相邻片段合并，确认后载入。</p>
 <p><strong>布局</strong>　点右上布局，拖面板到另一面板边缘自动吸附，拖到中心互换。拉动分隔线调尺寸。编辑和演出分别记忆布局。</p>
 <p><strong>时间线</strong>　按住 ⌘ / Ctrl 或 ⌥ / Alt 滚轮缩放，普通滚轮平移。点击倍数适配全片。右上齿轮可切换按键方案。素材箱可以定位、拖入和管理未添加文件。</p>
 <p><strong>轨道</strong>　点左侧“添加轨道”选择视频或音频。轨道头的 M 静音，S 独奏，眼睛显示或隐藏画面。点击轨号可移除轨道，点击 ＋ 在指针位置加入文件。右击片段分离或静音。多轨时滚轮上下滚动，Shift 加滚轮横向平移。</p>
 <p><strong>工程</strong>　新导入的素材复制到工程的 Media 目录。场次设置自动保存，示例需先保存副本。分离音频会在原始素材旁写出 WAV，副本随工程保存。</p>
 <p><strong>编辑</strong>　点击时间线定位，默认 I / O 调整入点和停点，M 设置场次标记，Shift + T 设置缩略图。双击入点或停点才能手动输入时间码，Esc 取消输入。拖动左侧改变演出顺序，素材位置不变。切回演出时保留原画面，编辑预览声音走系统输出。</p>
 <p><strong>演出 · 空格 GO</strong>　默认模式。空格切入预备幕并播放。点上一幕或下一幕、按 ↑ ↓ 或点选场次只改预备画面。内置示例从第 3 幕定格开始。</p>
 <p><strong>演出 · 空格播放 / 暂停</strong>　在主播放键上方切换。点前后幕、按 ↑ ↓ 或选择场次会立即切到对应首帧并停住。空格播放、暂停、继续，定格后再按空格重播本幕。未关联伴奏的场次按原结束动作执行。</p>
 <p><strong>场次伴奏</strong>　在场次设置或打标窗口选择已有曲目，或点“＋ 添加”。多选时默认关联首曲。演出播放该幕会从头启动伴奏，画面结束定格，伴奏继续。关联期间暂停自动衔接和结束黑场，解除后恢复原设置。原声会一起播放，按需用轨道头的 M 静音。</p>
 <p><strong>音乐伴奏</strong>　拖入音频或点 + 导入。点曲名选曲，点播放图标启停，拖动曲目排序。默认单曲结束后停住，可切换顺序播放和单曲循环。切到未关联的场次时伴奏继续，切至编辑会暂停。S 停止全部声音。</p>
 <p><kbd>P</kbd> 暂停或继续　<kbd>S</kbd> 停止　<kbd>B</kbd> 黑场　<kbd>M</kbd> 静音</p>
 <p>换电脑时选「演出文件 → 打包演出工程」，复制整个文件夹并重新选择投影屏。</p><p><kbd>1 – 4</kbd> 临时音效　<kbd>Esc</kbd> 关弹窗或撤下投影　<kbd>Ctrl / ⌘ P</kbd> 切换投影</p>
 <p>投影只接管选中的扩展屏。关闭会显示下方窗口的当前画面，音频继续。${showID?(quickKey?'后台紧急撤下可用 Ctrl / ⌘ + Alt + Shift + P。':'后台紧急快捷键不可用，请回到控制台操作。'):''}</p>`)
}
$('modeShow').onclick=()=>setMode('show');$('modeEdit').onclick=()=>setMode('edit');
$('filemenu').onclick=fileMenu;$('projectName').onclick=rename;
$('import').onclick=()=>menu('import');$('save').onclick=()=>menu('save');$('soundboard').onclick=soundboard;
$('goMode').onclick=()=>setTransport(false);$('playMode').onclick=()=>setTransport(true);
$('prevCue').onclick=()=>navigate(-1);$('nextCue').onclick=()=>navigate(1);
$('go').onclick=primaryAction;$('power').onclick=power;$('black').onclick=black;$('pauseMain').onclick=toggle;
$('stopAll').onclick=stop;$('replay').onclick=()=>start(active().a,phase==='armed'?current:null);$('listen').onclick=$('mute').onclick=mute;
$('playTest').onclick=toggle;$('stepBack').onclick=()=>moveTo(t-1/media.fps);$('stepForward').onclick=()=>moveTo(t+1/media.fps);
$('markin').onclick=()=>mark('i');$('markout').onclick=()=>mark('o');
$('apply').onclick=apply;$('cut').onclick=split;$('merge').onclick=merge;$('insert').onclick=insert;$('undo').onclick=undo;
$('remove').onclick=()=>{if(scenes.length===1)return tip('请至少保留一幕。');change(()=>{scenes.splice(selected,1);selected=Math.min(selected,scenes.length-1)})};
$('restore').onclick=()=>{let orig=defaults.find(c=>c.id===active().id);if(orig){fill(orig);formDirty=true;apply()}else tip('新增场次可通过撤销恢复。')};
for(const id of ['inPoint','outPoint'])lockTime($(id),()=>media?.fps||25,tip);
$('settings').addEventListener('compositionstart',()=>{ime=true});
$('settings').addEventListener('compositionend',()=>{ime=false;if(formDirty)dirty()});
$('settings').addEventListener('focusout',()=>{if(formDirty&&!ime&&project)setTimeout(()=>{if(formDirty&&!ime&&!loadingProject)flush()},0)});
$('settings').oninput=()=>{formDirty=true;dirty();const len=seconds($('outPoint').value,media.fps)-seconds($('inPoint').value,media.fps);$('duration').textContent=len>0?'时长 '+timecode(len):'请检查边界'};
$('scenes').onclick=e=>{let el=e.target.closest('.scene');if(el)choose(+el.dataset.index)};
$('scenes').ondragstart=e=>{const x=e.target.closest('.scene');if(!isEdit()||!x)return e.preventDefault();dragged=scenes[+x.dataset.index].id;e.dataTransfer.setData('text/plain',String(dragged));e.dataTransfer.effectAllowed='move'};
function clearDrag(){document.querySelectorAll('.dragto').forEach(n=>n.classList.remove('dragto'))}
$('scenes').ondragover=e=>{if(!isEdit()||dragged===null)return;e.preventDefault();clearDrag();e.target.closest('.scene')?.classList.add('dragto')};
$('scenes').ondrop=e=>{e.preventDefault();const el=e.target.closest('.scene');if(el&&dragged!==null)move(dragged,+el.dataset.index);dragged=null;clearDrag()};
$('scenes').ondragend=()=>{dragged=null;clearDrag()};
let draggingTime=null,dragMove=0;
const lane=$('lane');
function scrubTick(){
 dragMove=0;
 const d=draggingTime;
 if(!d||!isEdit()||d.rev!==rev)return;
 const view=$('scroll'),b=view.getBoundingClientRect(),x=d.x;
 const over=x<b.left?x-b.left:x>b.right?x-b.right:0;
 const old=view.scrollLeft;
 if(over)view.scrollLeft+=clamp(over*.22,-38,38);
 seekPointer({clientX:clamp(x,b.left,b.right)},true);
 if(over&&old!==view.scrollLeft)dragMove=requestAnimationFrame(scrubTick);
}
lane.onpointerdown=e=>{
 if(!isEdit()||!media||busy||e.button!==0||!e.isPrimary||layout.active()||e.target.closest('.layerClip'))return;
 e.preventDefault();document.activeElement?.blur?.();
 if(editor.begin(e))return;
 cancelRun();phase='paused';lane.classList.add('scrubbing');
 draggingTime={x:e.clientX,id:e.pointerId,rev};lane.setPointerCapture(e.pointerId);
 scrubTick();
};
lane.onpointermove=e=>{
 if(editor.motion(e))return;
 if(!draggingTime||e.pointerId!==draggingTime.id)return;
 draggingTime.x=e.clientX;
 if(!dragMove)dragMove=requestAnimationFrame(scrubTick);
};
function endDrag(e){
 if(editor.active()){
    if(!editor.end(e))seekPointer(e);
    return;
 }
 const d=draggingTime;if(!d||e.pointerId!==d.id)return;
 cancelAnimationFrame(dragMove);dragMove=0;draggingTime=null;
 lane.classList.remove('scrubbing');scrubber.cancel();
 if(!isEdit()||d.rev!==rev)return;
 const b=$('scroll').getBoundingClientRect();
 seekPointer({clientX:clamp(e.type==='pointerup'?e.clientX:d.x,b.left,b.right)});
}
lane.onpointerup=lane.onpointercancel=lane.onlostpointercapture=endDrag;
lane.onclick=e=>{if(!isEdit()||!e.detail)seekPointer(e)};
$('devices').onchange=()=>$('devices').blur();
window.addEventListener('keydown',e=>{
 if(e.isComposing||$('markerSetup'))return;
 if(!$('clipMenu').hidden&&e.key==='Escape'){e.preventDefault();layers.close();return}
 if(e.target?.dataset?.timeLock&&['Escape','Enter'].includes(e.key))return;
 const k=e.key.toLowerCase(),editing=!!e.target.closest?.('input:not([type=range]):not([type=checkbox]),textarea,select,[contenteditable=true]');
 if(!$('veil').hidden){
   if(keys.capture(e))return;
   if(k==='escape'&&!$('tips').classList.contains('committing')){closeDialog();return}
   if(!editing&&$('reviewPanel')&&!$('reviewPanel').hidden&&$('intakeProgress').hidden){
    const cmd=keys.lookup(e);
    const id=k===' '?'cutPlay':({marker:'reviewMark',prev:'framePrev',next:'frameNext',split:'splitCut',join:'mergeNext'})[cmd];
    if(id){e.preventDefault();if(!e.repeat||cmd==='next'||cmd==='prev')$(id).click()}
   }
   return;
 }
 if(inHome()){if(k==='escape'&&media)leaveHome();return}
 if(layout.active()){if(k==='escape')layout.cancel();if(k===' ')e.preventDefault();return}
 if(k==='escape'){if(showID)power();else if(bin.opened())bin.toggle(false);else e.target.blur?.();return}
 if(!media||busy||editing)return;
 const combo=chord(e);
 if(combo==='mod+,'){e.preventDefault();keys.open();return}
 if(isEdit()&&['mod+z','mod+shift+z','mod+y'].includes(combo)){e.preventDefault();rewind(combo!=='mod+z');return}
 function shift(n){if(!isEdit()&&manual)return navigate(n);const i=isEdit()?selected:next??current;if(isEdit()&&e.altKey)move(active().id,i+n);else choose(clamp(i+n,0,scenes.length-1))}
 let cmd,action;
 if(k===' '&&!e.ctrlKey&&!e.metaKey&&!e.altKey)action=primaryAction;
 else if(k==='?')action=help;
 else if(isEdit()){
  cmd=keys.lookup(e);
  if(combo==='alt+arrowup'||combo==='alt+arrowdown')cmd=k==='arrowup'?'up':'down';
  const actions={split,join:merge,marker:createMark,cover:()=>setCover(),zoomIn:()=>tracks.rel(1.5),zoomOut:()=>tracks.rel(1/1.5),fit:tracks.fit,focus:()=>tracks.focus(active()),prev:()=>moveTo(t-1/media.fps),next:()=>moveTo(t+1/media.fps),up:()=>shift(-1),down:()=>shift(1),markin:()=>mark('i'),markout:()=>mark('o'),remove:()=>$('remove').click(),bin:()=>bin.toggle(),start:()=>moveTo(active().a),finish:()=>moveTo(active().b),mute};
  action=actions[cmd];
 }else if(!e.ctrlKey&&!e.metaKey&&!e.altKey){
   action=({arrowup:()=>shift(-1),arrowdown:()=>shift(1),m:mute,p:()=>{if(!['holding','armed'].includes(phase))toggle()},s:stop,b:black,'1':()=>fire(0,true),'2':()=>fire(1,true),'3':()=>fire(2,true),'4':()=>fire(3,true)})[k];
 }
 if(action){e.preventDefault();if(!e.repeat||['prev','next','zoomIn','zoomOut'].includes(cmd))action()}
},true);
$('setCover').onclick=()=>setCover();$('autoCover').onclick=()=>setCover(true);
$('addMarker').onclick=createMark;$('prefs').onclick=keys.open;
$('focusCue').onclick=()=>tracks.focus(active());
$('redo').onclick=()=>rewind(true);
$('help').onclick=help;
let project=null,infoRoot='';
const inHome=()=>!$('lobby').hidden;
$('homeBrand').innerHTML=document.querySelector('header .brand').innerHTML;
function leaveHome(){
 $('lobby').hidden=true;
 document.querySelector('header').inert=$('workspace').inert=false;
 $('desk').classList.remove('welcome');layout.refresh();
}
$('appBrand').ondblclick=()=>{
 if(!isEdit()||busy||!$('veil').hidden||!protect()||!commit())return;
 modal('返回工程选择页面？',project?'<p>将保存当前修改并停止伴奏和临时音效。可从首页返回当前工程。</p>':'<p>暂未保存到磁盘。可从首页返回当前编排，打开其他工程前请先保存。</p>',async()=>{
  if(project&&mod&&!await flush())return false;
  closeDialog();await home();return false;
 },'返回工程目录');
};
const rows=recentCards({$,icon,esc,visible:inHome,available:file=>{
 if(!media||!scenes.length||file!==project?.file)return;
 const first=scenes[0],pos=coverTime(first);
 const part=media.parts?.find(p=>pos>=p.a&&pos<p.b);
 return (part?.visual||media.video)&&thumbnails.get(pos);
},open:file=>{
 if(!busy)confirmReplace(()=>openProject(false,file));
}});
async function home(){
 if(!protect()||busy)return;
 if(project&&mod&&!await flush())return;
 stopFx();music.stop();clearTimeout(tip.timer);$('toast').hidden=true;layout.finish();
 $('desk').classList.add('welcome');$('lobby').hidden=false;
 document.querySelector('header').inert=$('workspace').inert=true;
 $('homeReturn').hidden=!media;$('homeReturn').textContent=media?'返回 '+title:'';
 const result=await host.catalog();infoRoot=result.dir;
 $('rootPath').textContent=infoRoot;$('rootPath').title=infoRoot;rows(result.recent);
}
async function changeRoot(){
 const dir=await host.folder();if(!dir)return;
 infoRoot=dir;$('rootPath').textContent=dir;$('rootPath').title=dir;
 if($('directory'))$('directory').textContent=dir;
}
async function emptyProject(info){
 await home();
 importPanel(info);
}
async function makeProject(){
 if(!protect()||busy)return;
 if(!inHome())await home();
 const res=await host.catalog();infoRoot=res.dir;
 modal('新建工程',`<label class="newTitle">工程名称<input id="newName" autocomplete="off" maxlength="50" placeholder="输入演出名称"></label>
 <div class="fileRow"><span id="directory">${esc(res.dir)}</span><button id="newRoot">选择目录</button></div>
 <p>在此目录内新建同名文件夹和工程文件。导入的图片、视频和音频默认复制到工程的 Media 文件夹，原件保留。</p>`,async()=>{
    const name=$('newName').value.trim();
    if(!name){tip('请填写工程名称。');$('newName').focus();return false}
    const ok=$('ok');ok.disabled=true;
    try{
      const info=await host.create(name);
      if($('ok')!==ok){home();return false}
      closeDialog();await emptyProject(info);
    }finally{ok.disabled=false}
    return false;
 },'创建并导入素材');
 $('newRoot').onclick=changeRoot;$('newName').focus();
 $('newName').onkeydown=e=>{if(!e.isComposing&&e.key==='Enter')$('ok').click()};
}
$('homeOpen').onclick=()=>menu('open');$('homeNew').onclick=()=>menu('new');
$('homeSample').onclick=()=>menu('demo');$('homeReturn').onclick=leaveHome;
$('changeRoot').onclick=changeRoot;

host.onadvice(s=>setTimeout(()=>tip(s,6000),250));
host.onmenu(menu);host.onscreens(screens);host.displays().then(screens);
home();

