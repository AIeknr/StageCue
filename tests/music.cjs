// Only this test harness supplies a second display descriptor and replaces file pickers.
// The actual window, IPC bridge, compositor, media decoding and playback come from the application.
const {app,screen,BrowserWindow,dialog}=require('electron'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const folder=process.env.STAGE_TEST||fs.mkdtempSync(path.join(require('node:os').tmpdir(),'stagecue-check-'));
fs.mkdirSync(folder,{recursive:true});app.setPath('userData',fs.mkdtempSync(path.join(folder,'user-')));
const trace=(...args)=>console.log('TEST',...args),sleep=n=>new Promise(r=>setTimeout(r,n));
const assets=path.resolve(__dirname,'../app/assets');const doc=path.join(folder,'test.stagecue');
const getFile=k=>path.join(assets,'Christmas.'+k);
let win,out,second=true,trigger=false,errors=[];
app.on('browser-window-created',(_,w)=>{
  w.webContents.on('console-message',e=>{trace('web',e.message?.slice(0,250));if(e.level==='error')errors.push(e.message)});
  if(win){out=w;return}
  win=w;w.webContents.once('did-finish-load',()=>{w.setSize(1600,1000);w.show();test().then(()=>{trace('PASS');app.exit(0)}).catch(e=>{trace('FAIL',e.stack);app.exit(1)})});
});
const run=s=>win.webContents.executeJavaScript(s,true);
const check=async(s,v)=>{const value=await run(s);assert.deepEqual(value,v,s+' got '+JSON.stringify(value))};
const click=async id=>{await run('document.getElementById("'+id+'").click()');await sleep(90)};
const key=async k=>{await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:'+JSON.stringify(k)+'}))');await sleep(130)};
async function waitFor(s,ms=7000){
 let t=Date.now();while(!await run(s)){
   if(Date.now()-t>ms)throw Error('Timeout '+s+' '+await run("document.body.innerText.slice(-350)"));
   await sleep(100);
 }
}
async function shot(tag){fs.writeFileSync(path.join(folder,tag+'.png'),(await win.webContents.capturePage()).toPNG())}
async function test(){
 await waitFor("document.getElementById('rootPath').textContent.length>0");
 win.setContentSize(1913,1000);await click('homeSample');await waitFor("!!document.querySelector('#preview .ready')",15000);
 const dir=fs.mkdtempSync(path.join(folder,'music-')),work=path.join(dir,'local'),dest=path.join(dir,'travel');
 fs.mkdirSync(work);fs.mkdirSync(dest);
 const a=path.join(work,'01 开场.wav'),b=path.join(work,'02 幕间.mp3'),c=path.join(work,'03 返场.wav');
 fs.copyFileSync(getFile('wav'),a);fs.copyFileSync(path.join(assets,'effects.mp3'),b);fs.copyFileSync(getFile('wav'),c);
 let open=doc,repairs=0;
 dialog.showOpenDialog=async(w,o)=>{
   if(o.title.includes('链接')){repairs++;return {canceled:true}}
   if(o.title.includes('伴奏'))return {canceled:false,filePaths:[b,a]};
   return {canceled:false,filePaths:[o.title.includes('演出包')?dest:open]};
 };
 dialog.showSaveDialog=async()=>({canceled:false,filePath:doc});
 const val=key=>run('document.getElementById("'+key+'").textContent');
 const status=x=>waitFor('document.querySelector("#music").dataset.status==="'+x+'"');
 const seekTo=async n=>run('(()=>{const el=document.querySelector("#musicSeek");el.value='+n+';for(const k of ["input","change"])el.dispatchEvent(new Event(k,{bubbles:true}))})()');
 const pos=()=>run('Number(document.querySelector("#musicSeek").value)');
 await click('musicAdd');await waitFor("document.querySelectorAll('.musicRow').length===2");
 assert.equal(await val('musicName'),'01 开场');
 assert.equal(await val('musicDuration'),'01:00');assert.equal(await val('musicLeft'),'剩余 01:00');
 await status('stopped');
 win.webContents.debugger.attach('1.3');
 const p=await run('(()=>{const b=document.getElementById("musicList").getBoundingClientRect();return {x:Math.round(b.left+40),y:Math.round(b.bottom-15)}})()');
 const data={items:[],files:[c],dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await win.webContents.debugger.sendCommand('Input.dispatchDragEvent',{type,...p,data});
 await waitFor("document.querySelectorAll('.musicRow').length===3");
 const hasSpace=()=>run(`['music','musicPlayer','musicList','.musicControls','.musicTimes','.musicVolume'].filter(id=>{
   const el=id[0]==='.'?document.querySelector(id):document.getElementById(id);
   return el.scrollWidth>el.clientWidth+3||el.clientHeight<13;
 })`);
 await check('document.querySelector("#music").offsetLeft>document.querySelector("#preview").offsetLeft',true);
 await click('musicPlay');await status('playing');await sleep(1190);
 assert((await pos())>1);
 assert.notEqual(await val('musicLeft'),'剩余 01:00');
 await check("document.querySelector('#program .mstate').textContent",'尾帧定格');
 await click('musicPlay');await status('paused');const hold=await pos();await sleep(430);assert.equal(await pos(),hold);
 await seekTo(18.2);await status('paused');assert.equal(await val('musicTime'),'00:18');
 await click('musicPlay');await status('playing');await key(' ');
 await waitFor("document.querySelector('#program h2').textContent==='风雪之夜'");
 await sleep(275);assert((await pos())>18.4);await key('p');await status('playing');
 await run('document.getElementById("musicGain").value=56;document.getElementById("musicGain").dispatchEvent(new Event("input"))');
 await click('musicMute');await check('document.getElementById("musicMute").getAttribute("aria-pressed")','true');await click('musicMute');
 await click('musicMode');await sleep(100);await shot('playlist');
 const moveRow=async(i,j)=>run(`(()=>{
   const rows=document.querySelectorAll('.musicRow'),dataTransfer=new DataTransfer();
   for(const [n,type] of [[${i},'dragstart'],[${j},'dragover'],[${j},'drop']])
     rows[n].dispatchEvent(new DragEvent(type,{dataTransfer,bubbles:true,cancelable:true}));
 })()`);
 const base=await pos();
 await moveRow(0,2);await sleep(140);
 await check('document.querySelector(".musicRow.picked").dataset.track','2');
 assert((await pos())>base);assert.equal(await val('musicName'),'01 开场');
 await moveRow(2,0);await status('playing');
 await check('document.querySelector(".musicRow.picked").dataset.track','0');
 trace('drag reorders playlist without resetting active track');
 trace('multi-file import, native drop, independent cue & music, clock, pause, seek, gain, mute OK');
 await seekTo(59.5);await waitFor("document.querySelector('#musicName').textContent==='02 幕间'");await status('playing');
 await click('musicMode');const length=await run('Number(document.querySelector("#musicSeek").max)');
 await seekTo(length-.48);await sleep(1200);await status('playing');assert((await pos())<2);assert.equal(await val('musicName'),'02 幕间');
 await click('musicMode');await seekTo(length-.42);await status('ended');
 assert.equal(await val('musicLeft'),'剩余 00:00');
 await click('musicPrev');await status('stopped');assert.equal(await pos(),0);
 await click('musicNext');await status('stopped');await click('musicPlay');await status('playing');
 await key('s');await status('stopped');assert.equal(await pos(),0);
 await click('musicPlay');await status('playing');await click('modeEdit');await status('paused');
 await click('modeShow');await click('musicStop');await status('stopped');
 await run('document.querySelectorAll(".musicRemove")[2].click()');await click('binToggle');
 assert((await val('binCount')).includes('1 未添加'));await click('binClose');
 await click('musicMode');
 for(const [w,h] of [[880,540],[1060,670],[1280,720],[1440,825],[1920,1080]]){
   win.setContentSize(w,h);await sleep(240);assert.deepEqual(await hasSpace(),[],'overflow '+w);
   if(w===880)await shot('compact');
 }
 trace('single stop, continuous, repeat, emergency stop, edit isolation, five sizes OK');
 await click('save');await waitFor("!document.getElementById('projectName').textContent.startsWith('•')");
 const saved=JSON.parse(fs.readFileSync(doc));assert.equal(saved.media.music.tracks.length,2);assert.equal(saved.media.music.level,.56);
 await click('filemenu');await run('document.querySelector("[data-act=travel]").click()');await click('ok');
 await waitFor('!!document.getElementById("travelReveal")',30000);await click('ok');
 const pack=path.join(dest,fs.readdirSync(dest)[0]),moved=path.join(dir,'播放电脑');
 fs.renameSync(pack,moved);fs.renameSync(work,work+'-away');
 open=path.join(moved,fs.readdirSync(moved).find(n=>n.endsWith('.stagecue')));
 const dataOut=JSON.parse(fs.readFileSync(open));assert(!JSON.stringify(dataOut).includes(work));assert.equal(dataOut.media.music.tracks.length,2);assert.equal(dataOut.media.bin.length,0);
 await click('filemenu');await run('document.querySelector("[data-act=open]").click()');
 await waitFor("document.querySelector('#program .mstate').textContent==='首帧待命'",16000);assert.equal(repairs,0);
 assert.equal(await val('musicMode'),'顺序播');assert.equal(await val('musicPercent'),'56%');assert.equal(await val('musicCount'),'2');
 await status('stopped');await click('musicPlay');await status('playing');await sleep(260);assert((await pos())>.15);
 await click('musicStop');await click('filemenu');await run('document.querySelector("[data-act=check]").click()');
 await waitFor('!!document.getElementById("verifyOk")',18000);
 trace('portable show moved with original files offline, playlist, volume, mode and playback verified');
 assert.deepEqual(errors,[]);
}
setTimeout(()=>{trace('watchdog');app.exit(3)},120000);
require(process.env.STAGE_PACKAGED?path.resolve(process.env.STAGE_PACKAGED):'../app/main.cjs');
