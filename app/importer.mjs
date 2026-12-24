import {source,sequence,thumbnail,measureAudio,measureVideo} from './media.mjs';
import {fmt,short,peaks,groupAudio,bind,cutList,markers,validate} from './model.mjs';
import {pair,unbound,stem,lengthOf,fromBank,combine} from './assembly.mjs';
import {reviewHTML,createReview} from './review.mjs';
const labels={image:'图片',audio:'音频',video:'视频'};
const size=n=>n>1073741824?(n/1073741824).toFixed(2)+' GB':n>1048576?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB';
export function openImport({$,icon,esc,modal,tip,empty,appendDefault,finished,existing,oldScenes,activeFiles,releaseFiles,apply,markerKey,bindMusic,playlist=[]}){
 const choices=(name,title,btn)=>`<div class="sourcePick">
  <i>${icon(({video:'video',audio:'sound',marks:'flag'})[name])}</i><div><b>${title}</b><span id="file-${name}"></span></div>
  <button class="removePick" id="del-${name}" title="移除文件">${icon('close')}</button><button id="pick-${name}">${btn}</button></div>`;
 const html=`<div id="imports">
  <nav class="ways">
    <button id="basicTab">${icon('pad')}<span><b>基础素材</b><small>图片、视频、音频及文件夹</small></span></button>
    <button id="movieTab">${icon('split')}<span><b>解析成品</b><small>长视频自动找切点，长音频按静音分段</small></span></button>
  </nav>
  <section id="basicPane">
   <div class="binTools"><button id="addFiles">${icon('add')}添加文件</button><button id="addFolder">${icon('folder')}导入文件夹</button>
    <span class="space"></span><label>图片秒数 <input id="stillTime" type="number" min=".1" max="86400" value="5" step=".1"></label>
    <select id="matchRule"><option value="auto">同名自动配音</option><option value="order">按顺序配音</option><option value="none">全部独立成幕</option></select>
    <button id="clearBin">清空</button></div>
   <div id="dropZone">
    <div id="binEmpty">${icon('folder')}<h3>把文件或文件夹拖到这里</h3>
    <span>按名称中的数字排序，导入后复制到工程的 Media 目录</span><small>JPG · PNG · WebP · MP4 · MOV · WAV · MP3 · M4A 等</small>
    <button id="useMovie">已经剪好整条视频？解析成品 ${icon('arrow')}</button></div>
    <div id="binHeader" class="binGrid" hidden><span>入列</span><span>预览</span><span>场次名称 / 来源</span><span>配音</span><span>时长</span><span>调整</span></div><div id="binItems"></div>
   </div>
   <div class="binNote" id="binNote"></div>
  </section>
  <section id="moviePane" hidden>
   <div id="filmSetup">
    <div class="inputs"><h3>成品时间线</h3>
     ${choices('video','画面','选择视频')+choices('audio','外部音轨','选择音频')+choices('marks','现有标记','选择标记')}
     <div class="filmExtras"><button id="reuse">沿用当前素材</button><span>素材将复制到工程。外部音轨从 00:00 替换原声。</span></div>
    </div>
    <div class="filmSettings"><h3>分幕设置</h3>
     <label>分幕方式<select id="strategy">
      <option value="picture">按换景分幕，声音结束后定格</option>
      <option value="fixed">按换景分幕，保留静音</option>
      <option value="audio">按声音段落分幕</option>
      <option value="one">整片导入，手动分幕</option><option value="marks">使用标记文件</option>
     </select></label>
     <div class="filmGrid">
      <label>画面扫描<select id="scanType"><option value="full">逐帧 · 精确定位</option><option value="quick">快速 · 每秒 5 次采样</option></select></label>
      <label>换景识别<select id="sense"><option value=".25">保守</option><option value=".175" selected>标准</option><option value=".105">灵敏</option></select></label>
      <label>最短镜头<select id="minShot"><option value=".25">0.25 秒</option><option value=".6" selected>0.6 秒</option><option value="1.5">1.5 秒</option><option value="3">3 秒</option><option value="5">5 秒</option></select></label>
      <label>最短静音<select id="gap"><option value=".35">0.35 秒</option><option value=".7" selected>0.7 秒</option><option value="1.5">1.5 秒</option><option value="3">3 秒</option></select></label>
     </div>
     <label>声音门限<select id="gate"><option value="auto">自动估计</option><option value="-28">−28 dBFS</option><option value="-38">−38 dBFS</option><option value="-48">−48 dBFS</option><option value="-58">−58 dBFS</option></select></label>
     <label class="lineOpt"><input id="skip" type="checkbox">跳过画面扫描</label>
    </div>
   </div>
   <div class="binNote" id="filmHint">自动检出候选镜头和有声段落。分析后可逐幕试听、合并或手动修正。纯音频以黑底播放。</div>
   ${reviewHTML}
  </section>
  <div id="intakeProgress" hidden><div><span></span><button id="halt">停止分析</button></div><progress max="100" value="0"></progress></div>
 </div>`;
 let bank=[],mode='basic',items={},busy=false,closed=false,abort,film,results,review,chosen=[],failed=[],skipped=0,workSrc=null;
 let accepted=false,owned=new Map(),warnUntil=0;
 // Keep this import isolated. Cancelling the wizard must leave the live playlist untouched.
 const pending=[],draft={
   items:()=>[...playlist,...pending],
   async import(){
     const added=[];
     try{
       const result=await host.collect('music');
       if(!result)return;
       if(closed){releaseFiles(result.picked);return}
       result.picked.forEach(record);
       for(const file of result.picked){
         if(closed||!$('mkMusic')||pending.length+playlist.length>=4000)break;
         if(file.kind!=='audio')continue;
         let src;
         try{
           src=await source(null,file);
           if(closed||!$('mkMusic'))return;
           const row={...file,duration:src.duration,musicId:crypto.randomUUID()};
           added.push(row);pending.push(row);
         }catch{}finally{src?.dispose()}
       }
       if(!closed&&$('mkAlert'))$('mkAlert').textContent=added.length?'已添加 '+added.length+' 首，创建序列后同步。':'请检查音频文件及列表容量。';
       return added;
     }catch(e){if(!closed&&$('mkAlert'))$('mkAlert').textContent=e.message}
   }
 };
 modal(empty?'导入素材  /  '+String(empty.name).slice(0,40):'导入素材',html,submit,'创建演出序列',cleanup);
 const shell=$('tips');shell.classList.add('importer');
 const actions=shell.querySelector('.actions');
 actions.insertAdjacentHTML('afterbegin',`<button id="backScan" hidden>‹ 调整分析</button><span class="footStats" id="stats"></span><span class="space"></span>
 <label class="lineOpt" id="appendBox" ${(!existing||empty)?'hidden':''}><input type="checkbox" id="append" ${appendDefault?'checked':''}>追加到当前工程</label>`);
 function cleanup(){
  closed=true;abort?.abort();review?.dispose();
  if(!accepted){workSrc?.dispose();if(film!==workSrc)film?.dispose()}
  else if(film&&film!==workSrc)film.dispose();
  shell.classList.remove('importer','committing','reviewing');
  if(accepted)finished?.();
  const live=new Set(activeFiles().map(f=>f.key));
  releaseFiles([...owned.values()].filter(f=>!live.has(f.key)));
 }
 function status(message,percent=0){
   if(closed)return;
   const p=$('intakeProgress');p.querySelector('span').textContent=message;p.querySelector('progress').value=percent;
 }
 function working(flag,message='',last=false){
   if(closed)return;
   busy=flag;
   if(flag)abort=new AbortController();
   shell.classList.toggle('committing',last);
   $('closeModal').disabled=$('cancel').disabled=last;
   $('intakeProgress').hidden=!flag;$('halt').hidden=last;
   $('imports').querySelectorAll(':scope > nav, :scope > section').forEach(n=>n.inert=flag);
   $('backScan').disabled=$('append').disabled=flag;$('ok').disabled=flag;
   if(flag)status(message);
   else update();
 }
 function update(){
   if(closed)return;
   if($('reviewMark'))$('reviewMark').textContent='打标 '+markerKey;
   const file=mode==='basic',ready=!!review&&!file;
   const arr=unbound(bank).filter(f=>!f.reserve),n=file?arr.length:chosen.length;
   $('basicTab').classList.toggle('chosen',file);$('movieTab').classList.toggle('chosen',!file);
   $('basicPane').hidden=!file;$('moviePane').hidden=file;
   shell.classList.toggle('reviewing',ready);
   $('backScan').hidden=!ready;$('filmSetup').hidden=$('filmHint').hidden=!!review;$('reviewPanel').hidden=!review;
   $('ok').disabled=busy||(file&&!n)||(!file&&!ready&&!items.video&&!items.audio);
   $('ok').textContent=ready?'载入 '+n+' 幕':file?(n?'生成 '+n+' 幕':'创建演出序列'):results?'重新生成分幕':'开始分析';
   $('stats').textContent=file&&bank.length&&!n?'请勾选至少一幕，其余素材只加入素材箱':file?bank.length+' 份素材　·　'+n+' 幕':ready?'已选序列　'+n+' 幕':'支持单独导入长音轨';
 }
 function chooseMode(to){
   if(closed||busy)return;
   mode=to;review?.stop();update();
 }
 $('basicTab').onclick=()=>chooseMode('basic');
 $('movieTab').onclick=$('useMovie').onclick=()=>chooseMode('movie');
 $('halt').onclick=()=>{abort?.abort();status('正在停止…')};
 function record(f){if(f?.key)owned.set(f.key,f);return f}
 function report(e){if(!closed&&!abort?.signal?.aborted)tip(e.message||String(e),5600)}
 const exactTime=t=>t>=3600?short(t):short(Math.round(t*100)/100)+'.'+String(Math.round(t*100)%100).padStart(2,'0');
 const duration=()=>Math.max(.1,Math.min(86400,+$('stillTime').value||5));
 function renderBank(){
   if(closed)return;
   const rows=unbound(bank),sounds=bank.filter(f=>f.kind==='audio');
   const scroll=$('dropZone').scrollTop;
   $('binEmpty').hidden=!!bank.length;$('binHeader').hidden=!bank.length;
   $('clearBin').disabled=!bank.length;
   const byKey=new Map(sounds.map(f=>[f.key,f]));
   let total=0;
   $('binItems').innerHTML=rows.map((f,i)=>{
     const snd=byKey.get(f.track),len=lengthOf(f,snd,duration());
     if(!f.reserve)total+=len;
     const visual=f.kind!=='audio';
     const target=visual?`<select class="pairTrack" data-key="${f.key}" aria-label="配音">
       <option value="">${f.kind==='video'&&f.embedded?'视频原声':'无配音'}</option>
       ${f.kind==='video'&&f.embedded?'<option value="mute" '+(f.mute?'selected':'')+'>静音</option>':''}
       ${snd?'<option value="'+snd.key+'" selected>'+esc(snd.name)+'</option>':''}
     </select>`:'<span class="singleAudio">音频单独播放</span>';
     const field=f.kind==='image'&&!snd?`<input class="seconds" type="number" min=".1" max="86400" step=".1" value="${len}" title="显示秒数">`:`<samp title="${len.toFixed(3)} 秒">${exactTime(len)}</samp>`;
     return `<div data-file="${f.key}" class="binGrid">
      <input type="checkbox" class="includeRow" title="勾选后加入时间线，取消后只放入素材箱" ${f.reserve?'':'checked'}>${f.thumb?'<img alt="" src="'+f.thumb+'">':'<i class="audioBadge">'+icon('sound')+'</i>'}
      <div><input aria-label="场次名称" maxlength="60" class="rowName" value="${esc(f.title||stem(f.name))}"><small title="${esc(f.rel)}">${labels[f.kind]} · ${esc(f.name)}　${size(f.size)}</small></div>
      ${target}${field}
      <span class="rowOps"><button data-dir="-1" ${i?'':'disabled'} title="上移">${icon('up')}</button><button data-dir="1" ${i<rows.length-1?'':'disabled'} title="下移">${icon('down')}</button><button data-remove title="移除素材">${icon('close')}</button></span></div>`;
   }).join('');
   $('dropZone').scrollTop=scroll;
   const errors=failed.length?' · 无法导入 '+failed.length+' 项':'';
   $('binNote').innerHTML=`<span>${bank.length?'合计 '+exactTime(total)+'　·　'+(sounds.length-rows.filter(f=>f.kind==='audio').length)+' 组配音。取消勾选仅存入素材箱。纯音频显示黑底。':'图片可设时长，配音后跟随声音长度。'}${skipped?' · 跳过 '+skipped+' 项':''}</span>${errors?'<button id="faults">'+errors+'</button>':''}`;
   if($('faults'))$('faults').onclick=()=>tip(failed.slice(0,5).join('　/　'),8000);
   update();
 }
 async function collect(fetch){
  if(busy||closed)return;
  working(true,'正在读取文件…');
  try{
   const result=await fetch();
   if(!result)return;
   if(closed){releaseFiles(result.picked);return}
   const seen=new Set(bank.map(f=>f.identity));
   result.picked.forEach(record);skipped+=result.skipped;failed.push(...result.faults);
   let i=0;
   for(const f of result.picked){
    if(abort.signal.aborted||closed)break;
    status('读取 '+(++i)+' / '+result.picked.length+'　'+f.name,i/result.picked.length*100);
    if(seen.has(f.identity)){skipped++;continue}
    if(bank.length>=4000){skipped++;continue}
    let src;
    try{
     src=await source(f.kind==='audio'?null:f,f.kind==='audio'?f:null);
     f.duration=src.duration;f.embedded=!!src.at;
     if(f.kind!=='audio')f.thumb=await thumbnail(src,0);
     if(!closed){seen.add(f.identity);bank.push(f)}
    }catch(e){failed.push(f.name+'　'+e.message)}
    finally{src?.dispose()}
   }
   if(!closed){pair(bank,$('matchRule').value);renderBank()}
  }catch(e){report(e)}finally{working(false)}
 }
 $('addFiles').onclick=()=>collect(()=>host.collect('files'));
 $('addFolder').onclick=()=>collect(()=>host.collect('directory'));
 $('clearBin').onclick=()=>{bank=[];skipped=0;failed=[];renderBank()};
 $('matchRule').onchange=()=>{bank.forEach(f=>{f.unpaired=false;f.track=null;f.mute=false});pair(bank,$('matchRule').value);renderBank()};
 $('stillTime').onchange=()=>{$('stillTime').value=duration();renderBank()};
 const rowFor=el=>bank.find(f=>f.key===el.closest('[data-file]')?.dataset.file);
 function optionsFor(ev){
   const sel=ev.target;
   if(!sel.matches('.pairTrack')||sel.dataset.loaded)return;
   const item=rowFor(sel);
   for(const f of bank)if(f.kind==='audio'&&item.track!==f.key)sel.add(new Option(f.name,f.key));
   sel.dataset.loaded='yes';
 }
 $('binItems').addEventListener('pointerdown',optionsFor,true);
 $('binItems').addEventListener('focusin',optionsFor);
 $('binItems').oninput=e=>{if(e.target.matches('.rowName'))rowFor(e.target).title=e.target.value};
 $('binItems').onchange=e=>{
   const el=e.target,item=rowFor(el);if(!item)return;
   if(el.matches('.includeRow'))item.reserve=!el.checked;
   else if(el.matches('.seconds'))item.seconds=Math.min(86400,Math.max(.1,+el.value||duration()));
   else if(el.matches('.pairTrack')){
     for(const f of bank)if(f.track&&f.track===el.value){f.track=null;f.unpaired=true}
     item.mute=el.value==='mute';item.track=item.mute?null:el.value||null;item.unpaired=!item.track;
   }else return;
   renderBank();
 };
 $('binItems').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const f=rowFor(b);if(!f)return;
  if(b.hasAttribute('data-remove'))bank=bank.filter(x=>x!==f);
  else{
    const list=unbound(bank),to=list[list.indexOf(f)+Number(b.dataset.dir)];
    if(!to)return;
    const i=bank.indexOf(f),j=bank.indexOf(to);[bank[i],bank[j]]=[to,f];
  }
  renderBank();
 };
 const zone=$('dropZone');
 zone.ondragover=e=>{e.preventDefault();zone.classList.add('over')};
 zone.ondragleave=e=>{if(!zone.contains(e.relatedTarget))zone.classList.remove('over')};
 zone.ondrop=e=>{e.preventDefault();zone.classList.remove('over');const files=Array.from(e.dataTransfer.files);if(files.length)collect(()=>host.dropped(files))};
 function invalidate(){
   review?.dispose();review=null;chosen=[];warnUntil=0;results=null;
   film?.dispose();film=null;update();
 }
 function setup(){
   const s=$('strategy'),v=!!items.video;
   if(items.audio&&!v&&['picture','fixed'].includes(s.value))s.value='audio';
   for(const k of ['video','audio','marks']){
     const f=items[k];$('del-'+k).hidden=!f;
     $('file-'+k).textContent=f?f.name+'　'+size(f.size||new Blob([f.text]).size):({video:'MP4、MOV、WebM、MKV',audio:'WAV、MP3、M4A、FLAC 等',marks:'可选 · CSV、TSV、TXT、SRT'})[k];
     $('file-'+k).title=f?.name||'';
   }
   const required=['picture','fixed'].includes(s.value);
   $('skip').checked=!v||!required;$('skip').disabled=required||!v;
   $('scanType').disabled=$('skip').checked;update();
 }
 for(const k of ['video','audio','marks']){
   $('pick-'+k).onclick=async()=>{
     if(busy)return;
     chooseMode('movie');
     try{
       const f=k==='marks'?await host.markfile():await host.choose(k);
       if(!f)return;
       if(closed){if(f.key)releaseFiles([f]);return}
       invalidate();items[k]=record(f);
       if(k==='marks')$('strategy').value='marks';
       if(k==='video'&&!items.marks&&$('strategy').value==='audio')$('strategy').value='picture';
       setup();
     }catch(e){report(e)}
   };
   $('del-'+k).onclick=()=>{invalidate();delete items[k];if(k==='marks')$('strategy').value='picture';setup()};
 }
 $('reuse').disabled=!existing||!!existing.parts;
 $('reuse').onclick=()=>{
    if(!existing||existing.parts)return;
    $('append').checked=false;chooseMode('movie');invalidate();items.video=existing.video;items.audio=existing.audio;setup();
 };
 $('strategy').onchange=()=>{setup();if(results&&!results.scanned&&!$('skip').checked)invalidate()};
 $('skip').onchange=()=>{invalidate();$('scanType').disabled=$('skip').checked};
 $('scanType').onchange=invalidate;
 $('backScan').onclick=()=>{
   if(review?.modified()&&Date.now()>warnUntil){
      warnUntil=Date.now()+5000;
      tip('返回会清除手动编辑。确定要返回，请在 5 秒内再点一次「调整分析」。',5000);return;
   }
   warnUntil=0;review?.dispose();review=null;chosen=[];update();
   $('filmHint').textContent='调整参数后重新生成分幕。改变灵敏度、最短镜头或静音门限时，可复用上次扫描结果。';
 };
 function buildResults(){
   const {db,edges,scanned}=results,s=$('strategy').value;
   const groups=groupAudio(db,+$('gap').value,$('gate').value,film.duration);
   const bounds=cutList(edges,film.duration,+$('sense').value,+$('minShot').value);
   if(s==='marks'&&!items.marks)throw Error('请选择标记文件。');
   if((s==='picture'||s==='fixed')&&!scanned)throw Error('按换景分幕需要先导入视频。');
   const list=s==='marks'?markers(items.marks.text,film.duration,film.fps,db,groups.gate):bind(bounds,groups.parts,film.duration,s,db,film.audioEnd,film.fps,groups.gate);
   if(!list.length)throw Error('没有检出有声段落。请调整声音门限或整片导入。');
   validate(list,film.duration,film.fps);
   const stats=[short(film.duration),scanned?(bounds.length-2)+' 个切点　·　'+(bounds.length-1)+' 个画面场景':'',film.at?groups.parts.length+' 个声音段落':'无音轨'].filter(Boolean);
   $('reviewPanel').hidden=false;$('filmSetup').hidden=$('filmHint').hidden=true;
   shell.classList.add('reviewing');
   review=createReview({$,esc,tip,src:film,cues:list,db,bindMusic:bindMusic&&((...args)=>bindMusic(...args,draft)),change(rows){
    chosen=rows;
    $('analysis').textContent=stats.join('　·　')+'　→　'+rows.length+' 幕'+(scanned&&$('scanType').value==='quick'?'　·　快速估算':'');
    if(review){warnUntil=0;update()}
   }});
   update();
 }
 async function analyse(){
   if(results){buildResults();return}
   if(!items.video&&!items.audio)throw Error('请选择视频或音频。');
   if($('strategy').value==='marks'&&!items.marks)throw Error('请先选择标记文件。');
   working(true,'读取素材…');const signal=abort.signal;
   try{
     const scanned=!!items.video&&!$('skip').checked,quick=$('scanType').value==='quick';
     const newFilm=await source(items.video,items.audio,{extend:true});
     if(signal.aborted||closed){newFilm.dispose();return}
     film=newFilm;
     const db=await measureAudio(film,signal,p=>status('分析音频　'+p+'%',scanned?p*.35:p));
     if(signal.aborted||closed)return;
     const edges=scanned?await measureVideo(film,signal,p=>status('检测画面切点　'+p+'%',35+p*.65),quick):[];
     if(signal.aborted||closed)return;
     results={scanned,db,edges};
     buildResults();
   }finally{
     if(!results){film?.dispose();film=null}
     working(false);
   }
 }
 async function submit(){
   if(busy||closed)return false;
   try{
    if(mode==='movie'&&!review){await analyse();return false}
    if(mode==='movie'&&!review.commit())return false;
    review?.stop();
    let cues,name,values;
    const append=$('append').checked&&!!existing&&!empty;
    working(true,'正在准备演出…');
    const signal=abort.signal;
    if(mode==='basic'){
      const reserve=new Set(bank.filter(f=>f.reserve).flatMap(f=>[f.key,f.track]).filter(Boolean));
      const assembled=fromBank(bank.filter(f=>!reserve.has(f.key)),duration());
      cues=assembled.cues;workSrc=sequence(assembled.parts);
      name=cues[0].name+' · 演出';
    }else{
      workSrc=film;cues=chosen;values=peaks(results.db);
      name=stem((items.video||items.audio).name);
    }
    if(append){
       const assembled=combine(existing,oldScenes,workSrc,cues);
       if(workSrc!==film)workSrc.dispose();
       workSrc=sequence(assembled.parts,existing.fps);cues=assembled.cues;
    }
    if(!values||append){
       status('正在读取音轨并生成波形…');
       values=peaks(await measureAudio(workSrc,signal,p=>status('生成波形　'+p+'%',p)));
    }
    if(closed||signal.aborted)return false;
    shell.classList.add('committing');$('halt').hidden=true;$('closeModal').disabled=$('cancel').disabled=true;
    status('正在建立演出序列…',100);
    const used=new Set(cues.map(c=>c.musicId));
    const songs=mode==='basic'?[]:append?pending:[...playlist.filter(f=>used.has(f.musicId)),...pending];
    await apply(workSrc,cues,name,values,()=>!closed&&!signal.aborted,append,mode==='basic'?bank:[],songs);
    accepted=true;return true;
   }catch(e){report(e);return false}
   finally{
    if(!closed&&!accepted){
      if(workSrc&&workSrc!==film)workSrc.dispose();
      workSrc=null;working(false);
    }
   }
 }
 setup();renderBank();
}
