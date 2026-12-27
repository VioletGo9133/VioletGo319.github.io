'use strict';
// Indexed world geometry from Blender. Lighting is baked at two intensities,
// while the venetian blind occlusion and animated geometry are computed at runtime.
const Studio = (()=>{
const pitch=.108, first=.811, pivot=-2.23;
const viewVS=`#version 300 es
precision highp float;
precision highp int;
in vec3 xyz;
in float groupId;
in vec3 shade;
in vec3 lit;
uniform vec3 eye;
uniform vec3 basis[3];
uniform vec4 lens;
uniform vec4 anim;
out vec3 c0;
out vec3 c1;
out vec3 p;
flat out int tag;
void main(){
 tag=int(groupId);
 p=xyz*.0002;
 if(tag==70){
   float mid=.811+.108*floor((p.z-.811)/.108+.5);
   vec2 v=p.xz-vec2(-2.23,mid);
   p.xz=vec2(-2.23,mid)+mat2(anim.x,-anim.y,anim.y,anim.x)*v;
 }
 if(tag==50){
   float lift=max(0.,p.z-.764);
   float torso=smoothstep(-.726,-.512,p.y);
   p.z+=lift*(anim.z*(.17+.83*torso)+anim.w*(1.-torso)*.08);
   p.x+=(p.x+.22)*anim.z*.23*torso;
 }
 vec3 rel=p-eye;
 float d=dot(basis[2],rel);
 gl_Position=vec4(dot(rel,basis[0])*lens.x+d*lens.z,dot(rel,basis[1])*lens.y+d*lens.w,d*1.006-.12,d);
 c0=shade;c1=lit;
}`;
const viewFS=`#version 300 es
precision highp float;
precision highp int;
in vec3 c0;
in vec3 c1;
in vec3 p;
flat in int tag;
uniform vec3 light;
uniform vec2 resolution;
out vec4 color;
void main(){
 float beam=p.z+(p.x+2.23)*.55;
 float phase=abs(fract((beam-.811)/.108+.5)-.5);
 float softness=clamp(.085+(p.x+2.23)*.07,.085,.275);
 float a=smoothstep(light.x-softness,light.x+softness,phase);
 a*=smoothstep(.675,.815,beam)*(1.-smoothstep(2.76,3.28,beam));
 a*=light.y;
 if(tag==70 || tag==11) a=1.;
 vec3 base=mix(c0,c1,a);
 if(tag==25)base=mix(base,vec3(.993,.986,.965),light.z);
 if((tag==40&&p.z>.76)||(tag==10&&p.z<.0002)){
   float u=tag==40?p.x:p.y;
   float v=tag==40?p.y:p.x;
   float grain=u*294.+1.47*sin(24.*u+3.5*v)+sin(8.*v+20.*u);
   float textureAmount=tag==40?1.:.65;
   base*=1.+textureAmount*(.024*sin(grain)+.016*sin(grain*2.12)+.016*sin(grain*.32)+.015*sin(grain*.14));
 }
 if(tag==81){
   float band=sin(p.z*194.);
   base*=1.-.094*smoothstep(.83,.99,band);
   base*=vec3(1.,.97,.90)*(.985+.014*band);
   base+=vec3(.009,.04,.044)*smoothstep(0.,.18,.2-abs(p.z-2.16));
 }
 vec2 q=gl_FragCoord.xy/resolution-.5;
 base*=1.-.19*dot(q,q)*(1.-light.z);
 color=vec4(base,1.);
}`;
function hardware(canvas,mesh){
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,depth:true,powerPreference:'low-power',preserveDrawingBuffer:false});
 if(!gl)return;
 const prg=gl.createProgram();
 for(const [type,source] of [[gl.VERTEX_SHADER,viewVS],[gl.FRAGMENT_SHADER,viewFS]]){
  const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
  gl.attachShader(prg,s);
 }
 gl.linkProgram(prg);if(!gl.getProgramParameter(prg,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prg));
 gl.useProgram(prg);
 const buffer=(slot,data)=>{gl.bindBuffer(slot,gl.createBuffer());gl.bufferData(slot,data,gl.STATIC_DRAW)};
 buffer(gl.ARRAY_BUFFER,mesh.vertices);buffer(gl.ELEMENT_ARRAY_BUFFER,mesh.indices);
 for(const [key,num,type,normal,offset] of [['xyz',3,gl.SHORT,false,0],['groupId',1,gl.UNSIGNED_BYTE,false,6],['shade',3,gl.UNSIGNED_BYTE,true,8],['lit',3,gl.UNSIGNED_BYTE,true,12]]){
  const id=gl.getAttribLocation(prg,key);gl.enableVertexAttribArray(id);gl.vertexAttribPointer(id,num,type,normal,16,offset)
 }
 const [e,b,lens,anim,light,res]=['eye','basis[0]','lens','anim','light','resolution'].map(k=>gl.getUniformLocation(prg,k));
 gl.enable(gl.DEPTH_TEST);gl.clearColor(.985,.895,.751,1);
 return {gpu:true,paint(c){
  gl.viewport(0,0,canvas.width,canvas.height);
  gl.uniform3fv(e,c.eye);gl.uniform3fv(b,c.basis);
  gl.uniform4f(lens,2*c.f/c.w,2*c.f/c.h,2*c.cx/c.w-1,1-2*c.cy/c.h);
  gl.uniform4f(anim,c.co,c.si,c.breath,c.pet);gl.uniform3f(light,c.cut,c.sun,c.fade);
  gl.uniform2f(res,canvas.width,canvas.height);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.drawElements(gl.TRIANGLES,mesh.indices.length,mesh.indices.BYTES_PER_ELEMENT===2?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT,0);
 }};
}
// Canvas software rasterizer for browsers without WebGL2. Same triangles,
// perspective projection and per-pixel depth testing. Cache the still room
// between camera changes so a breath redraws only the sleeping cat.
function software(canvas,mesh){
 const ctx=canvas.getContext('2d',{alpha:false});
 const bytes=mesh.vertices,shorts=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.length/2),n=bytes.length/16;
 const idx=mesh.indices,staticEnd=idx.length-mesh.catCount;
 let firstCat=n;for(let j=staticEnd;j<idx.length;j++)firstCat=Math.min(firstCat,idx[j]);
 const verts=new Float32Array(n*8),sx=new Float32Array(n),sy=new Float32Array(n),iz=new Float32Array(n),ph=new Float32Array(n);
 for(let j=0;j<n;j++){
   let i=j*8;
   const x=verts[i]=shorts[i]/5000,y=verts[i+1]=shorts[i+1]/5000,z=verts[i+2]=shorts[i+2]/5000;
   const id=verts[i+3]=bytes[2*i+6];
   let f=Math.min(1,Math.max(0,(y+.726)/.214));
   verts[i+4]=f*f*(3-2*f);
   verts[i+5]=first+pitch*Math.round((z-first)/pitch);
   verts[i+6]=.085+Math.min(.19,Math.max(0,(x-pivot)*.07));
   verts[i+7]=z+(x-pivot)*.55;
 }
 let w=0,h=0,image,color,depth,still,stillDepth,cache='';
 function resize(){
  w=canvas.width;h=canvas.height;image=ctx.createImageData(w,h);color=new Uint32Array(image.data.buffer);
  depth=new Float32Array(w*h);still=new Uint32Array(w*h);stillDepth=new Float32Array(w*h);cache='';
 }
 function draw(c,lo,hi){
  const B=c.basis,[ox,oy,oz]=c.eye,fx=c.f*w/c.w,fy=c.f*h/c.h,cx=c.cx*w/c.w,cy=c.cy*h/c.h;
  for(let i=lo;i<hi;i++){
   const j=i*8;let x=verts[j],y=verts[j+1],z=verts[j+2];
   const tag=verts[j+3];
   if(tag===70){
    let rx=x-pivot,rz=z-verts[j+5];
    x=pivot+rx*c.co+rz*c.si;z=verts[j+5]-rx*c.si+rz*c.co;
   }else if(tag===50){
    const f=verts[j+4];z+=Math.max(0,z-.764)*(c.breath*(.17+.83*f)+c.pet*(1-f)*.08);x+=(x+.22)*c.breath*.23*f;
   }
   x-=ox;y-=oy;z-=oz;
   const d=x*B[6]+y*B[7]+z*B[8];
   const inv=1/d;
   sx[i]=cx+(x*B[0]+y*B[1]+z*B[2])*fx*inv;
   sy[i]=cy-(x*B[3]+y*B[4]+z*B[5])*fy*inv;
   iz[i]=inv;ph[i]=verts[j+7]*inv;
  }
 }
 function fill(c,start,end){
  const cut=c.cut,strength=c.sun,fade=c.fade;
  const rot=c.basis,rayX=c.w/(w*c.f),rayY=c.h/(h*c.f),zeroX=c.cx/c.f,zeroY=c.cy/c.f;
  for(let t=start;t<end;t+=3){
   let a=idx[t],b=idx[t+1],d=idx[t+2];
   if(iz[a]<=0||iz[b]<=0||iz[d]<=0)continue;
   let xa=sx[a],xb=sx[b],xd=sx[d],ya=sy[a],yb=sy[b],yd=sy[d];
   if(Math.min(xa,xb,xd)>=w||Math.max(xa,xb,xd)<0||Math.min(ya,yb,yd)>=h||Math.max(ya,yb,yd)<0)continue;
   if(ya>yb){let tmp=a;a=b;b=tmp}
   if(sy[b]>yd){let tmp=b;b=d;d=tmp}
   if(sy[a]>sy[b]){let tmp=a;a=b;b=tmp}
   xa=sx[a];xb=sx[b];xd=sx[d];ya=sy[a];yb=sy[b];yd=sy[d];
   const y0=Math.max(0,Math.ceil(ya)),y1=Math.min(h,Math.ceil(yd));
   if(y1<=y0)continue;
   const x1=xb-xa,x2=xd-xa,h1=yb-ya,h2=yd-ya,det=x1*h2-x2*h1;
   if(Math.abs(det)<.001)continue;
   const long=x2/h2,near=x1/h1,far=(xd-xb)/(yd-yb);
   const ux=h2/det,uy=-x2/det,vx=-h1/det,vy=x1/det;
   const za=iz[a],zb=iz[b]-za,zd=iz[d]-za,pa=ph[a],pb=ph[b]-pa,pd=ph[d]-pa;
   const I=a*16,J=b*16,K=d*16,tag=bytes[I+6],soft=verts[a*8+6],light=tag===70||tag===11;
   const wood=(tag===40&&verts[8*a+2]>.76)||(tag===10&&verts[8*a+2]<.0002);
   const amount=tag===40?1:.65;
   const r=bytes[I+8],g=bytes[I+9],bl=bytes[I+10],r2=bytes[I+12],g2=bytes[I+13],bl2=bytes[I+14];
   const rj=bytes[J+8]-r,gj=bytes[J+9]-g,bj=bytes[J+10]-bl,rk=bytes[K+8]-r,gk=bytes[K+9]-g,bk=bytes[K+10]-bl;
   const rj2=bytes[J+12]-r2,gj2=bytes[J+13]-g2,bj2=bytes[J+14]-bl2,rk2=bytes[K+12]-r2,gk2=bytes[K+13]-g2,bk2=bytes[K+14]-bl2;
   for(let y=y0;y<y1;y++){
    let m=xa+long*(y-ya),l=y<yb?xa+near*(y-ya):xb+far*(y-yb);
    let from=Math.max(0,Math.ceil(Math.min(m,l))),to=Math.min(w,Math.ceil(Math.max(m,l)));
    let u=(from-xa)*ux+(y-ya)*uy,v=(from-xa)*vx+(y-ya)*vy,off=y*w+from;
    for(let x=from;x<to;x++,off++,u+=ux,v+=vx){
     const z=za+u*zb+v*zd;if(z<=depth[off])continue;
     depth[off]=z;
     let beam=(pa+pb*u+pd*v)/z,phase=(beam-first)/pitch;
     let s=Math.max(0,Math.min(1,.5+(Math.abs(phase-Math.round(phase))-cut)*.5/soft));
     const fall=Math.max(0,Math.min(1,(3.28-beam)/.52,(beam-.675)/.14));s=light?1:s*s*(3-2*s)*strength*fall*fall*(3-2*fall);
     let R=(r+u*rj+v*rk)*(1-s)+(r2+u*rj2+v*rk2)*s;
     let G=(g+u*gj+v*gk)*(1-s)+(g2+u*gj2+v*gk2)*s;
     let B=(bl+u*bj+v*bk)*(1-s)+(bl2+u*bj2+v*bk2)*s;
     if(tag===25){R+=(253-R)*fade;G+=(251-G)*fade;B+=(246-B)*fade}
     if(wood){
      const dx=x*rayX-zeroX,dy=zeroY-y*rayY;
      const ox=c.eye[0]+(rot[6]+rot[0]*dx+rot[3]*dy)/z,oy=c.eye[1]+(rot[7]+rot[1]*dx+rot[4]*dy)/z;
      const U=tag===40?ox:oy,V=tag===40?oy:ox;
      const grain=U*294+1.47*Math.sin(24*U+3.5*V)+Math.sin(8*V+20*U);
      let level=1+amount*(.024*Math.sin(grain)+.016*Math.sin(grain*2.12)+.016*Math.sin(grain*.32)+.015*Math.sin(grain*.14));
      R*=level;G*=level;B*=level;
     }
     if(tag===81){
      const lampZ=c.eye[2]+(rot[8]+rot[5]*(zeroY-y*rayY))/z;
      const band=Math.sin(lampZ*194),shade=(.985+.014*band)*(1-.094*Math.min(1,Math.max(0,(band-.83)/.16)));
      const edge=Math.min(1,Math.max(0,(.2-Math.abs(lampZ-2.16))/.18));
      R=R*shade+2*edge;G=G*.97*shade+10*edge;B=B*.90*shade+11*edge
     }
     color[off]=0xff000000|(Math.min(255,B+.5)<<16)|(Math.min(255,G+.5)<<8)|Math.min(255,R+.5);
    }
   }
  }
 }
 return {gpu:false,paint(c){
   if(w!==canvas.width||h!==canvas.height)resize();
   const partial=!!cache&&c.key===cache;
   if(!partial){
    color.fill(0xffcceaff);depth.fill(0);draw(c,0,n);fill(c,0,staticEnd);
    still.set(color);stillDepth.set(depth);cache=c.key;
   }else{color.set(still);depth.set(stillDepth);draw(c,firstCat,n)}
   fill(c,staticEnd,idx.length);ctx.putImageData(image,0,0)
 }};
}
async function load(){
 const response=await fetch('assets/room.bin?v=4');if(!response.ok)throw Error('Room unavailable');
 let data=await response.arrayBuffer();
 if(new Uint8Array(data)[0]===31){
   data=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 }
 const [magic,count,nt,catCount]=new Uint32Array(data,0,4);
 if(magic!==0x4d554c50||count>500000)throw Error('Bad mesh');
 const indices=count<65536?Uint16Array:Uint32Array;
 return {vertices:new Uint8Array(data,16,count*16),indices:new indices(data,16+count*16,nt),catCount};
}
return {load,hardware,software};
})();
