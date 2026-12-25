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
 await check("document.getElementById('lobby').hidden",false);
 await check("document.getElementById('homeBrand').textContent.trim()","Xdd ProMax");
 await check("document.title","Xdd ProMax");assert.equal(app.getName(),"Xdd ProMax");
 await shot('lobby');await click('homeSample');
 await waitFor("document.querySelector('#preview .ready')!==null",12000);
 await sleep(430);assert(win.getTitle().startsWith('Xdd ProMax'));await shot('show');trace(await run("document.body.innerText.slice(0,260)"));
 await check("document.querySelector('#pgmFrame canvas').width",1280);
 await check("document.getElementById('devices').value",'');
 await click('power');await check('!!window.__popup',false);
 assert(!out);
 const actual=screen.getAllDisplays.bind(screen);
 const side={id:84,label:'Test output',bounds:{x:1900,y:0,width:800,height:600},scaleFactor:1};
 screen.getAllDisplays=()=>second?[...actual(),side]:actual();
 screen.emit('display-added',{},side);
 await sleep(150);await click('power');
 await waitFor("document.getElementById('power').classList.contains('on')");
 assert(out&&out.isVisible());trace('output opened',out.getBounds(),out.isAlwaysOnTop());
 const rgb='Array.from(document.querySelector("canvas").getContext("2d").getImageData(640,360,1,1).data)';
 const color=await out.webContents.executeJavaScript(rgb);trace('PGM pixels',color);assert(color[0]+color[1]+color[2]>0);
 await key('b');assert.deepEqual(await out.webContents.executeJavaScript(rgb),[0,0,0,255]);await key('b');
 assert.deepEqual(await out.webContents.executeJavaScript(rgb),color);
 await key(' ');await waitFor("document.querySelector('#program h2').textContent==='风雪之夜'");
 await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:" ",repeat:true}))');
 await sleep(230);await check("document.querySelector('#program h2').textContent",'风雪之夜');
 await key('p');await check("document.querySelector('#program .mstate').textContent",'已暂停');await key('p');
 await waitFor("document.querySelector('#program .mstate').textContent==='尾帧定格'",9500);
 await check("document.querySelector('#tc').textContent",'00:00:40:00');
 const still=await out.webContents.executeJavaScript(rgb);
 const frameData="document.querySelector('canvas').toDataURL('image/jpeg',.6)";
 const held=await out.webContents.executeJavaScript(frameData);
 await sleep(470);
 assert(held===await out.webContents.executeJavaScript(frameData));
 await key(' ');await waitFor("document.querySelector('#program h2').textContent==='马槽降生'");
 await check("document.querySelector('#tc').textContent.startsWith('00:00:41:')",true);
 await key(' ');await waitFor("document.querySelector('#program h2').textContent==='黎明谢幕'");
 await key('s');await key(' ');await check("document.querySelector('#program h2').textContent",'黎明谢幕');
 trace('frozen frame byte-equivalent, GO jumps and terminal protection OK');
 await run('document.querySelectorAll(".scene")[3].click()');await key(' ');await key('s');
 const beforeEdit=await out.webContents.executeJavaScript(rgb);
 await click('modeEdit');await sleep(250);await shot('edit');
 await run('document.querySelector(".scene[data-index=\\"2\\"]").click()');await sleep(420);
 assert.deepEqual(await out.webContents.executeJavaScript(rgb),beforeEdit);trace('stable output while editing',beforeEdit);
 await click('modeShow');await check("document.querySelector('#preview h2').textContent",'伯利恒街道');
 const firstID=out.id;await click('power');assert(!out||out.isDestroyed()||!out.isVisible());trace('output released');
 await click('power');await sleep(250);
 assert(out.isVisible());assert.equal(out.id,firstID);
 for(let n=0;n<3;n++){
    await click('power');assert(!out.isVisible());
    await click('power');assert(out.isVisible());assert.equal(out.id,firstID);
 }
 trace('repeated window release and re-use OK');second=false;screen.emit('display-removed',{},side);await sleep(350);
 assert(!out||out.isDestroyed()||!out.isVisible());trace('hotplug pass');
 await click('f1');await sleep(160);await check("document.getElementById('f1').classList.contains('playing')",true);
 await click('stopAll');
 dialog.showOpenDialog=async(w,settings)=>({canceled:false,filePaths:[settings.title.includes('视频')?getFile('mp4'):settings.title.includes('独立')?getFile('wav'):doc]});
 dialog.showSaveDialog=async()=>({canceled:false,filePath:doc});
 await click('import');await click('movieTab');await click('pick-video');await click('pick-audio');await shot('import');
 await click('ok');await waitFor("document.getElementById('ok')?.textContent.includes('载入')",95000);
 await sleep(1100);await shot('analysis');
 trace('analysis',await run("document.getElementById('analysis').textContent"));
 await check("document.getElementById('ok').textContent",'载入 6 幕');
 await click('ok');await waitFor("document.querySelector('#veil').hidden && document.querySelector('#program .mstate').textContent==='首帧待命'");
 await key(' ');await sleep(320);await check("document.querySelector('#program .mstate').textContent",'播放中');
 await key('s');await click('modeEdit');
 await run('document.querySelector("#name").value="Test Scene";document.querySelector("#name").dispatchEvent(new Event("input",{bubbles:true}))');await click('apply');
 await click('stepForward');await key('ArrowRight');await click('cut');await check('document.querySelectorAll(".scene").length',7);
 await click('undo');await check('document.querySelectorAll(".scene").length',6);
 await click('save');await sleep(200);const saved=JSON.parse(fs.readFileSync(doc));
 assert(saved.scenes[0].name==='Test Scene'&&saved.media.audio.name==='Christmas.wav');
 await click('filemenu');await run("document.querySelector('[data-act=open]').click()");
 await waitFor("document.querySelector('#program h2').textContent==='Test Scene'");trace('saved, reopened');
 await waitFor("!document.getElementById('projectName').textContent.startsWith('•')");
 dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(__dirname,'../docs/Xdd ProMax-Markers.csv')]});
 await click('import');await click('movieTab');await click('reuse');await click('pick-marks');await click('ok');
 await waitFor("document.getElementById('ok')?.textContent.includes('载入')",15000);
 await click('ok');await waitFor("document.querySelector('#veil').hidden && document.querySelector('#program h2').textContent==='星空序幕'");
 await click('modeEdit');
 await run('window.dispatchEvent(new KeyboardEvent("keydown",{altKey:true,key:"ArrowDown"}))');
 await waitFor("document.querySelector('.scene strong').textContent==='天使报信'");
 await check("document.querySelector('.scene strong').textContent","天使报信");
 await check("document.querySelectorAll('.scene strong')[1].textContent","星空序幕");
 await click('modeShow');await run("document.querySelectorAll('.scene')[0].click()");
 await key(' ');await waitFor("document.querySelector('#program h2').textContent==='天使报信'");
 await key(' ');await waitFor("document.querySelector('#veil').hidden && document.querySelector('#program h2').textContent==='星空序幕'");
 await key('s');trace('CSV import + reorder + GO OK');
 await click('modeEdit');
 await run("for(let [k,v] of [['end','auto'],['outPoint','11.8']]){let e=document.getElementById(k);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}");
 await click('apply');await click('modeShow');
 await run("document.querySelectorAll('.scene')[1].click()");await key(' ');
 await waitFor("document.querySelector('#program h2').textContent==='伯利恒街道'");
 await key('s');trace('automatic follow OK');
 assert.deepEqual(errors,[]);
}
setTimeout(()=>{trace('watchdog');app.exit(3)},145000);
require(process.env.STAGE_PACKAGED?path.resolve(process.env.STAGE_PACKAGED):'../app/main.cjs');
