'use strict';
const {app,dialog,shell}=require('electron');
const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID}=require('node:crypto');
module.exports=function catalog(handle,getWindow,write){
 const indexFile=()=>path.join(app.getPath('userData'),'projects-v21.json');
 const files=new Map();let recent=[],dir='',loaded=false;
 async function init(){
  if(loaded)return;
  dir=path.join(app.getPath('documents'),app.getName());
  try{
   const d=JSON.parse(await fs.readFile(indexFile(),'utf8'));
   if(typeof d.dir==='string'&&path.isAbsolute(d.dir))dir=d.dir;
   if(Array.isArray(d.recent))recent=d.recent.filter(x=>x&&typeof x.file==='string'&&path.isAbsolute(x.file)&&/\.stagecue2?$/i.test(x.file)&&typeof x.name==='string').slice(0,10);
  }catch{}
  loaded=true;
 }
 let writing=Promise.resolve();
 function persist(){
   writing=writing.then(()=>write(indexFile(),JSON.stringify({dir,recent}))).catch(e=>console.warn(e.message));
   return writing;
 }
 async function remember(file,name){
   await init();const token=randomUUID();
   files.set(token,file);
   recent=[{file,preview:recent.find(r=>r.file===file)?.preview,name:String(name||path.parse(file).name).slice(0,90),at:Date.now()},...recent.filter(r=>r.file!==file)].slice(0,10);
   await persist();return {token,file};
 }
 handle('catalog',async()=>{await init();return {dir,recent}});
 handle('forget',async file=>{await init();recent=recent.filter(r=>r.file!==file);await persist();return recent});
 handle('folder',async()=>{
   await init();
   const chosen=await dialog.showOpenDialog(getWindow(),{title:'选择工程存放目录',defaultPath:dir,properties:['openDirectory','createDirectory']});
   if(chosen.canceled)return null;
   dir=chosen.filePaths[0];await persist();return dir;
 });
 handle('create',async name=>{
   await init();
   name=String(name||'').trim();
   if(!name||name.length>50||/[\\\/:*?"<>|\x00-\x1f]/.test(name)||/[. ]$/.test(name)||/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)/i.test(name))throw Error('请使用 1 至 50 个字的有效工程名称。');
   const folder=path.join(dir,name),file=path.join(folder,name+'.stagecue');
   try{
    await fs.mkdir(dir,{recursive:true});await fs.mkdir(folder);
   }catch(e){throw Error(e.code==='EEXIST'?'已有同名工程目录，请换个名字或打开原工程。':'无法创建目录，请选择可写的存放位置。')}
   const doc={version:2,empty:true,name,scenes:[],media:{video:null,audio:null,effects:[]},wave:[]};
   try{await fs.writeFile(file,JSON.stringify(doc),{flag:'wx'})}
   catch(e){await fs.rmdir(folder).catch(()=>{});throw e}
   return {name,empty:true,project:await remember(file,name)};
 });
 handle('reveal',token=>{const f=files.get(token);if(f)shell.showItemInFolder(f)});
 async function select(file){
  await init();
  if(file){
   if(!recent.some(r=>r.file===file))throw Error('请从工程目录重新选择文件。');
   try{await fs.access(file)}catch{throw Error('找不到这个工程，可能已移动。请用「打开工程」重新定位。')}
   return file;
  }
  const result=await dialog.showOpenDialog(getWindow(),{title:'打开演出',defaultPath:dir,properties:['openFile'],filters:[{name:'Xdd ProMax 演出',extensions:['stagecue','stagecue2']}]});
  return result.canceled?null:result.filePaths[0];
 }
 async function destination(token,name){
  await init();
  if(token&&files.has(token))return files.get(token);
  const r=await dialog.showSaveDialog(getWindow(),{title:'保存演出副本',defaultPath:path.join(dir,name+'.stagecue'),filters:[{name:'Xdd ProMax 演出',extensions:['stagecue']}]});
  if(r.canceled)return null;
  if(!/\.stagecue2?$/i.test(r.filePath))throw Error('请将工程保存为 .stagecue 文件。');
  return r.filePath;
 }
 return {select,remember,destination,recent:file=>recent.find(r=>r.file===file),persist,lookup:token=>files.get(token)};
};
