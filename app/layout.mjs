import {names,preset,valid,upgradeShow,dock,direction,sizeTree,snapped} from './docking.mjs';
const key=m=>'StageCue.docking.v21.'+m;
const load=m=>{try{const saved=JSON.parse(localStorage.getItem(key(m)));if(m==='show')return upgradeShow(saved);if(valid(saved,m))return saved}catch{}return preset(m)};
function place(el,b){Object.assign(el.style,{left:b.x+'px',top:b.y+'px',width:b.w+'px',height:b.h+'px'})}
export function setupLayout($,tip,redraw){
 const work=$('workspace'),layer=document.createElement('div');layer.id='dockLayer';work.append(layer);
 const modes={show:load('show'),edit:load('edit')};
 let mode='show',open=false,action=null,last=null,backup=null,delay,working,usingFallback=false;
 const gap=()=>innerWidth<1100||innerHeight<715?7:innerWidth<1480?10:13;
 const compute=tree=>sizeTree(tree,mode,work.clientWidth,work.clientHeight,gap());
 function refresh(){
  if(!work.clientWidth||!work.clientHeight)return;
  const tree=modes[mode];
  let l=compute(tree);
  usingFallback=!l;
  if(!l){
    const fallback=preset(mode);l=compute(fallback);
    if(open)modes[mode]=fallback;
  }
  if(!l)return;
  last=l;
  for(const [id,rect] of Object.entries(l.boxes))place($(id),rect);
  clearTimeout(delay);
  delay=setTimeout(redraw,80);
  if(open)overlay();
 }
 const label=({w,h})=>w+' × '+h;
 function piece(cls,rect,content=''){
   let div=document.createElement('div');div.className=cls;place(div,rect);div.innerHTML=content;layer.append(div);return div;
 }
 function overlay(){
  layer.replaceChildren();
  for(const [id,rect] of Object.entries(last.boxes)){
    const e=piece('movePanel'+(action?.id===id?' source':''),rect,'<span>⠿　'+names[id]+'<small>'+label(rect)+'</small></span>');
    e.dataset.drag=id;
  }
  last.handles.forEach((h,i)=>{
    const div=piece('splitter '+h.node.axis+(h.node===action?.handle?.node?' resizing':''),h);
    div.dataset.handle=i;div.title='拖动调大小 · 双击还原比例';
  });
  working=piece('dockTarget',{x:0,y:0,w:0,h:0});working.hidden=true;
 }
 function setOpen(v){
  open=v;action=null;layer.replaceChildren();$('layoutBar').hidden=!v;
  $('desk').classList.toggle('arranging',v);
  $('arrange').classList.toggle('active',v);$('arrange').setAttribute('aria-pressed',v);
  refresh();
 }
 function finish(){
   if(!open)return;
   try{localStorage.setItem(key(mode),JSON.stringify(modes[mode]))}catch{tip('未能写入布局配置。')}
   setOpen(false);
 }
 function cancel(){if(open){modes[mode]=backup;setOpen(false)}}
 $('arrange').onclick=()=>{
  if(open)return finish();
  if($('desk').classList.contains('welcome'))return;
  backup=structuredClone(modes[mode]);
  setOpen(true);
  if(usingFallback){modes[mode]=preset(mode);refresh();tip('窗口尺寸不足，当前用默认布局调整。取消可保留原布局。')}
 };
 $('finishLayout').onclick=finish;$('cancelLayout').onclick=cancel;
 $('restoreLayout').onclick=()=>{modes[mode]=preset(mode);refresh()};
 layer.onpointerdown=e=>{
  if(!open||e.button!==0)return;
  const div=e.target.closest('[data-drag],[data-handle]');if(!div)return;
  e.preventDefault();layer.setPointerCapture(e.pointerId);
  const handle=last.handles[Number(div.dataset.handle)];
  if(handle&&e.detail===2){handle.node.k=handle.node.base||.5;refresh();return}
  action={id:div.dataset.drag,handle,x:e.clientX,y:e.clientY,pointer:e.pointerId};
  if(action.id)div.classList.add('source');
  layer.style.cursor=handle?(handle.node.axis==='x'?'col-resize':'row-resize'):'grabbing';
 };
 layer.ondblclick=e=>{
   const h=last.handles[Number(e.target.dataset.handle)];if(!h)return;
   h.node.k=h.node.base||.5;refresh();
 };
 layer.onpointermove=e=>{
  if(!action||action.pointer!==e.pointerId)return;
  if(action.handle){
    const h=action.handle;
    const delta=h.node.axis==='x'?e.clientX-action.x:e.clientY-action.y;
    h.node.k=snapped(h,h.cut+delta);refresh();return;
  }
  const r=work.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  action.next=null;action.invalid=false;working.hidden=true;
  for(const [id,box] of Object.entries(last.boxes)){
   if(id===action.id)continue;
   const a=(x-box.x)/box.w,b=(y-box.y)/box.h;
   if(a<0||b<0||a>1||b>1)continue;
   const side=direction(a,b);
   const tree=dock(modes[mode],action.id,id,side);
   const out=compute(tree);
   if(out)action.next=tree;
   else action.invalid=true;
   const positions={left:'停靠左侧',right:'停靠右侧',top:'停靠上方',bottom:'停靠下方',center:'交换位置'};
   place(working,out?out.boxes[action.id]:box);working.hidden=false;
   working.classList.toggle('invalid',!out);
   working.textContent=out?positions[side]:'空间不足';return;
  }
 };
 function end(e){
  if(!action||action.pointer!==e.pointerId)return;
  if(e.type==='pointerup'&&action.next)modes[mode]=action.next;
  if(e.type==='pointerup'&&action.invalid)tip('这里放不下两个面板，请拖到中央交换，或放大窗口。');
  action=null;layer.style.cursor='';refresh();
 }
 layer.onpointerup=layer.onpointercancel=layer.onlostpointercapture=end;
 new ResizeObserver(()=>{if(action){action=null;layer.style.cursor=''}refresh()}).observe(work);
 refresh();
 return {mode(m){if(m!==mode){finish();mode=m;refresh()}},active:()=>open,refresh,finish,cancel};
}
