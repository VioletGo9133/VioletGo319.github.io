'use strict';
// The public board shows the portfolio until the owner posts a drawing.
const posted=$('#posted'), portfolio=$('#portfolio');
function showPoster(){
 const published=posted.naturalWidth>1 && posted.naturalHeight>1;
 posted.hidden=!published;
 portfolio?.toggleAttribute('hidden',published);
 app.classList.toggle('published',published || !!portfolio);
}
posted.addEventListener('load',showPoster);
posted.addEventListener('error',showPoster);
if(posted.complete)showPoster();
function toast(message,duration=2500){
 const label=$('#message');
 label.textContent=message;
 label.classList.add('visible');
 setTimeout(()=>label.classList.remove('visible'),duration);
}
const pointers=new Map();
let start;
function measure(){
 const [[x,y],[u,v]=[x,y]]=[...pointers.values()];
 return {x:(x+u)/2,y:(y+v)/2,d:Math.max(1,Math.hypot(u-x,v-y)),fov,px,py};
}
function endGesture(){
 pointers.clear();start=null;paper.classList.remove('held');
}
paper.onpointerdown=e=>{
 if(!focused||travel||e.button!==0||pointers.size>=2)return;
 e.preventDefault();
 paper.setPointerCapture(e.pointerId);
 pointers.set(e.pointerId,[e.clientX,e.clientY]);
 start=measure();paper.classList.add('held');
};
paper.onpointermove=e=>{
 if(!start||!pointers.has(e.pointerId))return;
 pointers.set(e.pointerId,[e.clientX,e.clientY]);
 const now=measure();
 fov=clamp(start.fov*now.d/start.d,1,4);
 px=now.x-fit.x-(start.x-fit.x-start.px)*fov/start.fov;
 py=now.y-fit.y-(start.y-fit.y-start.py)*fov/start.fov;
 renderView();
};
for(const name of ['pointerup','pointercancel','lostpointercapture']){
 paper.addEventListener(name,e=>{
  if(!pointers.delete(e.pointerId))return;
  if(pointers.size)start=measure();else endGesture();
 });
}
window.addEventListener('blur',endGesture);
app.addEventListener('wheel',e=>{
 if(!focused||travel||e.target.closest('#editor'))return;
 e.preventDefault();
 zoomAt(fov*Math.exp(clamp(-e.deltaY*.0025,-.38,.38)),e.clientX,e.clientY);
},{passive:false});
$('#plusZoom').onclick=()=>zoomAt(fov+.25);
$('#minusZoom').onclick=()=>zoomAt(fov-.25);
$('#ratio').onclick=()=>zoomAt(1);
$('#return').onclick=()=>{endGesture();travelTo(false)};
window.addEventListener('keydown',e=>{
 if(travel||e.isComposing||e.metaKey||e.ctrlKey||e.altKey)return;
 if(!focused){
  if(e.key==='Escape')app.classList.remove('zen');
  if(e.key==='Enter'&&e.target===document.body)travelTo(true);
  return;
 }
 if(e.key==='Escape')$('#return').click();
 if(e.key==='0')zoomAt(1);
 if(e.key==='+'||e.key==='=')zoomAt(fov+.25);
 if(e.key==='-')zoomAt(fov-.25);
});
initRoom();app.classList.add('ready');
