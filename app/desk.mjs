import {setupLayout} from './layout.mjs';
import {icon} from './icons.mjs';
import {stock} from './sample.mjs';
import {openImport} from './importer.mjs';
import {source,still,thumbnail,paint,Deck,read,measureAudio,allFiles,sequence} from './media.mjs';
import {scene,validate,markers,tc,seconds,short,fmt,csv,groupAudio,peaks,cutList,bind} from './model.mjs';
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const copy=x=>({...x}),canvas=()=>document.createElement('canvas');
const program=canvas(),review=canvas(),preview=canvas();
const isEdit=()=>mode==='edit',active=()=>scenes[isEdit()?selected:current],timecode=t=>tc(t,media?.fps||25);
const emptyFX=[null,null,null,null],thumbnails=new Map(),undoList=[];
let media=null,scenes=[],defaults=[],effects=[...emptyFX],title='',wave=[],mode='show',current=0,next=0,selected=0,t=0,phase='armed';
let ctx,master,muted=false,gain=.8,deck=null,ready=null,rev=0,snap=0,playingSince=null,previewReady=false,saved=null,mod=false,formDirty=false,changes=0,zoom=1;
let overlay=null,outCanvas=null,showID=null,blackout=false,cueBlack=false,deviceList=[],powerBusy=false,thumbRevision=0,displayName='',quickKey=false,dirtyPreview=false;
let cancelDialog=null,dragged=null,busy=false;
const fxButtons=[['bell','钟声',27.1,3.2],['knock','敲门',38.49,1.15],['wind','风声',34,4.35],['walk','脚步',20.15,3.05]];
const fxNodes=new Map(),fxBuffers=new Map();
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
function confirmReplace(fn){
 if(!mod)return fn();
 modal('当前演出有未保存的修改','<p>载入新演出会替换当前编排。需要保留时请先取消并保存。</p>',()=>{closeDialog();fn();return false},'继续');
}
function dirty(flag=true){
 mod=flag;changes++;host.dirty(flag);
 $('projectName').textContent=(flag?'• ':'')+title;
 $('projectName').title='更改演出名称 · '+title;
}
function protect(){
 if(showID){tip('请先关闭投影再更换整部演出。');return false}
 if(phase==='playing'||phase==='loading'){tip('请先暂停当前片段。');return false}
 return true;
}
function history(){
 undoList.push({cues:scenes.map(copy),selected});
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
 if(prior&&!showID){if(!s.standby)overlay=outCanvas=null;blackout=cueBlack=false;tip('已撤下 StageCue 输出窗口。')}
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
    const doc=overlay.document;doc.title='StageCue Output';doc.documentElement.style.cssText='background:#000;overflow:hidden;cursor:none';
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
function stopFx(){for(const n of fxNodes.values())n.stop();fxNodes.clear();document.querySelectorAll('.fx button').forEach(x=>x.classList.remove('playing'))}
async function fire(i){
 const prior=fxNodes.get(i);if(prior){prior.stop();return}
 await initSound();const item=effects[i];const key=item?.key||'standard';
 if(!fxBuffers.has(key)){
   const bytes=item?(await read(item)).buffer:await (await fetch('./assets/effects.mp3')).arrayBuffer();
   const sample=await ctx.decodeAudioData(bytes);fxBuffers.set(key,sample);
 }
 const n=ctx.createBufferSource();n.buffer=fxBuffers.get(key);n.connect(master);
 n.onended=()=>{n.disconnect();if(fxNodes.get(i)===n){fxNodes.delete(i);$('f'+i)?.classList.remove('playing')}};
 if(item)n.start();else n.start(0,fxButtons[i][2],fxButtons[i][3]);
 fxNodes.set(i,n);$('f'+i).classList.add('playing');
}
function board(){
 $('fx').innerHTML=fxButtons.map(([ico,name],i)=>`<button id="f${i}" title="${esc(effects[i]?.name||name)}">${icon(ico)}<span>${esc(effects[i]?.name?.replace(/\.[^.]*$/,'')||name)}</span> <kbd>${i+1}</kbd></button>`).join('');
 fxButtons.forEach((_,i)=>$('f'+i).onclick=()=>fire(i));
}
function soundboard(){
 modal('主音量与临时音效',`<div class="volRow"><span>总音量</span><input id="gain" type="range" min="0" max="100" value="${gain*100}"><samp id="gainText">${Math.round(gain*100)}%</samp></div>
 <p>数字键 1 到 4 可独立触发，重复按同一键停止。更换的音效随演出文件保存。</p><div id="fxfiles"></div>`);
 $('gain').oninput=e=>{gain=e.target.value/100;gainUpdate();$('gainText').textContent=e.target.value+'%'};
 function files(){
   $('fxfiles').innerHTML=fxButtons.map(([ico,n],i)=>`<div class="fileRow"><kbd>${i+1}</kbd><span>${esc(effects[i]?.name||n)}</span><button id="fxR${i}">还原</button><button id="fxA${i}">选择音效</button></div>`).join('');
   fxButtons.forEach((_,i)=>{
     const assign=info=>{stopFx();if(effects[i]){fxBuffers.delete(effects[i].key);host.release(effects[i].key)}effects[i]=info;dirty();files();board()};
     $('fxR'+i).onclick=()=>assign(null);$('fxA'+i).onclick=async()=>{const f=await host.effect();if(f)assign(f)};
   });
 }
 files();
}
function route(frame){
 const target=isEdit()?review:program;
 paint(target,frame);if(!isEdit()&&showID)renderOutput();
}
function cancelRun(){rev++;snap++;deck?.stop();deck=null}
function cancelPrime(){ready?.stop();ready=null;previewReady=false}
function prepare(){
 cancelPrime();
 if(next===null||isEdit()||!media)return;
 const c=scenes[next];if(!c)return;
 const p=ready=new Deck(media,c.a,c.b);
 p.ready.then(()=>{
   if(p!==ready||p.aborted)return;
   paint(preview,p.first);previewReady=true;
   if(!isEdit()){monitors();tick()}
 }).catch(e=>{if(p===ready){cancelPrime();fail(e)}});
}
async function start(position,idx=null){
 const switching=idx!==null,c=switching?scenes[idx]:active();
 const d=switching&&ready&&ready.a===c.a&&ready.b===c.b?ready:null;
 if(d){ready=null;previewReady=false}
 cancelRun();const id=rev;
 const at=clamp(position,c.a,c.b-.001);
 phase='loading';const run=deck=d||new Deck(media,at,c.b);
 try{
   await Promise.all([initSound(),run.ready]);if(id!==rev||run.aborted)return;
   if(switching){
     current=idx;next=idx+1<scenes.length?idx+1:null;
     if(cueBlack)blackout=cueBlack=false;
     if(blackout&&showID)tip('黑场保持中，按 B 恢复大屏。');
     else if(!showID)blackout=false;
   }
   t=at;phase='playing';route(run.first);
   draw(false);run.start(ctx,master);if(switching){prepare();reveal()}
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
 else if(phase==='armed')go();
 else{const c=active();start(t<c.a||t>=c.b-.001?c.a:t)}
}
function stop(){
 cancelRun();stopFx();phase='paused';draw(false);tip('已停音并保持当前画面。')
}
function finish(){
 const c=active(),trailing=deck?.lastEnd;
 cancelRun();t=c.b;phase='holding';
 if(!isEdit()){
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
 seekFrame(Math.min(t,c.b-.0001));tick();$('playTest').innerHTML=icon('play');
}
function choose(i){
 if(i<0||i>=scenes.length)return;
 if(isEdit()){
   if(!commit())return;
   cancelRun();selected=i;t=active().a;phase='paused';draw();seekFrame(t);
 }else{
   if(phase==='loading')return;
   next=i;cancelPrime();draw(false);prepare();
 }
 reveal();
}
function setMode(m){
 if(mode===m||!media||phase==='loading')return;
 layout.finish();
 if(isEdit()&&!commit())return;
 cancelRun();stopFx();cancelPrime();
 if(m==='edit'){
   saved={id:scenes[current].id,position:t,state:phase==='playing'?'paused':phase};
   selected=current;phase='paused';mode=m;paint(review,program);
   if(showID)tip('大屏保持原画面。编辑预览音频仍会从当前设备播放。',5000);
 }else{
   mode=m;const i=scenes.findIndex(c=>c.id===saved?.id);
   current=Math.max(0,i);
   t=i<0?scenes[0].a:clamp(saved.position,scenes[current].a,scenes[current].b);
   phase=i<0?'armed':saved.state;
   next=selected!==current||phase==='armed'?selected:current+1<scenes.length?current+1:null;
   if(i<0&&!showID)seekFrame(t);
 }
 draw();prepare();reveal()
}

function list(){
 $('listTitle').textContent=isEdit()?'场次编排':'演出顺序';
 $('lock').innerHTML=isEdit()?icon('grip')+'拖动重排':icon('lock')+'顺序锁定';
 $('total').textContent=fmt(scenes.length);
 $('scenes').style.gridTemplateRows='repeat('+scenes.length+',minmax(var(--cue-h), 1fr))';
 const oldScroll=$('scenes').scrollTop;
 $('scenes').innerHTML=scenes.map((c,i)=>{
   const now=current===i,up=next===i,cl=isEdit()?(i===selected?'picked':''):now?('current'+(phase==='playing'?' running':'')):up?'upnext':'';
   const sub=isEdit()?`${short(c.a)} – ${short(c.b)}`:short(c.b-c.a);
   const state=now&&phase==='armed'?'待命':now?(phase==='playing'?'播放中':phase==='holding'?'已定格':'已暂停'):up?'下一幕':i<current?'已播完':c.end==='auto'?'自动衔接':c.end==='black'?'结束黑场':'等待触发';
   const end=now&&phase==='armed'&&!isEdit()?icon('arrow'):isEdit()?icon('grip'):now?icon(phase==='playing'?'sound':'pause'):up?icon('arrow'):i<current?icon('check'):'';
   return `<div role="button" tabindex="0" data-index="${i}" draggable="${isEdit()}" class="scene ${cl}" title="${isEdit()?'编辑并预览':'准备切入'} · ${esc(c.name)}">
    <span class="seq">${fmt(i+1)}</span>${art(c,'thumb')}<div class="desc"><strong>${esc(c.name)}</strong><small><span class="mono">${sub}</span>${isEdit()?'':'<span>·</span>'+state}</small></div><div class="endIcon">${end}</div></div>`
 }).join('');
 $('scenes').scrollTop=oldScroll;
}
function monitors(){
 if(isEdit()||!media)return;
 const v=active(),n=next==null?null:scenes[next],h=phase==='holding';
 const hidden=blackout;
 let label=phase==='armed'&&!blackout?'首帧待命':blackout?'黑场':phase==='playing'?'播放中':h?'尾帧定格':'已暂停';
 $('program').innerHTML=`<div class="monitorhead"><div class="indicator">PGM</div><em></em><span class="num">${fmt(current+1)}</span><h2>${esc(v.name)}</h2><span class="space"></span><span class="mstate ${hidden?'neutral':phase==='playing'?'run':''}">${icon(hidden?'black':phase==='playing'?'play':'pause')}${label}</span></div>
 <div class="art" id="pgmFrame"></div>
 <div class="under">${icon('volume')}<span class="mono" id="elapsed"></span><div class="progress"><b id="bar"></b></div><div class="remaining"><small>剩余</small><span id="left" class="mono"></span></div></div>`;
 $('preview').innerHTML=`<div class="monitorhead"><div class="indicator">PVW</div><em></em><span class="num">${n?fmt(next+1):''}</span><h2>${n?esc(n.name):'演出结束'}</h2><span class="space"></span>${n&&!previewReady?'<span class="mstate neutral">预载中</span>':n?'<span class="mstate ready">'+icon('check')+'已就绪</span>':''}</div>
 ${n?'<div class="art" id="pvwFrame"></div>':'<div class="art dark"><div id="shadeText">从提示单选择下一幕</div></div>'}
 <div class="under">${icon('flag')}<small>入点</small><span class="mono">${n?timecode(n.a):'—'}</span><span class="space"></span><span class="remaining">${icon('clock')}<small>时长</small><span class="mono">${n?short(n.b-n.a):'—'}</span></span></div>`;
 if(!hidden)$('pgmFrame').append(program);
 if(n&&previewReady)$('pvwFrame').append(preview);
 if(n&&!previewReady)$('pvwFrame').innerHTML=art(n,'loadingStill');
 $('role').innerHTML=n?`${icon('quote')}<b>切换提示</b><span>·</span>${esc(n.actor)}<span>·</span>${n.trigger}${n.trigger==='动作完成'?'时':'时'}按 GO`:icon('check')+'没有待播场次';
 const txt=n?(n.trigger==='动作完成'?n.line:'“'+n.line+'”'):'本幕为最后一幕';
 $('line').style.setProperty('--line-size',txt.length>65?'16px':txt.length>32?'20px':txt.length>23?'25px':'32px');$('line').textContent=txt;
 $('what').innerHTML=n?`下一幕 <strong>${fmt(next+1)}　${esc(n.name)}</strong><span class="dot">·</span>${n.end==='auto'?'播完自动衔接':n.end==='black'?'播完切至黑场':'音频结束后定格'}`:'需要重演时，点选左侧场次。';
 $('go').innerHTML=`<span class="lead">${icon('play')}GO <kbd>空格</kbd></span><span class="sub">${n?'切入 '+fmt(next+1)+' · '+esc(n.name):'已到末幕'}</span>`;
 $('go').disabled=!n;
 $('pauseMain').innerHTML=phase==='playing'?icon('pause')+'暂停':phase==='holding'?icon('hold')+'定格中':icon('play')+'继续';
 $('pauseMain').disabled=phase==='holding'||phase==='armed'; if(phase==='armed')$('pauseMain').innerHTML=icon('pause')+'待命';
}

function timeline(){
 const v=active();
 const duration=media.duration, width=Math.max(260,$('scroll').clientWidth||innerWidth-170)*zoom;
 $('lane').style.width=zoom*100+'%';
 $('zoomReset').textContent=zoom+'×';
 const step=[.04,.1,.2,.5,1,2,5,10,15,20,30,60,120,300,600,1200,1800,3600].find(d=>d*width/duration>=88)||duration/12;
 $('lane').style.backgroundSize=step/5/duration*100+'% 100%';
 let ruler='';
 for(let i=0;i*step/5<=duration+.00001;i++){
   const at=i*step/5;
   const label=step>=1?short(at):at.toFixed(2);
   if(i>0&&i%5===0&&(duration-at)*width/duration<56)continue;
   ruler+='<span class="tick '+(i%5?'':'major')+'" style="left:'+100*at/duration+'%">'+(i%5?'':'<span style="'+(at>duration-.4*step?'left:-56px':'')+'">'+label+'</span>')+'</span>';
 }
 $('ruler').innerHTML=ruler;
 document.querySelector('.totalTime').textContent='/ '+timecode(duration);
 const peaks=waveData();
  $('parts').innerHTML=scenes.map((c,i)=>{
   const w=Math.max(3,Math.min(2500,Math.round((c.b-c.a)/duration*width/3))),range=(c.b-c.a)*peaks.length/duration/w;
   let wave='';
   for(let j=0;j<w;j++){
      const p=Math.floor(c.a*peaks.length/duration+j*range);let m=0;
      for(let y=p;y<Math.ceil(p+range);y++)m=Math.max(m,peaks[y]||0);
      const h=Math.max(1.1,m*.49);
      wave+='M'+(j*3+1)+' '+(50-h)+'v'+(2*h);
   }
   const film=isEdit()?`<div class="film">${Array.from({length:Math.max(1,Math.min(8,Math.round((c.b-c.a)/duration*width/100)))},()=>art(c)).join('')}</div>`:'';
   return `<div class="clip ${(c.b-c.a)/duration*width<70?'micro':''} ${c.id===v.id?'selected':''}" data-index="${i}" title="${esc(c.name)}　${timecode(c.a)} – ${timecode(c.b)}" style="left:${c.a/duration*100}%;width:${(c.b-c.a)/duration*100}%;--color:${c.color}">
    <span class="mark"></span><span class="mark out"></span>
    <div class="mov"><div class="assetCap"><strong>${fmt(i+1)}</strong><span>${esc(c.name)}</span></div>${film}</div>
    <div class="wav"><svg viewBox="0 0 ${w*3} 100" preserveAspectRatio="none"><path stroke="currentColor" stroke-width="1.9" d="${wave}"/></svg></div>
   </div>`;
 }).join('');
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
 controls();list();timeline();
 if(!isEdit())monitors();
 else{
    const c=active();
    $('size').textContent=media.parts?media.parts.length+' 个片段':media.vt?media.w+' × '+media.h:'纯音频';
    $('fps').textContent=media.fps.toFixed(2).replace(/\.00$/,'')+' FPS';
    $('undo').disabled=!undoList.length;
    $('frame').replaceChildren(review);
    $('playTest').innerHTML=icon(phase==='playing'?'pause':'play');
    $('audition').textContent=fmt(selected+1)+'  ·  '+c.name;
    if(form)fill(c);
 }
 tick();
}
function fill(c){
 $('editNumber').textContent='CUE '+fmt(selected+1);
 for(const f of ['name','actor','end','trigger'])$(f).value=c[f];
 $('inPoint').value=timecode(c.a);$('outPoint').value=timecode(c.b);
 $('dialogue').value=c.line;$('duration').textContent='时长 '+timecode(c.b-c.a);
 formDirty=false;
}
function tick(){
 $('needle').style.left=(100*t/media.duration)+'%';$('tc').textContent=timecode(t);
 if(isEdit())$('locator').textContent=timecode(t);
 else{
   const c=active(),fraction=clamp((t-c.a)/(c.b-c.a),0,1);
   $('elapsed').textContent=short(Math.max(0,t-c.a));$('left').textContent=short(Math.ceil(Math.max(0,c.b-t)));$('bar').style.width=(100*fraction)+'%';
 }
 
}

function art(c,cls=''){
 const key=c.a;
 return `<div class="art ${cls}" data-shot="${key}" style="background-image:url(${thumbnails.get(key)||''})"></div>`;
}
function waveData(){return wave}
async function updateThumbnails(){
 const src=media,serial=++thumbRevision;
 for(const c of scenes){
   if(media!==src||serial!==thumbRevision)return;
   if(thumbnails.has(c.a))continue;
   try{
     const frame=await thumbnail(src,c.a);
     if(media!==src||serial!==thumbRevision)return;
     thumbnails.set(c.a,frame);
     document.querySelectorAll('[data-shot="'+c.a+'"]').forEach(n=>n.style.backgroundImage='url('+frame+')');
   }catch{if(media!==src)return}
 }
}
function reveal(){
 const index=isEdit()?selected:(next??current);
 $('scenes').querySelector('[data-index="'+index+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
 const x=t/media.duration*$('lane').clientWidth;
 if(x<$('scroll').scrollLeft||x>$('scroll').scrollLeft+$('scroll').clientWidth)$('scroll').scrollLeft=Math.max(0,x-$('scroll').clientWidth*.3);
}
function stamp(i){
 const el=$('scenes').querySelector('[data-index="'+i+'"]');
 if(el)el.scrollIntoView({block:'nearest'});
}
function commit(){
 if(!formDirty||!isEdit())return true;
 const c=active(),a=$('inPoint').value.trim()===timecode(c.a)?c.a:seconds($('inPoint').value,media.fps),b=$('outPoint').value.trim()===timecode(c.b)?c.b:seconds($('outPoint').value,media.fps);
 const candidate={...c,a,b,name:$('name').value.trim()||c.name,line:$('dialogue').value.trim()||c.line,actor:$('actor').value.trim()||'舞监',end:$('end').value,trigger:$('trigger').value};
 try{validate(scenes.map(x=>x===c?candidate:x),media.duration,media.fps)}
 catch(e){fail(e);return false}
 history();scenes[selected]=candidate;formDirty=false;updateThumbnails();return true;
}
function apply(){
 if(!commit())return;
 cancelRun();phase='paused';t=clamp(t,active().a,active().b);
 draw();seekFrame(Math.min(t,active().b-.0001));tip('修改已应用。');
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
   fn();validate(scenes,media.duration,media.fps);
   t=active().a;draw();seekFrame(t);reveal();updateThumbnails();
 }catch(e){undo();fail(e)}
}
function undo(){
 if(!undoList.length)return;
 const prev=undoList.pop();scenes=prev.cues;selected=prev.selected;formDirty=false;
 cancelRun();phase='paused';t=active().a;dirty();draw();seekFrame(t);reveal();updateThumbnails();
}
function split(){
 const c=active();
 if(t-c.a<1/media.fps||c.b-t<1/media.fps)return tip('在时间线上点选本幕中间的位置，再点分幕。');
 const at=t;change(()=>{
   const v=active(),id=uid();
   scenes.splice(selected+1,0,{...v,a:at,id,color:scene(0,1,id).color,name:v.name.slice(0,29)+' · 后段'});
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
function move(id,to){
 if(!isEdit()||to>=scenes.length||to<0)return;
 const i=scenes.findIndex(c=>c.id===id);if(i===to||i<0)return;
 change(()=>{const [c]=scenes.splice(i,1);scenes.splice(to,0,c);selected=to});
}
function zoomTo(n){
 zoom=clamp(n,1,128);timeline();tick();
 $('scroll').scrollLeft=Math.max(0,t/media.duration*$('lane').clientWidth-$('scroll').clientWidth*.38);
}
function seekPointer(e){
 const lane=$('lane').getBoundingClientRect(),pos=(e.clientX-lane.left)*media.duration/lane.width;
 const target=e.target.closest('.clip');
 if(!isEdit()){if(target)choose(+target.dataset.index);return}
 const i=scenes.findIndex(c=>pos>=c.a&&pos<c.b);
 if(i>=0&&i!==selected)choose(i);
 moveTo(pos);
}
function pack(){
 return {name:title,video:media.video?.key||null,audio:media.audio?.key||null,extended:media.extended,rate:media.fps,
 parts:media.parts?.map(p=>({visual:p.visual?.key,audio:p.audio?.key,duration:p.duration,mute:p.mute})),effects:effects.map(f=>f?.key||null),scenes,wave};
}
async function save(copy=false){
 if(!media||!commit())return;
 const version=changes;
 const file=await host.save({...pack(),token:copy?null:project?.token});
 if(file){project=file;if(changes===version)dirty(false);tip('演出已保存。请一并保留原素材。')}
}
async function exportMarks(){
 if(!media||!commit())return;
 if(await host.exportMarks(title,csv(scenes)))tip('已导出 CSV 标记。')
}
async function releaseFiles(items){
 for(const item of items.filter(Boolean))await host.release(item.key);
}
async function loadProject(src,cues,name,values,fx=[],demo=false,modified=false,valid=()=>true){
 validate(cues,src.duration,src.fps);
 const at=demo?cues[2].b-.0001:cues[0].a;
 const image=await still(src,at);
 if(!valid())return;
 cancelRun();cancelPrime();stopFx();
 const old=media,oldfx=effects;
 media=src;title=String(name||'未命名演出').slice(0,50);
 scenes=cues.map(copy);defaults=cues.map(copy);undoList.length=0;
 current=demo?2:0;next=demo?3:0;selected=current;phase=demo?'holding':'armed';mode='show';saved=null;
 effects=emptyFX.map((_,i)=>fx[i]||null);fxBuffers.clear();
 t=demo?cues[2].b:at;blackout=cueBlack=false;formDirty=false;zoom=1;
 wave=Array.isArray(values)&&values.length<=65000&&values.every(v=>Number.isFinite(v)&&v>=0&&v<=100)?values:[];
 thumbnails.clear();paint(program,image);host.title(title);
 dirty(modified);board();draw();prepare();reveal();updateThumbnails();
 if(old){
    old.dispose();
    const liveKeys=new Set([...allFiles(media),...effects].filter(Boolean).map(x=>x.key));
    releaseFiles([...allFiles(old),...oldfx].filter(x=>x&&!liveKeys.has(x.key)));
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
   const data=demo?peaks(await measureAudio(src,null,()=>{})):info.wave;
   await loadProject(src,demo?stock:info.scenes,demo?'伯利恒之夜':info.name,data,info.effects,demo);
   project=info.project||null;layout.finish();leaveHome();
 }catch(e){
   if(src!==media){
    src?.dispose();if(info)releaseFiles([...allFiles(info),...info.effects||[]]);
   }
   fail(e);
   if(!media&&!inHome())modal('素材无法载入','<p>'+esc(e.message)+'</p>',()=>{closeDialog();importPanel();return false},'选择其他素材');
 }finally{busy=false}
}
function fileMenu(){
 modal('演出文件',`<div class="tiles">
  <button data-act="home">${icon('folder')}工程目录</button>
  <button data-act="new">${icon('add')}新建工程</button>
  <button data-act="import">${icon('add')}导入素材</button>
  <button data-act="open">${icon('folder')}打开演出</button>
  <button data-act="saveAs">${icon('save')}保存演出副本</button>
  <button data-act="export">${icon('flag')}导出标记 CSV</button>
  <button data-act="demo">${icon('reset')}载入示例</button>
  <button data-act="rename">${icon('edit')}修改演出名称</button>
  </div>${project?'<button id="revealProject">在文件夹中显示工程</button>':''}<p>${media?.parts?'多素材序列　'+media.parts.length+' 个片段 · '+allFiles(media).length+' 个文件':'视频　'+esc(media?.video?.name||'无画面')+'<br>音频　'+esc(media?.audio?.name||(media?.at?'视频内嵌音轨':'无声视频'))}<br>演出文件引用本机素材。换电脑请同时复制原文件。</p>`);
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
 openImport({$,icon,esc,modal,tip,empty,existing:media,oldScenes:scenes,activeFiles:()=>allFiles(media),releaseFiles,
   async apply(src,cues,name,values,valid,append){
     await loadProject(src,cues,append?title:(empty?.name||name),values,append?effects:[],false,true,valid);
     if(!valid())return;
     project=append?project:empty?.project||null;leaveHome();
     if(project&&!append){
       const stamp=changes;
       try{
         const initial=await host.save({...pack(),token:project.token,initial:true});
         if(initial&&stamp===changes){project=initial;dirty(false)}
       }catch(e){tip('已载入素材，但首次保存失败。请另存副本。'+e.message,6600);return}
     }
     tip('已载入 '+scenes.length+' 幕。按空格从第一幕开始。');
   }});
}
function menu(code){
 if(code==='power'&&showID){power();return}
 if(!$('veil').hidden||busy)return;
 if(code==='home')return home();
 if(code==='new'){if(protect())confirmReplace(makeProject);return}
 if(code==='open'||code==='demo'){if(protect())confirmReplace(()=>openProject(code==='demo'));return}
 if(inHome())return;
 if(code==='import'){if(protect()&&commit())confirmReplace(importPanel);return}
 if(!media)return;
 ({save,saveAs:()=>save(true),export:exportMarks,rename,power})[code]?.();
}
function help(){
 modal('StageCue 2.2　现场操作',`<p><strong>导入</strong>　单个素材和文件夹选「基础素材」，同名音频自动与画面配对。长视频或整场音轨选「解析成品」，先试听切点，可勾选相邻片段合并，确认后载入。</p>
 <p><strong>布局</strong>　点右上布局，拖面板到另一面板边缘自动吸附，拖到中心互换。拉动分隔线调尺寸。编辑和演出分别记忆布局。</p>
 <p><strong>编辑</strong>　点击时间线定位，按 I 或 O 调整入点和停点，按 X 在当前位置分幕。拖动左侧改变演出顺序，素材位置不变。切回演出时保留原画面，编辑预览声音走系统输出。</p>
 <p><strong>演出</strong>　空格触发下一幕，自动跳过停点与下一入点之间的空档。默认停在最后一帧。用 ↑ ↓ 或点选场次只改预览，再按空格切入。开场可点选第 1 幕。内置示例从第 3 幕定格开始。</p>
 <p><kbd>空格</kbd> GO　<kbd>P</kbd> 暂停或继续　<kbd>S</kbd> 停止　<kbd>B</kbd> 黑场　<kbd>M</kbd> 静音</p>
 <p><kbd>1 – 4</kbd> 临时音效　<kbd>Esc</kbd> 关弹窗或撤下投影　<kbd>Ctrl / ⌘ P</kbd> 切换投影</p>
 <p>投影只接管选中的扩展屏。关闭会显示下方窗口的当前画面，音频继续。${showID?(quickKey?'后台紧急撤下可用 Ctrl / ⌘ + Alt + Shift + P。':'后台紧急快捷键不可用，请回到控制台操作。'):''}</p>`)
}
$('modeShow').onclick=()=>setMode('show');$('modeEdit').onclick=()=>setMode('edit');
$('filemenu').onclick=fileMenu;$('projectName').onclick=rename;
$('import').onclick=()=>menu('import');$('save').onclick=()=>menu('save');$('soundboard').onclick=soundboard;
$('go').onclick=go;$('power').onclick=power;$('black').onclick=black;$('pauseMain').onclick=toggle;
$('stopAll').onclick=stop;$('replay').onclick=()=>start(active().a,phase==='armed'?current:null);$('listen').onclick=$('mute').onclick=mute;
$('playTest').onclick=toggle;$('stepBack').onclick=()=>moveTo(t-1/media.fps);$('stepForward').onclick=()=>moveTo(t+1/media.fps);
$('markin').onclick=()=>mark('i');$('markout').onclick=()=>mark('o');
$('apply').onclick=apply;$('cut').onclick=split;$('merge').onclick=merge;$('insert').onclick=insert;$('undo').onclick=undo;
$('remove').onclick=()=>{if(scenes.length===1)return tip('请至少保留一幕。');change(()=>{scenes.splice(selected,1);selected=Math.min(selected,scenes.length-1)})};
$('restore').onclick=()=>{let orig=defaults.find(c=>c.id===active().id);if(orig){fill(orig);formDirty=true;apply()}else tip('新增场次可通过撤销恢复。')};
$('settings').oninput=()=>{formDirty=true;dirty();const len=seconds($('outPoint').value,media.fps)-seconds($('inPoint').value,media.fps);$('duration').textContent=len>0?'时长 '+timecode(len):'请检查边界'};
$('scenes').onclick=e=>{let el=e.target.closest('.scene');if(el)choose(+el.dataset.index)};
$('scenes').ondragstart=e=>{const x=e.target.closest('.scene');if(!isEdit()||!x)return e.preventDefault();dragged=scenes[+x.dataset.index].id;e.dataTransfer.setData('text/plain',String(dragged));e.dataTransfer.effectAllowed='move'};
function clearDrag(){document.querySelectorAll('.dragto').forEach(n=>n.classList.remove('dragto'))}
$('scenes').ondragover=e=>{if(!isEdit()||dragged===null)return;e.preventDefault();clearDrag();e.target.closest('.scene')?.classList.add('dragto')};
$('scenes').ondrop=e=>{e.preventDefault();const el=e.target.closest('.scene');if(el&&dragged!==null)move(dragged,+el.dataset.index);dragged=null;clearDrag()};
$('scenes').ondragend=()=>{dragged=null;clearDrag()};
$('lane').onclick=seekPointer;
$('less').onclick=()=>zoomTo(zoom/2);$('more').onclick=()=>zoomTo(zoom*2);$('zoomReset').onclick=()=>zoomTo(1);
$('devices').onchange=()=>$('devices').blur();
window.addEventListener('keydown',e=>{
 if(e.isComposing)return;
 const k=e.key.toLowerCase();
 if(!$('veil').hidden){if(k==='escape'&&!$('tips').classList.contains('committing'))closeDialog();return}
 if(inHome()){if(k==='escape'&&media)leaveHome();return}
 if(layout.active()){if(k==='escape')layout.cancel();if(k===' ')e.preventDefault();return}
 if(k==='escape'){if(showID)power();else e.target.blur?.();return}
 if(!media||busy||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
 if(e.ctrlKey||e.metaKey)return;
 function shift(n){const i=isEdit()?selected:next??current;if(isEdit()&&e.altKey)move(active().id,i+n);else choose(clamp(i+n,0,scenes.length-1))}
 const a={' ':go,arrowup:()=>shift(-1),arrowdown:()=>shift(1),m:mute,'?':help};
 if(isEdit())Object.assign(a,{i:()=>mark('i'),o:()=>mark('o'),x:split,arrowleft:()=>moveTo(t-1/media.fps),arrowright:()=>moveTo(t+1/media.fps)});
 else Object.assign(a,{p:()=>{if(!['holding','armed'].includes(phase))toggle()},s:stop,b:black,'1':()=>fire(0),'2':()=>fire(1),'3':()=>fire(2),'4':()=>fire(3)});
 if(a[k]){e.preventDefault();if(!e.repeat||k==='arrowleft'||k==='arrowright')a[k]()}
},true);
$('help').onclick=help;
let project=null,infoRoot='';
const inHome=()=>!$('lobby').hidden;
$('homeBrand').innerHTML=document.querySelector('header .brand').innerHTML;
function leaveHome(){
 $('lobby').hidden=true;
 document.querySelector('header').inert=$('workspace').inert=false;
 $('desk').classList.remove('welcome');layout.refresh();
}
function rows(recent){
 $('projectCount').textContent=recent.length?recent.length+' 个工程':'';
 $('recentList').innerHTML=recent.length?recent.map((p,i)=>{
    const date=new Date(p.at);
    return `<div class="recentRow flex"><button data-recent="${i}" title="${esc(p.file)}">${icon('tracks')}<span><strong>${esc(p.name)}</strong><small>${esc(p.file)}</small></span><time>${date.getFullYear()}/${fmt(date.getMonth()+1)}/${fmt(date.getDate())}　${fmt(date.getHours())}:${fmt(date.getMinutes())}</time></button><button class="forget" data-forget="${i}" title="仅从最近列表移除">${icon('close')}</button></div>`
 }).join(''):'<div class="recentEmpty">'+icon('clock')+'<span>还没有最近工程。打开或保存的工程会显示在这里。</span></div>';
 document.querySelectorAll('[data-recent]').forEach(b=>b.onclick=()=>{if(!busy)confirmReplace(()=>openProject(false,recent[+b.dataset.recent].file))});
 document.querySelectorAll('[data-forget]').forEach(b=>b.onclick=async()=>rows(await host.forget(recent[+b.dataset.forget].file)));
}
async function home(){
 if(!protect()||busy)return;
 stopFx();clearTimeout(tip.timer);$('toast').hidden=true;layout.finish();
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
 <p>在此目录内新建同名文件夹和工程文件。图片、视频和音频保留在原位置。</p>`,async()=>{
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

