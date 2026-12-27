'use strict';
const $=q=>document.querySelector(q),$$=q=>Array.from(document.querySelectorAll(q));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,k)=>a+(b-a)*k;
const smooth=v=>{v=clamp(v,0,1);return v*v*(3-2*v)};
const W=1800,H=1000,app=$('#app'),board=$('#surface'),paper=$('#paper'),entry=$('#enter'),kitty=$('#kitty');
const isGuest=app.classList.contains('viewer');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const steam=$('#steam'),mist=steam.getContext('2d');
let room=$('#room'),engine,layout,fit,baseScale,boardBox,shownHint=false;
let focused=false,travel=false,progress=0,fov=1,px=0,py=0;
let sway=0,lift=0,aimX=0,aimY=0,gestureStart,petTime=-3000;
let movingAt=0,timeline=0,previous=0,scheduled=0,quality=1;
const shutter=$('#shutter'),shutterMenu=$('#shutterMenu'),blind=$('#blind');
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
 layout={w,h,ratio,tall:smooth((1.23-ratio)/.66)};
 if(focused&&!travel&&old&&(old.w>old.h)!==(w>h)){fov=startZoom();px=py=0}
 steam.width=w;steam.height=h;resizeRoom();renderView();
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
 if(layout.ratio>=.82)return 1;
 if(isGuest)return app.classList.contains('published')?1:1.4;
 return clamp(Math.round((fit.bottom-fit.top)*.74/(H*baseScale)*4)/4,1.25,2.25)
}
function zoomAt(z,x=fit.x,y=fit.y){
 if(!focused||travel)return;
 const target=clamp(z,1,4);
 px=x-fit.x-(x-fit.x-px)*target/fov;py=y-fit.y-(y-fit.y-py)*target/fov;fov=target;renderView()
}
function camera(now){
 const {w,h,tall,ratio}=layout,t=progress;
 const walk=smooth((t-.105)/.895),sidestep=smooth(t/.55),square=smooth((t-.42)/.58);
 // Go around the left edge of the near chair, then face the board.
 const refX=lerp(-1.13,-.94,tall),baseY=lerp(-3.30,-3.21,tall);
 const eye=[lerp(lerp(refX,-1.465,sidestep),-.81,square)+sway*(1-sidestep),
    lerp(baseY,.426,walk),lerp(lerp(1.65,1.71,tall),1.385,walk)+.14*Math.sin(t*Math.PI)+lift*(1-sidestep)];
 const tx=lerp(lerp(-.348,-.14,tall),-.81,smooth(t/.87)),ty=lerp(0,1.365,walk);
 const tz=lerp(lerp(1.146,1.055,tall),1.385,smooth(t/.79));
 const dx=tx-eye[0],dy=ty-eye[1],dz=tz-eye[2],r=Math.hypot(dx,dy),l=Math.hypot(r,dz);
 const basis=[dy/r,-dx/r,0,-dx*dz/(r*l),-dy*dz/(r*l),r/l,dx/l,dy/l,dz/l];
 const width=baseScale*W*fov,height=width/1.8;
 px=clamp(px,-(width-baseScale*W)/2,(width-baseScale*W)/2);
 py=clamp(py,-(height-baseScale*H)/2,(height-baseScale*H)/2);
 boardBox={left:fit.x+px-width/2,top:fit.y+py-height/2,width,height,scale:width/W};
 const horizontal=lerp(Math.min(.946,1.65/ratio),Math.min(1.60,.925/ratio),tall);
 const firstF=w*horizontal;
 const f=lerp(firstF,width*(1.365-eye[1])/1.98,smooth((t-.20)/.80));
 const cx=lerp(w*.5,fit.x+px,walk),cy=lerp(h*(.5-.081*tall),fit.y+py,walk);
 const theta=lerp(-.46,.505,+blind.value/100);
 const co=Math.cos(theta),si=Math.sin(theta);
 const cut=(Math.abs(.55*co-si)*.119+Math.abs(co+.55*si)*.011)/.216;
 const pet=clamp((now-petTime)/1250,0,1),time=now/1000;
 const breath=reduced.matches?0:.049*Math.sin(time*1.95)+.008*Math.sin(time*3.9);
 const key=[eye,basis,f,cx,cy,cut,t,room.width,room.height].join('|');
 return {eye,basis,w,h,f,cx,cy,key,co,si,breath,pet:reduced.matches?0:Math.sin(pet*Math.PI),cut,sun:.84+.16*blind.value/100,fade:smooth((t-.41)/.59)};
}
function project(c,x,y,z,raw=false){
 const R=c.basis; x-=c.eye[0];y-=c.eye[1];z-=c.eye[2];
 const d=x*R[6]+y*R[7]+z*R[8];
 const u=c.cx*d+c.f*(R[0]*x+R[1]*y);
 const v=c.cy*d-c.f*(R[3]*x+R[4]*y+R[5]*z);
 return raw?[u,v,d]:[u/d,v/d,d];
}
function frameUI(c){
 // Project all four corners from the same camera used by the 3D renderer.
 const origin=project(c,-1.80,1.365,1.935,true);
 const axisX=project(c,.18,1.365,1.935,true),axisY=project(c,-1.8,1.365,.835,true);
 const [a,d,g]=axisX.map((v,i)=>(v-origin[i])/W/origin[2]);
 const [b,e,h]=axisY.map((v,i)=>(v-origin[i])/H/origin[2]);
 const j=origin[0]/origin[2],k=origin[1]/origin[2];
 board.style.transform='matrix3d('+[a,d,0,g,b,e,0,h,0,0,1,0,j,k,0,1]+')';
 const at=(u,v)=>[(a*u+b*v+j)/(g*u+h*v+1),(d*u+e*v+k)/(g*u+h*v+1)];
 const corners=[at(0,0),at(W,0),at(W,H),at(0,H)];
 const x=Math.min(...corners.map(p=>p[0])),y=Math.min(...corners.map(p=>p[1]));
 const ew=Math.max(...corners.map(p=>p[0]))-x,eh=Math.max(...corners.map(p=>p[1]))-y;
 const shift=clamp((-x+ew*.02)/ew,0,.44)*.54*(1-smooth(progress/.55));
 $('#sketch').style.transform='translateX('+(shift*100)+'%) scale('+(1-shift*.70)+')';
 put(entry,x,y,ew,eh);
 entry.style.clipPath='polygon('+corners.map(p=>(p[0]-x)+'px '+(p[1]-y)+'px').join(',')+')';
 const [u,v]=at((.50+shift)*W,H*.77);
 entry.style.setProperty('--x',(u-x)+'px');entry.style.setProperty('--y',(v-y)+'px');
 entry.style.setProperty('--prompt',clamp(Math.min(ew/480,eh/245),.74,1.1));
 const [kx,ky,kd]=project(c,-.208,-.628,.868);
 const sk=c.f/Math.max(kd,.1);put(kitty,kx-.217*sk,ky-.144*sk,.437*sk,.294*sk);
 put(paper,boardBox.left,boardBox.top,boardBox.width,boardBox.height);
 $('#ratio').textContent=Math.round(fov*100)+'%';$('#minusZoom').disabled=fov<1.001;$('#plusZoom').disabled=fov>3.999;
}
function vapor(c,time){
 mist.clearRect(0,0,c.w,c.h);
 if(reduced.matches||progress>.65)return;
 const t=time/1000;
 for(let i=0;i<2;i++)for(let j=0;j<3;j++){
  let s=(t*.32+(i*.57+j/3))%1;
  let seed=t*1.99+j*3+i*8;
  const path=new Path2D();let size=0;
  for(let p=0;p<=12;p++){
   let f=p/12,a=(s*.72+f*.27),drift=.009+.016*a;
   let x=(i?-.578:-.609)+Math.sin(seed+f*4.6)*drift+.018*a;
   let y=(i?-.448:-.148)+Math.cos(seed+f*3)*.018;
   let [u,v,d]=project(c,x,y,.866+.325*a);
   if(!p){path.moveTo(u,v);size=c.f/d}else path.lineTo(u,v)
  }
  const k=(1-smooth((progress-.32)/.33))*Math.sin(s*Math.PI);
  mist.lineCap='round';mist.lineWidth=size*.033;mist.strokeStyle='rgba(255,250,230,'+.167*k+')';mist.stroke(path);
  mist.lineWidth=size*.010;mist.strokeStyle='rgba(255,253,241,'+.505*k+')';mist.stroke(path);
 }
}
let lastKey='',lastMist=0,lastPaint=0;
function renderView(now=performance.now()){
 if(!layout)return;
 const c=camera(now);
 if(c.key!==lastKey){frameUI(c);lastKey=c.key}
 if(engine){engine.paint(c);lastPaint=now}
 vapor(c,now);lastMist=now;
}
function requestFrame(){
 if(!document.hidden&&!scheduled)scheduled=requestAnimationFrame(loop)
}
function loop(now){
 scheduled=0;
 const dt=clamp(now-previous,1,100);previous=now;
 let changing=false;
 if(travel){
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
 const idle=!focused&&!travel&&!reduced.matches;
 const q=!engine||engine.gpu?1:changing?Math.min(.66,Math.sqrt(256000/Math.min(2250000,layout.w*layout.h*2.4))):1;
 if(quality!==q){quality=q;resizeRoom();changing=true}
 if(changing||idle&&now-lastPaint>(engine?.gpu?32:68))renderView(now);
 else if(idle&&now-lastMist>30)vapor(camera(now),now);
 if(travel||idle||changing)requestFrame();
}
let startView;
function finishTravel(){
 app.classList.remove('moving');
 entry.inert=kitty.inert=$('#intro').inert=focused;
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
 document.activeElement?.blur();closeLight();travel=true;focused=inside;
 if(inside){fov=startZoom();px=py=0;aimX=sway;aimY=lift}
 startView={fov,px,py};
 app.classList.toggle('inside',inside);app.classList.add('moving');
 $('#editor').hidden=false;
 entry.inert=kitty.inert=$('#intro').inert=true;paper.hidden=true;$('#editor').inert=true;
 movingAt=performance.now();timeline=reduced.matches?1:(inside?1480:1130);
 requestFrame();
}
function closeLight(){
 shutterMenu.hidden=true;shutter.setAttribute('aria-expanded','false');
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
 shutter.onclick=()=>{shutterMenu.hidden=!shutterMenu.hidden;shutter.setAttribute('aria-expanded',!shutterMenu.hidden);if(!shutterMenu.hidden)blind.focus({preventScroll:true})};
 const change=()=>{$('#opening').textContent=blind.value+'%';blind.style.setProperty('--at',blind.value+'%');renderView()};
 try{const old=localStorage.getItem('plum.blind');if(old!==null)blind.value=old}catch{}
 blind.oninput=change;change();
 blind.onchange=()=>{try{localStorage.setItem('plum.blind',blind.value)}catch{}};
 document.addEventListener('pointerdown',e=>{if(!shutterMenu.contains(e.target)&&!shutter.contains(e.target))closeLight()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!shutterMenu.hidden){closeLight();shutter.focus()}sync()}});
 entry.onclick=()=>travelTo(true);
 kitty.onclick=()=>{
  petTime=performance.now();const n=document.createElement('span');n.textContent='♥';n.style.left=(25+Math.random()*40)+'%';kitty.append(n);setTimeout(()=>n.remove(),1500);requestFrame()
 };
 const free=()=>!travel&&!focused&&!reduced.matches&&!$('dialog[open]')&&shutterMenu.hidden;
 app.addEventListener('pointerdown',e=>{
  if(!free()||e.target.closest('button,a,input,dialog,#intro'))return;
  gestureStart=[e.clientX,e.clientY,sway,lift];app.setPointerCapture(e.pointerId)
 });
 app.addEventListener('pointermove',e=>{
  if(!free())return;
  if(gestureStart){
   aimX=clamp(gestureStart[2]-(e.clientX-gestureStart[0])/layout.w*1.65,-.37,.37);
   aimY=clamp(gestureStart[3]+(e.clientY-gestureStart[1])/layout.h*.68,-.15,.15)
  }else if(e.pointerType==='mouse'&&!e.buttons){
   aimX=(e.clientX/layout.w-.5)*(.22-.12*layout.tall);
   aimY=(.5-e.clientY/layout.h)*.12;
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
   sizeLayout();requestFrame();
   app.classList.add('rendered');
  }catch(e){
   console.error(e);app.classList.add('simplified','rendered');
   toast(tr('Room unavailable. The board is still accessible.','场景未加载，仍可使用白板。'),4000)
  }
 }
 launch();
}
