'use strict';
const path=require('node:path'),fs=require('node:fs/promises'),{createHash}=require('node:crypto');
const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
module.exports=function install({handle,main,dialog,types,media,drop}){
 const extensions=new Map(['image','video','audio'].flatMap(k=>types[k].map(ext=>[ext,k])));
 handle('collect',async(mode,paths)=>{
   let roots=[];
   if(mode==='drop'){
     if(!Array.isArray(paths)||!paths.every(f=>typeof f==='string'&&path.isAbsolute(f)))throw Error('无效的拖放来源。');
     roots=paths;
   }else{
     const folder=mode==='directory',sounds=mode==='sounds'||mode==='music'||mode==='audioTrack';
     const r=await dialog.showOpenDialog(main(),{title:folder?'导入素材文件夹':mode==='audioTrack'?'添加音轨素材':mode==='visualTrack'?'添加视频或图片':mode==='music'?'添加音乐伴奏（可多选）':sounds?'添加临时音效（可多选）':'添加图片、视频和音频',
        properties:[folder?'openDirectory':'openFile','multiSelections'],
        ...folder?{}:{filters:[mode==='visualTrack'?{name:'视频和图片',extensions:[...types.video,...types.image]}:sounds?{name:mode==='music'?'音乐伴奏':'临时音效',extensions:types.audio}:{name:'图片、视频和音频',extensions:[...extensions.keys()]}]}});
     if(r.canceled)return null;roots=r.filePaths;
   }
   const seen=new Set(),picked=[],faults=[];let skipped=0;
   async function visit(f,rel){
     if(seen.has(f))return;
     seen.add(f);
     let st;
     try{st=await fs.lstat(f)}catch{faults.push(rel+' 无法访问');return}
     if(st.isSymbolicLink()){skipped++;return}
     if(st.isDirectory()){
       if(/\.(app|photoslibrary|bundle|framework|pkg)$/i.test(f)){skipped++;return}
       let children;
       try{children=await fs.readdir(f)}catch{faults.push(rel+' 无法访问');return}
       for(const name of children.sort(collator.compare)){
         if(name.startsWith('.')||name==='__MACOSX')continue;
         await visit(path.join(f,name),path.join(rel,name));
       }
       return;
     }
     const kind=extensions.get(path.extname(f).slice(1).toLowerCase());
     if(!st.isFile()||!kind){skipped++;return}
     if(picked.length>=4000)throw Error('本次超过 4000 份素材，请分批建立工程。');
     try{
       const item=await media(f,kind);
       item.identity=createHash('sha256').update(f).digest('hex');item.rel=rel;
       picked.push(item);
     }catch(e){faults.push(rel+' '+e.message)}
   }
   try{
     for(const f of roots)await visit(f,path.basename(f));
     picked.sort((a,b)=>collator.compare(a.rel,b.rel));
     return {picked,skipped,faults:faults.slice(0,20)};
   }catch(e){await Promise.all(picked.map(i=>drop(i.key)));throw e}
 });
};
