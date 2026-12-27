'use strict';

// Local coordinates are parallel to the bridge of the nose after undoing the
// cat's head tilt. Each shot has its own landmarks in the room's mesh units.
function makeCatEyes(button, getShot, reduced) {
  const wide = { x:972.25, y:777.78, scale:1/4.5, left:2, right:-3 };
  const tall = { x:544.62, y:1315.58, scale:1/2.85, left:3, right:-7 };
  const layer = document.createElement('canvas');
  layer.width = layer.height = 480;
  layer.hidden = true;
  layer.setAttribute('aria-hidden','true');
  layer.style.cssText = 'position:absolute;pointer-events:none;translate:-50% -50%';
  button.prepend(layer);
  const ctx = layer.getContext('2d');
  let shot, pose, iris, frame = 0, lastTap = 0, from = 0, openness = 0;

  function register(model) {
    shot = model;
    pose = model === ROOM.tall ? tall : wide;
    const [cx,cy,w,h] = model.cat;
    const css = layer.style;
    css.left = (50 + (pose.x-cx)*100/w)+'%';
    css.top = (50 + (pose.y-cy)*100/h)+'%';
    css.width = (24000*pose.scale/w)+'%';
    css.height = (24000*pose.scale/h)+'%';
  }

  // Cache the warm, radially streaked iris. The lids move over the eye,
  // so neither a blink nor a glance compresses the pupil.
  function makeIris() {
    const tex = document.createElement('canvas');
    tex.width = tex.height = 128;
    const c = tex.getContext('2d');
    const pixels = c.createImageData(128,128);
    for (let j=0; j<128; j++) for (let i=0; i<128; i++) {
      const x=(i-63.5)/62, y=(j-63.5)/62, r=Math.hypot(x,y);
      if (r>=1) continue;
      const z=Math.sqrt(1-r*r);
      const phi=Math.atan2(y,x);
      const fibers=0.08*Math.sin(89*phi+3*r)+0.05*Math.cos(51*phi-8*r)+0.05*Math.sin(192*phi);
      const sun=Math.max(0,0.72*z+0.42*y-0.24*x);
      const light=(0.44+0.64*sun+fibers)*smooth(0,0.21,1-r);
      const k=4*(j*128+i);
      pixels.data[k]=30+(156+42*z)*light;
      pixels.data[k+1]=19+(156+15*z)*light;
      pixels.data[k+2]=10+(80-30*z)*light;
      pixels.data[k+3]=255;
    }
    c.putImageData(pixels,0,0);
    return tex;
  }

  function smooth(lo,hi,n) {
    const t=Math.max(0,Math.min(1,(n-lo)/(hi-lo)));
    return t*t*(3-2*t);
  }

  function eye(side, amount, look) {
    if (amount<=0) return;
    ctx.save();
    ctx.translate(68*side,side<0 ? pose.left : pose.right);
    ctx.scale(-side,1);
    // Move the upper lid farther than the lower one, conserving the two canthi.
    const a=Math.sin(amount*1.42);
    function upper() {
      ctx.moveTo(-32,-14);
      ctx.bezierCurveTo(-23,-8-16*a,-14,-4-21*a,0,-23*a);
      ctx.bezierCurveTo(16,4-25*a,26,4-7*a,30,17);
    }
    ctx.globalAlpha=smooth(0,0.24,amount);
    ctx.lineJoin='round';ctx.lineCap='round';
    ctx.beginPath();upper();
    ctx.bezierCurveTo(26,4+10*a,16,4+15*a,0,18*a);
    ctx.bezierCurveTo(-14,-4+19*a,-23,-8+13*a,-32,-14);
    ctx.closePath();
    ctx.fillStyle='#3e2012';
    ctx.shadowColor='rgba(74,27,4,.7)';ctx.shadowBlur=9;ctx.fill();
    ctx.shadowBlur=0;
    ctx.lineWidth=3.6;ctx.strokeStyle='#502413';ctx.stroke();
    ctx.save();
    ctx.clip();
    const x=1-side*look, y=-3;
    ctx.drawImage(iris,x-28,y-28,56,56);
    ctx.fillStyle='#140e09';
    ctx.beginPath();ctx.ellipse(x,y,15.3,24,0,0,2*Math.PI);ctx.fill();
    const shade=ctx.createLinearGradient(0,-23*a,0,17);
    shade.addColorStop(0,'rgba(23,10,5,.86)');
    shade.addColorStop(.42,'rgba(32,16,0,.03)');
    shade.addColorStop(1,'rgba(103,50,12,.18)');
    ctx.fillStyle=shade;ctx.fillRect(-35,-32,70,60);
    // The reflected window stays toward the same light source in both eyes.
    const gleam=ctx.createRadialGradient(0,-12,0,0,-12,18);
    gleam.addColorStop(0,'rgba(210,232,245,.32)');
    gleam.addColorStop(1,'rgba(186,210,231,0)');
    ctx.fillStyle=gleam;ctx.fillRect(-30,-30,60,50);
    ctx.fillStyle='#fff6d9';
    ctx.beginPath();ctx.ellipse(side*2,-11,3.9,3.3,0,0,2*Math.PI);ctx.fill();
    ctx.fillStyle='#fff1b7bc';
    ctx.beginPath();ctx.arc(side*8,-7,1.7,0,2*Math.PI);ctx.fill();
    ctx.restore();
    ctx.beginPath();upper();
    ctx.strokeStyle='#301408';ctx.lineWidth=4.2;ctx.stroke();
    ctx.restore();
  }

  function paint(t) {
    const model=getShot();
    if (!model) { sleep();return; }
    if (shot!==model) register(model);
    if (!iris) iris=makeIris();
    layer.hidden=false;
    ctx.setTransform(2,0,0,2,240,240);
    ctx.clearRect(-120,-120,240,240);
    ctx.rotate(-Math.PI/4);
    const still=reduced.matches;
    const rise=still?1:smooth(0,395,t);
    const fall=still?0:smooth(1550,2140,t);
    openness=(from+(1-from)*rise)*(1-fall);
    const glance=still?0:-3+4*smooth(505,710,t)-smooth(990,1250,t);
    eye(-1,openness*.96,glance);
    eye(1,openness,glance);
  }
  function sleep() {
    cancelAnimationFrame(frame);
    frame=openness=from=0;
    layer.hidden=true;
  }
  function tick(now) {
    const elapsed=Math.max(0,now-lastTap);
    if (elapsed>=(reduced.matches?1200:2140)||!getShot()) {sleep();return;}
    paint(elapsed);
    frame=requestAnimationFrame(tick);
  }
  function wake() {
    from=openness;
    lastTap=performance.now();
    if (!frame) frame=requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)sleep()});
  return {wake,sleep};
}
