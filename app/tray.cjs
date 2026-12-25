'use strict';
const path=require('node:path');
const fs=require('node:fs');
module.exports=function controller({app,Tray,Menu,nativeImage,win,icon,name,handle,withdraw,active}){
 let tray=null,quitting=false,keep=false;
 const pref=path.join(app.getPath('userData'),'close-to-tray');
 const running=()=>!!tray&&!tray.isDestroyed();
 function restore(){
   if(win.isDestroyed())return;
   if(win.isMinimized())win.restore();
   win.show();win.focus();
 }
 function background(){
   if(!running()||win.isDestroyed())return false;
   win.hide();return true;
 }
 function exit(){restore();quitting=true;win.close();quitting=false}
 function build(){
   if(!running())return;
   tray.setContextMenu(Menu.buildFromTemplate([
     {label:'显示 '+name,click:restore},
     {label:'后台运行（保留播放与投影）',click:background},
     {type:'checkbox',label:'关闭窗口时留在后台',checked:keep,click:item=>{
       try{
        if(item.checked)fs.writeFileSync(pref,'1');else fs.rmSync(pref,{force:true});
        keep=item.checked;
       }catch{build()}
     }},
     {type:'separator'},
     {label:'撤下投影',click:()=>{if(active())withdraw(true,true)}},
     {label:'退出 '+name,click:exit}
   ]));
 }
 handle('background',background);handle('trayReady',running);
 app.on('activate',restore);
 app.on('before-quit',()=>{quitting=true});
 app.on('will-quit',()=>{if(running())tray.destroy()});
 try{
   if(!['darwin','win32'].includes(process.platform))return {hide:()=>false};
   const size=process.platform==='darwin'?18:24;
   const image=nativeImage.createFromPath(icon);
   if(image.isEmpty())throw Error('托盘图标不可用。');
   tray=new Tray(image.resize({width:size,height:size,quality:'best'}));
   tray.setToolTip(name+' · 演出播控');
   keep=fs.existsSync(pref);build();
   if(process.platform==='win32')tray.on('click',restore);
 }catch(e){
   if(running())tray.destroy();
   tray=null;console.warn(e.message);
 }
 return {hide:()=>{
   if(quitting){quitting=false;return false}
   return keep&&background();
 }};
};
