// Only this test harness supplies a second display descriptor and replaces file pickers.
// The actual window, IPC bridge, compositor, media decoding and playback come from the application.
const {app,screen,BrowserWindow,dialog}=require('electron'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const folder=process.env.STAGE_TEST||fs.mkdtempSync(path.join(require('node:os').tmpdir(),'stagecue-check-'));
fs.mkdirSync(folder,{recursive:true});app.setPath('userData',fs.mkdtempSync(path.join(folder,'user-')));
const trace=(...args)=>console.log('DUAL',...args),sleep=n=>new Promise(r=>setTimeout(r,n));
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
 const title='#program h2',state='#program .mstate';
 const text=selector=>run('document.querySelector('+JSON.stringify(selector)+')?.textContent');
 const phase=s=>waitFor("document.querySelector('#program .mstate')?.textContent==="+JSON.stringify(s));
 const cue=async (i,s='首帧待命')=>{
    await waitFor("Number(document.querySelector('#program .num')?.textContent)==="+i);
    await phase(s);
 };
 const aim=async i=>waitFor("Number(document.querySelector('#preview .num')?.textContent)==="+i);
 const select=async i=>{await run('document.querySelectorAll(".scene")['+(i-1)+'].click()');await cue(i)};
 const space=async()=>{
    const send=type=>win.webContents.sendInputEvent({type,keyCode:'Space'});
    send('keyDown');send('keyUp');await sleep(120);
 };
 async function press(id){
  const pos=await run('(()=>{const b=document.getElementById("'+id+'").getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)}})()');
  for(const type of ['mouseMove','mouseDown','mouseUp'])win.webContents.sendInputEvent({type,button:'left',clickCount:1,...pos});await sleep(100);
 }
 const frame=()=>out.webContents.executeJavaScript('document.querySelector("canvas").toDataURL("image/jpeg",.6)');
 const pv=()=>run('document.querySelector("#pgmFrame canvas").toDataURL("image/jpeg",.6)');
 const unchanged=async ms=>{
    const a=await text('#tc'),b=await frame();
    await sleep(ms);
    assert.equal(await text('#tc'),a);assert(b===await frame());
 };
 await waitFor("document.getElementById('rootPath').textContent.length>0");
 const actual=screen.getAllDisplays.bind(screen);
 const side={id:84,label:'Test output',bounds:{x:1900,y:0,width:800,height:600},scaleFactor:1};
 screen.getAllDisplays=()=>[...actual(),side];screen.emit('display-added',{},side);
 await click('homeSample');await waitFor("document.querySelector('#preview .ready')!==null",14000);
 await click('power');await waitFor("document.getElementById('power').classList.contains('on')");
 assert(out&&out.isVisible());await cue(3,'尾帧定格');
 await check('document.querySelector("#goMode").getAttribute("aria-pressed")','true');
 const first=await frame();
 await press('prevCue');await aim(2);assert(await frame()===first);
 await press('nextCue');await aim(3);await press('nextCue');await aim(4);
 await press('go');await cue(4,'播放中');
 await click('nextCue');await aim(5);await cue(4,'播放中');
 await press('playMode');await cue(4,'播放中');await sleep(170);
 await space();await cue(4,'已暂停');await unchanged(300);
 await space();await phase('播放中');
 trace('GO, PVW navigation, switching during playback and physical space key OK');
 await press('nextCue');await cue(5);
 assert.equal(await text('#tc'),'00:00:41:00');await aim(6);
 assert(await frame()===await pv());await unchanged(300);
 await press('prevCue');await cue(4);assert.equal(await text('#tc'),'00:00:34:00');
 await waitFor("document.querySelector('#preview .ready')!==null");
 await unchanged(300);await shot('armed');
 await space();await cue(4,'播放中');await sleep(400);
 await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:" ",repeat:true}))');
 await phase('播放中');await shot('playing');
 await space();await phase('已暂停');const at=await text('#tc');await unchanged(400);await shot('paused');
 await press('go');await phase('播放中');await sleep(370);assert((await text('#tc'))>at);
 await phase('尾帧定格');await unchanged(310);await check("document.querySelector('#go').dataset.action",'repeat');
 await space();await cue(4,'播放中');assert((await text('#tc')).startsWith('00:00:34:'));
 trace('armed first frame on output, pause, resume, freeze and replay OK');
 await run('document.getElementById("prevCue").click();document.getElementById("prevCue").click();document.getElementById("prevCue").click();window.dispatchEvent(new KeyboardEvent("keydown",{key:" "}))');
 await cue(1,'播放中');await check("document.getElementById('prevCue').disabled",true);
 await key('ArrowUp');await cue(1,'播放中');
 await key('ArrowDown');await cue(2);await unchanged(250);
 await select(6);await check("document.querySelector('#nextCue').disabled",true);
 await key('ArrowDown');await cue(6);await space();await cue(6,'播放中');await space();await cue(6,'已暂停');
 await key('b');await press('prevCue');await cue(5,'黑场');
 assert.deepEqual(await out.webContents.executeJavaScript('Array.from(document.querySelector("canvas").getContext("2d").getImageData(640,360,1,1).data)'),[0,0,0,255]);
 await key('b');await cue(5);assert(await frame()===await pv());
 await press('goMode');await aim(5);await unchanged(180);await space();await cue(5,'播放中');
 await space();await cue(6,'播放中');await click('stopAll');
 trace('rapid seeks, queueing Space, first/last protection, blackout & GO restored OK');
 await click('playMode');await select(1);await click('power');
 await click('modeEdit');await key(' ');await sleep(270);await key(' ');
 await check("document.querySelector('#desk').dataset.mode",'edit');
 await run("for(let [k,v] of [['end','auto'],['outPoint','0.65']]){let e=document.getElementById(k);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}");
 await click('apply');await click('modeShow');await select(1);
 await space();await cue(2,'播放中');await key('s');
 trace('manual mode respects authored auto-follow and editing preview');
 dialog.showSaveDialog=async()=>({canceled:false,filePath:doc});
 await click('save');await waitFor("!document.getElementById('projectName').textContent.startsWith('•')");
 assert(!JSON.stringify(JSON.parse(fs.readFileSync(doc))).includes('spaceMode'));
 await new Promise(resolve=>{win.webContents.once('did-finish-load',resolve);win.webContents.reload()});await sleep(250);
 await waitFor("!document.getElementById('lobby').hidden&&document.getElementById('rootPath').textContent.length>0");
 await click('homeSample');await cue(1);
 await check('document.querySelector("#playMode").getAttribute("aria-pressed")','true');
 await check('document.querySelector("#go").dataset.action','play');
 await space();await cue(1,'播放中');await space();await cue(1,'已暂停');
 trace('mode preference survived reload, manual sample starts on cue 01 OK');
 for(const [w,h] of [[880,540],[1060,670],[1280,720],[1440,825],[1920,1080],[2100,870]]){
   win.setContentSize(w,h);await sleep(210);
   const overflow=await run(`['cuePad','cueKeys','go','prevCue','nextCue','goMode','playMode'].filter(id=>{
    const n=document.getElementById(id),b=n.getBoundingClientRect(),p=document.getElementById('prompt').getBoundingClientRect();
    return b.width<15||b.height<14||b.left<p.left||b.right>p.right||b.top<p.top||b.bottom>p.bottom||n.scrollWidth>n.clientWidth+2||n.scrollHeight>n.clientHeight+2
   })`);
   assert.deepEqual(overflow,[],w+'px '+overflow);if(w===880||w===1440)await shot('manual'+w);
 }
 assert.deepEqual(errors,[]);trace('six control desk sizes OK');
}
setTimeout(()=>{trace('watchdog');app.exit(3)},110000);
require(process.env.STAGE_PACKAGED?path.resolve(process.env.STAGE_PACKAGED):'../app/main.cjs');
