import {tc,seconds} from './model.mjs';
import {lockTime} from './time-lock.mjs';
import {addMarker} from './assembly.mjs';
export function markerDialog({cues,i,time,src,esc,save,tip,bindMusic}){
 if(document.querySelector('#markerSetup'))return;
 const c=cues[i],fps=src.fps,at=Math.max(c.a,Math.round(time*fps)/fps);
 if(at>=c.b-.8/fps)return tip('请移到本幕停点之前再打标。');
 const first=Math.abs(c.a-at)<.8/fps;
 const d=document.createElement('dialog');d.id='markerSetup';
 const fields=(name,choices,selected)=>'<select id="'+name+'">'+choices.map(([v,label])=>'<option value="'+v+'" '+(v===selected?'selected':'')+'>'+label+'</option>').join('')+'</select>';
 d.innerHTML=`<form id="markerForm">
  <h2>${first?'编辑入点标记':'添加标记'} <span>场次设置</span></h2>
  <p>${first?'更新当前幕的设置。':'前一幕将在标记处定格，新幕从这里开始。'}</p>
  <label>场次名称<input id="mkName" maxlength="60" required value="${esc(first?c.name:c.name.slice(0,32)+' · 后段')}"></label>
  <div class="mkGrid"><label>入点<input readonly tabindex="-1" id="mkIn" value="${tc(first?c.a:at,fps)}"></label><label>停点（双击修改）<input id="mkOut" readonly tabindex="-1" value="${tc(c.b,fps)}"></label>
  <label>触发角色<input id="mkActor" maxlength="24" value="${esc(c.actor)}"></label>
  <label>切换时机${fields('mkWhen',['台词开始','台词结束','动作完成'].map(k=>[k,k]),c.trigger)}</label></div>
  <label>台词 / 动作提示<input id="mkLine" maxlength="120" value="${esc(c.line)}"></label>
  <label>结束动作${fields('mkEnd',[['hold','定格，等待触发'],['auto','自动播放下一幕'],['black','黑场，等待触发']],c.end)}</label>
  ${bindMusic?'<div class="cueMusic"><div><label for="mkMusic">场次伴奏</label><small>随本幕自动播放</small></div><div><select id="mkMusic"></select><button id="mkMusicAdd" type="button">＋ 添加</button></div></div>':''}
  <div class="mkButtons"><small id="mkAlert"></small><button type="button" id="mkCancel">取消</button><button class="primary" id="mkAccept">${first?'保存标记':'添加场次'}</button></div>
 </form>`;
 document.body.append(d);
 const q=id=>d.querySelector('#'+id),val=id=>q(id).value.trim();
 if(bindMusic)bindMusic(q('mkMusic'),q('mkMusicAdd'),q('mkEnd'),first?c.musicId:null);
 lockTime(q('mkOut'),()=>fps,msg=>q('mkAlert').textContent=msg);
 q('mkCancel').onclick=()=>d.close();
 q('markerForm').onsubmit=e=>{
   e.preventDefault();
   try{
    const b=val('mkOut')===tc(c.b,fps)?c.b:seconds(val('mkOut'),fps);
    if(!val('mkName'))throw Error('请填写场次名称。');
    const result=addMarker(cues,i,at,fps,{name:val('mkName'),actor:val('mkActor')||'舞监',line:val('mkLine'),trigger:val('mkWhen'),end:val('mkEnd'),b,...(bindMusic?{musicId:val('mkMusic')||undefined}:{})},src.duration);
    save(result);d.close();
   }catch(ex){q('mkAlert').textContent=ex.message}
 };
 d.onclose=()=>d.remove();d.showModal();q('mkName').select();
}
