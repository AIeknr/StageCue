import {source,thumbnail} from './media.mjs';
import {fmt,short} from './model.mjs';

function bars(values){
 const path=Array.from({length:88},(_,i)=>{
  const h=Math.max(2,Math.min(78,Number(values[Math.floor(i*values.length/88)])||0));
  return 'M'+(26+i*4)+' '+(112-h)+'v'+(h*2);
 }).join('');
 return `<svg class="audioCover" viewBox="0 0 400 225"><path stroke="currentColor" stroke-width="2.6" d="${path}"/></svg>`;
}
export function recentCards({$,esc,icon,open,visible,available}){
 let serial=0;
 async function preview(row,el,version){
  let src,ref;
  try{
   const data=await host.recentShot(row.file);
   ref=data?.visual;
   if(version!==serial||!visible())return;
   if(!data){el.querySelector('em').textContent='空工程';return}
   if(data.count)el.querySelector('em').textContent=data.count+' 幕　'+short(data.duration);
   if(data.image){
    el.querySelector('.coverPhoto').innerHTML='<img alt="" src="'+esc(data.image)+'">';return;
   }
   if(!ref){
    if(data.audio&&data.wave?.length)el.querySelector('.coverPhoto').innerHTML=bars(data.wave);
    return;
   }
   let image=available(row.file);
   if(!image){
    src=await source(ref,null,{mute:true});
    image=await thumbnail(src,data.at,448);
   }
   if(version!==serial||!visible())return;
   el.querySelector('.coverPhoto').innerHTML='<img alt="" src="'+esc(image)+'">';
   await host.cacheShot(row.file,data.stamp,image);
  }catch{if(version===serial)el.querySelector('em').textContent='预览不可用'}
  finally{src?.dispose();if(ref)await host.release(ref.key)}
 }
 return function rows(recent){
  const version=++serial;
  $('projectCount').textContent=recent.length?recent.length+' 个工程':'';
  $('recentList').innerHTML=recent.length?recent.map((p,i)=>{
   const date=new Date(p.at);
   return `<article class="projectTile">
   <button data-recent="${i}" title="${esc(p.file)}"><div class="poster"><div class="coverPhoto">${icon('tracks')}</div><em>工程</em></div>
    <strong>${esc(p.name)}</strong><time>${date.getFullYear()}/${fmt(date.getMonth()+1)}/${fmt(date.getDate())}　${fmt(date.getHours())}:${fmt(date.getMinutes())}</time>
   </button><button class="forget" data-forget="${i}" title="仅从最近列表移除" aria-label="从最近列表移除 ${esc(p.name)}">${icon('close')}</button>
   </article>`;
  }).join(''):'<div class="recentEmpty">'+icon('clock')+'<span>还没有最近工程。打开或保存工程后，将在这里显示封面。</span></div>';
  const tiles=[...$('recentList').children];
  document.querySelectorAll('[data-recent]').forEach(b=>b.onclick=()=>open(recent[+b.dataset.recent].file));
  document.querySelectorAll('[data-forget]').forEach(b=>b.onclick=async()=>rows(await host.forget(recent[+b.dataset.forget].file)));
  (async()=>{
    for(const [i,row] of recent.entries()){
     if(serial!==version||!visible())return;
     await preview(row,tiles[i],version);
    }
  })();
 };
}
