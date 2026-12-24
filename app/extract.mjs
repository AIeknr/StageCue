import {AudioBufferSink} from './vendor/media.mjs';
import {source} from './media.mjs';

// Keep the timestamp of the first sample, including leading silence and source edits.
// Stream 24-bit PCM to a temporary file, never hold a decoded show in RAM.
export async function extract(file,offset,length,token,signal,progress){
 const src=await source(file.kind==='video'?file:null,file.kind==='audio'?file:null);
 let id;
 try{
   if(!src.at||src.audioEnd<=offset)throw Error('这段素材没有可分离的音频。');
   const duration=Math.min(length??src.audioEnd,src.audioEnd-offset);
   let frames,rate,channels,written=0,bytes,used=0;
   const flush=async()=>{
     signal.throwIfAborted();
     if(used)await host.wavWrite(id,bytes.slice(0,used));
     used=0;progress(Math.min(100,Math.floor(written/frames*100)));
   };
   const pad=async n=>{
     while(written<n){
       const count=Math.min(n-written,(bytes.length-used)/(channels*3));
       bytes.fill(0,used,used+count*channels*3);used+=count*channels*3;written+=count;
       if(used===bytes.length)await flush();
     }
   };
   for await(const {buffer,timestamp} of new AudioBufferSink(src.at).buffers(offset,offset+duration)){
     signal.throwIfAborted();
     if(!id){
       rate=buffer.sampleRate;channels=buffer.numberOfChannels;
       frames=Math.round(duration*rate);
       id=await host.wavStart(file.key,token,rate,channels,frames);
       bytes=new Uint8Array(3*channels*Math.floor(262144/(channels*3)));
     }
     if(buffer.sampleRate!==rate||buffer.numberOfChannels!==channels)throw Error('音轨格式在片段中发生变化，请先分幕。');
     const at=Math.round((timestamp-offset)*rate);
     if(at>written)await pad(Math.min(at,frames));
     const data=Array.from({length:channels},(_,j)=>buffer.getChannelData(j));
     for(let i=Math.max(0,written-at);i<buffer.length&&written<frames;i++,written++){
       if(used===bytes.length)await flush();
       for(const ch of data){
         const value=Math.min(8388607,Math.max(-8388608,Math.round(ch[i]*8388608)));
         bytes[used++]=value;bytes[used++]=value>>8;bytes[used++]=value>>16;
       }
     }
   }
   if(!id)throw Error('这个范围没有可读取的音频。');
   await pad(frames);await flush();signal.throwIfAborted();
   const result=await host.wavFinish(id);id=null;return result;
 }finally{src.dispose();if(id)await host.wavCancel(id)}
}
