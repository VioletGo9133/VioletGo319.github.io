'use strict';
const $=q=>document.querySelector(q),$$=q=>Array.from(document.querySelectorAll(q));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,k)=>a+(b-a)*k;
const smooth=v=>{v=clamp(v,0,1);return v*v*(3-2*v)};
const W=1800,H=1000,app=$('#app'),board=$('#surface'),paper=$('#paper'),entry=$('#enter');
const isGuest=app.classList.contains('viewer');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');

let room=$('#room'),engine,layout,fit,baseScale,boardBox,shownHint=false;
let focused=false,travel=false,progress=0,fov=1,px=0,py=0;
let sway=0,lift=0,aimX=0,aimY=0,gestureStart;
let movingAt=0,timeline=0,previous=0,scheduled=0,quality=1;

const desk=$('#desk'),office=$('#office'),backRoom=$('#backRoom');
let angle=0,deskTarget=0,deskTime=0,deskStart=0,deskMoving=false;
function deskURL(open){
 const u=new URL(location.href);
 if(open)u.searchParams.set('view','desk');else u.searchParams.delete('view');
 try{history.replaceState(null,'',u)}catch{}
}
function setDesk(open,instant=false){
 if(travel||focused)return;
 deskTarget=open?1:0;deskStart=instant?deskTarget:angle;deskTime=performance.now();deskMoving=!instant;
 if(instant)angle=deskTarget;else deskURL(open);
 desk.setAttribute('aria-pressed',String(open));desk.querySelector('use').setAttribute('href',open?'#back':'#deskIcon');
 app.classList.toggle('study',open);entry.inert=true;
 backRoom.hidden=!open;office.hidden=true;syncDeskLabel();
 aimX=lift=aimY=sway=0;requestFrame();
}
function syncDeskLabel(){
 desk.title=desk.getAttribute('aria-pressed')==='true'?tr('Back to room','回到茶舍'):tr('Desk view','查看书桌');
 desk.setAttribute('aria-label',desk.title)
}
function put(el,x,y,w,h){
 el.style.cssText='left:'+x+'px;top:'+y+'px;width:'+w+'px;height:'+h+'px';
}
function sizeLayout(){
 const w=app.clientWidth,h=app.clientHeight,ratio=w/h;
 const style=getComputedStyle(app);
 const top=parseFloat(style.paddingTop)||0,bottom=parseFloat(style.paddingBottom)||0;
 const tight=w<720||h<550;
 const mt=(tight?61:83)+top,mb=(isGuest?(tight?37:62):(w<690?(h<490?68:140):h<550?68:102))+bottom;
 const gap=tight?Math.min(19,w*.04):Math.min(78,w*.054);
 baseScale=Math.max(.035,Math.min((w-2*gap)/W,(h-mt-mb)/H));
 fit={x:w*.5,y:mt+(h-mt-mb)*.5,top:mt,bottom:h-mb,gap};
 const old=layout;
 layout={w,h,ratio,tall:smooth((1.32-ratio)/.74)};
 if(focused&&!travel&&old&&(old.w>old.h)!==(w>h)){fov=startZoom();px=py=0}
 resizeRoom();renderView();
}
function resizeRoom(){
 if(!layout||!engine)return;
 const {w,h}=layout;
 const maxPixels=engine.gpu?3000000:2250000;
 const factor=Math.min(Math.max(devicePixelRatio||1,engine.gpu?1:1.55),2,Math.sqrt(maxPixels/(w*h)))*quality;
 const sw=Math.round(w*factor),sh=Math.round(h*factor);
 if(room.width!==sw||room.height!==sh){room.width=sw;room.height=sh}
}
function startZoom(){
 if(isGuest||layout.ratio>=.82)return 1;
 return clamp(Math.round((fit.bottom-fit.top)*.74/(H*baseScale)*4)/4,1.25,2.25)
}
function zoomAt(z,x=fit.x,y=fit.y){
 if(!focused||travel)return;
 const target=clamp(z,1,4);
 px=x-fit.x-(x-fit.x-px)*target/fov;py=y-fit.y-(y-fit.y-py)*target/fov;fov=target;renderView()
}

function camera(){
 const {w,h,tall,ratio}=layout,t=progress;
 const walk=smooth((t-.095)/.905),step=smooth(t/.52),square=smooth((t-.45)/.55);
 // Entrance lens and position calibrated to the horizontal reference.
 const q=angle,refX=.222*tall,refY=.045*tall;
 const eye=[lerp(lerp(lerp(refX,2.103,q),-.152,step),.704,square)+sway*(1-step),
    lerp(lerp(refY,.28,q),2.13,walk),lerp(1.54-.003*tall+.011*q,1.271,walk)+.077*Math.sin(t*Math.PI)+lift*(1-step)];
 const yaw=lerp(.532,.376,tall),pitch=lerp(.088,.221,tall);
 const tx=lerp(lerp(refX+Math.sin(yaw)*2.43,3.396+.33*tall,q),.704,smooth(t/.91));
 const ty=lerp(lerp(refY+Math.cos(yaw)*2.43,1.895+.165*tall,q),3.196,walk);
 const tz=lerp(lerp(1.54-.003*tall-2.43*Math.tan(pitch),.848+.014*tall,q),1.271,smooth(t/.81));
 const dx=tx-eye[0],dy=ty-eye[1],dz=tz-eye[2],r=Math.hypot(dx,dy),l=Math.hypot(r,dz);
 const basis=[dy/r,-dx/r,0,-dx*dz/(r*l),-dy*dz/(r*l),r/l,dx/l,dy/l,dz/l];
 const width=baseScale*W*fov,height=width/1.8;
 px=clamp(px,-(width-baseScale*W)/2,(width-baseScale*W)/2);
 py=clamp(py,-(height-baseScale*H)/2,(height-baseScale*H)/2);
 boardBox={left:fit.x+px-width/2,top:fit.y+py-height/2,width,height,scale:width/W};
 const wide=clamp((ratio-4/3)/.58,0,1);
 const horizontal=lerp(lerp(Math.min(1245/1536-.134*wide,1.37/ratio),Math.min(1.31,.887/ratio),tall),lerp(Math.min(.795,1.28/ratio),1.302,tall),q);
 const f=lerp(w*horizontal,width*(3.196-eye[1])/1.692,smooth((t-.18)/.82));
 const cx=lerp(w*.5,fit.x+px,walk),cy=lerp(h*(.5-.061*wide*(1-q)-.066*tall*(1-q)),fit.y+py,walk);
 return {eye,basis,w,h,f,cx,cy,fade:smooth((t-.4)/.6)}
}
function project(c,x,y,z,raw=false){
 const R=c.basis; x-=c.eye[0];y-=c.eye[1];z-=c.eye[2];
 const d=x*R[6]+y*R[7]+z*R[8];
 const u=c.cx*d+c.f*(R[0]*x+R[1]*y);
 const v=c.cy*d-c.f*(R[3]*x+R[4]*y+R[5]*z);
 return raw?[u,v,d]:[u/d,v/d,d];
}
function frameUI(c){
 const [dx,dy]=project(c,4.081,2.46,1.249);
 const [lx,ly]=project(c,3.77,2.613,.679);
 const start=Math.max(c.w*.76,Math.min(dx,lx)-4);
 put(office,start,dy-22,Math.max(0,c.w-start),Math.max(2,ly-dy+50));
 office.hidden=focused||travel||deskMoving||angle>0||start>c.w-17;
 board.style.opacity=1-smooth((angle-.05)/.24);
 if(angle>.32){entry.style.visibility='hidden';board.style.visibility='hidden';return}
 entry.style.visibility='';board.style.visibility='';

 // Project all four corners from the same camera used by the 3D renderer.
 const origin=project(c,-.142,3.196,1.741,true);
 const axisX=project(c,1.550,3.196,1.741,true),axisY=project(c,-.142,3.196,.801,true);
 const [a,d,g]=axisX.map((v,i)=>(v-origin[i])/W/origin[2]);
 const [b,e,h]=axisY.map((v,i)=>(v-origin[i])/H/origin[2]);
 const j=origin[0]/origin[2],k=origin[1]/origin[2];
 board.style.transform='matrix3d('+[a,d,0,g,b,e,0,h,0,0,1,0,j,k,0,1]+')';
 const at=(u,v)=>[(a*u+b*v+j)/(g*u+h*v+1),(d*u+e*v+k)/(g*u+h*v+1)];
 const corners=[at(0,0),at(W,0),at(W,H),at(0,H)];
 const x=Math.min(...corners.map(p=>p[0])),y=Math.min(...corners.map(p=>p[1]));
 const ew=Math.max(...corners.map(p=>p[0]))-x,eh=Math.max(...corners.map(p=>p[1]))-y;

 const shift=clamp((-x+ew*.02)/ew,0,.63);
 $('#sketch').style.transform='translateX('+(100*shift*(1-smooth(progress/.61)))+'%)';
 put(entry,x,y,ew,eh);
 entry.style.clipPath='polygon('+corners.map(p=>(p[0]-x)+'px '+(p[1]-y)+'px').join(',')+')';
 const [u,v]=at((.50+shift*.50)*W,H*.735);
 entry.style.setProperty('--x',(u-x)+'px');entry.style.setProperty('--y',(v-y)+'px');
 entry.style.setProperty('--prompt',clamp(Math.min(ew/480,eh/245),.74,1.1));
 put(paper,boardBox.left,boardBox.top,boardBox.width,boardBox.height);
 $('#ratio').textContent=Math.round(fov*100)+'%';$('#minusZoom').disabled=fov<1.001;$('#plusZoom').disabled=fov>3.999;
}

function renderView(){
 if(!layout)return;
 const c=camera();
 frameUI(c);if(engine)engine.paint(c)
}
function requestFrame(){
 if(!document.hidden&&!scheduled)scheduled=requestAnimationFrame(loop)
}
function loop(now){
 scheduled=0;
 const dt=clamp(now-previous,1,100);previous=now;
 let changing=false;
 if(deskMoving){
  const n=reduced.matches?1:clamp((now-deskTime)/1350,0,1);
  angle=lerp(deskStart,deskTarget,smooth(n));
  if(n===1){deskMoving=false;entry.inert=angle>0}
  changing=true;
 }else if(travel){
  const n=clamp((now-movingAt)/timeline,0,1);
  progress=focused?n:1-n;
  if(!focused){const s=smooth(progress);fov=lerp(1,startView.fov,s);px=startView.px*s;py=startView.py*s}
  if(n===1){travel=false;finishTravel()}
  changing=true;
 }else if(!focused&&Math.abs(aimX-sway)+Math.abs(aimY-lift)>.0008){
  let a=1-Math.exp(-dt*.010);
  sway+=(aimX-sway)*a;lift+=(aimY-lift)*a;
  changing=true;
 }

 const q=!engine||engine.gpu?1:changing?Math.min(.85,Math.sqrt(398000/Math.min(2250000,layout.w*layout.h*2.4))):1;
 if(quality!==q){quality=q;resizeRoom();changing=true}
 if(changing)renderView();
 if(travel||deskMoving||changing)requestFrame();
}
let startView;
function finishTravel(){
 app.classList.remove('moving');
 entry.inert=$('#intro').inert=focused;
 paper.hidden=!focused;$('#editor').inert=$('#editor').hidden=!focused;
 if(focused){
  paper.focus({preventScroll:true});
  if(fov>1&&!shownHint){toast(tr('Pinch to zoom. Tap the percentage to fit.','双指缩放，点百分比看全板'),2750);shownHint=true}
 }else{
  sway=aimX=lift=aimY=0;
  if(document.activeElement===document.body)entry.focus({preventScroll:true});
 }
}
function travelTo(inside){
 if(travel||focused===inside)return;
 if(angle||deskMoving){deskURL(false);angle=deskTarget=0;deskMoving=false;app.classList.remove('study');backRoom.hidden=true;desk.setAttribute('aria-pressed','false');desk.querySelector('use').setAttribute('href','#deskIcon');syncDeskLabel()}
 document.activeElement?.blur();travel=true;focused=inside;
 if(inside){fov=startZoom();px=py=0;aimX=sway;aimY=lift}
 startView={fov,px,py};
 app.classList.toggle('inside',inside);app.classList.add('moving');
 $('#editor').hidden=false;
 entry.inert=$('#intro').inert=true;paper.hidden=true;$('#editor').inert=true;
 movingAt=performance.now();timeline=reduced.matches?1:(inside?1480:1130);
 requestFrame();
}
function controls(){
 const full=$('#fullscreen');
 function sync(){
  let active=document.fullscreenElement||document.webkitFullscreenElement||app.classList.contains('zen');
  full.title=active?tr('Exit full screen','退出全屏'):tr('Full screen','全屏');full.setAttribute('aria-label',full.title);full.querySelector('use').setAttribute('href',active?'#exitfull':'#full');
 }
 document.addEventListener('fullscreenchange',sync);document.addEventListener('webkitfullscreenchange',sync);
 window.addEventListener('tealanguage',sync);sync();
 full.onclick=async()=>{
  try{
   if(app.classList.contains('zen')){app.classList.remove('zen');return sync()}
   if(document.fullscreenElement||document.webkitFullscreenElement)await(document.exitFullscreen||document.webkitExitFullscreen).call(document);
   else await(document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen).call(document.documentElement)
  }catch{app.classList.toggle('zen');sync()}
 };

 desk.onclick=()=>setDesk(!deskTarget);
 office.onclick=()=>setDesk(true);backRoom.onclick=()=>setDesk(false);
 window.addEventListener('tealanguage',syncDeskLabel);syncDeskLabel();
 document.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&deskTarget&&!$('dialog[open]')){e.stopImmediatePropagation();setDesk(false);desk.focus({preventScroll:true})}
 },true);
 entry.onclick=()=>travelTo(true);
 const free=()=>!travel&&!deskMoving&&!focused&&!reduced.matches&&!$('dialog[open]');
 app.addEventListener('pointerdown',e=>{
  if(!free()||e.target.closest('button,a,input,dialog,#intro'))return;
  gestureStart=[e.clientX,e.clientY,sway,lift];app.setPointerCapture(e.pointerId)
 });
 app.addEventListener('pointermove',e=>{
  if(!free())return;
  if(gestureStart){
   aimX=clamp(gestureStart[2]-(e.clientX-gestureStart[0])/layout.w*1.65,-.41,.41);
   aimY=clamp(gestureStart[3]+(e.clientY-gestureStart[1])/layout.h*.68,-.15,.15)
  }else if(e.pointerType==='mouse'&&!e.buttons){
   aimX=(e.clientX/layout.w-.5)*(.096-.058*layout.tall);
   aimY=(.5-e.clientY/layout.h)*.035;
  }
  requestFrame()
 });
 for(const ev of ['pointerup','pointercancel','lostpointercapture','pointerleave'])app.addEventListener(ev,()=>{
  if(gestureStart||ev==='pointerleave'){aimX=aimY=0;gestureStart=null;requestFrame()}
 });
}
function initRoom(){
 controls();sizeLayout();new ResizeObserver(sizeLayout).observe(app);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(scheduled);scheduled=0}else requestFrame()});
 reduced.addEventListener('change',()=>{aimX=aimY=sway=lift=0;renderView();requestFrame()});
 async function launch(){
  try{
   const mesh=await Studio.load();
   function cpu(){
    const newCanvas=room.cloneNode(false);room.replaceWith(newCanvas);room=newCanvas;
    engine=Studio.software(room,mesh);sizeLayout();requestFrame()
   }
   try{engine=Studio.hardware(room,mesh)}catch(e){console.warn('Switching to CPU 3D',e)}
   if(!engine)cpu();
   else room.addEventListener('webglcontextlost',e=>{e.preventDefault();cpu()},{once:true});
   if(new URLSearchParams(location.search).get('view')==='desk')setDesk(true,true);
   sizeLayout();requestFrame();
   app.classList.add('rendered');
  }catch(e){
   console.error(e);app.classList.add('simplified','rendered');desk.hidden=office.hidden=true;
   toast(tr('Room unavailable. The board is still accessible.','场景未加载，仍可使用白板。'),4000)
  }
 }
 launch();
}
