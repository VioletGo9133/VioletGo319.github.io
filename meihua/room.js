'use strict';
// A single indexed 3D room, with baked indirect lighting and independent UVs for the materials.
const Studio = (()=>{
const viewVS=`#version 300 es
precision highp float;
precision highp int;
in vec3 xyz;
in float groupId;
in vec3 shade;
in vec2 uv;
uniform vec3 eye;
uniform vec3 basis[3];
uniform vec4 lens;
out vec3 tint;
out vec2 st;
flat out int tag;
void main(){
 tag=int(groupId);
 vec3 rel=xyz*.00025-eye;
 float d=dot(basis[2],rel);
 gl_Position=vec4(dot(rel,basis[0])*lens.x+d*lens.z,dot(rel,basis[1])*lens.y+d*lens.w,d*1.003-.04,d);
 tint=shade*1.25;
 st=uv;
}`;
const viewFS=`#version 300 es
precision highp float;
precision highp int;
in vec3 tint;
in vec2 st;
flat in int tag;
uniform sampler2D finishes;
uniform float focus;
out vec4 color;
void main(){
 vec3 c=tint;
 if(tag%10==1)c*=texture(finishes,st).rgb;
 if(tag==25)c=mix(c,vec3(.993,.992,.982),focus);
 color=vec4(c,1.);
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
 for(const [key,num,type,normal,offset] of [['xyz',3,gl.SHORT,false,0],['groupId',1,gl.UNSIGNED_BYTE,false,6],['shade',3,gl.UNSIGNED_BYTE,true,8],['uv',2,gl.UNSIGNED_SHORT,true,12]]){
  const id=gl.getAttribLocation(prg,key);gl.enableVertexAttribArray(id);gl.vertexAttribPointer(id,num,type,normal,16,offset)
 }

 const [e,b,lens,focus]=['eye','basis[0]','lens','focus'].map(k=>gl.getUniformLocation(prg,k));
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mesh.surface);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.generateMipmap(gl.TEXTURE_2D);
 const ext=gl.getExtension('EXT_texture_filter_anisotropic');
 if(ext)gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
 gl.enable(gl.DEPTH_TEST);gl.clearColor(.80,.80,.80,1);
 return {gpu:true,paint(c){
  gl.viewport(0,0,canvas.width,canvas.height);
  gl.uniform3fv(e,c.eye);gl.uniform3fv(b,c.basis);
  gl.uniform4f(lens,2*c.f/c.w,2*c.f/c.h,2*c.cx/c.w-1,1-2*c.cy/c.h);
  gl.uniform1f(focus,c.fade);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.drawElements(gl.TRIANGLES,mesh.indices.length,mesh.indices.BYTES_PER_ELEMENT===2?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT,0);
 }};
}
// Same perspective-correct geometry, UV mapping and depth tests on devices without WebGL2.
function software(canvas,mesh){
 const ctx=canvas.getContext('2d',{alpha:false});
 const tex=document.createElement('canvas'),iw=tex.width=mesh.surface.naturalWidth,ih=tex.height=mesh.surface.naturalHeight;
 const aux=tex.getContext('2d');aux.drawImage(mesh.surface,0,0);
 const pixels=aux.getImageData(0,0,iw,ih).data;tex.width=tex.height=1;
 const bytes=mesh.vertices,shorts=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.length/2),n=bytes.length/16;
 const idx=mesh.indices,sx=new Float32Array(n),sy=new Float32Array(n),iz=new Float32Array(n),us=new Float32Array(n),vs=new Float32Array(n);
 let w=0,h=0,image,color,depth;
 function resize(){
  w=canvas.width;h=canvas.height;image=ctx.createImageData(w,h);color=new Uint32Array(image.data.buffer);depth=new Float32Array(w*h);
 }
 function draw(c){
  const B=c.basis,[ox,oy,oz]=c.eye,fx=c.f*w/c.w,fy=c.f*h/c.h,cx=c.cx*w/c.w,cy=c.cy*h/c.h;
  for(let i=0;i<n;i++){
   const j=i*8,x=shorts[j]*.00025-ox,y=shorts[j+1]*.00025-oy,z=shorts[j+2]*.00025-oz;
   const d=x*B[6]+y*B[7]+z*B[8],inv=1/d;
   sx[i]=cx+(x*B[0]+y*B[1]+z*B[2])*fx*inv;
   sy[i]=cy-(x*B[3]+y*B[4]+z*B[5])*fy*inv;
   iz[i]=inv;us[i]=((shorts[j+6]&65535)*iw/65535-.5)*inv;vs[i]=((shorts[j+7]&65535)*ih/65535-.5)*inv;
  }
 }
 function fill(c){
  const fade=c.fade,end=idx.length,start=0;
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

   const za=iz[a],zb=iz[b]-za,zd=iz[d]-za,ua=us[a],ub=us[b]-ua,ud=us[d]-ua,va=vs[a],vb=vs[b]-va,vd=vs[d]-va;
   const I=a*16,J=b*16,K=d*16,tag=bytes[I+6],surface=tag%10===1;
   const r=bytes[I+8],g=bytes[I+9],bl=bytes[I+10];
   const rj=bytes[J+8]-r,gj=bytes[J+9]-g,bj=bytes[J+10]-bl,rk=bytes[K+8]-r,gk=bytes[K+9]-g,bk=bytes[K+10]-bl;
   for(let y=y0;y<y1;y++){
    let m=xa+long*(y-ya),l=y<yb?xa+near*(y-ya):xb+far*(y-yb);
    let from=Math.max(0,Math.ceil(Math.min(m,l))),to=Math.min(w,Math.ceil(Math.max(m,l)));
    let u=(from-xa)*ux+(y-ya)*uy,v=(from-xa)*vx+(y-ya)*vy,off=y*w+from;
    for(let x=from;x<to;x++,off++,u+=ux,v+=vx){
     const z=za+u*zb+v*zd;if(z<=depth[off])continue;
     depth[off]=z;

     let R=(r+u*rj+v*rk)*1.25,G=(g+u*gj+v*gk)*1.25,B=(bl+u*bj+v*bk)*1.25;
     if(surface){
       const X=(ua+ub*u+ud*v)/z,Y=(va+vb*u+vd*v)/z;
       const x0=X|0,y0=Y|0,i=(x0+y0*iw)*4,k=i+iw*4,x1=X-x0,y1=Y-y0;
       const p=(1-x1)*(1-y1)/255,q=x1*(1-y1)/255,m=(1-x1)*y1/255,n=x1*y1/255;
       R*=pixels[i]*p+pixels[i+4]*q+pixels[k]*m+pixels[k+4]*n;
       G*=pixels[i+1]*p+pixels[i+5]*q+pixels[k+1]*m+pixels[k+5]*n;
       B*=pixels[i+2]*p+pixels[i+6]*q+pixels[k+2]*m+pixels[k+6]*n;
     }
     if(tag===25){R+=(253-R)*fade;G+=(253-G)*fade;B+=(250-B)*fade}
     color[off]=0xff000000|(Math.min(255,B+.5)<<16)|(Math.min(255,G+.5)<<8)|Math.min(255,R+.5);
    }
   }
  }
 }
 return {gpu:false,paint(c){
   if(w!==canvas.width||h!==canvas.height)resize();
   color.fill(0xffcecece);depth.fill(0);draw(c);fill(c);ctx.putImageData(image,0,0)
 }};
}
async function load(){
 const surface=new Image();surface.src='assets/finishes.webp?v=5';
 const [response]=await Promise.all([fetch('assets/room.bin?v=5'),surface.decode()]);
 if(!response.ok)throw Error('Room unavailable');
 let data=await response.arrayBuffer();
 if(new Uint8Array(data)[0]===31){
   data=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 }
 const [magic,count,nt,version]=new Uint32Array(data,0,4);
 if(magic!==0x4d554c50||count>500000||version!==5)throw Error('Bad mesh');
 const indices=count<65536?Uint16Array:Uint32Array;
 return {vertices:new Uint8Array(data,16,count*16),indices:new indices(data,16+count*16,nt),surface};
}
return {load,hardware,software};
})();
