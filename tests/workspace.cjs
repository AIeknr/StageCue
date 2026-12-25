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
async function inspect(ids){
 const problems=await run(`(()=>{
 const out=[],all=${JSON.stringify(ids)}.map(key=>document.getElementById(key));
 for(let i=0;i<all.length;i++){
  const a=all[i].getBoundingClientRect();
  if(a.left<0||a.top<0||a.right>innerWidth+.25||a.bottom>innerHeight+.25||a.width<5||a.height<5)out.push('bounds '+all[i].id);
  for(const b of all.slice(i+1).map(n=>n.getBoundingClientRect()))if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)out.push('overlap '+all[i].id);
 }
 return [out,[...document.querySelectorAll('header,.hright,.hleft,#transport,#timeline>.bar,.monitorhead,.under,.times,.playerControls,.scene,.intro,.editfoot')].filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+4).map(n=>n.id+' '+n.className+' '+(n.scrollWidth-n.clientWidth)).slice(0,6)];
 })()`);
 console.log('CHECK bounds',JSON.stringify(problems));assert.deepEqual(problems[0],[]);
}
async function test(){
 await until('!!document.querySelector("#rootPath").textContent');
 await dims(1440,875);
 await shot('welcome');
 dialog.showOpenDialog=async(_,o)=>({canceled:false,filePaths:[o.properties.includes('openDirectory')?root:o.title.includes('标记')?path.join(__dirname,'../docs/Xdd ProMax-Markers.csv'):path.join(__dirname,'../app/assets/Christmas.mp4')]});
 await click('#homeNew');await click('#newRoot');await run('document.querySelector("#newName").value="排练场一"');await shot('new');await click('#ok');
 await until('!!document.querySelector("#pick-video")');
 const file=path.join(root,'排练场一','排练场一.stagecue');assert(JSON.parse(fs.readFileSync(file)).empty);
 await click('#cancel');await click('[data-recent="0"]');await until('!!document.querySelector("#pick-video")');
 await click('#movieTab');await click('#pick-video');await click('#pick-marks');await click('#ok');await until("document.querySelector('#ok')?.textContent==='载入 6 幕'");
 await click('#ok');await until("document.getElementById('lobby').hidden");
 await until("document.querySelector('#projectName').textContent==='排练场一'");
 await until("document.querySelector('#veil').hidden");assert.equal(JSON.parse(fs.readFileSync(file)).scenes.length,6);await click('#save');await wait(230);
 await click('#filemenu');await click('[data-act=home]');await until('document.querySelector(".coverPhoto img")?.naturalWidth>0');await shot('recent');
 await click('[data-recent="0"]');await until("document.querySelector('#program h2')?.textContent==='星空序幕'&&document.querySelector('#lobby').hidden");
 console.log('CHECK create, empty re-open, import, save, recent OK');
 const show=['cues','program','preview','prompt','timeline','transport','music'],edit=['cues','playerBox','inspector','timeline'];
 for(let [x,y] of [[880,540],[1060,670],[1280,720],[1440,825],[1920,1080],[2100,870]]){
   await dims(x,y);console.log('CHECK size',await run('[innerWidth,innerHeight]'));
   await inspect(show);if(x<=1440)await shot('show'+x);
   await click('#modeEdit');await inspect(edit);if(x<=1440)await shot('edit'+x);await click('#modeShow');
 }
 await dims(1440,900);await click('#arrange');
 await inspect(show);await shot('layout');
 const s=await px('.splitter.x'),before=await run('document.getElementById("cues").offsetWidth');
 await drag(s,{x:s.x+82,y:s.y});
 const after=await run('document.getElementById("cues").offsetWidth');
 console.log('CHECK resize',before,after);assert(after>before+32);
 const pos=id=>'[data-drag="'+id+'"]';
 await drag(await px(pos('program')),await px(pos('preview')),'interchange');
 assert((await px('#program')).x>(await px('#preview')).x);
 await drag(await px(pos('cues')),await px(pos('program'),.92,.5),'snap');
 assert((await px('#cues')).x>(await px('#program')).x);
 await click('#finishLayout');await shot('newlayout');
 await inspect(show);
 const key='StageCue.docking.v21.show',saved=await run('localStorage.getItem("'+key+'")');assert(saved);
 await click('#modeEdit');await inspect(edit);assert((await px('#cues')).x<(await px('#playerBox')).x);
 await click('#modeShow');assert((await px('#cues')).x>(await px('#program')).x);
 await click('#arrange');await click('#restoreLayout');await click('#cancelLayout');
 assert.equal(await run('localStorage.getItem("'+key+'")'),saved);
 await run('location.reload()').catch(()=>{});await wait(450);await until('!!document.querySelector("[data-recent]")');await click('#homeSample');
 await until('!!document.querySelector("#preview .ready")');await wait(300);
 assert((await px('#cues')).x>(await px('#program')).x);
 await click('#arrange');await click('#restoreLayout');await click('#finishLayout');
 assert((await px('#cues')).x<(await px('#program')).x);
 console.log('CHECK resize, swap, snap, restart persistence, modes, reset PASS');
}
app.once('browser-window-created',(_,win)=>{
 w=win;w.webContents.on('console-message',e=>{if(e.level==='error')console.error('WEB ERROR',e.message)});
 w.webContents.once('did-finish-load',()=>test().then(()=>app.exit(0)).catch(e=>{console.error('FAIL',e);app.exit(1)}));
});
setTimeout(()=>{console.log('CHECK TIMEOUT');app.exit(1)},65000);
require(process.env.STAGE_PACKAGED?path.resolve(process.env.STAGE_PACKAGED):'../app/main.cjs');
