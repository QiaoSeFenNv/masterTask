const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

// 从实际源文件提取有标记的代码区块，在独立 VM 中运行同一份函数代码，
// 每个测试都有全新 state，不污染 store 单例，也不加载 packview 依赖表。
function markedSource(file,begin,end){
  const source=fs.readFileSync(path.resolve(__dirname,file),'utf8');
  const a=source.indexOf(begin),b=source.indexOf(end,a+begin.length);
  assert.ok(a>=0&&b>a,'缺少测试代码区块：'+begin);
  return source.slice(a+begin.length,b);
}
function freshRing(){
  const state={anim:{kind:'ring'},ringSpin:0,ringMotion:null};
  const context=vm.createContext({state:state});
  vm.runInContext(markedSource('../game/js/store.js','// RING_MOTION_BEGIN','// RING_MOTION_END'),context);
  return context;
}
function freshTop(){
  const context=vm.createContext({pack:{TOP_MS:620},now:()=>0});
  vm.runInContext(markedSource('../game/js/packview.js','// TOP_POSE_BEGIN','// TOP_POSE_END'),context);
  return context.topPose;
}
function near(actual,expected,epsilon){
  assert.ok(Math.abs(actual-expected)<=(epsilon||1e-10),actual+' != '+expected);
}
function fling(c){
  c.beginRing(1000);
  c.rotateRing(14,1016);
  c.rotateRing(18,1033);
  c.rotateRing(16,1050);
  assert.equal(c.releaseRing(1050,false),true);
}

test('ring inertia decays monotonically and stops for good',()=>{
  const c=freshRing();fling(c);
  let lastSpeed=Math.abs(c.state.ringMotion.v),lastSpin=c.state.ringSpin,stopped=false;
  for(let time=1066;time<5000;time+=16){
    const moving=c.tickRing(time,false);
    assert.ok(c.state.ringSpin>=lastSpin);
    lastSpin=c.state.ringSpin;
    if(!moving){stopped=true;break;}
    const speed=Math.abs(c.state.ringMotion.v);
    assert.ok(speed<lastSpeed);
    lastSpeed=speed;
  }
  assert.equal(stopped,true);
  assert.equal(c.state.ringMotion,null);
  const finalSpin=c.state.ringSpin;
  assert.equal(c.tickRing(8000,false),false);
  assert.equal(c.state.ringSpin,finalSpin);
});

test('glide distance is frame-rate independent',()=>{
  const a=freshRing(),b=freshRing();fling(a);fling(b);
  for(let time=1066;time<=6000;time+=16)a.tickRing(time,false);
  b.tickRing(6000,false);
  near(a.state.ringSpin,b.state.ringSpin);
  assert.equal(a.state.ringMotion,null);
  assert.equal(b.state.ringMotion,null);
});

test('reduced motion: no glide on release, stops mid-glide',()=>{
  const c=freshRing();
  c.beginRing(1000);c.rotateRing(20,1020);
  const spin=c.state.ringSpin;
  assert.equal(c.releaseRing(1020,true),false);
  assert.equal(c.tickRing(1100,true),false);
  assert.equal(c.state.ringSpin,spin);
  assert.equal(c.state.ringMotion,null);
  fling(c);
  const spin2=c.state.ringSpin;
  assert.equal(c.tickRing(1100,true),false);
  assert.equal(c.state.ringSpin,spin2);
  assert.equal(c.state.ringMotion,null);
});

test('touchdown takeover freezes without a jump',()=>{
  const c=freshRing();fling(c);c.tickRing(1080,false);
  const visibleSpin=c.state.ringSpin;
  c.beginRing(1090);
  assert.equal(c.state.ringSpin,visibleSpin);
  assert.equal(c.state.ringMotion.v,0);
  assert.equal(c.state.ringMotion.sliding,false);
  c.rotateRing(-5,1106);
  near(c.state.ringSpin,visibleSpin-5*0.0062);
  c.beginRing(1120);
  const spin=c.state.ringSpin;
  assert.equal(c.releaseRing(1140,false),false);
  assert.equal(c.state.ringSpin,spin);
});

test('holding still before release kills stale velocity',()=>{
  const c=freshRing();
  c.beginRing(1000);c.rotateRing(30,1020);
  assert.equal(c.releaseRing(1200,false),false);
  assert.equal(c.state.ringMotion,null);
});

test('angle wrap stays equivalent; leaving ring clears velocity',()=>{
  const c=freshRing();
  c.state.ringSpin=Math.PI*2-0.01;
  c.beginRing(1000);c.rotateRing(10,1020);
  near(c.state.ringSpin,0.052);
  c.releaseRing(1020,false);
  const spin=c.state.ringSpin;
  c.state.anim={kind:'top'};
  assert.equal(c.tickRing(1100,false),false);
  assert.equal(c.state.ringSpin,spin);
  assert.equal(c.state.ringMotion,null);
});

test('velocity cap holds; duplicate timestamps stay finite',()=>{
  const c=freshRing();
  c.beginRing(1000);
  c.rotateRing(100,1016);
  c.rotateRing(100,1016);
  assert.ok(Number.isFinite(c.state.ringMotion.v));
  assert.ok(Math.abs(c.state.ringMotion.v)<=0.012);
});

test('ring drag sensitivity tracks finger closely without snapping and keeps 520ms friction',()=>{
  const c=freshRing();
  const stepAngle=Math.PI*2/9;
  const pxPerCard=stepAngle/c.RING_DRAG_K;
  // Front card sits at rx=160; 1:1 tracking gives ~100-130px per card slot instead of ~58px.
  assert.ok(pxPerCard>95 && pxPerCard<135,'expected ~113px per slot, got '+pxPerCard);
  assert.equal(c.RING_FRICTION_MS,520);
  // Stopping halfway between two cards stays put without snapping.
  const halfStepPx=pxPerCard*0.5;
  c.beginRing(1000);
  c.rotateRing(halfStepPx,1020);
  const stoppedSpin=c.state.ringSpin;
  assert.equal(c.releaseRing(1200,false),false);
  assert.equal(c.tickRing(2000,false),false);
  near(c.state.ringSpin,stoppedSpin);
  assert.ok(Math.abs(stoppedSpin-stepAngle*0.5)<1e-6);
});

test('flight start is frozen and endpoint matches legacy exactly',()=>{
  const poseOf=freshTop();
  const start={x:82,y:390,w:140,h:210,scale:0.85,wscale:0.6};
  const dst={x:121,y:18,w:133,h:200},targetTop=40,at=1000;
  [false,true].forEach(reduced=>{
    const first=poseOf(start,dst,targetTop,at,at,reduced);
    near(first.x,start.x);near(first.y,start.y);
    near(first.w,start.w*start.scale*start.wscale);
    near(first.h,start.h*start.scale);
    assert.equal(first.tilt,0);
    [at+620,at+900].forEach(time=>{
      const last=poseOf(start,dst,targetTop,at,time,reduced);
      assert.equal(last.x,dst.x+dst.w/2);
      assert.equal(last.y,targetTop+dst.y+dst.h/2);
      assert.equal(last.w,dst.w);
      assert.equal(last.h,dst.h);
      assert.equal(last.tilt,0);
    });
  });
});

test('flight arcs upward without overshooting the landing point',()=>{
  const poseOf=freshTop();
  const start={x:60,y:390,w:140,h:210,scale:0.8,wscale:0.5};
  const dst={x:120,y:20,w:135,h:200},targetTop=30,at=1000;
  const endY=targetTop+dst.y+dst.h/2;
  let lifted=false,lastY=start.y;
  for(let time=at;time<=at+620;time+=31){
    const pose=poseOf(start,dst,targetTop,at,time,false);
    assert.ok(pose.y>=endY-1e-9,'must not pass the landing point');
    const p=Math.min(1,(time-at)/620),u=1-Math.pow(1-p,3);
    if(pose.y<start.y+(endY-start.y)*u-0.5)lifted=true;
    lastY=pose.y;
  }
  assert.equal(lifted,true);
  near(lastY,endY);
  // 减弱动效：无弧线、无倾斜，直线 outCubic。
  const mid=poseOf(start,dst,targetTop,at,at+310,true);
  assert.equal(mid.tilt,0);
  near(mid.y,start.y+(endY-start.y)*(1-Math.pow(0.5,3)));
});
