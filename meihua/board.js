'use strict';
const ink=$('#ink'),wet=$('#wet'),ctx=ink.getContext('2d'),temp=wet.getContext('2d'),cursor=$('#pointer');
const storeName='plum.room.v1', scaleRatio=ink.width/W;
const pigments=[['墨黑','#232633'],['蓝色','#2056bf'],['红色','#d24033'],['绿色','#19845c'],['橙色','#ed921b']];
const widths={pen:[3,6,11,19],eraser:[25,48,84,135],text:[32,49,70,96]};
let page,book,db,saveVersion=0,restored=false,timer,mode='pen',pigment=0,draw=null,lastPoint=null,pinch=null;
let sizeIndex={pen:1,eraser:1,text:1},undoStack=[],redoStack=[],touches=new Map(),dragStart=null,spacebar=false;
let editor=$('#textBox'),textArea=editor.querySelector('textarea'),textPos=null,editing=-1;
const svg=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
function toast(s,delay=1700){
 clearTimeout(timer);const el=$('#message');el.textContent=s;el.classList.add('visible');
 timer=setTimeout(()=>el.classList.remove('visible'),delay)
}
const blank=n=>({id:Date.now()+Math.random(),title:'白板 '+n,items:[],grid:0});
const empty=()=>{const p=blank(1);return {pages:[p],last:p.id,next:2}};
const valid=data=>data&&data.pages?.length&&data.pages.every(p=>Array.isArray(p.items));
function read(){
 return new Promise(resolve=>{
   let req;
   try{req=indexedDB.open(storeName,1)}catch{resolve(null);return}
   req.onupgradeneeded=()=>req.result.createObjectStore('board');
   req.onerror=req.onblocked=()=>resolve(null);
   req.onsuccess=()=>{
     db=req.result;const r=db.transaction('board').objectStore('board').get('work');
     r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null)
   }
 })
}
let warned=false;
function statusSaved(ok=true){
 $('#sync').textContent=ok?'本机已保存':'暂未保存';
 $('#sync').classList.toggle('error',!ok);
 if(!ok&&!warned){toast('本机存储不可用，请导出图片留存',4200);warned=true}
}
function save(){
 if(!restored)return;
 const current=++saveVersion;
 book.modified=Date.now();book.last=page.id;
 $('#sync').textContent='保存中…';
 const fallbackSave=()=>{
   if(current!==saveVersion)return;
   try{localStorage.setItem(storeName,JSON.stringify(book));statusSaved()}catch{statusSaved(false)}
 };
 if(!db){fallbackSave();return}
 try{
  const tx=db.transaction('board','readwrite');
  tx.objectStore('board').put(book,'work');
  tx.oncomplete=()=>{if(current===saveVersion)statusSaved()};tx.onabort=tx.onerror=fallbackSave
 }catch{fallbackSave()}
}
function drawItem(c,op){
 c.save();c.globalCompositeOperation=op.kind==='eraser'?'destination-out':'source-over';
 c.lineCap='round';c.lineJoin='round';c.fillStyle=c.strokeStyle=op.color;c.lineWidth=op.w;
 if(op.kind==='text'){
  c.font='500 '+op.w+'px "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  c.textBaseline='top';op.lines.forEach((line,i)=>c.fillText(line,op.x,op.y+i*op.w*1.32))
 }else{
  const a=op.points;
  if(a.length===2){c.beginPath();c.arc(a[0],a[1],op.w/2,0,Math.PI*2);c.fill()}
  else{
    c.beginPath();c.moveTo(a[0],a[1]);
    for(let i=2;i<a.length-2;i+=2)c.quadraticCurveTo(a[i],a[i+1],(a[i]+a[i+2])/2,(a[i+1]+a[i+3])/2);
    c.lineTo(a[a.length-2],a[a.length-1]);c.stroke()
  }
 }
 c.restore()
}
function renderItems(c,items){
 c.setTransform(c.canvas.width/W,0,0,c.canvas.height/H,0,0);c.clearRect(0,0,W,H);
 for(const op of items)drawItem(c,op)
}
function refresh(){
 renderItems(ctx,page.items);temp.setTransform(scaleRatio,0,0,scaleRatio,0,0);temp.clearRect(0,0,W,H);
 app.classList.toggle('marked',page.items.length>0);
 $('#pageName').textContent=page.title;$('#guide').className=['','dots','rules'][page.grid];
 $('#pattern').setAttribute('aria-pressed',page.grid>0);
 $('#undoBtn').disabled=!undoStack.length;$('#redoBtn').disabled=!redoStack.length;$('#clear').disabled=!page.items.length;
}
function selectPage(p,write=true){
 if(p!==page){page=p;undoStack=[];redoStack=[];fov=focused?startZoom():1;px=py=0;renderView()}
 refresh();if(write)save()
}
function commit(next){
 undoStack.push(page.items);if(undoStack.length>80)undoStack.shift();redoStack=[];
 page.items=next;refresh();save()
}
function undo(redo=false){
 if(draw||pinch)return;
 const source=redo?redoStack:undoStack,dest=redo?undoStack:redoStack;
 if(!source.length)return;
 dest.push(page.items);page.items=source.pop();refresh();save()
}
function ask(title,detail,action){
 const modal=$('#confirmBox');$('#question').textContent=title;$('#consequence').textContent=detail;$('#confirmYes').textContent=action;
 modal.returnValue='';modal.showModal();
 return new Promise(resolve=>modal.addEventListener('close',()=>resolve(modal.returnValue==='yes'),{once:true}))
}
function size(){return widths[mode]?.[sizeIndex[mode]]||widths.pen[sizeIndex.pen]}
function closeWidths(){
 $('#widths').hidden=true;$('#widthBtn').setAttribute('aria-expanded','false')
}
function syncTools(){
 paper.dataset.tool=mode;
 $$('[data-tool][aria-pressed]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===mode));
 $$('#inks button').forEach((b,i)=>b.setAttribute('aria-pressed',pigment===i));
 const key=mode==='pan'?'pen':mode;
 $('#widthBtn i').style.cssText='width:'+([5,9,14,20][sizeIndex[key]])+'px;aspect-ratio:1';
 if(textPos)textArea.style.color=pigments[pigment][1];
 $('#widths').replaceChildren();
 widths[key].forEach((w,i)=>{
  const b=document.createElement('button');b.setAttribute('aria-label',['细','中','粗','特粗'][i]);b.setAttribute('aria-pressed',i===sizeIndex[key]);
  b.innerHTML='<i style="width:'+([5,9,14,20][i])+'px;aspect-ratio:1"></i>';
  b.onclick=()=>{sizeIndex[key]=i;if(mode==='pan')mode='pen';syncTools();closeWidths()};
  $('#widths').append(b)
 })
 cursor.style.display='none';
}
function choose(next){
 mode=next;closeWidths();syncTools();
 if(mode==='text')toast('点一下白板，输入文字');
 if(mode==='pan'&&fov===1)zoomAt(1.5)
}
pigments.forEach(([name,color],i)=>{
 const b=document.createElement('button');b.title=name;b.setAttribute('aria-label',name);b.style.setProperty('--paint',color);b.innerHTML='<i class="swatch" style="background:'+color+'"></i>';
 b.onclick=()=>{pigment=i;if(mode!=='text')mode='pen';syncTools()};$('#inks').append(b)
});
$$('#tools button').forEach(b=>b.onclick=()=>choose(b.dataset.tool));
$('#widthBtn').onclick=()=>{
 const open=$('#widths').hidden;$('#widths').hidden=!open;$('#widthBtn').setAttribute('aria-expanded',open)
};
function stopText(){
 textPos=null;editing=-1;editor.hidden=true;textArea.value='';paper.focus({preventScroll:true})
}
function placeText(){
 if(!textPos)return;
 const v=window.visualViewport;
 const w=v?.width||innerWidth,h=v?.height||innerHeight;
 const left=boardBox.left+textPos.x*boardBox.scale,top=boardBox.top+textPos.y*boardBox.scale;
 let x=clamp(left-10,10,w-editor.offsetWidth-10),y=clamp(top-8,10,h-editor.offsetHeight-12);
 if(v&&h<innerHeight*.78){x=(w-editor.offsetWidth)/2;y=Math.min(20,h-editor.offsetHeight-5)}
 editor.style.left=(x+(v?.offsetLeft||0))+'px';editor.style.top=(y+(v?.offsetTop||0))+'px'
}
window.visualViewport?.addEventListener('resize',placeText);
window.visualViewport?.addEventListener('scroll',placeText);
function inputAt(x,y){
 textPos={x,y};editing=-1;
 for(let i=page.items.length-1;i>=0;i--){
   const t=page.items[i];if(t.kind!=='text')continue;
   if(x>=t.x-5&&x<=t.x+t.width+6&&y>=t.y-6&&y<=t.y+t.lines.length*t.w*1.32){
     editing=i;textPos={x:t.x,y:t.y};textArea.value=t.raw;sizeIndex.text=widths.text.indexOf(t.w);
     pigment=Math.max(0,pigments.findIndex(p=>p[1]===t.color));syncTools();break
   }
 }
 editor.hidden=false;textArea.style.color=pigments[pigment][1];placeText();textArea.focus({preventScroll:true})
}
function finishText(){
 if(!textPos)return;
 const raw=textArea.value.trimEnd(),n=size();
 if(!raw){stopText();return}
 const lines=[];
 ctx.save();ctx.font='500 '+n+'px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
 for(const line of raw.split('\n')){
   let t='';
   for(const c of line){if(t&&ctx.measureText(t+c).width>W-32){lines.push(t);t=''}t+=c}
   lines.push(t)
 }
 const width=Math.max(...lines.map(t=>ctx.measureText(t).width));ctx.restore();
 const height=lines.length*n*1.32;
 if(height>H-10){toast('文字太长了，请分段输入或调小字号');return}
 const op={kind:'text',raw,lines,w:n,width,x:clamp(textPos.x,8,W-width-12),y:clamp(textPos.y,8,H-height-6),color:pigments[pigment][1]};
 const items=page.items.slice();if(editing===-1)items.push(op);else items[editing]=op;
 commit(items);stopText()
}
$('#textCancel').onclick=stopText;$('#textDone').onclick=finishText;
textArea.onkeydown=e=>{
 if(e.isComposing)return;
 if(e.key==='Escape'){e.preventDefault();stopText()}
 if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();finishText()}
};
document.addEventListener('pointerdown',e=>{
 if(!$('#thick').contains(e.target))closeWidths();
 if(textPos&&!editor.contains(e.target)){
   if(e.target===paper){finishText();e.stopPropagation();e.preventDefault()}
   else if(!$('#inks').contains(e.target)&&!$('#thick').contains(e.target))finishText()
 }
},true);
function mapped(e){
 return [(e.clientX-boardBox.left)/boardBox.scale,(e.clientY-boardBox.top)/boardBox.scale].map(v=>Math.round(v*4)/4)
}
function addPoint(e,first=false){
 const [x,y]=mapped(e);
 if(!first&&Math.hypot(x-lastPoint[0],y-lastPoint[1])<.85)return;
 draw.points.push(x,y);lastPoint=[x,y]
}
function showStroke(){
 if(draw.kind==='pen'){
   temp.clearRect(0,0,W,H);drawItem(temp,draw)
 }else{
   ctx.clearRect(0,0,W,H);ctx.drawImage(wet,0,0,W,H);drawItem(ctx,draw)
 }
}
function gesture(){
 const [a,b]=Array.from(touches.values());
 return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,d:Math.max(8,Math.hypot(a[0]-b[0],a[1]-b[1]))}
}
let stylus=false;
function resetInput(){
 touches.clear();dragStart=pinch=draw=null;stylus=false;wet.style.visibility='';cursor.style.display='none';paper.classList.remove('held');if(page)refresh()
}
paper.addEventListener('pointerdown',e=>{
 if(!focused||travel||e.button!==0&&e.button!==1&&e.button!==5)return;
 if(stylus&&e.pointerType!=='pen')return;
 if(e.pointerType==='pen'){if(touches.size)resetInput();stylus=true}
 e.preventDefault();paper.setPointerCapture(e.pointerId);touches.set(e.pointerId,[e.clientX,e.clientY]);
 if(touches.size>1){
   if(touches.size===2){draw=dragStart=null;wet.style.visibility='';refresh();pinch={...gesture(),fov,px,py}}
   return
 }
 if(mode==='pan'||spacebar||e.button===1){
   paper.classList.add('held');dragStart={x:e.clientX,y:e.clientY,px,py};return
 }
 if(mode==='text'){touches.delete(e.pointerId);stylus=false;inputAt(...mapped(e));return}
 const kind=e.button===5?'eraser':mode;
 draw={kind,color:pigments[pigment][1],w:kind==='eraser'?widths.eraser[sizeIndex.eraser]:size(),points:[]};
 if(kind==='eraser'){wet.style.visibility='hidden';temp.clearRect(0,0,W,H);temp.drawImage(ink,0,0,W,H)}
 addPoint(e,true);showStroke()
});
paper.addEventListener('pointermove',e=>{
 if(e.pointerType!=='touch'&&mode==='eraser'){
   const r=size()*boardBox.scale;cursor.style.cssText='display:block;width:'+r+'px;height:'+r+'px;left:'+e.clientX+'px;top:'+e.clientY+'px'
 }
 if(!touches.has(e.pointerId))return;
 touches.set(e.pointerId,[e.clientX,e.clientY]);
 if(pinch){
   if(touches.size<2)return;
   const g=gesture();fov=clamp(pinch.fov*g.d/pinch.d,1,4);px=g.x-fit.x-(pinch.x-fit.x-pinch.px)*fov/pinch.fov;py=g.y-fit.y-(pinch.y-fit.y-pinch.py)*fov/pinch.fov;renderView()
 }else if(dragStart){
  px=dragStart.px+e.clientX-dragStart.x;py=dragStart.py+e.clientY-dragStart.y;renderView()
 }else if(draw){
   for(const p of e.getCoalescedEvents?.()||[])addPoint(p);
   addPoint(e);showStroke()
 }
});
function endPointer(e){
 if(!touches.has(e.pointerId))return;
 touches.delete(e.pointerId);
 if(draw){
   if(e.type==='pointerup')addPoint(e);
   const op=draw;draw=null;
   if(op.kind!=='eraser'||page.items.length)commit([...page.items,op]);else refresh();
   wet.style.visibility=''
 }
 if(touches.size===0){pinch=dragStart=null;stylus=false;paper.classList.remove('held')}
}
for(const k of ['pointerup','pointercancel','lostpointercapture'])paper.addEventListener(k,endPointer);
paper.onpointerleave=()=>cursor.style.display='none';
paper.oncontextmenu=e=>e.preventDefault();
app.addEventListener('wheel',e=>{
 if(!focused||travel||draw||$('dialog[open]')||textPos||e.target.closest('#editor'))return;
 e.preventDefault();zoomAt(fov*Math.exp(clamp(-e.deltaY*.0025,-.38,.38)),e.clientX,e.clientY)
},{passive:false});
$('#undoBtn').onclick=()=>undo();$('#redoBtn').onclick=()=>undo(true);
$('#clear').onclick=async()=>{if(await ask('清空白板？','这张白板的内容会被擦除。清空后可以撤销。','清空'))commit([])};
$('#pattern').onclick=()=>{page.grid=(page.grid+1)%3;refresh();save()};
$('#plusZoom').onclick=()=>zoomAt(fov+.25);$('#minusZoom').onclick=()=>zoomAt(fov-.25);
$('#ratio').onclick=()=>zoomAt(1);
function leave(){
 if(travel)return;if(textPos)finishText();if(textPos)return;
 resetInput();closeWidths();mode='pen';syncTools();travelTo(false)
}
$('#return').onclick=leave;
function snapshot(p,target){
 const c=target.getContext('2d');renderItems(c,p.items);
 c.save();c.globalCompositeOperation='destination-over';c.strokeStyle='#d7e2f0';c.fillStyle='#b7c2d0';c.lineWidth=1.4;
 if(p.grid===1)for(let x=20;x<W;x+=40)for(let y=20;y<H;y+=40){c.beginPath();c.arc(x,y,1.7,0,Math.PI*2);c.fill()}
 if(p.grid===2)for(let y=80;y<H;y+=80){c.beginPath();c.moveTo(0,y);c.lineTo(W,y);c.stroke()}
 c.fillStyle='#fff';c.fillRect(0,0,W,H);c.restore()
}
$('#export').onclick=()=>{
 const c=document.createElement('canvas');c.width=2700;c.height=1500;snapshot(page,c);
 c.toBlob(blob=>{
   if(!blob){toast('图片生成失败，请重试');return}
   const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=page.title.replace(/[\\/?:*<>|"]/g,'-')+'.png';document.body.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);toast('白板已生成 PNG 图片')
 },'image/png')
};
const notebook=$('#notebook');
function openPage(p){
 notebook.close();selectPage(p);if(!focused)travelTo(true)
}
function listPages(){
 const el=$('#pages');el.replaceChildren();
 for(const item of book.pages){
   const row=document.createElement('div');row.className='page-row'+(page.id===item.id?' current':'');
   row.innerHTML='<button class="open"><canvas width="270" height="150"></canvas><span></span></button><button title="重命名" class="rename" aria-label="重命名">'+svg('pen')+'</button><button class="delete" aria-label="删除白板" title="删除白板">'+svg('trash')+'</button>';
   const button=row.querySelector('.open');button.querySelector('span').textContent=item.title;button.onclick=()=>openPage(item);
   snapshot(item,row.querySelector('canvas'));
   row.querySelector('.rename').onclick=()=>{
    if(!row.isConnected)return;
    const input=document.createElement('input');input.setAttribute('aria-label','白板名称');input.value=item.title;input.maxLength=36;
    button.replaceWith(input);input.focus();input.select();let cancel=false;
    input.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Enter')input.blur();else if(e.key==='Escape'){cancel=true;e.preventDefault();e.stopPropagation();input.blur()}};
    input.onblur=()=>{if(!cancel&&input.value.trim()){item.title=input.value.trim();save();$('#pageName').textContent=page.title}button.querySelector('span').textContent=item.title;input.replaceWith(button)}
   };
   row.querySelector('.delete').onclick=async()=>{
     if(!await ask('删除这张白板？','「'+item.title+'」将从此浏览器删除，删除后无法恢复。','删除'))return;
     book.pages=book.pages.filter(p=>p!==item);
     if(!book.pages.length)book.pages.push(blank(book.next++));
     if(page===item)selectPage(book.pages[0]);else save();listPages()
   };el.append(row)
 }
}
$$('.library').forEach(b=>b.onclick=()=>{
 if(!restored||travel)return;
 listPages();notebook.showModal()
});
$('.dismiss').onclick=()=>notebook.close();
notebook.onclick=e=>{if(e.target===notebook){const r=notebook.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)notebook.close()}};
$('#new').onclick=()=>{const p=blank(book.next++);book.pages.unshift(p);openPage(p)};
window.addEventListener('keydown',e=>{
 if(e.isComposing||$('dialog[open]')||e.target.matches('input,textarea')||travel||!restored)return;
 const key=e.key.toLowerCase();
 if(!focused){
   if(key==='escape')app.classList.remove('zen');
   if((key==='enter'||key===' ')&&e.target===document.body){e.preventDefault();travelTo(true)}return
 }
 if(key==='escape'){
   if(!$('#widths').hidden)closeWidths();else if(textPos)stopText();else leave();return
 }
 if(e.ctrlKey||e.metaKey){
  if(key==='z'||key==='y'){e.preventDefault();undo(e.shiftKey||key==='y')}
  if(key==='s'){e.preventDefault();$('#export').click()}return
 }
 if(e.repeat)return;
 if(key===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();spacebar=true;paper.style.cursor='grab'}
 const tool={p:'pen',e:'eraser',t:'text',h:'pan'}[key];if(tool)choose(tool);
 if(key==='0')zoomAt(1);if(key==='+'||key==='=')zoomAt(fov+.25);if(key==='-')zoomAt(fov-.25)
});
function release(){spacebar=false;paper.style.cursor=''}
window.addEventListener('keyup',e=>{if(e.key===' ')release()});
window.addEventListener('blur',release);
(async function(){
 initRoom();syncTools();entry.disabled=true;
 const saved=await read();let backup;
 try{backup=JSON.parse(localStorage.getItem(storeName))}catch{}
 book=valid(saved)?saved:empty();
 if(valid(backup)&&(backup.modified||1)>(book.modified||0))book=backup;
 selectPage(book.pages.find(p=>p.id===book.last)||book.pages[0],false);
 restored=true;entry.disabled=false;app.classList.add('ready');
 if(!saved&&!backup)save()
})();
