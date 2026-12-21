(()=>{
'use strict';
const query=new URLSearchParams(location.search);
window.tyTouch=query.has('touch')?query.get('touch')==='1':matchMedia('(pointer:coarse)').matches;
window.tyBudget=(navigator.deviceMemory||4)<=4;
if(!window.tyTouch)return;
const panel=document.createElement('div');
panel.id='touch';document.body.append(panel);
let mode='',held=new Map(),stick=null,swipe=null,dx=0,dy=0,queue=[],moves=new Set(),running=false;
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
function draw(next){
 const [name,...flags]=next.split(':');
 if(name===mode&&name==='walk'){nearby(flags);return}
 reset();mode=name;panel.dataset.mode=mode;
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
   '<button id="more" aria-label="药囊和异闻">···</button></div>'+
   group('satchel',[['I','信簿'],['B','药囊'],['H','采草'],['G','药匣'],['1','安神散'],['2','辟瘴丸'],['3','驱祟香'],['T','异闻'],['J','答甲'],['K','答乙'],['L','答丙']]);
  break;
 case 'cliff':html=pause+arrow()+group('choices',[['F','撤回'],['E','抓放','gold']]);break;
 case 'puzzle':html=arrow()+group('choices',[['Q','提示'],['R','重置'],['F','离开'],['E','确认','gold']])+pause;break;
 case 'letter':case 'book':case 'debate':
  html=arrow()+group('choices',[[mode==='letter'?'I':'N','合上'],['Q',mode==='debate'?'来源':'提示'],['R','重读'],['E','确认','gold']]);
  if(mode!=='letter')html+=key('TAB',mode==='book'?'推理':'翻阅','tab');
  if(mode==='debate')html+=group('rows',[['UP','上行'],['DOWN','下行']]);break;
 case 'trial':html=arrow()+group('choices',[['N','记忆'],['X','清除'],['TAB','切换'],['ENTER','提交','gold'],['F','撤销'],['E','选择']]);break;
 case 'question':html=arrow()+group('choices',[['N','记忆'],['R','重听'],['F','离开'],['E','作答','gold']]);break;
 }
 panel.innerHTML=html;
 if(name==='walk')nearby(flags);
}
function nearby(flags){
 let html='';
 if(flags.includes('H'))html+=key('H','采草');
 if(flags.includes('G'))html+=key('G','药匣');
 if(flags.includes('T'))html+=key('T','重听')+key('J','一')+key('K','二')+key('L','三');
 if($('#hot')&&$('#hot').innerHTML!==html)$('#hot').innerHTML=html;
}
window.tyUpdate=draw;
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
 if(!node||e.button>0)return;
 e.preventDefault();
 const id=e.pointerId;
 if(typeof id==='number')try{node.setPointerCapture(id)}catch{}
 if(node.id==='more'){$('.satchel').classList.toggle('open');node.classList.toggle('down');return}
 if(node.id==='run'){
  running=!running;node.classList.toggle('down',running);
  if(running)push('sprint','SHIFT');else pop('sprint');
  return;
 }
 if(node.id==='stick'&&stick===null){stick=id;tilt(e);return}
 if(node.id==='aim'&&!swipe){
  $('.satchel').classList.remove('open');$('#more').classList.remove('down');
  swipe={id,x:e.clientX,y:e.clientY};return
 }
 if(node.dataset.key){
  node.classList.add('down');push(id,node.dataset.key);
  if(node.closest('.satchel')){setTimeout(()=>{$('.satchel')?.classList.remove('open');$('#more')?.classList.remove('down')},120)}
 }
}
function move(e){
 if(stick===e.pointerId){tilt(e);return}
 if(swipe&&swipe.id===e.pointerId){
  dx+=e.clientX-swipe.x;dy+=e.clientY-swipe.y;swipe.x=e.clientX;swipe.y=e.clientY;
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
 if(held.has(id)){pop(id);e.target.closest('button')?.classList.remove('down')}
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