import {tc,seconds,fmt} from './model.mjs';
import {reorder,trimCue} from './splice.mjs';

export function clipEditor({$,get,ready,modal,tip,fail,apply,esc}){
 const lane=$('lane'),view=$('scroll'),line=$('placeLine');
 function execute(make,message){
  if(!ready())return;
  try{return apply(make(get()),message)}catch(e){fail(e)}
 }
 function move(id,to){
  const {cues}=get(),from=cues.findIndex(c=>c.id===id);
  if(!cues[to]||from<0||from===to)return;
  return execute(({src,cues,wave})=>reorder(src,cues,wave,from,to),'已同步调整时间线和场次顺序');
 }
 function edit(index,remove=false){
  if(!ready())return;
  const {cues,src}=get(),c=cues[index];
  if(!c)return;
  if(remove&&cues.length<2)return tip('请至少保留一幕。');
  const time=t=>tc(t,src.fps);
  const body=remove?'本幕的音画及这段时间内的附加轨道将从时间线移除，后续场次自动前移。素材文件保留。':
    '输入本幕要保留的时间范围。剪掉的部分自动合拢，其他轨道同步调整，原文件保留。';
  modal(remove?'剪掉整幕':'裁剪本幕',`<p><strong>${fmt(index+1)}　${esc(c.name)}</strong>　${time(c.a)} – ${time(c.b)}</p>
  <p>${body}</p>${remove?'':`<div class="trimFields"><label>保留起点<input id="trimIn" value="${time(c.a)}"></label><label>保留终点<input id="trimOut" value="${time(c.b)}"></label></div>`}
  <p class="trimError" id="trimError"></p>`,async()=>{
   if(get().src!==src||get().cues[index]!==c)return;
   function read(id,v){
    const input=$(id).value.trim();return input===time(v)?v:seconds(input,src.fps);
   }
   const range=remove?{remove:true}:{a:read('trimIn',c.a),b:read('trimOut',c.b)};
   try{
    if(!remove&&range.a===c.a&&range.b===c.b)return;
    const result=trimCue(src,cues,get().wave,index,range);
    return await apply(result,remove?'已剪掉整幕':'已裁剪本幕');
   }catch(e){$('trimError').textContent=e.message;return false}
  },remove?'剪掉并合拢':'裁剪并合拢');
 }
 let drag=null,raf=0;
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
 function update(){
  raf=0;
  const d=drag;if(!d||!d.moved)return;
  const {src,cues}=get(),c=cues[d.from],bounds=view.getBoundingClientRect();
  const scroll=view.scrollLeft;
  const vx=d.x<bounds.left+24?d.x-bounds.left-24:d.x>bounds.right-24?d.x-bounds.right+24:0;
  if(vx)view.scrollLeft+=clamp(vx,-42,42);
  if(scroll!==view.scrollLeft)raf=requestAnimationFrame(update);
  const box=lane.getBoundingClientRect();
  const at=clamp((d.x-box.left)/box.width*src.duration,0,src.duration);
  if(d.side){
    const frame=1/src.fps,point=Math.round(at/frame)*frame;
    d.cut=d.side==='a'?clamp(point,c.a,c.b-frame):clamp(point,c.a+frame,c.b);
    line.style.left=100*d.cut/src.duration+'%';
    line.dataset.tip=(d.side==='a'?'裁掉开头  ':'裁掉结尾  ')+tc(Math.abs(d.cut-c[d.side]),src.fps);
  }else{
    let best=Infinity;
    for(const [i,row] of cues.entries()){
     const distance=Math.max(row.a-at,at-row.b,0);
     if(distance<best){d.to=i;best=distance}
    }
    const edge=d.to>d.from?cues[d.to].b:cues[d.to].a;
    line.style.left=100*edge/src.duration+'%';
    line.dataset.tip='第 '+fmt(d.from+1)+' 幕 → 第 '+fmt(d.to+1)+' 位';
  }
  line.classList.toggle('backTip',d.x>bounds.right-170);
  line.hidden=false;
 }
 function begin(e){
  const clip=e.target.closest('.clip'),side=e.target.closest('[data-trim]')?.dataset.trim;
  if(!clip||(!side&&!e.target.closest('.mov')))return false;
  const from=+clip.dataset.index,c=get().cues[from];
  if(!c||drag)return false;
  e.preventDefault();
  drag={from,to:from,id:c.id,pid:e.pointerId,start:e.clientX,x:e.clientX,side,src:get().src};
  lane.setPointerCapture(e.pointerId);return true;
 }
 function motion(e){
  if(!drag||drag.pid!==e.pointerId)return false;
  drag.x=e.clientX;
  if(!drag.moved&&Math.abs(drag.x-drag.start)>=5){drag.moved=true;lane.classList.add('splicing')}
  if(drag.moved&&!raf)raf=requestAnimationFrame(update);
  return true;
 }
 function end(e){
  if(!drag||drag.pid!==e.pointerId)return false;
  const d=drag;
  if(e.type==='pointerup'&&d.moved&&get().src===d.src){
   cancelAnimationFrame(raf);d.x=e.clientX;update();
  }
  cancelAnimationFrame(raf);raf=0;drag=null;
  lane.classList.remove('splicing');line.hidden=true;line.classList.remove('backTip');
  if(e.type!=='pointerup'||get().src!==d.src||!get().edit)return true;
  if(!d.moved)return false;
  if(d.side&&Math.abs(get().cues[d.from][d.side]-d.cut)<1e-7)return true;
  if(!d.side)move(d.id,d.to);
  else execute(({src,cues,wave})=>{
   const c=cues[d.from];
   return trimCue(src,cues,wave,d.from,{a:c.a,b:c.b,[d.side]:d.cut});
  },'已裁剪并合拢');
  return true;
 }
 window.addEventListener('keydown',e=>{
   if(drag&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();end({pointerId:drag.pid})}
 },true);
 return {move,edit,begin,motion,end,active:()=>!!drag};
}
