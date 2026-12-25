const {contextBridge,ipcRenderer,webUtils}=require('electron');
const api={mac:process.platform==='darwin'};
for(const key of ['recentShot','cacheShot','background','trayReady','wavStart','wavWrite','wavCancel','wavFinish','adopt','flushed','checkTravel','travel','cancelTravel','revealTravel','collect','arm','catalog','folder','create','reveal','forget','demo','choose','read','release','save','open','displays','project','dirty','markfile','effect','exportMarks','title']){
 api[key]=(...args)=>ipcRenderer.invoke('sc:'+key,...args);
}
for(const key of ['copying','flush','progress','screens','menu','advice']){
 api['on'+key]=(fn)=>ipcRenderer.on('sc:'+key,(_,data)=>fn(data));
}
api.dropped=files=>ipcRenderer.invoke('sc:collect','drop',files.map(f=>webUtils.getPathForFile(f)).filter(Boolean));
contextBridge.exposeInMainWorld('host',api);
