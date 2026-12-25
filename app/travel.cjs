'use strict';
const path=require('node:path'),fs=require('node:fs'),fsp=fs.promises;
const {createHash,randomUUID}=require('node:crypto');
const {pipeline}=require('node:stream/promises');
const {Transform}=require('node:stream');
function clean(n){
 const s=Array.from(n.normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')).slice(0,45).join('').replace(/[. ]+$/,'');
 return !s||/^(con|prn|aux|nul|lpt\d|com\d)(\.|$)/i.test(s)?'Xdd ProMax':s;
}
async function digest(file,signal){
 const h=createHash('sha256');
 for await(const b of fs.createReadStream(file,{signal}))h.update(b);
 return h.digest('hex');
}
async function exportFolder({parent,doc,format,entries,progress,signal}){
 const scratch=await fsp.mkdtemp(path.join(parent,'.stagecue-')),name=clean(doc.name);
 try{
  await fsp.mkdir(path.join(scratch,'Media'));
  const sources=new Map(),items=[];
  function ref(key){
   if(!key)return null;
   const it=entries.get(key);
   if(!it)throw Error('有素材已离线，请重新链接后打包。');
   if(sources.has(it.file))return sources.get(it.file);
   const filename=String(items.length+1).padStart(4,'0')+'_'+clean(path.parse(it.name).name)+path.extname(it.name);
   const relative='Media/'+filename;
   const r={name:it.name,size:it.size,path:relative,relative};
   sources.set(it.file,r);items.push({it,r});return r;
  }
  const data=format(doc,ref);data.portable=true;
  const total=items.reduce((s,{it})=>s+it.size,0);
  let done=0,index=0,last=0;
  for(const {it,r} of items){
   signal.throwIfAborted();index++;
   const dest=path.join(scratch,r.relative);
   const st=await fsp.stat(it.file);
   if(!st.isFile()||st.size!==it.size)throw Error('素材已改变，请重新导入 '+it.name);
   const hash=createHash('sha256');
   await pipeline(fs.createReadStream(it.file),new Transform({transform(chunk,_,cb){
     hash.update(chunk);done+=chunk.length;
     if(Date.now()-last>100){last=Date.now();progress({index,count:items.length,percent:Math.floor(100*done/total),name:it.name})}
     cb(null,chunk);
   }}),fs.createWriteStream(dest,{flags:'wx'}),{signal});
   progress({index,count:items.length,percent:Math.floor(100*done/total),name:'校验 '+it.name});
   const sum=hash.digest('hex'),after=await fsp.stat(it.file);
   if(st.mtimeMs!==after.mtimeMs||st.size!==after.size||(await fsp.stat(dest)).size!==it.size||await digest(dest,signal)!==sum)throw Error('拷贝校验失败 '+it.name);
   r.sha256=sum;
  }
  await fsp.writeFile(path.join(scratch,name+'.stagecue'),JSON.stringify(data));
  await fsp.writeFile(path.join(scratch,'SHA256SUMS.txt'),items.map(({r})=>r.sha256+'  '+r.relative).join('\n')+'\n');
  await fsp.writeFile(path.join(scratch,'README.txt'),'\uFEFF将整个文件夹复制到演出电脑。使用 Xdd ProMax，打开同目录 .stagecue 工程。请保留 Media 目录结构，开演前重新选择扩展屏并确认音频设备。\r\n');
  signal.throwIfAborted();
  let dest=path.join(parent,name+' - Xdd ProMax');
  for(let i=2;fs.existsSync(dest);i++)dest=path.join(parent,name+' - Xdd ProMax ('+i+')');
  await fsp.rename(scratch,dest);
  return {file:path.join(dest,name+'.stagecue'),folder:dest,count:items.length,total};
 }catch(e){await fsp.rm(scratch,{recursive:true,force:true}).catch(()=>{});if(signal.aborted)return null;throw e}
}
module.exports={exportFolder,clean};

async function verifyFolder(file,progress,signal){
 const base=path.dirname(file);
 const origin=path.join(base,'Media');
 const manifest=path.join(base,'SHA256SUMS.txt');
 const stat=await fsp.lstat(manifest).catch(()=>null);
 if(!stat?.isFile()||stat.size>16*1024*1024)throw Error('找不到演出包校验清单。请复制完整演出包。');
 const lines=(await fsp.readFile(manifest,'utf8')).trim().split(/\r?\n/).filter(Boolean);
 if(!(await fsp.lstat(origin)).isDirectory())throw Error('找不到演出包内的 Media 文件夹。');
 if(!lines.length)throw Error('校验清单为空，请重新复制演出包。');
 // The project contains per-file hashes. Also catch a shortened or mismatched manifest.
 const project=JSON.parse(await fsp.readFile(file,'utf8'));
 if(project.portable){
   const expected=new Set();
   const checkRef=obj=>{
     if(obj&&typeof obj==='object'){
       if(typeof obj.sha256==='string'&&typeof obj.relative==='string')expected.add(obj.sha256+'  '+obj.relative);
       else for(const value of Object.values(obj))checkRef(value);
     }
   };
   checkRef(project.media);
   if(expected.size!==lines.length||lines.some(line=>!expected.delete(line)))throw Error('工程与素材校验清单不一致，请重新复制完整演出包。');
 }
 const bad=[];
 for(const [index,line] of lines.entries()){
  signal.throwIfAborted();
  const m=/^([0-9a-f]{64})  Media\/(\d+_[^/\\]+)$/.exec(line);
  if(!m)throw Error('演出包校验清单无效。');
  const dest=path.join(origin,m[2]);
  progress({index:index+1,count:lines.length,name:m[2],percent:100*index/lines.length});
  try{
    if(!(await fsp.lstat(dest)).isFile()||await digest(dest,signal)!==m[1])bad.push(m[2]);
  }catch(e){if(signal.aborted)throw e;bad.push(m[2])}
 }
 return {bad,count:lines.length};
}
module.exports.verifyFolder=verifyFolder;
