import {copyMix,newTrack,numberOf,addClips,end,baseClip,toFreeTrack,mutedAt,silence,audibleTrack} from './mix.mjs';
import {extract} from './extract.mjs';
import {source,thumbnail,detailEnvelope} from './media.mjs';
import {tc,seconds} from './model.mjs';

const clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
const matches=(f,t)=>t.kind==='audio'?f.kind==='audio':f.kind!=='audio';
export function createTracks({$,esc,icon,modal,closeDialog,tip,fail,get,bin,save,guard,apply,lock,seek,editMaster}){
 const heads=$('trackHeads'),panel=$('clipMenu'),lane=$('lane'),view=$('scroll'),more=$('extraRows');
 const number=i=>numberOf(get().src.mix,i);
 const copy=()=>copyMix(get().src.mix);
 const snap=(x,ignore=null)=>{
   const {src,cues,t}=get();
   const raw=(x-lane.getBoundingClientRect().left)*src.duration/lane.clientWidth;
   const limit=8*src.duration/lane.clientWidth;
   let distance=limit,at=Math.round(raw*src.fps)/src.fps;
   function test(v){if(Math.abs(v-raw)<distance){at=v;distance=Math.abs(v-raw)}}
   test(t);for(const c of cues){test(c.a);test(c.b)}
   for(const tr of src.mix.tracks)for(const c of tr.clips)if(c!==ignore){test(c.a);test(end(c))}
   return clamp(at,0,src.duration);
 };
 const target=e=>{
   const row=e.target.closest('.layerRow');if(!get().edit||!row)return null;
   return {i:+row.dataset.layer,at:snap(e.clientX)};
 };
 const close=()=>{panel.hidden=true;panel.innerHTML='';panel.onclick=null};
 document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target))close()},true);
 window.addEventListener('blur',close);window.addEventListener('resize',close);
 function menu(e,title,items,button=false){
   e.preventDefault();e.stopPropagation();
   const rect=e.target.closest('button')?.getBoundingClientRect(),x=button?rect.left:e.clientX,y=button?rect.bottom+4:e.clientY;
   panel.innerHTML='<h4>'+esc(title)+'</h4>'+items.map(([id,ico,label],i)=>`<button data-action="${id}" data-item="${i}">${icon(ico)}${esc(label)}</button>`).join('');
   panel.hidden=false;panel.style.left=clamp(x,5,innerWidth-panel.offsetWidth-5)+'px';panel.style.top=clamp(y,5,innerHeight-panel.offsetHeight-5)+'px';
   panel.onclick=async ev=>{
     const btn=ev.target.closest('button');if(!btn)return;
     const item=items[+btn.dataset.item];close();
     try{await item[3]()}catch(err){tip(err.message||String(err),4500)}
   };
 }
 function reveal(i){
   const el=more.querySelector('[data-layer="'+i+'"]');
   if(!el)return;
   const y=el.offsetTop,h=$('ruler').offsetHeight;
   if(y<view.scrollTop+h)view.scrollTop=y-h;
   else if(y+el.offsetHeight>view.scrollTop+view.clientHeight)view.scrollTop=y+el.offsetHeight-view.clientHeight;
   sync();
 }
 function create(kind){
   if(!guard())return;
   const m=copy();newTrack(m,kind);
   if(apply(m)){reveal(m.tracks.length-1);tip('已添加 '+number(m.tracks.length-1)+'。拖入素材，或点轨道头的 ＋。')}
 }
 async function place(files,point){
   if(!guard())return;
   const {src}=get(),{i,at}=point,prior=src.mix,tr=prior.tracks[i];
   if(!tr)return;
   try{
     const rows=files.filter(f=>matches(f,tr));
     if(!rows.length)return tip(tr.kind==='audio'?'请拖入音频文件。视频可先右键分离音频。':'请拖入视频或图片。');
     for(const f of rows)await bin().describe(f);
     if(get().src!==src||src.mix!==prior||!guard())return;
     const m=copy(),cs=addClips(m,i,rows,at,src.duration);
     if(apply(m,'structure',at)){
       reveal(i);
       tip('已添加到 '+number(i)+(cs.some(c=>c.file.kind!=='image'&&c.duration<c.file.duration-.001)?'，末端已适配可用长度。':'。'));
     }
   }catch(e){tip(e.message,4500)}
 }
 const pick=(i,at=get().t)=>bin().collect(()=>host.collect(get().src.mix.tracks[i].kind==='audio'?'audioTrack':'visualTrack'),'track',{i,at});
 function editClip(i,j){
   if(!guard())return;
   const src=get().src,m=copy(),c=m.tracks[i].clips[j];
   modal('片段位置与裁剪',`<p>${number(i)}　${esc(c.file.name)}</p><div class="clipSettings">
    <label>时间线起点（秒）<input id="clipAt" value="${+c.a.toFixed(6)}"></label>
    <label>源文件起点（秒）<input id="clipOffset" value="${+c.offset.toFixed(6)}" ${c.file.kind==='image'?'disabled':''}></label>
    <label>播放时长（秒）<input id="clipDuration" value="${+c.duration.toFixed(6)}"></label></div><p>可输入秒数或时码。拖动片段可移动位置，靠近指针和场次边界时会吸附。</p>`,()=>{
     const val=(id,v)=>$(id).value===String(+v.toFixed(6))?v:seconds($(id).value,src.fps);
     const a=val('clipAt',c.a),duration=val('clipDuration',c.duration),offset=val('clipOffset',c.offset);
     if(c.file.kind!=='image'&&duration+offset>c.file.duration+.0001){tip('超出源文件长度。');return false}
     const next=copy();Object.assign(next.tracks[i].clips[j],{a,duration,offset});
     try{if(!apply(next,'structure',a))return false}
     catch(err){tip(err.message);return false}
   },'应用');
 }
 async function separate(c,i,j,onlyBin=false){
   if(!guard())return;
   const {src}=get(),before=src.mix;
   if(!get().project&&!await save())return;
   if(src!==get().src||before!==src.mix||!guard())return;
   const abort=new AbortController();lock(true);
   modal('分离音频',`<p>${esc(c.file.name)}　·　24 位 WAV</p><p>保留原片，音频保存到原始素材目录并复制到工程。</p><progress id="extractProgress" max="100" value="0"></progress>`,null,'取消',()=>abort.abort());
   try{
     const {info,fallback}=await extract(c.file,c.offset,c.duration,get().project.token,abort.signal,p=>{
       if($('extractProgress'))$('extractProgress').value=p;
     });
     const [file]=bin().add([info]);
     lock(false);
     let msg='已加入素材箱';
     if(!onlyBin){
       const m=copy();
       const mute=i<0?mutedAt(m,c.a+.000001):m.tracks[i].clips[j].mute;
       if(i<0)silence(m,c.a,end(c),true);else m.tracks[i].clips[j].mute=true;
       const row=toFreeTrack(m,{a:c.a,duration:Math.min(c.duration,file.duration),file,offset:0,mute});
       if(apply(m,'structure',c.a)){reveal(row);msg+='并对齐到 '+number(row)+'，原片段已静音'}
     }else{bin().updated();bin().refresh()}
     tip(msg+'。'+(fallback?'原位置不可写、已离线或为示例，WAV 已保存在工程 Media 内。':'原始素材旁已保存 '+file.name),6500);
   }catch(err){if(!abort.signal.aborted)tip(err.message,6000)}
   finally{lock(false);if($('extractProgress'))closeDialog()}
 }
 function binMenu(e,f){
   const remove=['deleteBin','trash','删除素材',()=>bin().remove(f)];
   if(!get().edit)return menu(e,f.name,[remove]);
   const items=[];
   if(f.kind==='video')items.push(['separate','sound','分离音频到素材箱',()=>separate({file:f,offset:0},-1,-1,true)]);
   const {src}=get(),spans=src.parts||[{a:0,b:src.duration,visual:src.video,audio:src.audio}];
   const same=x=>x?.identity===f.identity;
   const base=spans.filter(p=>same(p.audio||p.visual)),extra=src.mix.tracks.flatMap(t=>t.clips).filter(c=>same(c.file));
   if(f.kind!=='image'&&(base.length||extra.length)){
     const on=base.some(p=>!mutedAt(src.mix,p.a+.000001))||extra.some(c=>!c.mute);
     items.push(['mute',on?'mute':'volume',on?'静音此素材的时间线片段':'恢复此素材的时间线原声',()=>{
       if(!guard())return;
       const m=copy();
       for(const p of base)silence(m,p.a,p.b,on);
       for(const t of m.tracks)for(const c of t.clips)if(same(c.file))c.mute=on;
       apply(m);
     }]);
   }
   for(const [i,tr] of src.mix.tracks.entries())if(matches(f,tr))items.push(['place','add','在指针处添加到 '+number(i),()=>place([f],{i,at:get().t})]);
   items.push(['toNew','tracks','添加到新'+(f.kind==='audio'?'音频':'视频')+'轨',async()=>{
     if(!guard())return;
     const state=get();await bin().describe(f);
     if(get().src!==state.src||!guard())return;
     const m=copy();newTrack(m,f.kind==='audio'?'audio':'video');
     const i=m.tracks.length-1,at=get().t>=state.src.duration?0:get().t;
     addClips(m,i,[f],at,state.src.duration);
     if(apply(m,'structure',at))reveal(i);
   }]);
   items.push(remove);
   menu(e,f.name,items);
 }
 lane.addEventListener('contextmenu',e=>{
   if(!get().edit||get().busy)return;
   const {src,cues}=get(),row=e.target.closest('.layerRow'),clip=e.target.closest('.layerClip'),base=e.target.closest('.clip');
   if(!row&&!base)return;
   const i=row?+row.dataset.layer:-1,j=clip?+clip.dataset.item:-1;
   if(row&&!clip)return trackMenu(e,i,false);
   const cue=base?cues[+base.dataset.index]:null;
   const at=base?clamp((e.clientX-lane.getBoundingClientRect().left)*src.duration/lane.clientWidth,cue.a,cue.b-.000001):0;
   const c=base?baseClip(src,cue,at):src.mix.tracks[i].clips[j];
   if(!c)return;
   const muted=base?mutedAt(src.mix,at):c.mute;
   const items=[];
   if(c.file&&c.file.kind!=='image'){
     if(c.file.kind==='video'||(base&&c.visual))items.push(['separate','sound','分离音频',()=>separate(c,i,j)]);
     items.push(['mute',muted?'volume':'mute',muted?'取消片段静音':'静音片段',()=>{
       if(!guard())return;
       const m=copy();if(base)silence(m,c.a,end(c),!muted);else m.tracks[i].clips[j].mute=!muted;
       apply(m);
     }]);
   }
   if(clip)items.push(['trim','edit','位置与裁剪',()=>editClip(i,j)],['remove','close','移除片段',()=>{
     if(!guard())return;
     const m=copy();m.tracks[i].clips.splice(j,1);apply(m);
   }]);
   if(base)items.push(['trimMaster','edit','裁剪本幕',()=>editMaster(+base.dataset.index)],['cutMaster','close','剪掉整幕并合拢',()=>editMaster(+base.dataset.index,true)],['bin','pad','打开素材箱',()=>bin().toggle(true)]);
   menu(e,(c.file||c.visual).name+' · '+tc(c.a,src.fps),items);
 });
 function trackMenu(e,i,button){
   const items=[['pick','add','在指针处添加文件',()=>pick(i)],['removeTrack','close','移除轨道',()=>{
     if(!guard())return;
     const remove=()=>{const m=copy();m.tracks.splice(i,1);apply(m)};
     if(!get().src.mix.tracks[i].clips.length)return remove();
     modal('移除 '+number(i),'<p>该轨道的片段会从时间线移除，文件仍保留在素材箱。</p>',remove,'移除轨道');
   }]];
   menu(e,number(i)+' · 轨道设置',items,button);
 }
 heads.onclick=e=>{
   const b=e.target.closest('button');if(!b||get().busy)return;
   if(b.id==='addTrack')return menu(e,'添加轨道',[
     ['addVideo','video','添加视频轨道',()=>create('video')],
     ['addAudio','sound','添加音频轨道',()=>create('audio')]
   ],true);
   const i=+b.closest('[data-head]').dataset.head,op=b.dataset.op;
   if(op==='add')return pick(i);
   if(op==='options')return trackMenu(e,i,true);
   const m=copy(),track=i<0?m:m.tracks[i];
   track[op]=!track[op];
   apply(m,op);
 };
 heads.oncontextmenu=e=>{
   const row=e.target.closest('[data-head]');
   if(get().edit&&row&&+row.dataset.head>=0)trackMenu(e,+row.dataset.head,false);
 };
 more.onpointerdown=e=>{
   const el=e.target.closest('.layerClip');if(!el||!get().edit||e.button||get().busy)return;
   const {src}=get(),m=src.mix,i=+el.parentNode.dataset.layer,j=+el.dataset.item,c=m.tracks[i].clips[j];
   const dx=e.clientX-el.getBoundingClientRect().left;
   e.preventDefault();e.stopPropagation();el.setPointerCapture(e.pointerId);
   const at=x=>clamp(snap(x-dx,c),0,src.duration-c.duration);
   el.onpointermove=ev=>{
     el.classList.add('moving');el.style.left=(at(ev.clientX)/src.duration*100)+'%';
   };
   el.onlostpointercapture=el.onpointercancel=()=>{el.onpointermove=el.onpointerup=null;el.style.left=c.a/src.duration*100+'%';el.classList.remove('moving')};
   el.onpointerup=ev=>{
     if(src!==get().src||m!==src.mix)return;
     const row=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.layerRow');
     const k=row?+row.dataset.layer:i;
     if(k===i&&Math.abs(ev.clientX-e.clientX)<3){seek(ev.clientX);return}
     if(!guard())return;
     const n=copy(),[moved]=n.tracks[i].clips.splice(j,1);
     moved.a=at(ev.clientX);n.tracks[k].clips.push(moved);
     try{apply(n,'structure',moved.a)}catch(err){tip(err.message)}
   };
 };
 more.ondblclick=e=>{
   const el=e.target.closest('.layerClip');if(el&&get().edit)editClip(+el.parentNode.dataset.layer,+el.dataset.item);
 };

 let rows=[],top=0,both=0,line=0,timer,renderId=0;
 function sync(){heads.scrollTop=view.scrollTop}
 heads.onwheel=e=>{if(view.scrollHeight>view.clientHeight){e.preventDefault();view.scrollTop+=e.deltaY*(e.deltaMode===1?30:1)}};
 function layout(src,edit){
   const m=src.mix,all=m.tracks.map((t,i)=>({i,t}));
   const v=all.filter(r=>r.t.kind==='video').reverse(),a=all.filter(r=>r.t.kind==='audio');
   const h=edit?34:32,avail=Math.max(30,view.clientHeight-h);
   $('tlbody').classList.toggle('tight',!edit&&(avail<60||all.length&&avail/(all.length+2)<38));
   line=clamp(Math.floor(avail/(all.length+2)),edit?42:23,edit?73:62);
   both=all.length?Math.max(edit?96:52,avail-line*all.length):avail;
   const vh=Math.round(both*(edit?.55:.5)),ah=both-vh;
   top=h+line*v.length;
   const height=top+both+line*a.length;
   lane.style.height=height+'px';
   $('parts').style.top=top+'px';$('parts').style.height=both+'px';
   rows=[...v.map((r,j)=>({...r,y:h+line*j})),...a.map((r,j)=>({...r,y:top+both+line*j}))];
   let html=`<div id="unit" style="height:${h}px">${edit?'<button id="addTrack">'+icon('add')+'添加轨道</button>':'<span>轨道</span>'}</div>`;
   function head(i,t,kind,px){
     const label=i<0?kind==='video'?'V1':'A1':numberOf(m,i);
     const visual=kind==='video',sound=!visual||i>=0;
     const button=(op,name,body,on=false)=>`<button data-op="${op}" title="${name}" aria-label="${label} ${name}" aria-pressed="${on}">${body}</button>`;
     const opts=edit&&i>=0;
     html+=`<div data-head="${i}" data-type="${kind}" class="trkHead ${!audibleTrack(m,t)&&sound?'quiet':''}" style="height:${px}px">
       ${opts?button('options','轨道菜单',label):'<b>'+label+'</b>'}
       ${visual?button('hidden',t.hidden?'显示画面':'隐藏画面',icon(t.hidden?'eyeOff':'eye'),!!t.hidden):''}
       ${sound?button('mute',t.mute?'解除静音':'轨道静音','M',!!t.mute)+button('solo',t.solo?'取消独奏':'独奏','S',!!t.solo):''}
       ${opts?button('add','在时间线指针处添加素材',icon('add')):i<0&&visual?'<span class="mainLabel">主画面</span>':''}
     </div>`;
   }
   for(const r of v)head(r.i,r.t,'video',line);
   head(-1,m,'video',vh);head(-1,m,'audio',ah);
   for(const r of a)head(r.i,r.t,'audio',line);
   html+='<div class="scrollPad" style="height:'+Math.max(0,heads.clientHeight-view.clientHeight)+'px"></div>';
   if(heads.dataset.layout!==html){heads.dataset.layout=html;heads.innerHTML=html}
   $('parts').classList.toggle('vHidden',m.hidden);$('parts').classList.toggle('aMuted',!audibleTrack(m));
   sync();
 }
 const cache=new Map();
 async function decorate(node,c,a,b,stamp){
   if(!node?.isConnected||renderId!==stamp)return;
   const audio=c.file.kind==='audio',key=c.file.key+'-'+a+'-'+b+'-'+node.width;
   let result=cache.get(key);
   if(!result){
     const temp=await source(audio?null:c.file,audio?c.file:null,{mute:!audio});
     try{
       if(audio){
         if(b-a>600){node.title='请放大时间线以查看波形';return}
         result=await detailEnvelope(temp,a,b,node.width,{get aborted(){return stamp!==renderId}});
       }else result=await thumbnail(temp,a,128);
       if(cache.size>=128)cache.delete(cache.keys().next().value);
       cache.set(key,result);
     }finally{temp.dispose()}
   }
   if(!node.isConnected||renderId!==stamp)return;
   if(!audio){node.style.backgroundImage='url('+result+')';return}
   const g=node.getContext('2d'),h=node.height/2;
   g.fillStyle='#93e4d4';
   for(let x=0;x<node.width;x++){
     const y=Math.sqrt(Math.max(0,result.hi[x]))*h,bottom=Math.sqrt(Math.max(0,-result.lo[x]))*h;
     g.fillRect(x,h-y,1,Math.max(1,bottom+y));
   }
 }
 function render(src,edit,pp,L,R){
   const m=src.mix,decorations=[];
   const stamp=++renderId;clearTimeout(timer);
   for(const el of $('parts').querySelectorAll('.clip')){
     const cue=get().cues[+el.dataset.index];
     const bar=el.querySelector('.wav');
     for(const s of m.silent){
       if(s.b<=cue.a||s.a>=cue.b)continue;
       const a=Math.max(s.a,cue.a),b=Math.min(s.b,cue.b);
       bar.insertAdjacentHTML('beforeend',`<span class="muteSlice" style="left:${(a-cue.a)*pp}px;width:${(b-a)*pp}px" title="片段已静音">${icon('mute')}</span>`);
     }
   }
   more.innerHTML=rows.map(({i,t,y})=>{
     let clips='';
     for(const [j,c] of t.clips.entries()){
       const x=c.a*pp,z=end(c)*pp,left=Math.max(L,x),right=Math.min(R,z);
       if(right<=left)continue;
       const audio=c.file.kind==='audio',width=Math.max(1,right-left);
       const k=decorations.push([c,c.offset+(left-x)/pp,c.offset+(right-x)/pp])-1;
       clips+=`<div class="layerClip ${audio?'audio':'video'} ${c.mute||!audibleTrack(m,t)?'muted':''} ${t.hidden?'off':''}" data-item="${j}" title="${esc(c.file.name)} · ${tc(c.a,src.fps)} — ${tc(end(c),src.fps)}" style="left:${x}px;width:${z-x}px">
          <div style="margin-left:${left-x}px;width:${width}px">
          ${audio?'<canvas data-visual="'+k+'" width="'+Math.ceil(width*1.5)+'" height="60"></canvas>':'<div data-visual="'+k+'" class="extraFilm"></div>'}
          <span>${c.mute?icon('mute'):''}${esc(c.file.name)}</span></div></div>`;
     }
     return `<div class="layerRow" data-layer="${i}" style="top:${y}px;height:${line}px">${clips||(!t.clips.length&&edit?'<small style="margin-left:'+(L+12)+'px">拖入'+(t.kind==='video'?'视频或图片':'音频')+'　·　'+numberOf(m,i)+'</small>':'')}</div>`;
   }).join('');
   timer=setTimeout(async()=>{
     for(const n of more.querySelectorAll('[data-visual]')){
       if(stamp!==renderId)break;
       try{await decorate(n,...decorations[+n.dataset.visual],stamp)}catch{}
     }
   },105);
   sync();
 }
 return {number,target,place,binMenu,close,layout,render,sync};
}

