// At most one decoder request in flight and one latest pointer target.
// Incoming mouse moves do not invalidate completed frames in the same clip.
export function makeScrubber({read,display,nearby,valid}){
 let session=0,working=false,waiting=null,current=null,proxy=null,settle;
 function cancel(){
   session++;waiting=current=proxy=null;clearTimeout(settle);
 }
 async function drain(){
   if(working)return;
   working=true;
   try{
    while(waiting){
      const item=waiting;waiting=null;
      const {src,at,quality,serial}=item;
      try{
        const frame=await read(src,at,quality);
        if(serial!==session||!valid(src)||!current)continue;
        // Never paint a decoded frame over a newer shot or after the pointer reverses.
        if(item.cue!==current.cue||item.part!==current.part||item.sweep!==current.sweep)continue;
        if(item.proxy!==current.proxy&&current.proxy)continue;
        if(quality===undefined&&at!==current.at)continue;
        display(frame);
      }catch{/* The full-resolution release seek reports persistent media errors. */}
    }
   }finally{working=false}
 }
 function move(src,at,cue){
   if(current?.at===at&&src===current.src)return;
   const part=src.parts?.find(p=>at>=p.a&&at<p.b);
   const direction=current?Math.sign(at-current.at):0;
   const reverse=direction&&current?.direction&&direction!==current.direction;
   const sweep=(current?.sweep||0)+(reverse?1:0);
   const img=nearby(src,at,cue);
   if(img&&img!==proxy)display(img);
   proxy=img;
   current={src,at,cue,part,direction,sweep,serial:session,proxy};
   waiting={...current,quality:720};
   drain();clearTimeout(settle);
   settle=setTimeout(()=>{
    if(current&&valid(src)){waiting={...current};drain()}
   },120);
 }
 return {move,cancel};
}
