(()=>{
'use strict';
const query=new URLSearchParams(location.search);
window.tyTouch=query.has('touch')?query.get('touch')==='1':matchMedia('(pointer:coarse)').matches;
window.tyBudget=(navigator.deviceMemory||4)<=4;
if(!window.tyTouch)return;
const panel=document.createElement('div');
panel.id='touch';document.body.append(panel);
let contacts=new Map(),mode='',held=new Map(),stick=null,swipe=null,dx=0,dy=0,queue=[],moves=new Set(),running=false;
let bagTimer=0;
const $=s=>panel.querySelector(s);
const push=(id,key)=>{
 if(![...held.values()].includes(key))queue.push('+'+key);
 held.set(id,key);
};
const pop=id=>{
 const key=held.get(id);
 held.delete(id);
 if(key&&![...held.values()].includes(key))queue.push('-'+key);
};
const reset=()=>{
 clearTimeout(bagTimer);bagTimer=0;
 contacts.clear();panel.classList.remove('inventory');$('.satchel')?.classList.remove('open');
 held.clear();moves.clear();stick=swipe=null;dx=dy=0;running=false;
 queue=['!'];
 panel.querySelectorAll('.down').forEach(el=>el.classList.remove('down'));
 if($('#knob'))$('#knob').style.transform='';
};
window.tyPoll=()=>{
 if(dx||dy){
  const scale=2100/Math.max(540,innerWidth);
  queue.push('@'+Math.round(dx*scale)+','+Math.round(dy*scale));dx=dy=0;
 }
 if(!queue.length)return '';
 const packet=queue.join(';');queue.length=0;return packet;
};
const key=(code,label,cls='')=>'<button type="button" data-key="'+code+'" class="'+cls+'">'+label+'</button>';
const pause=key('ESC','暂停','pause');
const back=key('ESC','返回','back');
const arrow=()=>'<div id="cross">'+key('W','▲')+key('A','◀')+key('S','▼')+key('D','▶')+'</div>';
const group=(place,items)=>'<div class="'+place+'">'+items.map(x=>key(...x)).join('')+'</div>';
// Keep the original arrow targets alive for Safari touches spanning phases.
// A held grab must be released before the next grab/let-go prompt.
function cliff(keys='WASDFE'){
 if(window.parent!==window)window.parent.postMessage({tingyuanControls:'cliff',cliffKeys:keys},location.origin);
 for(const node of panel.querySelectorAll('button:not(.pause)')){
  const code=node.dataset.key,active=keys.includes(code);
  node.style.visibility=active?'':'hidden';
  if(!active&&(code==='E'||code==='F')){
   for(const [id,target] of contacts)if(target===node)release(id);
  }
 }
}
function draw(next){
 const [name,...flags]=next.split(':');
 if(name===mode&&name==='walk'){nearby(flags);return}
 if(name===mode&&name==='cliff'){cliff(flags[0]);return}
 reset();mode=name;panel.dataset.mode=mode;
 if(window.parent!==window)window.parent.postMessage({tingyuanControls:mode},location.origin);
 let html='';
 switch(mode){
 case 'menu':case 'loading':break;
 case 'wait':html=pause;break;
 case 'back':html=back;break;
 case 'map':html=back+key('TAB','翻页','tab');break;
 case 'movie':html=pause+key('E','长按跳过','skip');break;
 case 'walk':
  html='<div id="aim"></div><div id="stick"><i id="knob"></i></div>'+
   '<div id="hot"></div><div id="walkkeys">'+
   key('E','交互','use')+key('F','灯','lamp')+key('Q','捂耳','ears')+
   '<button id="run" aria-label="切换走跑">跑</button></div><div id="tray">'+pause+key('M','地图')+key('N','记忆')+
   '<button id="more" aria-label="药囊和异闻">药</button></div>'+
   group('satchel',[['I','信簿'],['B','药囊'],['H','采草'],['G','药匣'],['1','安神散'],['2','辟瘴丸'],['3','驱祟香'],['T','异闻'],['J','答甲'],['K','答乙'],['L','答丙']]);
  break;
 case 'cliff':html=pause+arrow()+group('choices',[['F','撤回'],['E','抓放','gold']]);break;
 case 'puzzle':{
  const extra=flags.includes('reset')?[['R','重置']]:flags.includes('recall')?[['R','回看']]:[];
  html=arrow()+group('choices',[['Q','按住提示'],...extra,['F','离开'],['E','确认','gold']])+pause;break;
 }
 case 'letter':case 'book':case 'debate':
  html=arrow()+group('choices',[[mode==='letter'?'I':'N','合上'],['Q',mode==='debate'?'来源':'提示'],...(mode==='debate'?[]:[['R','重读']]),['E','确认','gold']]);
  if(mode!=='letter')html+=key('TAB',mode==='book'?'推理':'翻阅','tab');
  if(mode==='debate')html+=group('rows',[['UP','上行'],['DOWN','下行']]);break;
 case 'trial':html=arrow()+group('choices',[['N','记忆'],['X','清除'],['TAB','切换'],['ENTER','提交','gold'],['F','撤销'],['E','选择']]);break;
 case 'question':html=arrow()+group('choices',[['N','记忆'],['R','重听'],['F','离开'],['E','作答','gold']]);break;
 }
 panel.innerHTML=html;
 if(name==='walk')nearby(flags);
 if(name==='cliff')cliff(flags[0]);
}
function bag(show){
 clearTimeout(bagTimer);bagTimer=0;
 panel.classList.toggle('inventory',show);
 $('.satchel')?.classList.toggle('open',show);
 $('#more')?.classList.toggle('down',show);
}
function release(id){
 const button=contacts.get(id);
 contacts.delete(id);pop(id);
 if(button&&![...contacts.values()].includes(button))button.classList.remove('down');
}
function nearby(flags){
 let html='';
 if(flags.includes('H'))html+=key('H','采草');
 if(flags.includes('G'))html+=key('G','药匣');
 if(flags.includes('listen'))html+=key('T','听一听');
 if(flags.includes('T'))html+=key('T','重听');
 if(flags.includes('reply'))html+=key('J','一')+key('K','二')+key('L','三');
 const hot=$('#hot');
 if(!hot||hot.dataset.list===html)return;
 hot.dataset.list=html;
 // A touchend keeps its original target in Safari, even after a nearby action disappears.
 const draft=document.createElement('div');draft.innerHTML=html;
 const nodes=Array.from(draft.children,b=>hot.querySelector('[data-key="'+b.dataset.key+'"]')||b);
 for(let i=0;i<nodes.length;i++){
  if(nodes[i]!==draft.children[i])nodes[i].textContent=draft.children[i].textContent;
 }
 for(const [id,node] of contacts)if(hot.contains(node)&&!nodes.includes(node))release(id);
 for(const old of [...hot.children])if(!nodes.includes(old))old.remove();
 nodes.forEach((node,i)=>{if(hot.children[i]!==node)hot.insertBefore(node,hot.children[i]||null)});
}
let interrupted=false;
window.tyUpdate=state=>{if(!interrupted)draw(state)};
window.addEventListener('ty-context-lost',()=>{
 interrupted=true;
 reset();
 panel.inert=true;
 panel.style.display='none';
},{once:true});
function tilt(e){
 const r=$('#stick').getBoundingClientRect();
 let x=(e.clientX-r.left-r.width/2)/(r.width*.43),y=(e.clientY-r.top-r.height/2)/(r.height*.43);
 const length=Math.hypot(x,y);
 const norm=Math.max(1,length);
 $('#knob').style.transform='translate('+x/norm*r.width*.32+'px,'+y/norm*r.height*.32+'px)';
 for(const [code,v] of [['D',x],['A',-x],['S',y],['W',-y]]){
  const was=moves.has(code);
  const use=length>(was?.13:.22)&&v/length>(was?.31:.43);
  if(was===use)continue;
  if(use){moves.add(code);push('m'+code,code)}else{moves.delete(code);pop('m'+code)}
 }
}
function down(e){
 const node=e.target.closest('button,#stick,#aim');
 if(!node||node.style.visibility==='hidden'||e.button>0)return;
 e.preventDefault();
 const id=e.pointerId;
 if(typeof id==='number')try{node.setPointerCapture(id)}catch{}
 if(node.id==='more'){bag(!panel.classList.contains('inventory'));return}
 if(node.id==='run'){
  running=!running;node.classList.toggle('down',running);
  if(running)push('sprint','SHIFT');else pop('sprint');
  return;
 }
 if(node.id==='stick'&&stick===null){stick=id;tilt(e);return}
 if(node.id==='aim'&&!swipe){
  bag(false);
  swipe={id,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY};return
 }
 if(node.dataset.key){
  contacts.set(id,node);node.classList.add('down');push(id,node.dataset.key);
  if(node.closest('.satchel')){
   clearTimeout(bagTimer);
   bagTimer=setTimeout(()=>{if(panel.contains(node))bag(false)},120);
  }
 }
}
function move(e){
 if(stick===e.pointerId){tilt(e);return}
 if(swipe&&swipe.id===e.pointerId){
  // Compare offsets from the same contact origin, so retracing a swipe cancels it.
  const x=e.clientX-swipe.x0,y=e.clientY-swipe.y0;
  const oldX=swipe.x-swipe.x0,oldY=swipe.y-swipe.y0;
  const gain=.55+.45*Math.min(1,Math.hypot(x,y)/18);
  const oldGain=.55+.45*Math.min(1,Math.hypot(oldX,oldY)/18);
  dx+=x*gain-oldX*oldGain;dy+=y*gain-oldY*oldGain;
  swipe.x=e.clientX;swipe.y=e.clientY;
 }
}
function end(e){
 const id=e.pointerId;
 if(stick===id){
  stick=null;
  if($('#knob'))$('#knob').style.transform='';
  for(const c of moves)pop('m'+c);moves.clear();
 }
 if(swipe&&swipe.id===id)swipe=null;
 if(held.has(id))release(id)
}
// Use each contact's own viewport coordinates. A synthesized pointer can report (0,0) under pointer lock.
const touchPoint=t=>({target:t.target,pointerId:'t'+t.identifier,clientX:t.clientX,clientY:t.clientY,button:0,preventDefault(){}});
for(const [type,handler] of [['touchstart',down],['touchmove',move],['touchend',end],['touchcancel',end]]){
 panel.addEventListener(type,event=>{
  event.preventDefault();
  for(const point of event.changedTouches)handler(touchPoint(point));
 },{passive:false});
}
document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement)document.exitPointerLock()});
panel.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch')down(e)});
panel.addEventListener('pointermove',e=>{if(e.pointerType!=='touch')move(e)});
for(const type of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(type,end,true);
for(const type of ['blur','pagehide','orientationchange'])window.addEventListener(type,reset);
window.addEventListener('message',event=>{if(event.origin===location.origin&&event.source===parent&&event.data==='ty-rotate'){reset();if(mode==='walk'||mode==='cliff'||mode==='movie')queue.push('+ESC','-ESC')}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()});
panel.addEventListener('contextmenu',e=>e.preventDefault());
})();
