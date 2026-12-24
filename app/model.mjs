export const colors=['#4464b9','#8652be','#197e83','#386bcb','#b46232','#a74d76','#70783b','#995682'];
export const fmt=n=>String(n).padStart(2,'0');
export function short(n){
 const m=Math.floor(n/60);
 return (m>=60?fmt(Math.floor(m/60))+':':'')+fmt(m%60)+':'+fmt(Math.floor(n%60));
}
export function tc(t,fps=25){
 const base=Math.round(fps)||25;
 // Non-drop layout, real frame index for fractional rates.
 const n=Math.max(0,Math.round(t*fps));
 const secs=Math.floor(n/base);
 return (secs<3600?'00:':'')+short(secs)+':'+fmt(n%base);
}
export function seconds(s,fps=25){
 const str=String(s).trim().replace(/[,，]/,'.').replace(/[：;]/g,':');
 if(!/^\d+(?::\d+){0,3}(?:\.\d+)?$/.test(str))return NaN;
 const a=str.split(':').map(Number);let f=0;
 if(a.length===4){
   f=a.pop();if(f>=Math.round(fps)||!Number.isInteger(f))return NaN;
   return (a.reduce((x,y)=>60*x+y,0)*Math.round(fps)+f)/fps;
 }
 return a.reduce((x,y)=>60*x+y,0);
}
export function scene(a,b,i,title=''){
 return {id:i,name:title||'第 '+fmt(i+1)+' 幕',a,b,actor:'舞监',line:'收到舞监指令后切入',trigger:'动作完成',end:'hold',color:colors[i%colors.length]};
}
export function validate(scenes,duration,fps){
 if(!Array.isArray(scenes)||!scenes.length||scenes.length>4000)throw Error('请保留 1 到 4000 幕。');
 const ordered=[...scenes].sort((a,b)=>a.a-b.a);
 const ids=new Set();
 for(let i=0;i<ordered.length;i++){
   const c=ordered[i];
   if(![c.a,c.b].every(Number.isFinite)||c.a<0||c.b>duration+.0001||c.b-c.a<.8/fps)throw Error('时间范围无效，请检查「'+String(c.name).slice(0,20)+'」。');
   if(i&&ordered[i-1].b>c.a+.000001)throw Error('「'+c.name+'」与相邻片段重叠，请先调整边界。');
   if(!Number.isSafeInteger(c.id)||c.id<0||ids.has(c.id)||!['auto','hold','black'].includes(c.end)||!['台词开始','台词结束','动作完成'].includes(c.trigger)||![c.name,c.actor,c.line].every(v=>typeof v==='string'&&v.length<500)||!/^#[a-f0-9]{6}$/i.test(c.color))throw Error('场次设置格式错误。');
   ids.add(c.id);
 }
 return scenes;
}
export function groupAudio(db,gap=.7,limit='auto',duration=db.length/100){
 let histogram=new Uint32Array(101);
 for(const x of db)histogram[x]++;
 function pct(p){let n=0;for(let i=0;i<=100;i++){n+=histogram[i];if(n>=db.length*p)return i-100}return 0}
 const loud=pct(.96),floor=pct(.16);
 const gate=limit==='auto'?Math.max(-56,Math.min(-27,loud-12,Math.max(floor+10,loud-32))):Number(limit);
 const parts=[];let first=-1,last=-1,hits=0;
 function flush(){
   if(first>=0&&hits>=2)parts.push([Math.max(0,(first-5)/100),Math.min(duration,(last+1+Math.min(12,gap*30))/100)]);
   first=last=-1;hits=0;
 }
 for(let i=0;i<db.length;i++){
    if(db[i]>=gate+100-(first<0?0:4)){if(first===-1)first=i;last=i;hits++}
    else if(last>=0&&i-last>=Math.round(gap*100))flush();
 }
 flush();
 return {gate,parts};
}
export function peaks(db){
 const bins=Math.min(65000,db.length);
 const w=new Uint8Array(bins);
 for(let i=0;i<db.length;i++){
   const j=Math.floor(i*bins/db.length);w[j]=Math.max(w[j],db.amplitude?Math.min(100,Math.round(100*Math.sqrt(db.amplitude[i]))):Math.round(100*Math.pow(Math.max(0,(db[i]-33)/67),2)));
 }
 return Array.from(w);
}
export function cutList(edges,duration,threshold=.175,min=.6){
 const pending=[];
 for(const [t,d] of edges){
   if(t<min||duration-t<min||d<threshold)continue;
   let last=pending.at(-1);if(!last||t-last[0]>=min)pending.push([t,d]);else if(last[1]<d)pending[pending.length-1]=[t,d];
 }
 return [0,...pending.map(([t])=>t),duration];
}
export function bind(bounds,segments,duration,mode,db,audioEnd,fps,gate){
 if(mode==='audio')return segments.map(([a,b],i)=>scene(a,b,i));
 if(mode==='one')return [scene(0,duration,0)];
 return bounds.slice(1).map((end,i)=>{
  const a=bounds[i];let b=end;
  if(mode!=='fixed'){
    let last=Math.min(db.length-1,Math.floor(end*100)-1);
    while(last>=Math.ceil(a*100)&&db[last]<Math.max(26,gate+96))last--;
    const tail=(last+1)/100;
    if(tail>a+.06&&end-tail>.22)b=Math.min(end,Math.ceil((tail+.08)*fps-.00001)/fps);
    if(audioEnd>a+1/fps&&audioEnd<b)b=audioEnd;
  }
  return scene(a,b,i);
 });
}
function fields(s){
 const sep=s.includes('\t')?'\t':s.includes(',')?',':s.includes('|')?'|':null;
 if(!sep)return s.split(/\s+/);
 let a=[],v='',q=false;
 for(let i=0;i<s.length;i++){
   if(s[i]==='"'){if(q&&s[i+1]==='"'){v+='"';i++}else q=!q}
   else if(!q&&s[i]===sep){a.push(v.trim());v=''}else v+=s[i];
 }
 a.push(v.trim());return a;
}
export function markers(text,duration,fps,db,gate=-46){
 const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 let raw=[],last=null;
 if(lines.some(s=>s.includes('-->'))){
   lines.forEach((s,i)=>{
     if(!s.includes('-->'))return;
     const [a,b]=s.split('-->').map(x=>seconds(x.trim().split(/\s/)[0],fps));
     raw.push({...scene(a,b,raw.length),line:lines[i+1]||''});
   });
 }else for(let i=0;i<lines.length;i++){
    if(lines[i].startsWith('#'))continue;
    const f=fields(lines[i]);
    if(/^(start|in|time|入点|时间|开始|开始时间|起点)$/i.test(f[0]))continue;
    if(/^(GO|HOLD)$/i.test(f[0]))[f[0],f[1]]=[f[1],f[0]];
    let a=seconds(f[0],fps);
    if(!Number.isFinite(a))throw Error('标记第 '+(i+1)+' 行的起点格式无法识别。');
    if(/^HOLD$/i.test(f[1])){
       if(!last||last.b!==null)throw Error('停点需要有对应的 GO 入点。');
       last.b=a;continue;
    }
    const end=seconds(f[1],fps),hasEnd=Number.isFinite(end);
    const title=hasEnd||/^GO$/i.test(f[1])||!f[1]?f[2]:f[1];
    last=scene(a,hasEnd?end:null,raw.length,title);
    if(f[3])last.actor=f[3];if(f[4])last.line=f[4];if(f[5])last.end=f[5].toLowerCase();if(f[6])last.trigger=f[6];
    raw.push(last);
 }
 const order=raw.slice().sort((a,b)=>a.a-b.a);
 order.forEach((c,i)=>{
    if(c.b==null){
      const next=order[i+1]?.a??duration;
      c.b=db?bind([c.a,next],[],duration,'picture',db,0,fps,gate)[0].b:next;
    }
    if(c.b>duration&&c.b-duration<1/fps)c.b=duration;
 });
 return validate(raw,duration,fps);
}
export function csv(scenes){
 const quote=v=>{
   let s=String(v).replace(/[\r\n]+/g,' ');
   if(/^\s*[=+\-@]/.test(s))s="'"+s;
   return '"'+s.replace(/"/g,'""')+'"';
 };
 return ['开始,停点,场名,角色,触发提示,结束动作,切换时机',...scenes.map(c=>[c.a.toFixed(6),c.b.toFixed(6),c.name,c.actor,c.line,c.end,c.trigger].map(quote).join(','))].join('\r\n');
}
