// Linux headless regression. Only the OS tray adapter and second display are simulated.
// The normal controller handles close events. Electron decodes and draws the bundled video.
const {app,screen}=require('electron');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {EventEmitter}=require('node:events');
const entry=path.resolve(process.env.STAGE_PACKAGED||path.join(__dirname,'../app/main.cjs'));
const trayModule=path.join(path.dirname(entry),'tray.cjs');
const createTray=require(trayModule);
const dir=fs.mkdtempSync(path.join(process.env.STAGE_TEST||os.tmpdir(),'stagecue-bg-'));
app.setPath('userData',dir);
let win,projector,tray,items,exiting=false;
class TestTray extends EventEmitter{
 constructor(){super();tray=this}
 setToolTip(t){this.title=t}
 setContextMenu(m){items=m}
 isDestroyed(){return !!this.removed}
 destroy(){this.removed=true}
}
require.cache[require.resolve(trayModule)].exports=options=>{
 const original=Object.getOwnPropertyDescriptor(process,'platform');
 try{
  Object.defineProperty(process,'platform',{value:'win32'});
  return createTray({...options,Tray:TestTray,Menu:{buildFromTemplate:m=>m}});
 }finally{Object.defineProperty(process,'platform',original)}
};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const run=js=>win.webContents.executeJavaScript(js,true);
async function until(js){
 for(let n=0;n<160;n++){if(await run(js))return;await wait(90)}
 throw Error('Timed out waiting for '+js)
}
async function test(){
 await until('document.getElementById("rootPath").textContent.length>0');
 await run('document.getElementById("homeSample").click()');
 await until('document.querySelector("#preview .ready")!==null');
 const displays=screen.getAllDisplays.bind(screen);
 const side={id:107,label:'Projection',bounds:{x:1900,y:0,width:800,height:600},scaleFactor:1};
 screen.getAllDisplays=()=>[...displays(),side];screen.emit('display-added',{},side);
 await wait(300);await run('document.getElementById("power").click()');
 await until('document.getElementById("power").classList.contains("on")');
 assert(tray.title.includes('响当当ProMax')&&items[2].checked);
 assert(projector.isVisible()&&win.isVisible());
 await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:" "}))');
 await until('document.querySelector("#program .mstate").textContent==="播放中"');
 await wait(250);
 const clock=()=>run('document.getElementById("tc").textContent');
 const frame=()=>projector.webContents.executeJavaScript('document.querySelector("canvas").toDataURL("image/jpeg",.4)');
 win.close();await wait(200);assert(!win.isVisible()&&!win.isDestroyed()&&projector.isVisible());
 const before=await clock(),pixels=await frame();
 await wait(1150);
 const after=await clock();assert.notEqual(before,after);
 assert((await frame())!==pixels,'projected frame should keep updating');
 assert(projector.isVisible()&&!win.isVisible());
 console.log('CHECK hidden controller, projection advancing',before,after);
 tray.emit('click');await wait(250);assert(win.isVisible()&&projector.isVisible());
 await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"s"}))');
 items.find(i=>i.label==='撤下投影').click();await wait(300);
 assert(projector.isDestroyed()||!projector.isVisible());
 console.log('CHECK restore and withdraw OK');
 exiting=true;items.find(i=>i.label==='退出 响当当ProMax').click();
}
app.on('browser-window-created',(_,w)=>{
 if(win){projector=w;return}
 win=w;
 w.once('closed',()=>{if(!exiting){console.error('FAIL unexpected quit');app.exit(1)}else console.log('CHECK explicit quit PASS')});
 w.webContents.once('did-finish-load',()=>test().catch(e=>{console.error('FAIL',e.stack);app.exit(1)}));
});
setTimeout(()=>{console.error('FAIL timeout');app.exit(1)},50000);
require(entry);
