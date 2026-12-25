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
const asset=path.resolve(__dirname,'../app/assets');
const project=path.join(root,'交接'),file=path.join(project,'交接.stagecue');
const read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
const errors=[];
let closing=false;
async function test(){
 await until('!!document.querySelector("#rootPath").textContent');
 await dims(1600,920);
 const origin=path.join(root,'U盘'),sub=path.join(origin,'幕间');fs.mkdirSync(sub,{recursive:true});
 for(const [from,to] of [['Christmas.mp4','01 原片.mp4'],['sample.jpg','幕间/02 谢幕.jpg']])fs.copyFileSync(path.join(asset,from),path.join(origin,to));
 const next=path.join(root,'备用.wav');fs.copyFileSync(path.join(asset,'Christmas.wav'),next);
 dialog.showOpenDialog=async(_,o)=>{
   const t=o.title;
   if(t.includes('链接'))throw Error('unexpected relink '+t);
   return {canceled:false,filePaths:[t.includes('工程存放')?root:t.includes('文件夹')?origin:t.includes('音轨素材')?next:file]};
 };
 dialog.showMessageBoxSync=()=>{errors.push('unexpected save prompt');return 1};
 await click('#homeNew');await click('#newRoot');await set('#newName','交接');await click('#ok');
 // Project creation and the catalog refresh finish asynchronously before the import panel appears.
 await until("!!document.querySelector('#addFolder:enabled')");
 await click('#addFolder');await until("document.querySelector('#intakeProgress').hidden");
 await click('#ok');await until('document.getElementById("veil").hidden&&document.getElementById("lobby").hidden');
 assert.equal(read().media.parts.length,2);
 for(const f of read().media.bin){assert(f.file.path.startsWith('Media/'));assert(fs.existsSync(path.join(project,f.file.path)))}
 await click('#modeEdit');await click('#binToggle');
 await until('!!document.querySelector(".binCard")');
 await context('.binCard');await click('[data-action=separate]');
 await until('document.getElementById("veil").hidden');await stored();
 const doc=read();assert.equal(doc.media.bin.length,3);assert.equal(doc.media.mix.tracks.length,0);
 const extra=doc.media.bin.find(c=>c.kind==='audio');
 assert(fs.existsSync(path.join(origin,extra.file.name)));assert(fs.existsSync(path.join(project,extra.file.relative)));
 await click('#binClose');log('nested folder copied; full audio extraction from bin keeps the master intact');
 fs.renameSync(origin,origin+'-offline');
 await click('#filemenu');await click('[data-act=open]');await until('document.querySelector("#desk").dataset.mode==="show"');
 await click('#modeEdit');await click('#addTrack');await click('[data-action=addAudio]');
 await click('[data-head="0"] [data-op=add]');await until('!!document.querySelector(".layerClip")');
 await context('.layerClip');await click('[data-action=trim]');await set('#clipAt','2');await set('#clipDuration','6');await set('#clipOffset','1');
 await click('#ok');await stored();
 const pos=await px('.layerClip');await drag(pos,{x:pos.x+112,y:pos.y});await stored();
 const c=read().media.mix.tracks[0].clips[0];
 assert(c.a>4&&c.a<10);assert.equal(c.duration,6);assert.equal(c.offset,1);
 await click('#undo');await stored();assert.equal(read().media.mix.tracks[0].clips[0].a,2);
 await click('#redo');await stored();assert.equal(read().media.mix.tracks[0].clips[0].a,c.a);
 await click('[data-head="0"] [data-op=solo]');await stored();
 log('master reopened after disconnect; add, trim, drag, undo, redo and solo saved');
 await set('#outPoint','99');await wait(1100);
 assert.equal(read().scenes[0].b,60);
 await set('#outPoint','58');await stored();assert.equal(read().scenes[0].b,58);
 await set('#name','最后一次输入');await wait(35);
 closing=true;w.close();
}
app.once('browser-window-created',(_,win)=>{
 w=win;w.webContents.on('console-message',e=>{if(e.level==='error'){errors.push(e.message);console.error('WEB ERROR',e.message)}});
 w.once('closed',()=>{
  try{
   assert(closing);assert.equal(read().scenes[0].name,'最后一次输入');
   assert(read().media.mix.tracks[0].solo);assert.deepEqual(errors,[]);
   log('invalid edits kept off disk, valid edits and latest keystroke saved on close');log('PASS');app.exit(0);
  }catch(e){console.error('FAIL',e);app.exit(1)}
 });
 w.webContents.once('did-finish-load',()=>test().catch(async e=>{console.error('FAIL',e);console.error(await run('document.body.innerText.slice(-500)'));await shot('fail');app.exit(1)}));
});
setTimeout(()=>{console.log('CHECK TIMEOUT');app.exit(1)},90000);
require(process.env.STAGE_PACKAGED?path.resolve(process.env.STAGE_PACKAGED):'../app/main.cjs');

