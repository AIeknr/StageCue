'use strict';
const {app,BrowserWindow,Menu,dialog,ipcMain,screen,powerSaveBlocker,globalShortcut,shell,session}=require('electron');
const path=require('node:path'),fs=require('node:fs'),fsp=fs.promises,{randomUUID}=require('node:crypto');
const isMac=process.platform==='darwin';
app.setName('StageCue');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
const ASSETS=path.join(__dirname.replace(/app\.asar$/,'app.asar.unpacked'),'assets'),IDLE='CommandOrControl+Alt+Shift+P';
const types={image:['png','jpg','jpeg','jfif','bmp','gif','webp','avif'],video:['mp4','m4v','mov','webm','mkv'],audio:['wav','mp3','m4a','aac','flac','ogg','opus','aif','aiff'],marks:['csv','tsv','txt','srt']};
let main,stage,showID=null,blocker=null,modified=false,modalClose=false,hardRelease=false,emergency=false;
const entries=new Map();
let wanted=null,macPanel=null,spaceSeq=0,standby=null;
function bridge(){
 if(!macPanel)macPanel=require(app.isPackaged?path.join(process.resourcesPath,'..','Frameworks','StagePanel.node'):path.join(__dirname,'..','build','StagePanel-'+process.arch+'.node'));
 return macPanel;
}
function checkSpace(w){
 if(!isMac||!available(w)||!macPanel)return;
 try{
  if((macPanel(w.getNativeWindowHandle())>>>2)!==spaceSeq)emit('advice','检测到 macOS 桌面空间切换，请检查扩展屏上原投影的状态。');
 }catch(e){emit('advice','请检查大屏，输出窗口状态发生变化。')}
}
function available(w){return w&&!w.isDestroyed()}
function emit(event,data){if(available(main)&&!main.webContents.isDestroyed())main.webContents.send('sc:'+event,data)}
function setPower(on){
 if(on&&blocker===null)blocker=powerSaveBlocker.start('prevent-display-sleep');
 if(!on&&blocker!==null){if(powerSaveBlocker.isStarted(blocker))powerSaveBlocker.stop(blocker);blocker=null}
}
function otherScreens(){
 if(!available(main))return [];
 const current=screen.getDisplayMatching(main.getBounds()),a=current.bounds;
 return screen.getAllDisplays().filter(d=>{
   const b=d.bounds;
   return d.id!==current.id&&d.id!==-1&&(b.x!==a.x||b.y!==a.y)&&b.width>0&&b.height>0;
 }).map(d=>({id:String(d.id),label:d.label||'扩展显示器',bounds:d.bounds,scale:d.scaleFactor}));
}
function list(){return {items:otherScreens(),active:showID,emergency,standby}}
let lastScreenReport='';
function report(){
 const state=list(),token=JSON.stringify(state);
 if(lastScreenReport!==token){lastScreenReport=token;emit('screens',state)}
}
function withdraw(notify=true,park=false){
 if(hardRelease)return;
 hardRelease=true;wanted=null;
 const old=showID;showID=standby=null;setPower(false);
 if(emergency){globalShortcut.unregister(IDLE);emergency=false}
 const w=stage;stage=null;
 try{
   if(available(w)){
     try{
       if(isMac&&old)checkSpace(w);
       w.hide();
       if(!isMac)w.setAlwaysOnTop(false);
       if(park&&old&&available(w)){
         const hidden=isMac?!(macPanel(w.getNativeWindowHandle())&1):!w.isVisible();
         if(hidden){stage=w;standby=old}
       }
     }catch(e){console.warn('Release projector',e.message)}
     finally{if(stage!==w&&available(w))w.destroy()}
   }
 }finally{hardRelease=false;if(notify)report()}
}
function checkScreens(){
 if(showID!==null&&!otherScreens().some(d=>d.id===showID))withdraw(false);
 report();
}
function present(id){
 if(!id){withdraw(true,true);return list()}
 const target=otherScreens().find(d=>d.id===id);
 if(!target||!available(stage)){withdraw();throw Error('没有可用的扩展屏，请检查接线与显示器设置。')}
 const w=stage;
 try{
   standby=null;w.setIgnoreMouseEvents(true);
   if(isMac){
     // Configure the NSPanel while it is hidden. Do not activate a window,
     // shuffle Spaces, reparent the projector or toggle native full-screen.
     const mac=bridge();
     spaceSeq=mac(w.getNativeWindowHandle(),Number(target.id))>>>2;
     w.showInactive();
     if(w.isFocused()||!(mac(w.getNativeWindowHandle())&1))throw Error('未能无焦点显示，已撤下投影。');
     setTimeout(()=>{
       if(stage!==w||!showID)return;
       try{
         if((mac(w.getNativeWindowHandle())&3)!==3){
           withdraw();emit('advice','输出窗口不在当前桌面，已撤下。请核对投影机和“空间”设置。');
         }else checkSpace(w);
       }catch{withdraw();emit('advice','大屏状态发生变化，已撤下。')}
     },750);
   }else{
     w.setBounds(target.bounds,false);w.setAlwaysOnTop(true,'screen-saver',1);
     w.showInactive();w.setBounds(target.bounds,false);
     w.setAlwaysOnTop(true,'screen-saver',1);w.moveTop?.();
     if(process.platform==='win32'&&!w.isAlwaysOnTop())throw Error('系统未允许输出窗口置顶，请检查当前显示模式。');
   }
   showID=target.id;setPower(true);
   try{emergency=globalShortcut.register(IDLE,()=>withdraw(true,true))}catch{emergency=false}
   report();return list();
 }catch(e){withdraw();throw e}
}
function handle(name,fn){
 ipcMain.handle('sc:'+name,async(event,...args)=>{
  if(!available(main)||event.sender!==main.webContents||event.senderFrame!==main.webContents.mainFrame)throw Error('未知来源');
  return fn(...args);
 });
}
async function choose(type,title){
 const r=await dialog.showOpenDialog(main,{title,properties:['openFile'],filters:[{name:title,extensions:types[type]}]});
 if(r.canceled)return null;
 return r.filePaths[0];
}
async function media(file,kind,internal=false){
 if(!file)return null;
 const ext=path.extname(file).slice(1).toLowerCase();
 if(!types[kind].includes(ext))throw Error('不支持这种文件类型。');
 const st=await fsp.stat(file);
 if(!st.isFile()||!st.size)throw Error('文件为空或不可用。');
 const key=randomUUID(),info={key,name:path.basename(file),size:st.size,kind};
 entries.set(key,{...info,file,internal});return info;
}
async function drop(key){entries.delete(key)}
require('./ingest.cjs')({handle,main:()=>main,dialog,types,media,drop});
async function clearFiles(){await Promise.all([...entries.keys()].map(drop))}
async function textFile(f){
 const st=await fsp.stat(f);
 if(st.size>24*1024*1024)throw Error('清单文件超过 24 MB。');
 const b=await fsp.readFile(f);
 return b.toString(b[0]===255&&b[1]===254?'utf16le':'utf8').replace(/^\uFEFF/,'');
}
function mediaRef(key,base){
 if(!key)return null;
 const entry=entries.get(key);if(!entry)throw Error('请重新链接素材。');
 return {path:entry.internal?'@demo/'+entry.name:entry.file,name:entry.name,relative:entry.internal?'':path.relative(base,entry.file),size:entry.size};
}
async function resolveRef(f,kind,base){
 if(!f)return null;
 if(!f.name||typeof f.path!=='string')throw Error('素材引用不完整。');
 if(f.path==='@demo/Christmas.mp4'||f.path==='@demo/Christmas.wav')return media(path.join(ASSETS,path.basename(f.path)),kind,true);
 const files=[f.path,typeof f.relative==='string'&&f.relative?path.resolve(base,f.relative):null,path.join(base,path.basename(f.name))];
 for(const file of files){
   if(!file||!path.isAbsolute(file)||file.startsWith('\\\\'))continue;
   const st=await fsp.stat(file).catch(()=>null);
   if(st?.isFile()&&st.size===f.size)return media(file,kind);
 }
 const replacement=await choose(kind,'请重新链接 '+path.basename(f.name));
 if(!replacement)throw Error('已取消重新链接。当前演出不变。');
 return media(replacement,kind);
}
function safeName(n){return String(n||'未命名演出').replace(/[\\/:*?"<>|]/g,'-').slice(0,100)}
async function write(file,text){
 const temp=path.join(path.dirname(file),'.stagecue-'+randomUUID()+'.tmp');
 try{await fsp.writeFile(temp,text,{flag:'wx'});await fsp.rename(temp,file)}
 finally{await fsp.unlink(temp).catch(()=>{})}
}
handle('choose',async kind=>{
 if(!['video','audio'].includes(kind))return null;
 return media(await choose(kind,kind==='video'?'选择时间线视频':'选择已对齐的独立音轨'),kind);
});
handle('demo',async()=>({video:await media(path.join(ASSETS,'Christmas.mp4'),'video',true)}));
handle('read',async(key,start,end)=>{
 const item=entries.get(key);
 if(!item||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=end||end>item.size||end-start>16*1024*1024)throw Error('素材读取范围无效。');
 const h=await fsp.open(item.file,'r');
 try{
 const b=Buffer.allocUnsafeSlow(end-start);let at=0;
 while(at<b.length){
    const {bytesRead}=await h.read(b,at,b.length-at,start+at);
    if(!bytesRead)throw Error('素材读取中断，文件可能已移动。');at+=bytesRead;
 }
 return b.buffer;
 }finally{await h.close()}
});
handle('release',drop);
handle('markfile',async()=>{
 const f=await choose('marks','选择标记文件');if(!f)return null;
 return {name:path.basename(f),text:await textFile(f)};
});
handle('effect',async()=>{
 const f=await choose('audio','更换临时音效');if(!f)return null;
 const info=await media(f,'audio');
 if(info.size>24*1024*1024){await drop(info.key);throw Error('临时音效请使用 24 MB 以内的短音频。')}
 return info;
});
const catalog=require('./catalog.cjs')(handle,()=>main,write);
handle('open',async recent=>{
 const file=await catalog.select(recent);
 if(!file)return null;
 const base=path.dirname(file),doc=JSON.parse(await textFile(file));
 if(doc.version===2&&doc.empty&&!doc.media?.video)return {name:doc.name,empty:true,project:await catalog.remember(file,doc.name)};
 if(doc.version!==2||!(doc.media?.video||doc.media?.audio||doc.media?.parts?.length)||!Array.isArray(doc.scenes))throw Error('请选择 StageCue 2 演出文件。旧版独立音画提示需重新导入原片。');
 const picked=[];
 const link=async(ref,kind)=>{const info=await resolveRef(ref,kind,base);if(info)picked.push(info.key);return info};
 try{
   const video=await link(doc.media.video,'video'),audio=await link(doc.media.audio,'audio'),effects=[],parts=[];
   if(doc.media.parts){
     if(!Array.isArray(doc.media.parts)||doc.media.parts.length>4000)throw Error('工程素材列表无效。');
     const cache=new Map();
     async function reuse(ref,kind){
       if(!ref)return null;
       const token=JSON.stringify([ref.path,kind,ref.size]);
       if(!cache.has(token))cache.set(token,await link(ref,kind));
       return cache.get(token);
     }
     for(const row of doc.media.parts){
       if(!row||(!row.visual&&!row.audio)||!Number.isFinite(row.duration)||row.duration<=0)throw Error('工程片段信息不完整。');
       parts.push({visual:await reuse(row.visual,row.kind==='image'?'image':'video'),audio:await reuse(row.audio,'audio'),duration:row.duration,mute:!!row.mute});
     }
   }
   for(let i=0;i<4;i++)effects.push(await link(doc.media.effects?.[i],'audio'));
   return {project:await catalog.remember(file,doc.name),video,audio,parts,extended:!!doc.media.extended,rate:doc.media.rate,effects,scenes:doc.scenes,name:doc.name,wave:doc.wave};
 }catch(e){await Promise.all(picked.map(drop));throw e}
});
handle('save',async doc=>{
 const file=await catalog.destination(doc.token,safeName(doc.name));
 if(!file)return false;
 if(doc.initial&&!JSON.parse(await textFile(file)).empty)throw Error('原工程已发生变化。');
 const base=path.dirname(file);
 const data={version:2,name:doc.name,media:{video:mediaRef(doc.video,base),audio:mediaRef(doc.audio,base),effects:doc.effects.map(key=>mediaRef(key,base))},scenes:doc.scenes,wave:doc.wave};
 data.media.extended=!!doc.extended;
 if(doc.parts?.length){
   data.media.parts=doc.parts.map(p=>({kind:p.visual?entries.get(p.visual)?.kind:null,visual:mediaRef(p.visual,base),audio:mediaRef(p.audio,base),duration:p.duration,mute:!!p.mute}));
   data.media.rate=doc.rate;
 }
 await write(file,JSON.stringify(data));return catalog.remember(file,doc.name);
});
handle('exportMarks',async(name,csv)=>{
 const r=await dialog.showSaveDialog(main,{title:'导出标记',defaultPath:safeName(name)+'.csv',filters:[{name:'场次标记',extensions:['csv']}]});
 if(r.canceled)return false;await write(r.filePath,'\ufeff'+csv);return true;
});
handle('title',title=>{main.setTitle('StageCue   ·   '+safeName(title))});
handle('dirty',value=>{modified=!!value;if(isMac)main.setDocumentEdited(modified)});
handle('arm',(id,reuse)=>{
 const screen=otherScreens().find(d=>d.id===id);
 if(standby&&available(stage)){
   if(screen&&id===standby&&reuse)return true;
   withdraw(false);
 }
 if(!screen||available(stage))throw Error('扩展屏配置已改变，请重选大屏。');
 if(isMac){try{bridge()}catch(e){throw Error('Mac 投影组件载入失败，请检查应用是否完整。'+e.message)}}
 wanted=screen;return false;
});
handle('displays',list);handle('project',present);
function menu(){
 const invoke=code=>()=>emit('menu',code);
 const file={label:'演出',submenu:[{label:'工程目录',accelerator:'CmdOrCtrl+Shift+O',click:invoke('home')},{label:'新建工程…',accelerator:'CmdOrCtrl+N',click:invoke('new')},{label:'导入素材…',accelerator:'CmdOrCtrl+I',click:invoke('import')},{label:'打开演出…',accelerator:'CmdOrCtrl+O',click:invoke('open')},{label:'保存演出…',accelerator:'CmdOrCtrl+S',click:invoke('save')},{label:'导出标记…',click:invoke('export')},{type:'separator'},{label:'切换投影',accelerator:'CmdOrCtrl+P',click:()=>showID?withdraw(true,true):emit('menu','power')},{role:'close'}]};
 const items=[file,{label:'编辑',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},{label:'窗口',submenu:[{role:'minimize'},{role:'togglefullscreen'}]}];
 if(isMac)items.unshift({label:'StageCue',submenu:[{role:'about'},{role:'hide'},{role:'quit'}]});
 Menu.setApplicationMenu(Menu.buildFromTemplate(items));
}
function create(){
 const d=screen.getPrimaryDisplay().workAreaSize;
 main=new BrowserWindow({title:'StageCue',width:Math.min(1792,Math.max(d.width-30,900)),height:Math.min(1120,Math.max(d.height-36,560)),minWidth:880,minHeight:540,
    show:false,autoHideMenuBar:true,backgroundColor:'#0d0f12',icon:path.join(ASSETS,'StageCue.png'),
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,spellcheck:false}});
 main.webContents.on('will-navigate',e=>e.preventDefault());
 main.webContents.setWindowOpenHandler(({url,frameName})=>{
  if(url!=='about:blank'||frameName!=='StageCueOutput'||available(stage)||!wanted)return{action:'deny'};
  const bounds=wanted.bounds;wanted=null;
  return {action:'allow',overrideBrowserWindowOptions:{
     ...bounds,...(isMac?{type:'panel',transparent:true}:{}),show:false,frame:false,backgroundColor:isMac?'#00000000':'#000000',focusable:false,skipTaskbar:true,hasShadow:false,
     title:'StageCue Output',fullscreenable:false,roundedCorners:false,thickFrame:false,enableLargerThanScreen:true,
     resizable:true,movable:false,closable:true,minimizable:false,maximizable:false,autoHideMenuBar:true,
     webPreferences:{backgroundThrottling:false,contextIsolation:true,nodeIntegration:false,sandbox:true}
  }};
 });
 main.webContents.on('did-create-window',w=>{
   stage=w;if(!isMac){w.setMenu(null);w.setMenuBarVisibility(false)}
   w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   w.webContents.on('will-navigate',e=>e.preventDefault());
   w.webContents.on('render-process-gone',()=>{if(stage===w)withdraw()});
   w.on('closed',()=>{if(stage===w){stage=null;withdraw()}});
 });
 main.once('ready-to-show',()=>main.show());
 main.on('move',checkScreens);
 main.on('resize',checkScreens);
 main.webContents.on('render-process-gone',()=>{withdraw();clearFiles();if(available(main))dialog.showErrorBox('StageCue','播控进程已退出，已撤下输出窗口。请重启应用。')});
 main.on('close',e=>{
  if(modalClose)return;
  if(modified||showID){
   const ans=dialog.showMessageBoxSync(main,{type:'warning',title:'StageCue',buttons:['取消','停止并退出'],defaultId:0,cancelId:0,message:modified?'当前演出有未保存的修改。':'正在投影。',detail:'退出将停止播放，撤下大屏窗口。'});
   if(ans!==1){e.preventDefault();return}
  }
  modalClose=true;withdraw(false);
 });
 main.on('closed',()=>{withdraw(false);clearFiles();app.quit()});
 for(const name of ['display-removed','display-metrics-changed','display-added']){
    screen.on(name,(_e,_d,fields)=>{
      if(name==='display-metrics-changed'&&fields?.every(k=>k==='workArea'))return;
      withdraw(false);report();
    });
 }
 session.defaultSession.setPermissionRequestHandler((wc,permission,done)=>done(false));
 main.loadFile(path.join(__dirname,'index.html'));
}
app.whenReady().then(()=>{menu();create()});
app.on('will-quit',()=>withdraw(false));

