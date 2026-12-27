'use strict';
const $=q=>document.querySelector(q), $$=q=>Array.from(document.querySelectorAll(q));
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v)), lerp=(a,b,t)=>a+(b-a)*t;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const W=1800,H=1000, app=$('#app'),board=$('#surface'),paper=$('#paper'),entry=$('#enter');
const frame=$('#frame'),room=$('#room'), fallback=$('#fallback'), kitty=$('#kitty');
let shownHint=false,scene,view,progress=0,travel=false,focused=false,fov=1,px=0,py=0,baseScale,fit,boardBox,layout;
let gl,program,texture,vertex,indexBuffer,idxCount=0,loaded=false,raf,plate;
function startGL(){
 try{
  gl=room.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
  if(!gl){console.info('Using CSS perspective because WebGL is unavailable');return}
  const shader=(t,src)=>{
    const s=gl.createShader(t);gl.shaderSource(s,src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s
  };
  program=gl.createProgram();
  gl.attachShader(program,shader(gl.VERTEX_SHADER,`
    attribute vec2 uv;
    attribute vec4 pos;
    uniform vec2 viewport;
    uniform vec4 imageBox;
    uniform vec4 camera;
    uniform float t;
    varying highp vec3 projective;
    void main(){
     float q=pos.w;
     vec2 point=(imageBox.xy+uv*imageBox.zw)*q;
     float d=1.0-1.43*pos.z;
     vec2 closeView=camera.xy*d+(pos.xy-vec2(900.,500.))*camera.z;
     vec2 xy=mix(point,closeView,t);
     float z=mix(q,d,t);
     vec2 clip=2.*xy/viewport-vec2(z);
     gl_Position=vec4(clip.x,-clip.y,0.,z);
     projective=vec3(uv,1.)*q;
    }`));
  gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
    precision highp float;
    uniform sampler2D interior;
    uniform highp float t;
    varying highp vec3 projective;
    void main(){
     vec2 coords=projective.xy/projective.z;
     vec2 edge=min(coords,1.-coords);
     float alpha=mix(1.,smoothstep(0.,.035,min(edge.x,edge.y)),t);
     gl_FragColor=texture2D(interior,coords)*alpha;
    }
  `));
  gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
  for(const a of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,a,gl.CLAMP_TO_EDGE);
  for(const a of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,a,gl.LINEAR);
  vertex=gl.createBuffer();indexBuffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,vertex);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer);
  for(const [key,n,offset] of [['uv',2,0],['pos',4,8]]){
    const id=gl.getAttribLocation(program,key);gl.enableVertexAttribArray(id);gl.vertexAttribPointer(id,n,gl.FLOAT,false,24,offset)
  }
 }catch(e){console.warn('3D camera initialization:',e.message);gl=null}
}
const mul=(a,b)=>a.map((_,i)=>{const j=i%3,k=i-j;return a[k]*b[j]+a[k+1]*b[3+j]+a[k+2]*b[6+j]});
function inverse([a,b,c,d,e,f,g,h,i]){
 const det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);
 return [e*i-f*h,c*h-b*i,b*f-c*e,f*g-d*i,a*i-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d].map(v=>v/det)
}
function apply(el,[a,b,c,d,e,f,g,h,i]){
 el.style.transform='matrix3d('+[a,d,0,g,b,e,0,h,0,0,1,0,c,f,0,i].join(',')+')'
}
function point(m,x,y){const q=m[6]*x+m[7]*y+m[8];return [(m[0]*x+m[1]*y+m[2])/q,(m[3]*x+m[4]*y+m[5])/q]}
function put(el,x,y,w,h){
 el.style.left=x+'px';el.style.top=y+'px';el.style.width=w+'px';el.style.height=h+'px';
}
function loadModel(){
 const model=scene;
 const url=model===ROOM.tall?'assets/tall.webp?v=11':'assets/study.webp?v=11';
 loaded=false;fallback.hidden=false;room.hidden=true;
 fallback.src=url;fallback.width=scene.w;fallback.height=scene.h;
 $('#underlay').style.backgroundImage='url('+url+')';
 if(!gl){console.info('Using CSS perspective because WebGL is unavailable');return}
 const img=new Image();
 img.onload=()=>{
   if(scene!==model||!gl)return;
   try{
    const {surface,nx,ny}=model,indices=[];
    for(let row=1;row<ny;row++)for(let col=1;col<nx;col++){
     const a=row*nx+col;indices.push(a-nx-1,a-1,a,a-nx-1,a,a-nx)
    }
    idxCount=indices.length;
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(surface),gl.STATIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
    // Prefilter the high-resolution screen artwork for smaller displays and older GPUs.
    let source=img;
    const limit=gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if(img.naturalWidth>Math.min(limit,Math.max(model.w,room.width*1.5))){
     source=document.createElement("canvas");
     source.width=Math.min(limit,model.w);source.height=Math.round(source.width*model.h/model.w);
     const ctx=source.getContext("2d");ctx.imageSmoothingQuality="high";
     ctx.drawImage(img,0,0,source.width,source.height);
    }
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    loaded=true;room.hidden=false;fallback.hidden=true;renderView()
   }catch(e){console.warn('Scene loading:',e.message);gl=null;room.hidden=true;fallback.hidden=false;renderView()}
 };
 img.src=url
}
// Store the crop as a fraction so rotation and fullscreen changes preserve the view.
const roomScroll=$('#roomScroll');
const crops=new Map();
let swipe=null,skipTap=false;
function positionRoom(){
 const {bw,bh,w,h,x,y}=layout;
 const sx=bw/scene.w,sy=bh/scene.h;
 const [cx,cy,cw,ch]=scene.cat;
 put(kitty,x+(cx-cw/2)*sx,y+(cy-ch/2)*sy,cw*sx,ch*sy);
 layout.viewMatrix=mul([sx,0,x,0,sy,y,0,0,1],scene.H);
 roomScroll.hidden=bh-h<1;
 if(!roomScroll.hidden)roomScroll.value=String(Math.round(-100*y/(bh-h)));
}
function panRoom(x,y){
 const {w,h,bw,bh}=layout;
 const dx=Math.max(0,bw-w),dy=Math.max(0,bh-h);
 layout.x=clamp(x,-dx,0);layout.y=clamp(y,-dy,0);
 const crop=crops.get(scene)||{};
 if(dx>=1)crop.x=-layout.x/dx;
 if(dy>=1)crop.y=-layout.y/dy;
 crops.set(scene,crop);
 positionRoom();
 renderView();
}
function setupRoomPan(){
 roomScroll.oninput=()=>panRoom(layout.x,(layout.h-layout.bh)*roomScroll.valueAsNumber/100);
 function stop(){
  swipe=null;
  app.classList.remove('panning');
 }
 app.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0)return;
  skipTap=false;
  if(travel||focused||layout.bw-layout.w<1&&layout.bh-layout.h<1)return;
  if(e.target!==app&&!entry.contains(e.target)&&!kitty.contains(e.target))return;
  swipe={id:e.pointerId,x:e.clientX,y:e.clientY};
 });
 app.addEventListener('pointermove',e=>{
  if(!swipe||swipe.id!==e.pointerId||focused||travel)return;
  const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;
  if(!skipTap){
   if(Math.hypot(dx,dy)<7)return;
   // Change capture only after the threshold so a normal tap still reaches the board.
   skipTap=true;
   app.setPointerCapture(e.pointerId);
   app.classList.add('panning');
  }
  swipe.x=e.clientX;swipe.y=e.clientY;
  panRoom(layout.x+dx,layout.y+dy);
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture']){
  app.addEventListener(event,e=>{
   if(swipe?.id!==e.pointerId)return;
   // Touch capture transfers from the tapped child to the room during a drag.
   if(event==='lostpointercapture'&&e.target!==app)return;
   stop();
  });
 }
 window.addEventListener('blur',stop);
 app.addEventListener('click',e=>{
  if(skipTap&&e.detail>0&&(entry.contains(e.target)||kitty.contains(e.target))){
   e.preventDefault();e.stopPropagation();
  }
 },true);
}
function computeLayout(){
 const w=app.clientWidth,h=app.clientHeight,ratio=w/h;
 const old=scene;scene=ratio<=1.09?ROOM.tall:ROOM.wide;
 let bw,bh,x,y;
 if(scene===ROOM.wide){
   bw=Math.max(w,h*scene.w/scene.h);bh=bw*scene.h/scene.w;
   x=-Math.min((bw-w)*.17,68*bw/scene.w);
   y=-Math.min((bh-h)*.535,128*bh/scene.h);
 }else{
   bw=Math.max(w,Math.min(h*scene.w/scene.h,w*1.205));bh=Math.max(bw*scene.h/scene.w,h);
   x=-Math.min((bw-w)*.14,20*bw/scene.w);
   y=-(bh-h)*.541;
 }
 const crop=crops.get(scene);
 if(crop?.x!=null)x=(w-bw)*crop.x;
 if(crop?.y!=null)y=(h-bh)*crop.y;
 const previous=layout;
 const sideTools=h>=260&&h<550&&w>=500&&ratio>=1.5;
 app.classList.toggle('side-tools',sideTools);
 const style=getComputedStyle(app);
 const safeTop=parseFloat(style.paddingTop)||0,safeBottom=parseFloat(style.paddingBottom)||0;
 const cutout=Math.max(parseFloat(style.paddingLeft)||0,parseFloat(style.paddingRight)||0);
 const tight=w<720||h<550;
 // Keep the frame and tray clear of the top controls and the private drawing dock.
 const dock=app.classList.contains('viewer')?0:(w<690&&h>=490?128:h<550?54:81);
 const mt=(sideTools?18:tight?68:93)+safeTop,mb=(sideTools?36:tight?60:78)+safeBottom+dock;
 const gap=sideTools?cutout+75:clamp(.041*w,17,70);
 const width=Math.max(1,w-2*gap),height=Math.max(1,h-mt-mb);
 baseScale=Math.min(width/W,height/H);
 fit={x:w/2,y:mt+height/2,top:mt,bottom:mt+height,width,height};
 layout={w,h,bw,bh,x,y};
 positionRoom();
 const dpr=Math.min(2,window.devicePixelRatio||1);
 if(gl){room.width=Math.round(w*dpr);room.height=Math.round(h*dpr);gl.viewport(0,0,room.width,room.height)}
 if(scene!==old)loadModel();
 if(focused&&!travel&&previous&&((previous.w>previous.h)!==(w>h))){fov=startZoom();px=py=0}
 renderView()
}
function renderView(){
 const {w,h,bw,bh,x,y,viewMatrix}=layout;
 const scale=baseScale*fov;
 const vw=Math.min(fit.width,W*scale),vh=Math.min(fit.height,H*scale);
 const scrollX=(W*scale-vw)/2,scrollY=(H*scale-vh)/2;
 px=clamp(px,-scrollX,scrollX);py=clamp(py,-scrollY,scrollY);
 const X=fit.x+px,Y=fit.y+py,left=X-W*scale/2,top=Y-H*scale/2;
 boardBox={left,top,width:W*scale,height:H*scale,scale};
 const final=[scale,0,left,0,scale,top,0,0,1];
 const matrix=viewMatrix.map((v,i)=>lerp(v,final[i],progress));
 // Clear the surroundings before the close-up. Keep the board on its projected plane.
 const p=clamp(progress/.64,0,1),focus=p*p*(3-2*p);
 app.style.setProperty('--focus',focus);
 if(focus<1&&gl&&loaded){
   const loc=n=>gl.getUniformLocation(program,n);
   gl.uniform2f(loc('viewport'),w,h);gl.uniform4f(loc('imageBox'),x,y,bw,bh);
   gl.uniform4f(loc('camera'),X,Y,scale,0);gl.uniform1f(loc('t'),progress);
   gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
   gl.drawElements(gl.TRIANGLES,idxCount,gl.UNSIGNED_SHORT,0)
 }else if(focus<1)apply(fallback,mul(matrix,inverse(scene.H)));
 apply(board,matrix);
 const p1=point(viewMatrix,0,0),p2=point(viewMatrix,W,H),p3=point(viewMatrix,W,0),p4=point(viewMatrix,0,H);
 const box=[p1,p3,p2,p4];const xmin=Math.min(...box.map(p=>p[0])),ymin=Math.min(...box.map(p=>p[1]));
 const ew=Math.max(...box.map(p=>p[0]))-xmin,eh=Math.max(...box.map(p=>p[1]))-ymin;
 put(entry,xmin,ymin,ew,eh);
 entry.style.clipPath='polygon('+box.map(([x,y])=>(x-xmin)+'px '+(y-ymin)+'px').join(',')+')';
 // The entry affordance sits inside the projected lower corner, away from the writing area.
 const inset=clamp(ew*.066,25,42);
 const [mx,my]=point(viewMatrix,W*(1-inset/ew),H*(1-inset/eh));
 entry.style.setProperty('--x',(mx-xmin)+'px');entry.style.setProperty('--y',(my-ymin)+'px');
 // Crop only the magnified content. Paper, frame and tray stay on the same plane.
 const l=(scrollX-px)*progress,r=(scrollX+px)*progress;
 const u=(scrollY-py)*progress,b=(scrollY+py)*progress;
 board.style.clipPath=(l+r+u+b) ? 'inset('+[u,r,b,l].map(v=>v/scale+'px').join(' ')+')' : 'none';
 put(frame,0,0,scale*W-l-r,scale*H-u-b);
 apply(frame,mul(matrix,[1/scale,0,l/scale,0,1/scale,u/scale,0,0,1]));
 put(paper,fit.x-vw/2,fit.y-vh/2,vw,vh);
 $('#porcelain').style.opacity=focus;
 $('#ratio').textContent=Math.round(fov*100)+'%';$('#minusZoom').disabled=fov<=1.001;$('#plusZoom').disabled=fov>=3.999;
}
function zoomAt(z,x=fit.x,y=fit.y){
 const target=clamp(z,1,4);
 px=x-fit.x-(x-fit.x-px)*target/fov;py=y-fit.y-(y-fit.y-py)*target/fov;fov=target;renderView()
}
function startZoom(){
 // Give an empty portrait board some height. Always fit an actual posted drawing.
 if(layout.w/layout.h>=.82||app.classList.contains('published'))return 1;
 return clamp(Math.round(fit.height*.64/(H*baseScale)*4)/4,1.25,2);
}
// The room's manual toggle targets the document. The board owns only #app.
const fullscreenTarget=()=>document.fullscreenElement||document.webkitFullscreenElement;
async function enterScreen(element){
 if(element.requestFullscreen)return element.requestFullscreen({navigationUI:'hide'});
 if(element.webkitRequestFullscreen)return element.webkitRequestFullscreen();
 throw new Error('Fullscreen unavailable');
}
async function exitScreen(){
 return (document.exitFullscreen||document.webkitExitFullscreen).call(document);
}
function syncBoardScreen(inside){
 if(inside){
  // Stay in the initiating user gesture. If denied, the fixed app still fills the viewport.
  if(!fullscreenTarget()&&!app.classList.contains('zen'))enterScreen(app).catch(()=>{});
 }else if(fullscreenTarget()===app){
  exitScreen().catch(()=>{});
 }
}
let catEyes;
function travelTo(inside){
 if(travel||focused===inside)return;
 document.activeElement?.blur();travel=true;focused=inside;
 if(inside)catEyes?.sleep();
 syncBoardScreen(inside);
 if(inside){fov=startZoom();px=py=0}
 app.classList.toggle('inside',inside);app.classList.add('moving');
 $('#editor').hidden=false;
 entry.inert=kitty.inert=$('#intro').inert=true;
 frame.inert=true;paper.hidden=true;$('#editor').inert=true;
 const start=performance.now(),length=reduced.matches?0:inside?830:680;
 const original={fov,px,py};
 function tick(now){
   const t=length?clamp((now-start)/length,0,1):1;
   const s=t*t*t*(t*(6*t-15)+10);
   progress=inside?s:1-s;
   if(!inside){px=original.px*(1-s);py=original.py*(1-s);fov=lerp(original.fov,1,s)}
   renderView();
   if(t===1){
     travel=false;app.classList.remove('moving');
     entry.inert=kitty.inert=$('#intro').inert=inside;paper.hidden=!inside;frame.inert=!inside;
     $('#editor').inert=$('#editor').hidden=!inside;
     if(inside){
      paper.focus({preventScroll:true});
      if(fov>1&&!shownHint){toast(tr('Pinch to zoom. Tap the percentage to fit the board.', '双指移动或缩放，点百分比看全板'),3300);shownHint=true}
     }
   }else raf=requestAnimationFrame(tick)
 }
 requestAnimationFrame(tick)
}
function initRoom(){
 startGL();computeLayout();setupRoomPan();
 new ResizeObserver(computeLayout).observe(app);
 room.addEventListener('webglcontextlost',e=>{e.preventDefault();gl=null;room.hidden=true;fallback.hidden=false;renderView()});
 room.addEventListener('webglcontextrestored',()=>{startGL();loadModel();computeLayout()});
 entry.onclick=()=>travelTo(true);
 for(let i=0;i<35;i++){
   const m=document.createElement('i');m.style.cssText='left:'+Math.random()*94+'%;top:'+Math.random()*105+'%;animation-delay:-'+Math.random()*19+'s;animation-duration:'+(10+Math.random()*11)+'s';
   $('#motes').append(m)
 }
 catEyes=makeCatEyes(kitty,()=>focused||travel?null:scene,reduced);
 kitty.onclick=()=>{
   if(focused||travel)return;
   catEyes.wake();
   if(reduced.matches||kitty.querySelector("span"))return;
   const n=document.createElement('span');n.setAttribute('aria-hidden','true');n.textContent='♥';n.style.left=(30+Math.random()*42)+'%';kitty.append(n);setTimeout(()=>n.remove(),1500)
 };
 const full=$('#fullscreen');
 function sync(){
   const active=fullscreenTarget()||app.classList.contains('zen');
   full.title=active?tr('Exit full screen','退出全屏'):tr('Full screen','全屏');full.setAttribute('aria-label',full.title);full.querySelector('use').setAttribute('href',active?'#exitfull':'#full');
 }
 window.addEventListener('tealanguage',sync);sync();
 function zen(){app.classList.toggle('zen');sync()}
 function changed(){
  // A late native transition can complete after a quick return to the room.
  if(!focused)syncBoardScreen(false);
  sync();
 }
 document.addEventListener('fullscreenchange',changed);document.addEventListener('webkitfullscreenchange',changed);
 full.onclick=async()=>{
   try{
    if(app.classList.contains('zen'))return zen();
    if(fullscreenTarget())await exitScreen();
    else await enterScreen(document.documentElement);
   }catch{zen()}
 }
}
