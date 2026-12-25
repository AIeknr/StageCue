import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import chooseProfile from '../app/profile.cjs';
import trayController from '../app/tray.cjs';

function tmp(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stagecue-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}
function launch(platform,dir,hasIcon=true){
 const state={visible:true,destroyed:false,projection:true,closed:false};
 const handlers={},app=new EventEmitter();
 app.getPath=()=>dir;
 const win={
  isDestroyed:()=>state.closed,isMinimized:()=>false,focus(){},
  show(){state.visible=true},hide(){state.visible=false},
  close(){if(!ctrl.hide())state.closed=true}
 };
 class Tray extends EventEmitter{
  constructor(){super();state.tray=this}
  isDestroyed(){return state.destroyed}
  destroy(){state.destroyed=true}
  setToolTip(t){state.tooltip=t}
  setContextMenu(items){state.items=items}
 }
 const saved=Object.getOwnPropertyDescriptor(process,'platform');
 let ctrl;
 try{
  Object.defineProperty(process,'platform',{value:platform});
  ctrl=trayController({app,Tray,Menu:{buildFromTemplate:m=>m},name:'响当当ProMax',win,
   nativeImage:{createFromPath:()=>({isEmpty:()=>!hasIcon,resize:()=>1})},
   handle:(key,fn)=>{handlers[key]=fn},active:()=>state.projection,withdraw:()=>{state.projection=false}});
 }finally{Object.defineProperty(process,'platform',saved)}
 return {state,app,handlers,win,ctrl,option:state.items?.find(i=>i.type==='checkbox')};
}

for(const osName of ['win32','darwin']){
 test(osName+': close keeps projection active, restore and explicitly quit',t=>{
  const dir=tmp(t),{state,win,option,handlers,app}=launch(osName,dir);
  assert(handlers.trayReady());assert(option.checked);
  assert(state.visible);assert.match(state.tooltip,/响当当ProMax/);
  win.close();assert(!state.closed&&!state.visible&&state.projection);
  if(osName==='win32')state.tray.emit('click');else app.emit('activate');
  assert(state.visible);
  assert(handlers.background());assert(!state.visible);
  state.items.find(i=>i.label==='显示 响当当ProMax').click();assert(state.visible);
  state.items.find(i=>i.label==='退出 响当当ProMax').click();assert(state.closed);
  app.emit('will-quit');assert(state.destroyed);
 });
 test(osName+': explicit opt-out survives restart, legacy opt-in still works',t=>{
  const dir=tmp(t),flag=path.join(dir,'close-to-tray');
  fs.writeFileSync(flag,'1');
  const first=launch(osName,dir);
  assert(first.option.checked);first.option.click({checked:false});
  assert.equal(fs.readFileSync(flag,'utf8'),'0');
  const second=launch(osName,dir);assert(!second.option.checked);
  assert.equal(second.ctrl.hide(),false);
  assert(second.handlers.background());assert(!second.state.visible);
  second.option.click({checked:true});
  const third=launch(osName,dir);assert(third.option.checked);
  third.win.close();assert(!third.state.closed);
  third.app.emit('before-quit');third.win.close();assert(third.state.closed);
 });
 test(osName+': losing the tray never strands a hidden window on close',t=>{
  const {win,state,handlers}=launch(osName,tmp(t));
  state.tray.destroy();
  assert(!handlers.trayReady());assert(!handlers.background());
  win.close();assert(state.closed);
 });
}

test('an unsupported desktop exits normally',t=>{
 const {win,state,handlers}=launch('linux',tmp(t));
 assert(!handlers.trayReady());win.close();assert(state.closed);
});
test('a fresh Chinese user directory does not shadow an existing 2.7 catalog',t=>{
 const dir=tmp(t),current=path.join(dir,'响当当ProMax'),old=path.join(dir,'Xdd ProMax');
 fs.mkdirSync(current);fs.mkdirSync(old);
 assert.equal(chooseProfile(current,dir),current);
 fs.writeFileSync(path.join(old,'close-to-tray'),'1');
 assert.equal(chooseProfile(current,dir),old);
 fs.writeFileSync(path.join(old,'projects-v21.json'),'{}');
 assert.equal(chooseProfile(current,dir),old);
 fs.writeFileSync(path.join(current,'projects-v21.json'),'{}');
 assert.equal(chooseProfile(current,dir),current);
});
test('older StageCue projects remain available in place',t=>{
 const dir=tmp(t),current=path.join(dir,'响当当ProMax'),old=path.join(dir,'StageCue');
 fs.mkdirSync(old);fs.mkdirSync(path.join(dir,'Xdd ProMax'));
 fs.writeFileSync(path.join(old,'projects-v21.json'),'{"recent":[]}');
 assert.equal(chooseProfile(current,dir),old);
 assert.equal(fs.readFileSync(path.join(old,'projects-v21.json'),'utf8'),'{"recent":[]}');
});
