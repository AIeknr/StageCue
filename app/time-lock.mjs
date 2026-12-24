import {seconds} from './model.mjs';
// Tab skips timecodes even when they are inside a label. Edit only after an explicit double click.
export function lockTime(input,fps,onError){
 if(input.dataset.timeLock)return;
 input.dataset.timeLock='true';
 const help='双击修改时间码 · 回车确认 · Esc 取消';
 let original='';
 function lock(){
   input.readOnly=true;input.tabIndex=-1;input.title=help;
 }
 lock();
 input.addEventListener('mousedown',e=>{if(input.readOnly&&e.button===0)e.preventDefault()});
 input.addEventListener('focus',()=>{if(input.readOnly)input.blur()});
 input.addEventListener('dblclick',e=>{
   if(!input.readOnly||e.button!==0)return;
   original=input.value;input.readOnly=false;input.title='回车确认 · Esc 取消';
   input.focus({preventScroll:true});input.select();
 });
 // Draft keystrokes do not mark the project as modified until the field is confirmed.
 input.addEventListener('input',e=>{if(!input.readOnly)e.stopPropagation()});
 input.addEventListener('blur',()=>{
   if(input.readOnly)return;
   const edited=input.value.trim();lock();
   if(original===edited){input.value=original;return}
   if(!Number.isFinite(seconds(edited,fps()))){
     input.value=original;onError('时间码无效，已恢复原值。');return;
   }
   input.value=edited;input.dispatchEvent(new Event('input',{bubbles:true}));
 });
 input.addEventListener('keydown',e=>{
   if(input.readOnly||e.isComposing||!['Escape','Enter'].includes(e.key))return;
   e.preventDefault();e.stopPropagation();
   if(e.key==='Escape')input.value=original;
   input.blur();
 });
}

