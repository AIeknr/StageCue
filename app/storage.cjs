'use strict';
// File handles and absolute paths stay in the main process.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const identity=file=>createHash('sha256').update(file).digest('hex');
const exists=f=>fsp.lstat(f).catch(e=>{if(e.code!=='ENOENT')throw e;return null});
async function hash(file){
 const h=createHash('sha256');
 for await(const block of fs.createReadStream(file))h.update(block);
 return h.digest('hex');
}
async function folder(file){
 const dir=path.join(path.dirname(file),'Media');
 await fsp.mkdir(dir).catch(e=>{if(e.code!=='EEXIST')throw e});
 if(!(await fsp.lstat(dir)).isDirectory())throw Error('工程的 Media 必须是本地文件夹。');
 return dir;
}
function nameAt(dir,name,i){
 const {name:stem,ext}=path.parse(name);
 const simple=Array.from(stem.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')).slice(0,58).join('')||'Media';
 return path.join(dir,simple+(i>1?' ('+i+')':'')+ext);
}
async function copyInto(row,dir){
 const origin=row.origin||row.file;
 if(path.dirname(row.file)===dir)return row;
 const before=await fsp.stat(row.file);
 if(!before.isFile()||before.size!==row.size)throw Error('素材已改变，请重新导入 '+row.name);
 let digest;
 for(let i=1;;i++){
   const dest=nameAt(dir,row.name,i),st=await exists(dest);
   if(st){
     if(!st.isFile()||st.size!==row.size)continue;
     digest??=await hash(row.file);
     if(await hash(dest)!==digest)continue;
   }else{
     // EXCL keeps an existing file safe even if a second process imports concurrently.
     try{await fsp.copyFile(row.file,dest,fs.constants.COPYFILE_EXCL|fs.constants.COPYFILE_FICLONE)}
     catch(e){if(e.code==='EEXIST')continue;throw e}
     try{
       const after=await fsp.stat(row.file);
       if((await fsp.stat(dest)).size!==before.size||after.mtimeMs!==before.mtimeMs||before.size!==after.size)throw Error('复制期间素材发生变化。');
     }catch(e){await fsp.unlink(dest).catch(()=>{});throw e}
   }
   return {...row,origin,internal:false,file:dest,identity:identity(dest)};
 }
}
async function adopt(entries,keys,project,progress=()=>{}){
 if(!project)throw Error('请先选择工程目录。');
 const unique=[...new Set(keys.filter(Boolean))],changes=[],dir=await folder(project);
 for(const key of unique){
   const row=entries.get(key);
   if(!row)throw Error('素材已关闭，请重试。');
   progress({name:row.name,count:unique.length,index:changes.length+1});
   const next=row.internal?row:await copyInto(row,dir);
   changes.push(next);
 }
 for(const row of changes)if(entries.has(row.key))entries.set(row.key,row);
 return changes.map(({key,identity})=>({key,identity}));
}
function wavHeader(rate,channels,total){
 const h=Buffer.alloc(44),block=channels*3;
 h.write('RIFF');h.writeUInt32LE(36+total,4);h.write('WAVEfmt ',8);
 h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(channels,22);
 h.writeUInt32LE(rate,24);h.writeUInt32LE(rate*block,28);
 h.writeUInt16LE(block,32);h.writeUInt16LE(24,34);h.write('data',36);h.writeUInt32LE(total,40);
 return h;
}
async function writeAll(handle,bytes,position){
 let offset=0;
 while(offset<bytes.length){
   const {bytesWritten}=await handle.write(bytes,offset,bytes.length-offset,position+offset);
   if(!bytesWritten)throw Error('写入音频失败。');
   offset+=bytesWritten;
 }
}
function extraction({entries,catalog,handle,media}){
 const jobs=new Map();
 async function cancel(id){
   const job=jobs.get(id);if(!job)return;
   jobs.delete(id);await job.fd.close().catch(()=>{});await fsp.unlink(job.tmp).catch(()=>{});
 }
 handle('wavStart',async(key,token,rate,channels,frames)=>{
   const row=entries.get(key),project=catalog.lookup(token),bytes=frames*channels*3;
   if(!row||!['audio','video'].includes(row.kind)||!Number.isSafeInteger(rate)||rate<1000||rate>768000||
     !Number.isSafeInteger(channels)||channels<1||channels>32||!Number.isSafeInteger(frames)||frames<=0)
     throw Error('无法分离这条音频。');
   if(bytes>0xffffffff-36)throw Error('WAV 将超过 4 GB，请先分幕再分离。');
   let dir=path.dirname(row.file),fallback=false;
   if(row.internal){
     if(!project)throw Error('请先保存示例副本。');
     dir=await folder(project);fallback=true;
   }else if(row.origin&&row.origin!==row.file){
     // A reopened project is untrusted. Do not write beside an unrelated replacement.
     const st=await exists(row.origin).catch(()=>null);
     if(st?.isFile()&&st.size===row.size&&(!row.restored||await hash(row.origin).catch(()=>null)===await hash(row.file)))dir=path.dirname(row.origin);
     else fallback=true;
   }
   const id=randomUUID(),tmpName='.stagecue-'+id+'.partial';
   let fd;
   try{fd=await fsp.open(path.join(dir,tmpName),'wx')}
   catch(e){
     if(!project)throw e;
     fallback=true;dir=await folder(project);fd=await fsp.open(path.join(dir,tmpName),'wx');
   }
   jobs.set(id,{tmp:path.join(dir,tmpName),dir,fd,rate,channels,bytes,used:0,fallback,project,name:path.parse(row.name).name+' - 分离音频.wav'});
   return id;
 });
 handle('wavWrite',async(id,bytes)=>{
   const j=jobs.get(id);
   if(!j||!(bytes instanceof Uint8Array)||bytes.length>4194304||j.used+bytes.length>j.bytes)throw Error('分离音频数据无效。');
   await writeAll(j.fd,bytes,44+j.used);j.used+=bytes.length;
 });
 handle('wavCancel',cancel);
 handle('wavFinish',async id=>{
   const j=jobs.get(id);
   if(!j)throw Error('分离任务已取消。');
   try{
    if(j.used!==j.bytes)throw Error('音频不完整。');
    await writeAll(j.fd,wavHeader(j.rate,j.channels,j.bytes),0);await j.fd.sync();await j.fd.close();
    let dest;
    for(let i=1;;i++){
      dest=nameAt(j.dir,j.name,i);
      try{
        try{await fsp.link(j.tmp,dest)}
        catch(e){if(e.code==='EEXIST')continue;await fsp.copyFile(j.tmp,dest,fs.constants.COPYFILE_EXCL)}
        break;
      }catch(e){if(e.code!=='EEXIST')throw e}
    }
    const info=await media(dest,'audio');
    info.duration=j.bytes/(3*j.channels*j.rate);
    if(j.project){
      try{[info.identity]=(await adopt(entries,[info.key],j.project)).map(e=>e.identity)}
      catch(e){entries.delete(info.key);throw Error('WAV 已保存在 '+dest+'，复制到工程失败。'+e.message)}
    }
    return {info,fallback:j.fallback};
   }finally{await cancel(id)}
 });
 return {active:()=>jobs.size>0,clear:()=>Promise.all([...jobs.keys()].map(cancel))};
}
module.exports={adopt,copyInto,extraction,wavHeader,folder};
