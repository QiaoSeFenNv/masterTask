const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const holo=require('../game/js/holo-card.js');
const animation=require('../game/js/animation.js');
const env=require('../game/js/env.js'),draw=require('../game/js/draw.js');
const roles=require('../game/data/roles.js').roles;
function setup() {
  const win=()=>({windowWidth:375,windowHeight:812,pixelRatio:2,safeArea:{top:44,bottom:778}});
  env.setWx({getWindowInfo:win,getSystemInfoSync:win});
  env.refreshMetrics();
  const stack=[],ops=[];
  const ctx=new Proxy({globalAlpha:1,save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()??1;},
    measureText:s=>({width:String(s).length*6}),createLinearGradient:()=>({addColorStop(){}}),
    createRadialGradient:()=>({addColorStop(){}}),drawImage:(...args)=>ops.push(args)},
    {get:(o,k)=>k in o?o[k]:()=>{}});
  draw.init({width:750,height:1624,getContext:()=>ctx});
  return {vp:env.viewport(),state:{status:'ready',tab:'today',draw:{date:'2026-11-27',seed:'holo-test',role:roles[0],tasks:[]},anim:{kind:''},scroll:0},ops};
}
function frame(v,vp,state,time,options) {animation.withTime(time,()=>v.render(vp,state,options));return v.snapshot();}
function materialHarness(unsupported=false) {
  const canvases=[],stats={gradients:0,draws:[],rotations:[],allocations:0};
  function createCanvas(width,height) {
    const stack=[],c={globalAlpha:1,_blend:'source-over'};
    Object.defineProperty(c,'globalCompositeOperation',{get(){return this._blend;},set(v){if(!unsupported || v==='source-over')this._blend=v;}});
    c.save=()=>stack.push({alpha:c.globalAlpha,blend:c._blend});
    c.restore=()=>{const s=stack.pop();assert.ok(s,'Balanced context stack');c.globalAlpha=s.alpha;c._blend=s.blend;};
    c.createLinearGradient=c.createRadialGradient=()=>{stats.gradients++;return {addColorStop(){}};};
    c.drawImage=(...args)=>stats.draws.push({args,blend:c._blend,alpha:c.globalAlpha});
    c.rotate=a=>stats.rotations.push(a);
    for(const k of ['setTransform','scale','translate','beginPath','moveTo','lineTo','quadraticCurveTo','closePath','clip','clearRect','fillRect','arc','fill','stroke'])c[k]=()=>{};
    const canvas={width,height,getContext:()=>c};canvases.push(canvas);stats.allocations++;return canvas;
  }
  return {createCanvas,stats,canvases};
}
test('Pointer events only change targets; frame update clamps tilt and derives glare/film',()=>{
  const s=holo.createHoloState();assert.equal(holo.setTarget(s,3,-4),true);
  assert.equal(s.tiltX,0);assert.equal(s.tiltY,0);assert.equal(s.nx,0);
  for(let i=0;i<60;i++)holo.update(s,i*1000/60,true,false);
  assert.equal(s.tiltX,12);assert.equal(s.tiltY,12);
  assert.equal(s.glareX,1);assert.equal(s.glareY,0);assert.equal(s.holoOpacity,.55);
  assert.equal(holo.busy(s),false);assert.equal(holo.setTarget(s,NaN,1),false);
});
test('Time-corrected tracking has the same response at 30, 60 and 120 Hz',()=>{
  const values=[];
  for(const fps of [30,60,120]) {
    const s=holo.createHoloState();holo.update(s,0,true,false);holo.setTarget(s,.8,-.6);
    for(let i=1;i<=fps/2;i++)holo.update(s,i*1000/fps,true,false);
    values.push(s.nx);
  }
  assert.ok(Math.max(...values)-Math.min(...values)<1e-9);
});
test('Release returns exactly in 420ms with no overshoot or restarting the return',()=>{
  const s=holo.createHoloState();holo.setTarget(s,.8,.7);holo.update(s,0,true,true);
  assert.equal(holo.release(s,1000),true);const start={nx:s.nx,ny:s.ny,angle:s.holoAngle};
  holo.update(s,1210,true,false);assert.equal(s.nx,start.nx*.125);
  assert.ok(s.nx>0 && s.ny>0);holo.release(s,1300);
  holo.update(s,1420,true,false);assert.equal(s.nx,0);assert.equal(s.ny,0);assert.equal(s.holoOpacity,0);
  assert.equal(s.holoAngle,start.angle);assert.equal(holo.busy(s),false);
});
test('Hue does not spin while held still, crosses the angle seam without a full turn, and is stable at rest',()=>{
  const s=holo.createHoloState();holo.setTarget(s,-1,.01);holo.update(s,0,true,true);
  const angle=s.holoAngle;holo.setTarget(s,-1,-.01);holo.update(s,16,true,true);
  assert.ok(Math.abs(s.holoAngle-angle)<.03);
  const held=s.holoAngle;for(let i=1;i<40;i++)holo.update(s,16+i*16,true,false);
  assert.equal(s.holoAngle,held);holo.release(s,1000);holo.update(s,1420,true,false);
  const idle=JSON.stringify([s.nx,s.ny,s.holoAngle,s.holoOpacity]);
  holo.update(s,9999,true,false);assert.equal(JSON.stringify([s.nx,s.ny,s.holoAngle,s.holoOpacity]),idle);
});
test('Sustained interactive dropped frames reduce quality, but idle gaps do not',()=>{
  const s=holo.createHoloState();holo.update(s,0,true,false);
  for(let i=1;i<=50;i++) {holo.setTarget(s,i%2?.8:-.8,.5);holo.update(s,i*34,true,false);}
  assert.equal(s.quality,'reduced');assert.ok(Math.abs(s.tiltY)>0);
  const idle=holo.createHoloState();
  for(let i=0;i<60;i++){holo.setTarget(idle,.4,.4);holo.update(idle,i*3000,true,false);}
  assert.equal(idle.quality,'full');
});
test('Reduced-motion snaps to targets/neutral and disabled holo clears its interaction',()=>{
  const s=holo.createHoloState();holo.setTarget(s,.5,-.5);holo.update(s,10,true,true);
  assert.equal(s.nx,.5);holo.release(s,20);holo.update(s,20,true,true);assert.equal(s.nx,0);
  holo.setTarget(s,1,1);holo.update(s,30,false,false);assert.equal(s.target.active,false);assert.equal(holo.busy(s),false);
});
test('All material gradients/stamps are cached, rendering is read-only, and alpha/blend are restored',()=>{
  setup();const h=materialHarness(),r=holo.createRenderer(h),s=holo.createHoloState(),image={width:420,height:630};
  const output=r.surface(image,s);assert.notEqual(output,image);
  const count=h.stats.allocations,gradients=h.stats.gradients;
  assert.equal(count,5);assert.equal(gradients,3);
  const first=h.stats.draws.length;r.surface(image,s);assert.equal(h.stats.draws.length,first,'Stable frame reused');
  for(let i=0;i<30;i++) {holo.setTarget(s,(i%3-1)*.6,.4);holo.update(s,i*16,true,false);const before=JSON.stringify(s);r.surface(image,s);assert.equal(JSON.stringify(s),before);}
  assert.equal(h.stats.allocations,count);assert.equal(h.stats.gradients,gradients);
  assert.equal(output.getContext('2d').globalAlpha,1);assert.equal(output.getContext('2d').globalCompositeOperation,'source-over');
});
test('Unsupported blend modes fall back to low-opacity source-over and reduced hue stays fixed',()=>{
  setup();const h=materialHarness(true),r=holo.createRenderer(h),s=holo.createHoloState(),image={};
  holo.setTarget(s,1,1);holo.update(s,0,true,true);r.surface(image,s);
  const draws=h.stats.draws;assert.ok(draws.every(d=>d.blend==='source-over'));
  assert.ok(draws[1].alpha<.06 && draws[2].alpha<=.12);
  h.stats.rotations.length=0;s.quality='reduced';r.surface(image,s);
  assert.equal(h.stats.rotations[0],0);assert.equal(h.stats.rotations.at(-1),0);
});
test('Missing secondary Canvas falls back once without touching the main canvas',()=>{
  setup();let calls=0;const r=holo.createRenderer({createCanvas:()=>{calls++;return null;}}),image={},s=holo.createHoloState();
  assert.equal(r.surface(image,s),image);assert.equal(r.surface(image,s),image);assert.equal(calls,1);
});
test('Today gestures interpolate, stay bounded, exit once, return, and preserve tap-to-flip',()=>{
  const {vp,state}=setup(),v=require('../game/js/today-card.js').create({holo:true});
  frame(v,vp,state,1000);const r=v.rect(vp);
  animation.withTime(1000,()=>assert.equal(v.begin(r.x+r.w*.5,r.y+r.h*.5),true));
  animation.withTime(1000,()=>v.move(r.x+r.w*.82,r.y+r.h*.78));assert.equal(v.snapshot().holo.tiltY,0);
  let pose=frame(v,vp,state,1016);assert.ok(pose.holo.tiltY>0 && pose.holo.tiltY<12);assert.ok(pose.holo.tiltX<0);
  animation.withTime(1016,()=>v.move(-100,-100));assert.equal(v.snapshot().holo.active,false);
  animation.withTime(1020,()=>v.move(r.x+r.w*.7,r.y+r.h*.7));assert.equal(v.snapshot().holo.active,false);
  animation.withTime(1020,()=>v.end(false,false));pose=frame(v,vp,state,1436);assert.equal(pose.holo.tiltY,0);assert.equal(pose.busy,false);assert.equal(pose.back,false);
  animation.withTime(1500,()=>{v.begin(r.x+r.w/2,r.y+r.h/2);v.end(false,true);});
  assert.equal(frame(v,vp,state,1500+v.TURN_MS).back,true);
  assert.equal(v.snapshot().holo.holoOpacity,0);
});
test('Inverse projected hit testing keeps glare on the fingertip even while tilted',()=>{
  const {vp,state}=setup(),v=require('../game/js/today-card.js').create({holo:true});
  frame(v,vp,state,0);const r=v.rect(vp);
  v.hover(r.x+r.w*.72,r.y+r.h*.68);for(let i=1;i<=60;i++)frame(v,vp,state,i*16);
  const s=v.snapshot().holo,yaw=s.tiltY*Math.PI/180,pitch=s.tiltX*Math.PI/180;
  const nx=.5,ny=-.4,x=nx*r.w/2,y=ny*r.h/2,z=1;
  const xx=x*Math.cos(yaw)+z*Math.sin(yaw),zz=-x*Math.sin(yaw)+z*Math.cos(yaw);
  const yy=y*Math.cos(pitch)-zz*Math.sin(pitch),depth=y*Math.sin(pitch)+zz*Math.cos(pitch),k=900/(900-depth);
  const point={x:r.x+r.w/2+xx*k,y:r.y+r.h/2+yy*k};
  v.hover(point.x,point.y);
  for(let i=61;i<=120;i++)frame(v,vp,state,i*16);
  assert.ok(Math.abs(v.snapshot().holo.nx-nx)<.001);assert.ok(Math.abs(v.snapshot().holo.ny-ny)<.001);
});
test('The real today entry gates holo during PAG and leaves history instances unchanged',()=>{
  const {vp,state}=setup(),v=require('../game/js/today-card.js');v.reset();
  const view=require('../game/js/render.js');
  animation.withTime(0,()=>view.renderToday(vp,state));assert.equal(v.snapshot().holo.enabled,true);
  v.hover(230,350);
  animation.withTime(16,()=>view.renderToday(vp,{...state,anim:{kind:'reveal'}}));
  assert.equal(v.snapshot().holo.enabled,false);assert.equal(v.snapshot().holo.holoOpacity,0);
  assert.equal(v.begin(200,300),false);
  animation.withTime(32,()=>view.renderToday(vp,state));assert.equal(v.snapshot().holo.enabled,true);
  const history=require('../game/js/today-card.js').create();frame(history,vp,state,100);
  const r=history.rect(vp);history.begin(r.x,r.y);history.move(r.x+r.w*.7,r.y+50);
  assert.ok(Math.abs(history.snapshot().yaw)>12*Math.PI/180);assert.equal(history.snapshot().holo,null);
});
test('This patch introduces no autonomous clock or gameplay/tear changes',()=>{
  const source=fs.readFileSync('game/js/holo-card.js','utf8');
  assert.doesNotMatch(source,/requestAnimationFrame\s*\(|setTimeout\s*\(|setInterval\s*\(/);
  assert.doesNotMatch(source,/require\(['"]\.\/store|BASE_URL|TEAR_SWIPE|FLIP_MS|\.mp4/);
  assert.equal(holo.MAX_TILT,12);assert.equal(holo.RETURN_MS,420);
});
test('A failed overlay draw restores every nested Canvas save before falling back',()=>{
  setup();const h=materialHarness(),r=holo.createRenderer(h),s=holo.createHoloState(),image={};
  const output=r.surface(image,s),c=output.getContext('2d'),original=c.drawImage;
  let calls=0;c.drawImage=(...args)=>{if(++calls===2)throw Error('device composite failed');original(...args);};
  holo.setTarget(s,.8,.8);holo.update(s,0,true,true);
  assert.equal(r.surface(image,s),image);assert.equal(c.globalAlpha,1);assert.equal(c.globalCompositeOperation,'source-over');
  assert.equal(r.surface(image,s),image);assert.equal(calls,2,'Failure is sticky, not retried every frame');
});
test('A second finger neither steals the today gesture nor ends the owning touch',()=>{
  const {vp,state}=setup(),app=require('../game/js/app.js'),store=require('../game/js/store.js');
  Object.assign(store.state,state);const viewer=require('../game/js/today-card.js');viewer.reset();
  animation.withTime(1000,()=>app.render(1000));const r=viewer.rect(vp);
  const first={identifier:1,clientX:r.x+r.w*.5,clientY:r.y+r.h*.5};
  const other={identifier:2,clientX:r.x+r.w*.1,clientY:r.y+r.h*.1};
  animation.withTime(1000,()=>app.onTouchStart({touches:[first]}));assert.equal(viewer.snapshot().dragging,true);
  app.onTouchStart({touches:[other,first]});app.onTouchEnd({touches:[first],changedTouches:[other]});
  assert.equal(viewer.snapshot().dragging,true);
  animation.withTime(1000,()=>app.onTouchMove({touches:[other,{...first,clientX:r.x+r.w*.75,clientY:r.y+r.h*.75}]}));
  animation.withTime(1016,()=>app.render(1016));assert.ok(viewer.snapshot().holo.tiltY>0);
  animation.withTime(1016,()=>app.onTouchEnd({touches:[],changedTouches:[first]}));
  animation.withTime(1436,()=>app.render(1436));assert.equal(viewer.snapshot().holo.tiltY,0);assert.equal(viewer.snapshot().dragging,false);
});
