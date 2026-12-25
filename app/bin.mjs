import {source,thumbnail} from './media.mjs';
import {fmt,short} from './model.mjs';
import {pair,fromBank,insertParts} from './assembly.mjs';
const key=f=>f?.identity||f?.key;
const label={video:'视频',image:'图片',audio:'音频'};
export function makeBin({$,modal,esc,icon,tip,fail,get,dirty,select,install,assign,addMusic,adopt,layers,protect}){
 let files=[],picked=null,open=false,working=false,readVersion=0;
 const cover=new Map(),pane=$('mediaBin');
 function add(list){
   const known=new Map(files.map(f=>[key(f),f]));
   return [...new Set(list.filter(Boolean).map(f=>{
    if(!known.has(key(f))){known.set(key(f),f);files.push(f)}
    const stored=known.get(key(f));
    if(!stored.duration&&Number.isFinite(f.duration))stored.duration=f.duration;
    return stored;
   }))];
 }
 function used(){
  const {src,cues,effects,music}=get(),map=new Map();
  if(!src)return map;
  const spans=src.parts||[{a:0,b:src.duration,visual:src.video,audio:src.audio}];
  const ensure=f=>{if(!map.has(key(f)))map.set(key(f),{cue:new Set(),fx:[],music:[]});return map.get(key(f))};
  const byTime=cues.map((c,i)=>({...c,i})).sort((a,b)=>a.a-b.a);
  let first=0;
  for(const s of spans){
    for(const f of [s.visual,s.audio])if(f)ensure(f).master=true;
    while(first<byTime.length&&byTime[first].b<=s.a+1e-7)first++;
    for(let i=first;i<byTime.length&&byTime[i].a<s.b-1e-7;i++){
      for(const f of [s.visual,s.audio])if(f)ensure(f).cue.add(byTime[i].i);
    }
  }
  for(const [i,track] of (src.mix?.tracks||[]).entries())for(const clip of track.clips){
    const row=ensure(clip.file);(row.layers??=new Set()).add(layers.number(i));
    cues.forEach((c,j)=>{if(clip.a<c.b&&clip.a+clip.duration>c.a)row.cue.add(j)});
  }
  effects.forEach((f,i)=>{if(f)ensure(f).fx.push(i)});
  music.forEach((f,i)=>ensure(f).music.push(i));
  return map;
 }
 async function describe(f){
  if(f.duration&&(f.kind==='audio'||cover.has(key(f))))return;
  const src=await source(f.kind==='audio'?null:f,f.kind==='audio'?f:null);
  try{f.duration=src.duration;f.embedded=!!src.at;if(f.kind!=='audio')cover.set(key(f),await thumbnail(src,0,144))}
  finally{src.dispose()}
 }
 async function toMusic(f){
   const src=get().src;
   try{
     await describe(f);
     if(get().src===src&&files.includes(f))addMusic([f]);
   }catch(e){if(get().src===src)fail(e)}
 }
 function refresh(){
   if(!open||!get().src)return;
   const serial=++readVersion,us=used(),search=$('binSearch').value.trim().toLowerCase(),filter=$('binFilter').value;
   const rows=files.filter(f=>(!search||f.name.toLowerCase().includes(search))&&(filter==='all'||(filter==='used'?us.has(key(f)):!us.has(key(f)))));
   $('binClean').disabled=!files.some(f=>!us.has(key(f)));
   const old=$('mediaRows').scrollTop;
   $('binCount').textContent=files.length+' 项 · '+files.filter(f=>!us.has(key(f))).length+' 未添加';
   $('mediaRows').innerHTML=rows.map(f=>{
     const row=us.get(key(f)),ids=[...row?.cue||[]].sort((a,b)=>a-b),fx=row?.fx||[],songs=row?.music||[];
     const tag=ids.length?'时间线 '+ids.length+' 处':fx.length?'音效 '+fx.map(x=>x+1).join(' / '):songs.length?'伴奏 '+fmt(songs[0]+1):row?.layers?[...row.layers].join(' / '):row?.master?'主轨素材':'未添加';
     return `<div class="binCard" draggable="true" data-key="${f.key}" title="${esc(f.name)}">
      <div class="binPic">${icon(f.kind==='audio'?'sound':f.kind==='image'?'monitor':'video')}</div>
      <div class="binMeta"><b>${esc(f.name)}</b><small>${label[f.kind]} <span class="binLen"></span></small></div>
      <div class="binOps"><button data-find class="${row?'usedTag':'unusedTag'}" ${row?'':'disabled'}>${tag}</button><button data-use title="加入时间线">${icon('add')}</button>${f.kind==='audio'?'<button data-music title="添加到伴奏列表">'+icon('music')+'</button><button data-fxset title="设为临时音效">'+icon('pad')+'</button>':''}${!row?'<button data-delete title="删除素材，保留磁盘文件">'+icon('close')+'</button>':''}</div>
      <div class="binLoc" hidden>${songs.length?'<span>伴奏 '+songs.map(i=>fmt(i+1)).join('、')+'</span>':''}${ids.map(i=>'<button data-where="'+i+'" title="'+esc(get().cues[i].name)+'">第 '+fmt(i+1)+' 幕</button>').join('')}${fx.length?'<span>临时音效 '+fx.map(i=>i+1).join('、')+'</span>':''}</div>
      <div class="binFx" hidden>${[0,1,2,3].map(i=>'<button data-place="'+i+'" title="替换音效 '+(i+1)+'">音效 '+(i+1)+'</button>').join('')}</div>
     </div>`;
   }).join('')||'<div class="binBlank">没有匹配素材<br>拖入文件或文件夹</div>';
   $('mediaRows').scrollTop=old;
   const cards=[...$('mediaRows').children];
   const fill=async()=>{
    for(const [i,f] of rows.entries()){
     if(serial!==readVersion||!open)return;
     const el=cards[i];
     try{
      await describe(f);if(serial!==readVersion||!el.isConnected)return;
      el.querySelector('.binLen').textContent=f.kind==='image'?'':short(f.duration);
      if(cover.has(key(f)))el.querySelector('.binPic').innerHTML='<img src="'+cover.get(key(f))+'">';
     }catch{el.querySelector('.binLen').textContent='读取失败'}
    }
   };fill();
 }
 function toggle(v=!open){
   open=!!v;pane.hidden=!open;$('binToggle').classList.toggle('chosen',open);
   $('cues').classList.toggle('browsing',open);refresh();
 }
 function locate(i){toggle(false);select(i)}
 $('binToggle').onclick=()=>toggle();$('binClose').onclick=()=>toggle(false);
 $('binSearch').oninput=refresh;$('binFilter').onchange=refresh;
 function showUsage(file,row){
   const locations=[];
   if(row.master)locations.push('主轨');
   if(row.layers?.size)locations.push('附加轨道 '+[...row.layers].join('、'));
   if(row.cue.size)locations.push('第 '+[...row.cue].sort((a,b)=>a-b).map(i=>fmt(i+1)).join('、')+' 幕');
   if(row.music.length)locations.push('伴奏列表第 '+row.music.map(i=>fmt(i+1)).join('、')+' 首');
   if(row.fx.length)locations.push('临时音效 '+row.fx.map(i=>i+1).join('、'));
   modal('素材正在使用',`<p class="binFilename"><strong>${esc(file.name)}</strong></p>
     <p>请先解除以下位置的引用，再从素材箱删除。</p>
     <ul class="cleanupList binUsage">${locations.map(v=>'<li>'+esc(v)+'</li>').join('')}</ul>`);
 }
 function remove(file=null){
   if(working)return tip('正在读取素材，请稍候。');
   const original=get().src;
   if(!original||!open||!$('veil').hidden||!protect())return;
   if(file&&!files.includes(file))return tip('素材已变更，请重新选择。');
   const refs=used();
   if(file&&refs.has(key(file)))return showUsage(file,refs.get(key(file)));
   const pending=file?[file]:files.filter(f=>!refs.has(key(f)));
   if(!pending.length)return tip('没有未使用的素材。');
   const intro=file?'确定从当前工程的素材箱删除这项素材吗？':
     '将从整个素材箱移除以下 '+pending.length+' 项。时间线、附加轨道、临时音效和伴奏引用的文件都会保留。';
   modal(file?'删除素材':'清理未使用素材',`<p>${intro}</p>
   <ul class="cleanupList${file?' binSingleDelete':''}">${pending.map(f=>'<li>'+esc(f.name)+'</li>').join('')}</ul>
   <p>只移除素材箱中的记录，原文件和工程 Media 目录中的副本都会保留。</p>`,()=>{
     if(original!==get().src||!open)return;
     if(working||!protect())return false;
     // Recheck live references after confirmation, even when a search filter hides other entries.
     const live=used(),drop=new Set(pending.filter(f=>files.includes(f)&&!live.has(key(f))));
     if(!drop.size){tip('素材已变更或正在使用，未删除。');refresh();return}
     files=files.filter(f=>!drop.has(f));
     if(drop.has(picked))picked=null;
     for(const item of drop)cover.delete(key(item));
     dirty();refresh();
     tip(file?'已从素材箱删除“'+file.name+'”。':'已从素材箱移除 '+drop.size+' 项，磁盘文件已保留。');
   },file?'删除素材':'移除 '+pending.length+' 项');
 }
 $('binClean').onclick=()=>remove();
 $('binFiles').onclick=()=>collect(()=>host.collect('files'),'bin');
 $('binFolder').onclick=()=>collect(()=>host.collect('directory'),'bin');
 $('mediaRows').onclick=e=>{
   const card=e.target.closest('.binCard');if(!card)return;
   const f=files.find(x=>x.key===card.dataset.key),b=e.target.closest('button');if(!b||!f)return;
   const loc=card.querySelector('.binLoc'),fx=card.querySelector('.binFx');
   if(b.hasAttribute('data-find')){
     if(loc.querySelectorAll('button').length===1)locate(+loc.querySelector('button').dataset.where);
     else loc.hidden=!loc.hidden;
   }else if(b.hasAttribute('data-where'))locate(+b.dataset.where);
   else if(b.hasAttribute('data-fxset'))fx.hidden=!fx.hidden;
   else if(b.hasAttribute('data-place'))assign(+b.dataset.place,[f]);
   else if(b.hasAttribute('data-music'))toMusic(f);
   else if(b.hasAttribute('data-delete'))remove(f);
   else if(b.hasAttribute('data-use'))place([f]);
 };
 $('mediaRows').oncontextmenu=e=>{
   const card=e.target.closest('.binCard'),f=files.find(x=>x.key===card?.dataset.key);
   if(f)layers.binMenu(e,f);
 };
 $('mediaRows').ondragstart=e=>{
   const id=e.target.closest('.binCard')?.dataset.key;picked=files.find(f=>f.key===id);
   if(!picked){e.preventDefault();return}
   e.dataTransfer.setData('application/x-stagecue',id);e.dataTransfer.effectAllowed='copy';
 };
 function dropAt(x){
   const {src,cues}=get();
   if(x==null)return {at:src.duration,slot:cues.length};
   const pos=(x-$('lane').getBoundingClientRect().left)/$('lane').clientWidth*src.duration;
   let best={dist:Infinity};
   cues.forEach((c,i)=>{
    for(const [at,slot] of [[c.a,i],[c.b,i+1]])if(Math.abs(pos-at)<best.dist)best={at,slot,dist:Math.abs(pos-at)};
   });
   return best;
 }
 async function place(items,point){
   if(!protect()||!items.length)return;
   const {src,cues}=get();
   try{
    const list=items.map(f=>({...f,track:null,unpaired:false,mute:false}));
    for(const f of list)await describe(f);
    if(src!==get().src||!protect())return;
    pair(list,'auto');
    const out=insertParts(src,cues,fromBank(list,5),point?.at,point?.slot);
    await install(out);
   }catch(e){fail(e)}
 }
 async function collect(task,target,point){
   const original=get().src;
   if(working){tip('正在读取素材，请稍候。');return}
   working=true;
   try{
    const result=await task();
    if(!result)return;
    const ok=[],faults=[...(result.faults||[])];
    for(const f of result.picked){
     if(original!==get().src)break;
     try{await describe(f);ok.push(f)}catch{faults.push(f.name)}
    }
    if(original!==get().src){result.picked.forEach(f=>host.release(f.key));return}
    try{await adopt(ok)}catch(e){result.picked.forEach(f=>host.release(f.key));throw e}
    if(original!==get().src){result.picked.forEach(f=>host.release(f.key));return}
    const before=files.length,rows=add(ok),added=files.length-before;
    let resultRows;
    for(const f of result.picked)if(!files.some(x=>x.key===f.key))host.release(f.key);
    if(!rows.length)return tip('没有可用的图片、视频或音频。'+(faults[0]||''));
    if(added)dirty();refresh();
    if(target==='lane')await place(rows,point);
    else if(target==='fx')assign(point,rows);
    else if(target==='music')resultRows=addMusic(rows);
    else if(target==='track')await layers.place(rows,point);
    else tip('素材箱新增 '+added+' 项。可拖入时间线、伴奏列表或临时音效。');
    if(faults.length||result.skipped)tip('跳过 '+(faults.length+(result.skipped||0))+' 项。'+(faults[0]||''));
    return resultRows;
   }catch(e){fail(e)}finally{working=false}
 }
 function clear(){
   document.querySelectorAll('.fileOver').forEach(x=>x.classList.remove('fileOver'));$('placeLine').hidden=true;
 }
 function accept(e){
  const target=e.target.closest('[data-fx-slot], #timeline, #mediaBin, #fx, #music');
  if(!target||!get().src||!$('veil').hidden&&!target.closest('#fxfiles'))return null;
  if(!picked&&!Array.from(e.dataTransfer?.types||[]).includes('Files'))return null;
  return target;
 }
 window.addEventListener('dragover',e=>{
   const el=accept(e);if(!el)return;
   e.preventDefault();clear();el.classList.add('fileOver');e.dataTransfer.dropEffect='copy';
   if(el.id==='timeline'){
     const pt=layers.target(e);
     if(pt){$('placeLine').hidden=false;$('placeLine').style.left=100*pt.at/get().src.duration+'%';$('placeLine').dataset.tip='添加到 '+layers.number(pt.i);return}
     const where=dropAt(e.clientX);$('placeLine').hidden=false;$('placeLine').style.left=100*where.at/get().src.duration+'%';
     $('placeLine').dataset.tip='插入第 '+(where.slot+1)+' 幕';
   }
 });
 window.addEventListener('dragleave',e=>{if(!e.relatedTarget||!e.target.contains(e.relatedTarget))clear()});
 window.addEventListener('dragend',()=>{picked=null;clear()});
 window.addEventListener('drop',e=>{
  const el=accept(e);clear();if(!el)return;
  e.preventDefault();
  const pt=el.id==='timeline'?layers.target(e):null;
  const target=pt?'track':el.id==='timeline'?'lane':el.id==='mediaBin'?'bin':el.id==='music'?'music':'fx';
  const point=pt|| (target==='lane'?dropAt(e.clientX):Math.max(0,+(el.dataset.fxSlot||0)));
  if(picked){
   const f=picked;picked=null;
   if(target==='track')layers.place([f],point);else if(target==='fx')assign(point,[f]);else if(target==='music')toMusic(f);else if(target==='lane')place([f],point);
  }else {
   const dropped=Array.from(e.dataTransfer.files);
   collect(()=>host.dropped(dropped),target,point);
  }
 });
 return {toggle,refresh,add,collect,describe,remove,updated:dirty,items:()=>files,used,opened:()=>open,init(list){cover.clear();files=[];add(list);$('binSearch').value='';$('binFilter').value='all';toggle(false)}};
}
