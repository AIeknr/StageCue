// Indices refer to performance order. Time order can be different after dragging a cue.
export function following(i,count){return i+1<count?i+1:null}
export function stepTarget({manual,current,previewCursor,pending,count},delta){
 const base=manual?(pending??current):(previewCursor??current);
 const i=base+delta;
 return i>=0&&i<count?i:null;
}
export function mainAction(manual,phase,end,hasNext){
 if(!manual)return hasNext?'go':'end';
 if(phase==='playing')return 'pause';
 if(phase==='holding'||(phase==='paused'&&end))return 'repeat';
 if(phase==='paused')return 'resume';
 return 'play';
}
const captions={play:'播放',pause:'暂停',repeat:'重播',resume:'继续',go:'GO',end:'GO'};
export function renderPad({$,icon,esc,fmt,manual,phase,cues,current,next,previewCursor,jump,atEnd}){
 const loading=phase==='loading';
 const target=manual?(jump?.index??current):next;
 const action=mainAction(manual,phase,atEnd,next!==null);
 const name=i=>fmt(i+1)+' · '+esc(cues[i].name);
 for(const [id,on] of [['goMode',!manual],['playMode',manual]]){
   $(id).setAttribute('aria-pressed',String(on));
   $(id).disabled=loading;
 }
 for(const [id,delta] of [['prevCue',-1],['nextCue',1]]){
   const i=stepTarget({manual,current,previewCursor,pending:jump?.index,count:cues.length},delta);
   const btn=$(id);
   btn.disabled=i===null||(loading&&!jump);
   btn.title=i===null?(delta<0?'已到第一幕':'已到最后一幕'):(manual?'切到首帧，等待播放':'只更换预备画面')+' · '+fmt(i+1)+' '+cues[i].name;
 }
 const btn=$('go');
 btn.dataset.action=action;
 const text=jump?(jump.play?'待播':'播放'):captions[action];
 const symbol=jump?.play||action==='pause'?'pause':action==='repeat'?'reset':'play';
 const sub=target===null?'已到末幕':(jump?'载入 ':manual?'':'切入 ')+name(target);
 btn.innerHTML=`<span class="lead">${icon(symbol)}${text} <kbd>空格</kbd></span><span class="sub">${sub}</span>`;
 btn.disabled=action==='end'||(loading&&!jump);
 btn.title=jump?(jump.play?'已收到播放指令，再按取消':'加载后开始播放'):manual?'空格 · '+text+'本幕':'空格 · 播放预备幕';
}
