'use strict';
const path=require('node:path');
module.exports=({handle,catalog,stamp,textFile,resolveRef})=>{
 const valid=img=>typeof img==='string'&&img.length<300000&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(img);
 handle('recentShot',async file=>{
   const row=catalog.recent(file);
   if(!row)throw Error('工程不在最近列表中。');
   const key=await stamp(file);
   if(key===row.preview?.stamp&&valid(row.preview.image))return row.preview;
   const doc=JSON.parse(await textFile(file));
   if(doc.version!==2||!doc.scenes?.length)return null;
   const cue=doc.scenes[0],time=cue.cover>=cue.a&&cue.cover<cue.b?cue.cover:cue.a,m=doc.media;
   let start=0,item={visual:m.video};
   for(const p of m.parts||[]){
    if(time<start+p.duration-1e-7){item=p;break}
    start+=p.duration;
   }
   let at=Math.max(0,time-start+(item.offset||0));
   for(const t of m.mix?.tracks||[]){
    if(t.kind!=='video'||t.hidden)continue;
    const c=t.clips.find(c=>time>=c.a&&time<c.a+c.duration);
    if(c){item={visual:c.file,kind:c.kind};at=time-c.a+c.offset}
   }
   const meta={stamp:key,count:doc.scenes.length,duration:doc.scenes.reduce((s,c)=>s+c.b-c.a,0)};
   if(!item.visual)return {...meta,audio:true,wave:Array.isArray(doc.wave)?doc.wave.slice(0,65000):[]};
   const visual=await resolveRef(item.visual,item.kind==='image'?'image':'video',path.dirname(file),true);
   if(!visual)throw Error("素材离线");
   return {...meta,at,visual};
 });
 handle('cacheShot',async(file,key,image)=>{
   const row=catalog.recent(file);
   if(!row||!valid(image)||key!==await stamp(file))return;
   const doc=JSON.parse(await textFile(file));
   row.preview={stamp:key,image,count:doc.scenes.length,duration:doc.scenes.reduce((s,c)=>s+c.b-c.a,0)};
   await catalog.persist();
 });
};
