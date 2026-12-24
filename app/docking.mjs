// A split tree stores only relative sizes. Windows of any size are laid out from scratch.
const split=(axis,k,a,b)=>({axis,k,a,b,base:k});
const row=(k,a,b)=>split('x',k,a,b),stack=(k,a,b)=>split('y',k,a,b);
export const names={music:'音乐伴奏',cues:'场次列表',program:'播出画面',preview:'下一幕',prompt:'切换提示与播放控制',transport:'音效与播控',timeline:'素材时间线',playerBox:'片段预览',inspector:'场次设置'};
export function preset(mode){
 if(mode==='edit')return stack(.637,row(.226,'cues',row(.667,'playerBox','inspector')),'timeline');
 return stack(.923,stack(.76,row(.226,'cues',row(.83,stack(.718,row(.5,'program','preview'),'prompt'),'music')),'timeline'),'transport');
}
export const ids=node=>typeof node==='string'?[node]:[...ids(node.a),...ids(node.b)];
export function valid(root,mode,legacy=false){
 const check=(n,depth)=>depth<12&&(typeof n==='string'||(n&&['x','y'].includes(n.axis)&&n.k>0&&n.k<1&&Number.isFinite(n.k)&&check(n.a,depth+1)&&check(n.b,depth+1)));
 return !!check(root,0)&&JSON.stringify(ids(root).sort())===JSON.stringify(ids(preset(mode)).filter(x=>!legacy||x!=='music').sort());
}
// Keep previously swapped monitors and layout proportions. Attach to their common parent.
export function upgradeShow(root){
 if(valid(root,'show'))return root;
 if(!valid(root,'show',true))return preset('show');
 function extend(n){
   for(const side of ['a','b']){
     const nodes=ids(n[side]);
     if(['program','preview','prompt'].every(id=>nodes.includes(id)))return {...n,[side]:extend(n[side])};
   }
   return row(.83,n,'music');
 }
 return extend(root);
}
function transform(n,fn){
 if(typeof n==='string')return fn(n);
 const a=transform(n.a,fn),b=transform(n.b,fn);
 return !a?b:!b?a:{...n,a,b};
}
export function dock(tree,id,target,position){
 if(!id||id===target||!target)return tree;
 if(position==='center')return transform(tree,key=>key===id?target:key===target?id:key);
 const remaining=transform(tree,key=>key===id?null:key);
 const join=['left','right'].includes(position)?row:stack;
 const first=['left','top'].includes(position);
 const initial=({music:.24,cues:.32,transport:.23,timeline:.36,inspector:.36,prompt:.37})[id]||.5;
 return transform(remaining,key=>key!==target?key:first?join(initial,id,key):join(1-initial,key,id));
}
export function direction(x,y){
 const d=Math.min(x,y,1-x,1-y);
 return d>.26?'center':d===x?'left':d===y?'top':d===1-x?'right':'bottom';
}
export function sizeTree(root,mode,w,h,gap){
 const limits={music:[182,226],cues:[184,105],program:[204,145],preview:[204,145],prompt:[284,96],timeline:mode==='show'?[326,111]:[328,150],transport:[290,49],playerBox:[250,157],inspector:[247,220]};
 const boxes={},handles=[];
 function min(n){
  if(typeof n==='string')return limits[n];
  const a=min(n.a),b=min(n.b);
  return n.axis==='x'?[a[0]+b[0]+gap,Math.max(a[1],b[1])]:[Math.max(a[0],b[0]),a[1]+b[1]+gap];
 }
 function arrange(n,x,y,w,h){
  if(typeof n==='string'){boxes[n]={x,y,w,h};return}
  const isX=n.axis==='x',i=isX?0:1;
  const space=(isX?w:h)-gap,lo=min(n.a)[i],hi=space-min(n.b)[i];
  const cut=Math.max(lo,Math.min(hi,Math.round(n.k*space)));
  const pos=isX?{x:x+cut,y,w:gap,h}:{x,y:y+cut,w,h:gap};
  handles.push({node:n,space,lo,hi,cut,...pos});
  if(isX){arrange(n.a,x,y,cut,h);arrange(n.b,x+cut+gap,y,space-cut,h)}
  else{arrange(n.a,x,y,w,cut);arrange(n.b,x,y+cut+gap,w,space-cut)}
 }
 const m=min(root);
 if(m[0]>w||m[1]>h)return null;
 arrange(root,0,0,w,h);return {boxes,handles};
}
export function snapped(handle,px){
 const {node,lo,hi,space}=handle;
 const targets=[node.base,.25,1/3,.5,2/3,.75].filter(Number.isFinite).map(k=>space*k).filter(v=>v>=lo&&v<=hi);
 const hit=targets.sort((a,b)=>Math.abs(a-px)-Math.abs(b-px))[0];
 return Math.min(hi,Math.max(lo,Math.abs(hit-px)<7?hit:px))/space;
}
