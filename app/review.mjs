import {lockTime} from './time-lock.mjs';
import {markerDialog} from './marker.mjs';
import {Deck,still,thumbnail,paint} from './media.mjs';
import {validate,tc,fmt,short,peaks,seconds} from './model.mjs';
import {mergeList,splitList} from './assembly.mjs';
export const reviewHTML=`<div id="reviewPanel" hidden>
 <div class="rcount" id="analysis"></div>
 <div id="reviewBody">
  <div class="rushes">
    <div class="rushHead"><b>演出序列</b><span class="space"></span><button id="mergePick">合并所选</button><button id="mergeNext">合并下一幕</button><button id="rUndo">撤销</button></div>
    <div id="rushList"></div>
  </div>
  <div class="screening">
   <div class="previewBox"><canvas id="cutCanvas"></canvas><span id="position"></span></div>
   <div class="scrub"><canvas id="cutWave"></canvas><input type="range" id="cutRange" min="0" step="any" value="0"></div>
   <div class="scrubBtns"><button id="framePrev" title="前一帧">−1 帧</button><button id="cutPlay">▶ 预览</button><button id="frameNext" title="后一帧">+1 帧</button><span class="space"></span><button id="reviewMark" title="在此添加场次标记 · M">打标 M</button><button id="cutCheck" title="播放本幕入点前后各一秒，第一幕预览尾部">试听切点</button></div>
   <div class="cutFields"><label>幕名<input id="cutTitle" maxlength="40"></label><label>入点 · 双击<input readonly tabindex="-1" id="cutIn"></label><label>停点 · 双击<input readonly tabindex="-1" id="cutOut"></label></div>
   <div class="scrubBtns"><button id="splitCut">从此处分幕</button><button id="omitCut">移除本幕</button><span class="space"></span><button id="commitCut">应用修改</button></div>
  </div>
 </div>
</div>`;
export function createReview({$,esc,tip,src,cues,db,change,bindMusic}){
 for(const id of ['cutIn','cutOut'])lockTime($(id),()=>src.fps,tip);
 let list=cues.map(c=>({...c})),active=0,clock=0,deck=null,ctx=null,version=0,alive=true,history=[],queued=[],running=false,serial=0,raf;
 const checked=new Set(),cache=new Map(),wave=peaks(db),format=t=>tc(t,src.fps);
 const observer=new IntersectionObserver(entries=>{
   for(const e of entries)if(e.isIntersecting){queued.push(e.target);observer.unobserve(e.target)}
   pump();
 },{root:$('rushList'),rootMargin:'110px'});
 async function pump(){
   if(running)return;running=true;
   try{
    while(queued.length&&alive){
     const el=queued.shift();if(!el.isConnected)continue;
     const at=Number(el.dataset.at);
     try{
       if(!cache.has(at))cache.set(at,await thumbnail(src,at));
       if(el.isConnected)el.src=cache.get(at);
       if(cache.size>240)cache.delete(cache.keys().next().value);
     }catch{}
    }
   }finally{running=false}
 }
 function stop(){
   version++;cancelAnimationFrame(raf);deck?.stop();deck=null;
   if(alive&&$('cutPlay'))$('cutPlay').textContent='▶ 预览';
 }
 function tick(t){
   clock=t;$('position').textContent=format(t);$('cutRange').value=t;
 }
 function show(t){
   stop();const seq=version;
   const c=list[active];tick(Math.min(c.b,Math.max(c.a,t)));
   still(src,Math.min(c.b-.0001,clock),720).then(canvas=>{
     if(seq===version&&alive)paint($('cutCanvas'),canvas);
   }).catch(e=>{if(seq===version&&alive)tip(e.message)});
 }
 async function play(around=false){
   if(deck&&!around){stop();return}
   stop();const c=list[active],key=version;
   const center=c.a>0?c.a:c.b;
   const a=around?Math.max(0,center-1):clock<c.a||clock>=c.b-.001?c.a:clock,b=around?Math.min(src.duration,center+1):c.b;
   try{
    ctx??=new AudioContext();const d=deck=new Deck(src,a,b);
    $('cutPlay').textContent='暂停';
    await Promise.all([ctx.resume(),d.ready]);
    if(key!==version||!alive)return;
    paint($('cutCanvas'),d.first);d.start(ctx,ctx.destination);
    const step=()=>{
     if(key!==version||!alive)return;
     try{
      const state=d.step();tick(state.now);if(state.frame)paint($('cutCanvas'),state.frame);
      if(state.done){stop();if(around)show(c.a);return}
      raf=requestAnimationFrame(step);
     }catch(e){stop();tip(e.message)}
    };step();
   }catch(e){if(key===version&&alive){stop();tip(e.message)}}
 }
 function drawWave(c){
  const el=$('cutWave'),g=el.getContext('2d');
  el.width=840;el.height=62;g.fillStyle='#4e9a92';
  for(let j=0;j<840;j+=3){
    const left=(c.a+j*(c.b-c.a)/840)/src.duration*wave.length;
    const right=left+3*(c.b-c.a)/840/src.duration*wave.length;
    let h=1;for(let i=Math.floor(left);i<Math.ceil(right);i++)h=Math.max(h,(wave[i]||0)*.3);
    g.fillRect(j,31-h,2,h*2);
  }
 }
 function pick(i){
   active=i;const c=list[i];
   document.querySelectorAll('#rushList .selected').forEach(el=>el.classList.remove('selected'));
   const el=$('rushList').children[i];el.classList.add('selected');el.scrollIntoView({block:'nearest'});
   $('cutIn').value=format(c.a);$('cutOut').value=format(c.b);$('cutTitle').value=c.name;
   const r=$('cutRange');r.max=c.b;r.min=c.a;
   $('mergeNext').disabled=i===list.length-1;$('omitCut').disabled=list.length<=1;
   drawWave(c);show(c.a);
 }
 function rows(i){
   serial++;queued=[];observer.disconnect();checked.clear();
   $('rushList').innerHTML=list.map((c,j)=>`<div class="rush" data-i="${j}" tabindex="0">
    <input type="checkbox" aria-label="勾选第 ${j+1} 幕"><span class="order">${fmt(j+1)}</span>
    ${src.vt?'<img alt="" data-at="'+Math.min(c.b-.001,c.a+.02)+'">':'<b class="soundStub">♫</b>'}
    <div><strong>${esc(c.name)}${c.musicId?' ♫':''}</strong><samp>${format(c.a)} – ${format(c.b)}</samp></div>
    <samp>${short(c.b-c.a)}</samp></div>`).join('');
   $('rushList').querySelectorAll('img').forEach(el=>observer.observe(el));
   $('rUndo').disabled=!history.length;$('mergePick').disabled=true;$('mergePick').textContent='合并所选';
   pick(i);change(list);
 }
 function edit(fn,to=active){
   try{
    const next=fn();validate(next,src.duration,src.fps);
    history.push({list,active});if(history.length>35)history.shift();
    list=next;rows(Math.min(to,list.length-1));
   }catch(e){tip(e.message,4200)}
 }
 function commit(){
  const c=list[active];
  const parse=(name,t)=>$(name).value.trim()===format(t)?t:seconds($(name).value,src.fps);
  const a=parse('cutIn',c.a),b=parse('cutOut',c.b),name=$('cutTitle').value.trim()||c.name;
  if(a===c.a&&b===c.b&&name===c.name)return true;
  const prior=serial;
  edit(()=>list.map(f=>f===c?{...c,a,b,name}:f));
  return prior!==serial;
 }
 $('rushList').onclick=e=>{
   const el=e.target.closest('.rush');if(!el)return;
   const i=+el.dataset.i;
   if(e.target.tagName==='INPUT'){
     if(e.target.checked)checked.add(i);else checked.delete(i);
     $('mergePick').disabled=checked.size<2;
     $('mergePick').textContent=checked.size?'合并所选 ('+checked.size+')':'合并所选';
   }else if(commit())pick(i);
 };
 $('cutRange').oninput=e=>show(Number(e.target.value));
 $('framePrev').onclick=()=>show(clock-1/src.fps);$('frameNext').onclick=()=>show(clock+1/src.fps);
 $('cutPlay').onclick=()=>play();$('cutCheck').onclick=()=>play(true);
 $('commitCut').onclick=commit;
 $('reviewMark').onclick=()=>{
   const pos=clock;stop();
   if(!commit())return;
   markerDialog({bindMusic,cues:list,i:active,time:pos,src,esc,tip,save:({list:next,index})=>edit(()=>next,index)});
 };
 $('rUndo').onclick=()=>{if(!history.length)return;const back=history.pop();list=back.list;rows(back.active)};
 function merge(indices){
   if(commit())edit(()=>mergeList(list,indices),Math.min(...indices));
 }
 $('mergeNext').onclick=()=>merge([active,active+1]);
 $('mergePick').onclick=()=>merge([...checked]);
 $('omitCut').onclick=()=>edit(()=>list.filter((_,i)=>active!==i));
 $('splitCut').onclick=()=>{
   const at=clock;
   if(commit())edit(()=>splitList(list,active,at,src.fps),active+1);
 };
 rows(0);
 return {commit,stop,modified(){
   const c=list[active];
   return !!history.length||$('cutTitle').value!==c.name||$('cutIn').value!==format(c.a)||$('cutOut').value!==format(c.b);
 },dispose(){alive=false;stop();observer.disconnect();ctx?.close().catch(()=>{});queued=[];cache.clear()}};
}
