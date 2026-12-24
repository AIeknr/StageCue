const {app,dialog}=require('electron'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const dir=process.env.INTAKE_TEST||fs.mkdtempSync(path.join(os.tmpdir(),'sc-in-')),fixtures=path.resolve(process.env.INTAKE_FIXTURES||'fixtures');
fs.mkdirSync(dir,{recursive:true});app.setPath('userData',dir);
const root=fs.mkdtempSync(path.join(dir,'files-')),project=path.join(root,'试演','试演.stagecue');
let w;const run=js=>w.webContents.executeJavaScript(js,true);
const wait=t=>new Promise(r=>setTimeout(r,t));
const click=async id=>{await run('document.querySelector('+JSON.stringify(id)+').click()');await wait(130)};
const until=async (test,n=120)=>{for(let i=0;i<n;i++){if(await run(test))return;await wait(100)}throw Error(test+' '+await run("document.body.innerText.slice(-520)"))};
async function shot(name){await wait(175);fs.writeFileSync(path.join(dir,name+'.png'),(await w.webContents.capturePage()).toPNG())}
const dims=async(x,y)=>{w.setContentSize(x,y);await wait(180)};
const set=async (key,v)=>run('(()=>{let x=document.getElementById("'+key+'");x.value='+JSON.stringify(v)+';x.dispatchEvent(new Event("change",{bubbles:true}))})()');
const say=(...args)=>console.log('INGEST',...args);
const textOf=async sel=>run('document.querySelector('+JSON.stringify(sel)+').textContent');
const pixel=()=>run('Array.from(document.querySelector("#pgmFrame canvas").getContext("2d").getImageData(100,80,1,1).data)');
const readProject=()=>JSON.parse(fs.readFileSync(project));
const key=async k=>{await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:'+JSON.stringify(k)+'}))');await wait(240)};

const modKey=async(k,m={})=>{await run('window.dispatchEvent(new KeyboardEvent("keydown",'+JSON.stringify({key:k,...m})+'))');await wait(220)};
async function drop(selector,files,xp=.5){
 if(!w.webContents.debugger.isAttached())w.webContents.debugger.attach('1.3');
 const {x,y}=await run('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');el.scrollIntoView({block:"nearest"});const b=el.getBoundingClientRect();return {x:Math.floor(b.left+b.width*'+xp+'),y:Math.floor(b.top+b.height*.5)}})()');
 const data={items:[],files,dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await w.webContents.debugger.sendCommand('Input.dispatchDragEvent',{type,x,y,data});
 await wait(400);
}
async function test(){
 await until('!!document.querySelector("#rootPath").textContent');await dims(1550,958);
 const work=path.join(root,'scratch'),dest=path.join(root,'handoff');
 fs.mkdirSync(work);fs.mkdirSync(dest);
 const v=path.join(work,'正片.mp4'),audio=path.join(work,'音效.wav'),pic=path.join(work,'插图.png'),other=path.join(work,'未用.jpg');
 for(const [src,f] of [['long/twenty.mp4',v],['mixed/02.wav',audio],['mixed/02.png',pic],['mixed/sub/12.jpg',other]])fs.copyFileSync(path.join(fixtures,src),f);
 const outside=path.join(work,'完整.wav');fs.copyFileSync(path.join(fixtures,'long/long.wav'),outside);
 let openAt=project,repairs=[];
 dialog.showOpenDialog=async(_,o)=>{
  const s=o.title;
  if(s.includes('重新链接')){repairs.push(s);return {canceled:true}}
  return {canceled:false,filePaths:[s.includes('存放目录')?root:s.includes('演出包')?dest:s.includes('视频')?v:s.includes('音轨')?outside:openAt]};
 };
 await click('#homeNew');await click('#newRoot');await set('newName','试演');await click('#ok');
 await until('!!document.querySelector("#addFolder")');await click('#movieTab');await click('#pick-video');await click('#pick-audio');
 await set('strategy','one');await click('#ok');await until("document.querySelector('#ok')?.textContent==='载入 1 幕'",600);
 await run('document.querySelector("#cutRange").value=240;document.querySelector("#cutRange").dispatchEvent(new Event("input"))');
 await key('m');await until('!!document.querySelector("#mkName")');await set('mkName','第二幕');await set('mkActor','场记');await set('mkLine','进场');await shot('mark');await click('#mkAccept');
 await until("document.querySelector('#ok')?.textContent==='载入 2 幕'");
 await click('#ok');await until("document.querySelector('#veil').hidden");
 assert.equal(readProject().scenes[1].a,240);assert.equal(readProject().scenes[1].line,'进场');
 assert.equal(await run('document.querySelectorAll("#fx button.empty").length'),4);
 await key('1');assert.equal(await run('document.querySelectorAll("#fx .playing").length'),0);
 say('manual cue and no example FX OK');
 await click('#modeEdit');
 await until('document.querySelectorAll(".stripImage").length>4');
 const wheel=async meta=>run('(()=>{const v=document.querySelector("#scroll");v.dispatchEvent(new WheelEvent("wheel",{bubbles:true,cancelable:true,clientX:v.getBoundingClientRect().left+v.clientWidth*.27,deltaY:-115,'+meta+':true}));return [v.scrollLeft,v.clientWidth,document.getElementById("lane").clientWidth]})()');
 let start=await wheel('metaKey'),then=await wheel('ctrlKey');
 assert(then[2]>start[2]);assert(Math.abs((then[0]+.27*then[1])/then[2]-.27)<.003);
 for(let i=0;i<4;i++)await wheel('metaKey');
 await until('!!document.querySelector(".wav canvas[data-quality=detail]")',450);
 await until('document.querySelectorAll(".stripImage[style*=background-image]").length>=4',240);
 const samples=await run('Array.from(document.querySelectorAll(".stripImage"),n=>n.dataset.at)');
 assert(new Set(samples).size>3);say('wheel anchor, sampled thumbnails and fine waveform OK');
 await click('#zoomReset');
 await run('document.getElementById("lane").dispatchEvent(new MouseEvent("click",{clientX:document.querySelector("#lane").getBoundingClientRect().left+document.querySelector("#lane").clientWidth*.53,bubbles:true}))');
 await wait(200);await click('#setCover');await click('#save');await wait(250);
 const first=readProject();assert(first.scenes[1].cover>610);assert.equal(first.scenes[1].a,240);
 await click('#prefs');await set('keyProfile','Premiere Pro');await click('[data-action=cover]');await key('t');await shot('keys');await click('#ok');
 await modKey('k',{metaKey:true});assert.equal(await textOf('#total'),'03');await click('#undo');assert.equal(await textOf('#total'),'02');await click('#redo');assert.equal(await textOf('#total'),'03');await click('#undo');assert.equal(await textOf('#total'),'02');
 say('manual cover, presets, undo/redo OK');
 await click('#modeShow');await drop('#f0',[audio]);await until('document.querySelector("#f0").textContent.includes("音效")');
 await key('1');assert(await run('document.getElementById("f0").classList.contains("playing")'));await key('1');
 await click('#soundboard');await run('document.querySelector("#fxV0").value=63;document.querySelector("#fxV0").dispatchEvent(new Event("input"))');await click('#ok');
 await click('#binToggle');await drop('#mediaBin',[other]);await until('document.querySelector("#binCount").textContent.includes("1 未添加")');
 await set('binFilter','unused');assert.equal(await run('document.querySelectorAll(".binCard").length'),1);await set('binFilter','all');
 await shot('bin');await click('.binCard [data-find]');await click('[data-where="1"]');
 assert.equal(await textOf('#editNumber'),'CUE 02');
 await click('#zoomReset');await drop('#scroll',[pic],.18);
 await until('document.querySelector("#total").textContent==="03"&&document.querySelector("#veil").hidden',550);
 await click('#save');await wait(300);const assembled=readProject();
 assert.equal(assembled.scenes[1].name,'插图');assert.equal(assembled.scenes[2].a,245);assert.equal(assembled.scenes[2].cover,first.scenes[1].cover+5);
 assert.equal(assembled.media.parts[2].offset,240);
 await click('#undo');assert.equal(await textOf('#total'),'02');await click('#redo');assert.equal(await textOf('#total'),'03');
 await click('#save');await wait(280);
 say('real file drops, bin locate, ripple insertion and undo OK');
 const travel=async include=>{
  await click('#filemenu');await click('[data-act=travel]');if(include)await click('#withUnused');await click('#ok');
  await until('!!document.getElementById("travelReveal")',300);await click('#ok');
 };
 await travel(false);await travel(true);
 const all=fs.readdirSync(dest);assert.equal(all.length,2);
 const packs=all.map(n=>path.join(dest,n));packs.sort((a,b)=>fs.readdirSync(path.join(a,'Media')).length-fs.readdirSync(path.join(b,'Media')).length);
 assert.equal(fs.readdirSync(path.join(packs[0],'Media')).length,4);
 assert.equal(fs.readdirSync(path.join(packs[1],'Media')).length,5);
 const ready=path.join(root,'播放机');fs.renameSync(packs[1],ready);fs.renameSync(work,work+'-offline');openAt=path.join(ready,'试演.stagecue');
 const data=JSON.parse(fs.readFileSync(openAt));assert(!JSON.stringify(data).includes(work));assert.equal(data.media.fxPrefs[0].gain,.63);
 await click('#filemenu');await click('[data-act=open]');await until('document.getElementById("desk").dataset.mode==="show"&&document.querySelector("#program h2").textContent==="第 01 幕"');
 assert.equal(repairs.length,0);
 await key(' ');assert((await pixel())[0]>200);await key(' ');assert((await pixel())[0]>200);await key(' ');assert((await pixel())[2]>200);
 await key('1');assert(await run('document.getElementById("f0").classList.contains("playing")'));
 await key('s');await click('#binToggle');assert((await textOf('#binCount')).includes('1 未添加'));
 await click('#filemenu');await click('[data-act=check]');await until('!!document.getElementById("verifyOk")');await click('#ok');
 say('verified playback on isolated moved project + effect, at',ready);
 await click('#binClose');await click('#focusCue');await click('#more');await click('#more');await click('#more');await click('#more');await click('#more');
 await until('!!document.querySelector(".wav canvas[data-quality=detail]")',300);await shot('fineShow');
 say('PASS');
}

app.once('browser-window-created',(_,win)=>{
 w=win;w.webContents.on('console-message',e=>{if(e.level==='error')console.error('WEB ERROR',e.message)});
 w.webContents.once('did-finish-load',()=>test().then(()=>app.exit(0)).catch(async e=>{console.error('FAIL',e);await shot('fail');app.exit(1)}));
});
setTimeout(()=>{console.log('INGEST TIMEOUT');app.exit(1)},230000);
require(process.env.STAGE_PACKAGED?path.resolve(process.env.STAGE_PACKAGED):'../app/main.cjs');
