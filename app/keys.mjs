const slots={split:'分幕',marker:'标记与场次设置',join:'合并下一幕',cover:'设置缩略图',zoomIn:'放大时间线',zoomOut:'缩小时间线',fit:'全片适配',focus:'缩放到本幕',prev:'上一帧',next:'下一帧',up:'上一幕',down:'下一幕',markin:'设为入点',markout:'设为停点',remove:'移除本幕',bin:'素材箱',start:'跳到幕首',finish:'跳到幕尾',mute:'预览静音'};
const common={split:'mod+b',marker:'m',join:'shift+g',cover:'shift+t',zoomIn:'=',zoomOut:'-',fit:'shift+z',focus:'f',prev:'arrowleft',next:'arrowright',up:'arrowup',down:'arrowdown',markin:'i',markout:'o',remove:'backspace',bin:'shift+b',start:'home',finish:'end',mute:'shift+m'};
export const profiles={
 '剪映':{...common},
 'Premiere Pro':{...common,split:'mod+k',fit:'\\',remove:'delete'},
 'Final Cut Pro':{...common,zoomIn:'mod+=',zoomOut:'mod+-',start:'shift+i',finish:'shift+o'},
 'DaVinci Resolve':{...common,fit:'shift+z',remove:'delete',focus:'shift+s'},
 'StageCue 2.2':{...common,split:'x'}
};
export function chord(e){
 const k=e.key.toLowerCase();
 const key={'equal':'=','minus':'-','numpadadd':'=','numpadsubtract':'-','backslash':'\\'}[e.code?.toLowerCase()]||(/^(Key[A-Z]|Digit\d)$/.test(e.code)?e.code.slice(-1).toLowerCase():k==='+'?'=':k);
 if(['shift','control','alt','meta','dead','unidentified','process'].includes(key))return '';
 return [e.ctrlKey||e.metaKey?'mod':null,e.altKey?'alt':null,e.shiftKey&&!(key==='='&&k==='+')?'shift':null,key].filter(Boolean).join('+');
}
const reserved=new Set([' ','enter','escape','tab','mod+z','mod+shift+z','mod+y','mod+c','mod+v','mod+x','mod+a','mod+o','mod+shift+o','mod+s','mod+i','mod+shift+e','mod+p','mod+n','mod+q','mod+w','mod+h','mod+m','alt+arrowup','alt+arrowdown','mod+,','alt+f4','?','shift+/']);
export function shortcuts({$,tip,modal,esc,mac}){
 const store='stagecue.editor.shortcuts.v23';
 const defaults=()=>({name:'剪映',changes:{},wheel:'both'});
 let config=defaults(),listen=null;
 try{const saved=JSON.parse(localStorage.getItem(store));if(Object.hasOwn(profiles,saved?.name))config={...defaults(),...saved}}catch{}
 const map=c=>({...profiles[c.name],...c.changes?.[c.name]});
 const fmt=str=>str.split('+').map(k=>({mod:mac?'⌘':'Ctrl',alt:mac?'⌥':'Alt',shift:'Shift',arrowleft:'←',arrowright:'→',arrowup:'↑',arrowdown:'↓',backspace:'⌫',delete:'Delete','=':'+'}[k]||k.toUpperCase())).join(' + ');
 const sync=()=>{
   const m=map(config);
   for(const [action,id] of Object.entries({split:'cut',marker:'addMarker',cover:'setCover',zoomIn:'more',zoomOut:'less',markin:'markin',markout:'markout',bin:'binToggle',join:'merge',remove:'remove',focus:'focusCue'})){
    if(!$(id))continue;$(id).title=slots[action]+' · '+fmt(m[action]);
    if($(id).querySelector('kbd'))$(id).querySelector('kbd').textContent=fmt(m[action]);
   }
   $('reviewMark')?.setAttribute('title',slots.marker+' · '+fmt(m.marker));
   $('scroll').title=(config.wheel==='alt'?'Option / Alt':config.wheel==='mod'?'⌘ / Ctrl':mac?'⌘ 或 ⌥':'Ctrl 或 Alt')+' + 滚轮缩放，Shift + 滚轮横向平移，多轨时滚轮上下滚动';
 };
 function open(){
   let draft=structuredClone(config);
   modal('设置  /  编辑快捷键',`<div class="presetLine"><label>按键方案<select id="keyProfile">${Object.keys(profiles).map(n=>'<option value="'+n+'">'+(n==='StageCue 2.2'?'经典旧版':n)+'</option>').join('')}</select></label><label>滚轮缩放<select id="wheelMode"><option value="both">⌘ / Ctrl 或 ⌥ / Alt</option><option value="mod">⌘ / Ctrl</option><option value="alt">⌥ / Alt</option></select></label><button id="resetKeys">还原本方案</button></div>
   <div id="shortList"></div><p id="hotkeyHelp">点击按键后录入新组合。空格预览，⌘ / Ctrl + Z 撤销，Shift + ⌘ / Ctrl + Z 重做。演出页主按钮上方可切换空格 GO 与空格播放 / 暂停。M 静音与 1–4 音效保持不变。</p>`,
   ()=>{localStorage.setItem(store,JSON.stringify(draft));config=draft;sync();return true},'保存设置',()=>{listen=null;$('tips').classList.remove('keysPane')});
   $('tips').classList.add('keysPane');$('keyProfile').value=draft.name;$('wheelMode').value=draft.wheel;
   function rows(){
    listen=null;
    const keys=map(draft);
    $('shortList').innerHTML=Object.entries(slots).map(([a,label])=>`<div>${label}<button data-action="${a}">${esc(fmt(keys[a]))}</button></div>`).join('');
    $('shortList').querySelectorAll('button').forEach(b=>b.onclick=()=>{
     rows();const id=b.dataset.action,btn=$('shortList').querySelector('[data-action="'+id+'"]');
     btn.classList.add('record');btn.textContent='按下组合键';
     listen=e=>{
      if(e.key==='Escape'){rows();return}
      const combo=chord(e);if(!combo)return;
      if(reserved.has(combo)||!/^(mod\+)?(alt\+)?(shift\+)?([a-z0-9=,.;/\\\-]|arrow(left|right|up|down)|backspace|delete|home|end|f\d{1,2})$/.test(combo)){tip('该键已保留或不可用，请换一组。');return}
      const hit=Object.keys(keys).find(a=>keys[a]===combo&&id!==a);
      if(hit){tip('此键已绑定「'+slots[hit]+'」。');return}
      (draft.changes[draft.name]??={})[id]=combo;rows();
     };
    });
   }
   $('keyProfile').onchange=e=>{draft.name=e.target.value;rows()};
   $('resetKeys').onclick=()=>{delete draft.changes[draft.name];rows()};
   $('wheelMode').onchange=e=>draft.wheel=e.target.value;
   rows();
 }
 sync();
 return {open,sync,capture:e=>{if(!listen)return false;e.preventDefault();listen(e);return true},
   lookup:e=>{const m=map(config),k=chord(e);return Object.keys(m).find(a=>m[a]===k)},
   markerText:()=>fmt(map(config).marker),
   wheel:e=>config.wheel!=='alt'&&(e.ctrlKey||e.metaKey)||config.wheel!=='mod'&&e.altKey};
}
