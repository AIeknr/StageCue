const {app,dialog}=require('electron'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const dir=process.env.LAYOUT_TEST||fs.mkdtempSync(path.join(os.tmpdir(),'sc-layout-'));
fs.mkdirSync(dir,{recursive:true});app.setPath('userData',fs.mkdtempSync(path.join(dir,'user-')));
const root=fs.mkdtempSync(path.join(dir,'projects-'));
let w;const run=js=>w.webContents.executeJavaScript(js,true);
const wait=t=>new Promise(r=>setTimeout(r,t));
const click=async id=>{await run('document.querySelector('+JSON.stringify(id)+').click()');await wait(120)};
const until=async test=>{for(let i=0;i<120;i++){if(await run(test))return;await wait(100)}throw Error(test+' '+await run("document.body.innerText.slice(-360)"))};
async function shot(name){if(/^(show|edit)1440$/.test(name))await until('document.querySelectorAll(".stripImage").length > 0 && [...document.querySelectorAll(".stripImage")].every(x=>x.style.backgroundImage)');await wait(140);fs.writeFileSync(path.join(dir,name+'.png'),(await w.webContents.capturePage()).toPNG())}
const dims=async(x,y)=>{w.setContentSize(x,y);await wait(230)};
const px=async(s,x=.5,y=.5)=>await run('(()=>{let b=document.querySelector('+JSON.stringify(s)+').getBoundingClientRect();return {x:Math.round(b.left+b.width*'+x+'),y:Math.round(b.top+b.height*'+y+')}})()');
async function drag(start,end,tag){
 const send=(type,pos)=>w.webContents.sendInputEvent({type,button:'left',clickCount:1,...pos});
 send('mouseMove',start);await wait(90);send('mouseDown',start);await wait(80);
 for(let i=1;i<=6;i++){send('mouseMove',{x:Math.round(start.x+(end.x-start.x)*i/6),y:Math.round(start.y+(end.y-start.y)*i/6),modifiers:['leftButtonDown']});await wait(45)}
 if(tag)await shot(tag);
 send('mouseUp',end);await wait(180);
}
const js=run;
const set=async(s,v)=>run(`(()=>{const n=document.querySelector(${JSON.stringify(s)});n.value=${JSON.stringify(v)};n.dispatchEvent(new Event('input',{bubbles:true}))})()`);
const context=async s=>{
 const r=await px(s,.35);
 for(const type of ['mouseDown','mouseUp'])w.webContents.sendInputEvent({type,button:'right',clickCount:1,...r});
 await until('!document.getElementById("clipMenu").hidden');
};
const stored=async()=>until('document.querySelector("#saveState").textContent==="已保存"');
const log=(...args)=>console.log('CHECK',...args);
const asset=path.resolve(__dirname,'../app/assets'),file=path.join(root,'排练.stagecue');
const storedDoc=()=>JSON.parse(fs.readFileSync(file));
const errors=[];
async function test(){
 await until('!!document.querySelector("#rootPath").textContent');
 await dims(1440,900);
 dialog.showSaveDialog=async()=>({canceled:false,filePath:file});
 dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(asset,'sample.jpg'),path.join(asset,'Christmas.wav')]});
 await click('#homeSample');await until('!!document.querySelector(".scene")');
 await click('#modeEdit');await click('#save');
 await until('document.querySelector("#saveState").textContent==="已保存"');
 await click('#binToggle');await click('#binFiles');
 await until('document.querySelectorAll(".binCard").length===3');await stored();
 await click('[data-music]');await stored();
 await click('#binClean');
 await until('!!document.querySelector(".cleanupList")');
 assert.equal(await run('document.querySelector(".cleanupList").textContent'),'sample.jpg');
 const assetCopy=storedDoc().media.bin.find(r=>r.kind==='image').file;
 await shot('cleanup');await click('#cancel');assert.equal(storedDoc().media.bin.length,3);
 // Right-click operates on one stable file even with a filtered list.
 const rightClick=async selector=>{
   await context(selector);
   await until('!!document.querySelector("#clipMenu [data-action=deleteBin]")');
   assert.equal(await run('document.querySelector("[data-action=deleteBin]").textContent'),'删除素材');
 };
 await rightClick('.binCard:has([data-music])');await click('[data-action=deleteBin]');
 assert.match(await run('document.querySelector(".binUsage").textContent'),/伴奏列表/);
 assert.equal(await run('!!document.querySelector("#cancel")'),false);
 await click('#ok');
 await rightClick('.binCard:first-child');await click('[data-action=deleteBin]');
 assert.match(await run('document.querySelector(".binUsage").textContent'),/主轨/);
 await click('#ok');
 await set('#binSearch','sample.jpg');
 await rightClick('.binCard');await shot('delete-menu');await click('[data-action=deleteBin]');
 assert.equal(await run('document.querySelector(".binSingleDelete").textContent'),'sample.jpg');
 await shot('delete-confirm');await click('#cancel');assert.equal(storedDoc().media.bin.length,3);
 await rightClick('.binCard');await click('[data-action=deleteBin]');await click('#ok');await stored();
 assert.equal(await run('document.querySelectorAll(".binCard").length'),0);
 await set('#binSearch','');
 assert.equal(storedDoc().media.bin.length,2);assert.equal(storedDoc().media.music.tracks.length,1);
 assert(fs.existsSync(path.join(asset,'sample.jpg'))&&fs.existsSync(path.resolve(root,assetCopy.path)));
 log('right click, filtered selection, cancel, used music and master, confirmed removal and copies OK');
 await click('#binFiles');await until('document.querySelectorAll(".binCard").length===3');await stored();
 await click('#binClean');await click('#ok');await stored();
 assert.equal(storedDoc().media.bin.length,2);assert.equal(storedDoc().media.music.tracks.length,1);
 await click('#binClose');log('reimport and bulk cleanup preserve music, project copies and originals');
 await run(`(()=>{
  const rows=document.querySelectorAll('.scene'),dataTransfer=new DataTransfer();
  for(const [i,type] of [[2,'dragstart'],[0,'dragover'],[0,'drop'],[2,'dragend']])
   rows[i].dispatchEvent(new DragEvent(type,{dataTransfer,bubbles:true,cancelable:true}));
 })()`);
 await until('document.querySelector(".scene strong").textContent==="伯利恒街道"');await stored();
 assert.equal(storedDoc().media.parts[0].offset,20);
 assert.equal(storedDoc().scenes[1].a,13);
 await click('#undo');await until('document.querySelector(".scene strong").textContent==="星空序幕"');await stored();assert.equal(storedDoc().scenes[0].name,'星空序幕');
 log('list drag reordered source, undo restored first cue');
 const sel=i=>'.clip[data-index="'+i+'"]';
 await drag(await px(sel(0)+' .mov'),await px(sel(1)+' .mov'));
 await until('document.querySelector(".scene strong").textContent==="天使报信"');
 await stored();let doc=storedDoc();
 assert.equal(doc.media.parts[0].offset,9);assert.deepEqual(doc.scenes.map(c=>c.a),[0,11,20,34,41,52]);
 await click('#undo');await until('document.querySelector(".scene strong").textContent==="星空序幕"');await stored();assert.equal(storedDoc().scenes[0].name,'星空序幕');
 await click('#redo');await until('document.querySelector(".scene strong").textContent==="天使报信"');await stored();assert.equal(storedDoc().scenes[0].name,'天使报信');
 await click('#trimMaster');await set('#trimIn','12');await set('#trimOut','17');await click('#ok');await until('document.querySelector("#veil").hidden');
 await stored();doc=storedDoc();assert.equal(doc.scenes[1].b,16);assert.equal(doc.scenes[2].a,17);
 await context(sel(2));await click('[data-action=cutMaster]');await click('#ok');await until('document.querySelectorAll(".scene").length===5');await stored();
 assert.equal(storedDoc().scenes.length,5);await click('#undo');await until('document.querySelectorAll(".scene").length===6');await stored();
 assert.equal(storedDoc().scenes.length,6);
 const handle=await px(sel(0)+' [data-trim=b]');
 await drag(handle,{x:handle.x-44,y:handle.y});await until('document.querySelector("#outPoint").value.startsWith("00:00:07")');await stored();
 const b=storedDoc().scenes[0].b;assert(b>6&&b<10,b);
 await wait(3000);await shot('splice');log('drag, reorder, timecode trim, ripple delete, undo/redo, edge trim',b);
 const logo=()=>run('document.querySelector("#appBrand").dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
 await logo();await click('#cancel');assert(await run('document.querySelector("#lobby").hidden'));
 await logo();await click('#ok');
 await until('document.querySelector(".coverPhoto img")?.naturalWidth>0');
 await wait(450);await shot('recent');const preview=await run('document.querySelector(".coverPhoto img").getAttribute("src")');
 assert(preview.startsWith('data:image/jpeg'));
 const catalog=JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'projects-v21.json')));
 assert.equal(catalog.recent[0].preview?.image,preview);
 await click('[data-recent]');await until('document.getElementById("lobby").hidden&&document.querySelector("#desk").dataset.mode==="show"');
 assert.equal(await run('document.querySelector(".scene strong").textContent'),'天使报信');
 await click('#modeEdit');await click('#binToggle');
 await until('document.querySelectorAll(".binCard").length===2');
 assert(!await run('document.querySelector("#mediaRows").textContent.includes("sample.jpg")'));
 log('logo confirmation, thumbnail cached, save and reopen OK');
 // Exercise new unused video and audio files, then protect an overlay and a sound effect.
 const samples=[['独立预告.mp4','Christmas.mp4'],['幕间声.wav','Christmas.wav'],['侧幕.jpg','sample.jpg'],['返场.mp3','effects.mp3']];
 const originals=path.join(root,'临时素材');fs.mkdirSync(originals);
 for(const [dest,origin] of samples)fs.copyFileSync(path.join(asset,origin),path.join(originals,dest));
 dialog.showOpenDialog=async()=>({canceled:false,filePaths:samples.map(([name])=>path.join(originals,name))});
 await click('#binFiles');await until('document.querySelectorAll(".binCard").length===6');await stored();
 const single=async name=>{
   await set('#binSearch',name);await until('document.querySelectorAll(".binCard").length===1');
   assert.equal(await run('document.querySelector(".binMeta b").textContent'),name);
 };
 for(const [name] of samples.slice(0,2)){
   const copy=storedDoc().media.bin.find(x=>x.file.name===name).file;
   await single(name);await rightClick('.binCard');await click('[data-action=deleteBin]');
   assert.equal(await run('document.querySelector(".binSingleDelete").textContent'),name);
   await click('#ok');await stored();
   assert(fs.existsSync(path.join(originals,name))&&fs.existsSync(path.resolve(root,copy.path)));
   assert(!storedDoc().media.bin.some(x=>x.file.name===name));
 }
 await single('侧幕.jpg');await rightClick('.binCard');await click('[data-action=toNew]');
 await until('!!document.querySelector(".layerClip")');await stored();
 await rightClick('.binCard');await click('[data-action=deleteBin]');
 assert.match(await run('document.querySelector(".binUsage").textContent'),/附加轨道/);await click('#ok');
 await single('返场.mp3');await click('[data-fxset]');await click('[data-place="0"]');await stored();
 await rightClick('.binCard');await click('[data-action=deleteBin]');
 assert.match(await run('document.querySelector(".binUsage").textContent'),/临时音效 1/);await click('#ok');
 assert.equal(storedDoc().media.bin.length,4);
 await click('#binClose');await wait(750);
 assert.deepEqual(errors,[]);log('deleted audio and video, retained original and project copies, protected layers and effects PASS');app.exit(0);
}
app.once('browser-window-created',(_,win)=>{
 w=win;
 w.webContents.on('console-message',e=>{if(e.level==='error'){errors.push(e.message);console.error('WEB ERROR',e.message)}});
 w.webContents.once('did-finish-load',()=>test().catch(async e=>{console.error('FAIL',e.stack.slice(0,600));await shot('fail');app.exit(1)}));
});
setTimeout(()=>{console.log('CHECK TIMEOUT');app.exit(1)},90000);
require(process.env.STAGE_PACKAGED?path.resolve(process.env.STAGE_PACKAGED):'../app/main.cjs');
