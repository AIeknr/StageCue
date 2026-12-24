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
 const actual=screen.getAllDisplays.bind(screen),side={id:84,label:'Projector',bounds:{x:1900,y:0,width:800,height:600},scaleFactor:1};
 screen.getAllDisplays=()=>[...actual(),side];screen.emit('display-added',{},side);
 await click('homeSample');await waitFor("!!document.querySelector('#preview .ready')",14000);
 await click('power');await waitFor("document.getElementById('power').classList.contains('on')");
 const projected=()=>out.webContents.executeJavaScript('document.querySelector("canvas").toDataURL("image/jpeg",.6)');
 const before=await projected();await click('modeEdit');await sleep(600);
 const lane=await run('document.querySelector("#lane").getBoundingClientRect().toJSON()');
 await run(`(()=>{const canvas=document.querySelector('#frame canvas'),g=canvas.getContext('2d'),paint=g.drawImage.bind(g);
 window.seenFrames=[];g.drawImage=(...a)=>{paint(...a);const c=document.createElement("canvas");c.width=32;c.height=18;c.getContext('2d').drawImage(canvas,0,0,32,18);
 seenFrames.push({pos:document.querySelector('#locator').textContent,signature:c.toDataURL(),width:canvas.width})};})()`);
 const drag=(type,sec)=>win.webContents.sendInputEvent({type,button:'left',clickCount:1,x:Math.round(lane.x+lane.width*sec/60),y:Math.round(lane.top+9),modifiers:type==='mouseMove'?['leftButtonDown']:[]});
 drag('mouseDown',32);await sleep(50);
 for(let j=0;j<105;j++){drag('mouseMove',32+22*j/104);await sleep(13)}
 const stats=await run('({count:seenFrames.length,unique:new Set(seenFrames.map(x=>x.signature)).size,at:document.querySelector("#locator").textContent})');
 trace('drag before releasing',stats);
 drag('mouseUp',54);await sleep(750);
 const final=await run('({at:document.querySelector("#locator").textContent,width:document.querySelector("#frame canvas").width,title:document.querySelector("#name").value})');
 trace('after release',final);
 assert.equal(before===await projected(),true);
 assert(stats.unique>=3,'expected several distinct frames before release');
 assert.equal(final.width,1280);assert.equal(final.title,'黎明谢幕');
 assert(final.at.startsWith('00:00:54')||final.at.startsWith('00:00:53:24'));
 await run('seenFrames.length=0');
 drag('mouseDown',39.8);await sleep(55);
 for(let j=0;j<=60;j++){drag('mouseMove',39.8-5.5*j/60);await sleep(16)}
 const unique=await run('new Set(seenFrames.map(x=>x.signature)).size');
 trace('backwards, distinct images in a single scene before release',unique);
 drag('mouseUp',34.3);await sleep(400);assert(unique>=2);
 assert.equal(before===await projected(),true);
 await run('document.querySelectorAll("#scenes .scene")[5].click()');await sleep(380);
 const mouse=async(id,count=1)=>{
   const p=await run('(()=>{const r=document.getElementById("'+id+'").getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()');
   for(let i=1;i<=count;i++)for(const type of ['mouseDown','mouseUp'])win.webContents.sendInputEvent({type,button:'left',clickCount:i,...p});
   await sleep(100);
 };
 const press=async keyCode=>{for(const type of ['keyDown','keyUp'])win.webContents.sendInputEvent({type,keyCode});await sleep(90)};
 const active=()=>run('document.activeElement.id');
 await check('[...document.querySelectorAll("#inPoint,#outPoint")].every(i=>i.readOnly&&i.tabIndex===-1)',true);
 await mouse('name');await press('Tab');assert.equal(await active(),'end');
 await mouse('inPoint');assert.notEqual(await active(),'inPoint');
 await mouse('inPoint',2);assert.equal(await active(),'inPoint');
 await check('document.querySelector("#inPoint").readOnly',false);
 const base=await run('document.querySelector("#inPoint").value');await win.webContents.insertText('55');
 await press('Escape');await check('document.getElementById("inPoint").value',base);
 await check('document.getElementById("power").classList.contains("on")',true);
 await check('document.querySelector("#inPoint").readOnly',true);
 await mouse('outPoint',2);await win.webContents.insertText('58');await press('Enter');
 await check('document.getElementById("outPoint").readOnly',true);await click('apply');
 await check('document.getElementById("outPoint").value','00:00:58:00');
 await mouse('outPoint',2);await win.webContents.insertText('abc');await press('Tab');
 await check('document.getElementById("outPoint").value','00:00:58:00');
 await check('document.getElementById("outPoint").readOnly',true);
 await shot('lock');trace('single click and Tab protected, intentional double click, Enter, Escape, invalid timecode OK');
 await click('addMarker');await waitFor('!!document.querySelector("#markerSetup[open]")');
 await mouse('mkName');await press('Tab');assert.equal(await active(),'mkActor');
 const orig=await run('document.getElementById("mkOut").value');
 await mouse('mkOut',2);assert.equal(await active(),'mkOut');
 await win.webContents.insertText('57');await press('Escape');
 await check('document.getElementById("mkOut").value',orig);
 await check('document.getElementById("mkOut").readOnly',true);
 await click('mkCancel');await check('document.getElementById("power").classList.contains("on")',true);
 trace('marker dialog timecode guard and Escape isolation OK');
 await click('modeShow');await click('power');
 assert.deepEqual(errors,[]);
}
setTimeout(()=>{trace('watchdog');app.exit(3)},110000);
require(process.env.STAGE_PACKAGED?path.resolve(process.env.STAGE_PACKAGED):'../app/main.cjs');
