import {thumbnail,detailEnvelope} from './media.mjs';
import {upper} from './mix.mjs';
import {short,tc,fmt} from './model.mjs';
const bound=(x,l,h)=>Math.min(h,Math.max(l,x));
export function createTimeline({$,get,esc,wheel,layers}){
 const view=$('scroll'),lane=$('lane'),parts=$('parts'),ruler=$('ruler'),slider=$('zoomSlider');
 // Keep a small, already decoded copy of visible filmstrip cells for immediate scrubbing.
 const proxies=new Map();
 let source=null,zoom=1,cache=new Map(),pending=[],reading=false,job,abort,timer,detail,paintId;
 const width=()=>Math.max(1,view.clientWidth);
 const max=src=>Math.max(1,Math.min(12000000/width(),Math.max(8,src.duration*src.fps*42/width())));
 const cancel=()=>{abort?.abort();abort=null;clearTimeout(timer)};
 function center(pos,force=false){
  if(!get().src)return;
  const x=pos*lane.clientWidth/get().src.duration;
  if(force||x<view.scrollLeft||x>=view.scrollLeft+width())view.scrollLeft=x-width()*(force ? .5 : .18);
 }
 function zoomTo(z,x=null){
  const {src,t}=get();if(!src)return;
  let anchor=x==null?t*lane.clientWidth/src.duration-view.scrollLeft:x;
  if(anchor<0||anchor>width())anchor=width()/2;
  const fraction=(view.scrollLeft+anchor)/Math.max(1,lane.clientWidth);
  zoom=bound(z,1,max(src));lane.style.width=width()*zoom+'px';
  view.scrollLeft=fraction*lane.clientWidth-anchor;render();
 }
 function rel(factor){zoomTo(zoom*factor)}
 view.addEventListener('wheel',e=>{
  if(!get().src)return;
  const x=e.clientX-view.getBoundingClientRect().left;
  if(wheel(e)){
    e.preventDefault();
    const d=bound((e.deltaY||e.deltaX)*(e.deltaMode?30:1),-160,160);
    zoomTo(zoom*Math.exp(-d*(e.ctrlKey&&Math.abs(d)<30 ? .014 : .0036)),x);
  }else if(zoom>1&&(view.scrollHeight<=view.clientHeight+1||e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))){
    e.preventDefault();view.scrollLeft+=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)*(e.deltaMode?34:1);
  }
 },{passive:false});
 let prevScroll=-1;
 view.addEventListener('scroll',()=>{
  layers.sync();
  if(prevScroll===view.scrollLeft)return;
  prevScroll=view.scrollLeft;
  cancelAnimationFrame(paintId);paintId=requestAnimationFrame(render);
 });
 $('less').onclick=()=>rel(1/1.55);$('more').onclick=()=>rel(1.55);$('zoomReset').onclick=()=>zoomTo(1);
 slider.oninput=()=>zoomTo(Math.exp(+slider.value/1000*Math.log(max(get().src))));
 slider.onchange=()=>slider.blur();
 function schedule(){
   clearTimeout(job);job=setTimeout(pump,72);
 }
 async function pump(){
   if(reading)return;reading=true;
   try{
    while(pending.length){
     const {node,key,time}=pending.shift(),s=source;
     if(!node.isConnected||!s)continue;
     try{
      let img=cache.get(key);
      if(!img){img=await thumbnail(s,time,208,true);if(s!==source)continue;
       cache.set(key,img);
       const proxy=new Image();proxy.src=img;proxies.set(key,proxy);
       if(cache.size>280){const oldest=cache.keys().next().value;cache.delete(oldest);proxies.delete(oldest)}}
      if(node.isConnected)node.style.backgroundImage='url('+img+')';
     }catch{}
    }
   }finally{reading=false}
 }
 function wavePaint(can,a,b,base,duration){
  const n=can.width,g=can.getContext('2d'),h=can.height/2;
  const fine=detail&&detail.a<=a+.00001&&detail.b>=b-.00001?detail:null;
  const per=fine?fine.per:base.length/duration;
  const start=(a-(fine?.a||0))*per,step=(b-a)*per/n;
  can.dataset.quality=fine?'detail':'overview';
  g.clearRect(0,0,n,h*2);
  g.fillStyle='#edfaff36';g.fillRect(0,h,n,1);
  g.fillStyle='#c5f5ff';
  for(let i=0;i<n;i++){
   const l=Math.max(0,Math.floor(start+i*step)),r=Math.ceil(start+(i+1)*step);
   let top=0,bot=0;
   if(fine){
    for(let k=l;k<r;k++){top=Math.max(top,fine.hi[k]||0);bot=Math.max(bot,-fine.lo[k]||0)}
    top=Math.sqrt(top);bot=Math.sqrt(bot);
   }else{
    for(let k=l;k<r;k++)top=Math.max(top,base[k]||0);
    top/=100;bot=top;
   }
   g.fillRect(i,h-Math.min(1,top)*h,1,Math.max(1,(Math.min(1,bot)+Math.min(1,top))*h));
  }
 }
 let showFilm=localStorage.getItem('stagecue.showFilm')!=='off';
 $('filmToggle').onclick=()=>{
  showFilm=!showFilm;localStorage.setItem('stagecue.showFilm',showFilm?'on':'off');render();
 };
 function render(){
  const {src,t,cues,active,edit,wave,playing}=get();
  if(!src||!view.clientWidth)return;
  if(source!==src){source=src;cache.clear();proxies.clear();pending=[];cancel();detail=null;view.scrollLeft=0;zoom=1}
  layers.layout(src,edit);
  const d=src.duration,V=width();
  const filmVisible=(edit||showFilm)&&!!(src.vt||src.parts?.some(p=>p.visual));
  $('filmToggle').classList.toggle('pinned',showFilm);
  $('filmToggle').setAttribute('aria-pressed',String(showFilm));
  $('lane').classList.toggle('showFilm',filmVisible);
  zoom=bound(zoom,1,max(src));lane.style.width=V*zoom+'px';
  const W=lane.clientWidth,pp=W/d,L=view.scrollLeft,R=L+V;
  slider.value=1000*Math.log(zoom)/Math.log(max(src)||2)||0;
  $('zoomReset').textContent=(zoom<10?+zoom.toFixed(1):Math.round(zoom))+'×';
  $('zoomReset').title='适应全片 · 每秒 '+pp.toFixed(1)+' 像素';
  $('needle').style.left=100*t/d+'%';
  let step=[1,2,5,10,15,30].map(x=>x/src.fps).filter(x=>x<1).concat([1,2,5,10,15,20,30,60,120,300,600,1200,1800,3600,7200,14400]).find(x=>x*pp>=(pp>88?110:76))||d/6;
  const div=step<=1?Math.min(5,Math.max(1,Math.round(step*src.fps))):5;
  lane.style.backgroundSize=step*pp/div+'px 100%';
  let html='';
  for(let i=Math.floor(L/pp/step)*div;i<=Math.ceil(R/pp/step)*div;i++){
   const at=i*step/div,x=at*pp;if(x<L-130||x>W-42||x>R+5)continue;
   html+='<span class="tick '+(i%div?'':'major')+'" style="left:'+x+'px">'+(i%div?'':'<span>'+(step>=1?short(at):tc(at,src.fps))+'</span>')+'</span>';
  }
  ruler.innerHTML=html;
  document.querySelector('.totalTime').textContent='/ '+tc(d,src.fps);
  let out='';const waves=[];pending=[];
  const clipH=parts.clientHeight,cell=bound((clipH*.53-30)*16/9,58,164);
  for(let i=0;i<cues.length;i++){
   const c=cues[i],x=c.a*pp,y=c.b*pp,w=y-x;
   if(y<L-10||x>R+10)continue;
   const l=Math.max(x,L),r=Math.min(y,R),visible=Math.max(1,r-l);
   let strip='';
   if(filmVisible&&w>14){
    const count=Math.max(1,Math.ceil(w/cell)),cw=w/count;
    for(let j=Math.max(0,Math.floor((L-x)/cw));j<Math.min(count,Math.ceil((R-x)/cw));j++){
     const time=Math.min(c.b-.00001,c.a+(j+.5)*(c.b-c.a)/count);
     const key=Math.round(time*1000000);
     strip+='<div class="stripImage" data-at="'+time+'" data-cache="'+key+'" style="left:'+j*cw+'px;width:'+cw+'px;'+(cache.has(key)?'background-image:url('+cache.get(key)+')':'')+'"></div>';
    }
   }
   const title=esc(c.name)+'　'+tc(c.a,src.fps)+' – '+tc(c.b,src.fps);
   out+=`<div class="clip ${w<70?'micro':''} ${c.id===active.id?'selected':''}" data-index="${i}" title="${title}" style="left:${x}px;width:${Math.max(1,w)}px;--color:${c.color}">
    <span class="mark"></span><span class="mark out"></span>
    ${edit&&w>=30?'<span data-trim="a" title="拖动裁掉开头"></span><span data-trim="b" title="拖动裁掉结尾"></span>':''}
    <div class="mov" ${edit?'title="拖动画面调换场次 · 拖动两端裁剪 · 在波形或标尺上拖动预览"':''}><div class="assetCap" style="margin-left:${l-x}px"><strong>${fmt(i+1)}</strong><span>${esc(c.name)}</span></div>${filmVisible?'<div class="film">'+strip+'</div>':''}</div>
    <div class="wav"><canvas width="${Math.ceil(visible*Math.min(2,devicePixelRatio||1))}" height="${Math.max(16,Math.round(clipH*.8))}" style="left:${l-x}px;width:${visible}px"></canvas></div>
   </div>`;
   waves.push([l/pp,r/pp]);
  }
  parts.innerHTML=out;
  layers.render(src,edit,pp,L,R);
  for(const n of parts.querySelectorAll('.stripImage'))if(!n.style.backgroundImage)pending.push({node:n,key:+n.dataset.cache,time:+n.dataset.at});
  if(pending.length)schedule();
  const paint=()=>parts.querySelectorAll('.wav canvas').forEach((can,i)=>wavePaint(can,...waves[i],wave,d));
  paint();cancel();
  const left=L/pp,right=Math.min(d,R/pp),span=right-left;
  if(detail&&detail.a<=left&&detail.b>=right&&detail.per>=pp*2)return;
  // Avoid decoding the entire soundtrack on every change to the controls.
  if(span>180&&pp*2<=wave.length/d)return;
  if(span>480||(!src.parts&&!src.at))return;
  const start=Math.max(0,left-span*.22),end=Math.min(d,right+span*.35);
  const ctrl=abort=new AbortController();
  timer=setTimeout(async()=>{
    try{
      const data=await detailEnvelope(src,start,end,Math.ceil((end-start)*pp*5),ctrl.signal);
      if(abort===ctrl&&!ctrl.signal.aborted&&src===source){detail=data;paint()}
    }catch(e){if(!ctrl.signal.aborted)console.warn('Waveform',e.message)}
  },playing?220:115);
 }
 function proxyAt(src,time,cue){
  if(src?.mix?.hidden||upper(src?.mix,time))return null;
  if(src!==source||!cue||time<cue.a||time>=cue.b)return null;
  let found=null,best=Math.min(1.5,90*src.duration/Math.max(1,lane.clientWidth));
  const p=src.parts?.find(p=>time>=p.a&&time<p.b);
  for(const [key,img] of proxies){
    const pos=key/1e6,distance=Math.abs(time-pos);
    if(distance>best||pos<cue.a||pos>=cue.b||(p&&(pos<p.a||pos>=p.b))||!img.complete||!img.naturalWidth)continue;
    found=img;best=distance;
  }
  return found;
 }
 return {render,center,rel,proxyAt,fit:()=>zoomTo(1),focus:c=>{
   zoomTo(.74*get().src.duration/(c.b-c.a));center((c.a+c.b)/2,true);render();
 },reset:()=>{zoom=1;view.scrollLeft=0;detail=null;cancel()}};
}
