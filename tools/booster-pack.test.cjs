const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const surface=require('../game/js/packet-surface.js');
const pack=require('../game/js/pack.js'),spec=require('../game/js/pag-tear-template.js');
const env=require('../game/js/env.js'),draw=require('../game/js/draw.js'),layout=require('../game/js/layout.js');
const roles=require('../game/data/roles.js').roles;
function context() {
  const ops=[],stack=[];
  const c=new Proxy({globalAlpha:1,
    save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()??1;},
    createLinearGradient:(...args)=>{const stops=[];ops.push(['gradient',args,stops]);return {addColorStop:(...stop)=>stops.push(stop)};},
    createRadialGradient:()=>({addColorStop(){}}),measureText:text=>({width:String(text).length*6})
  },{get:(o,key)=>key in o?o[key]:(...args)=>ops.push([key,...args])});
  return {c,ops};
}
function setup(height) {
  const win=()=>({windowWidth:375,windowHeight:height,pixelRatio:2,safeArea:{top:0,bottom:height}});
  env.setWx({getWindowInfo:win,getSystemInfoSync:win});
  const result=context();draw.init({width:750,height:height*2,getContext:()=>result.c});
  return {...result,vp:env.viewport(),state:{status:'ready',tab:'today',offer:roles.slice(),picked:[],anim:{kind:'pack'},scroll:0}};
}
test('Booster has the reference-style slender ratio and one geometry for Canvas and PAG',()=>{
  const r=pack.tearRect(92);
  assert.equal(r.w,139);assert.equal(r.h,278);assert.equal(r.w/r.h,.5);assert.ok(r.w/r.h<.56);
  assert.equal(r.w,surface.WIDTH);assert.equal(r.h,surface.HEIGHT);
  assert.deepEqual(spec.packet,{x:r.x,y:r.y-92,width:r.w,height:r.h,seam:surface.SEAM,tiltDegrees:8,returnMs:260});
  const body=spec.textures.find(t=>t.name==='packet-body');assert.equal(body.width,r.w);assert.equal(body.height,r.h);
});
test('The single selectable booster preserves the final aspect and fits small screens with captions',()=>{
  const view=require('../game/js/packview.js');
  for(const height of [460,540,667,844]) {
    const {vp,state}=setup(height),zones=view.render(vp,state).zones;
    assert.equal(zones.length,1);
    for(const z of zones) {
      assert.ok(Math.abs(z.rect.w/(z.rect.h-48)-surface.WIDTH/surface.HEIGHT)<1e-9);
      assert.ok(z.rect.y>=layout.contentTop(vp));assert.ok(z.rect.y+z.rect.h<=layout.contentBottom(vp));
      assert.ok(z.rect.x>=layout.PAD);assert.ok(z.rect.x+z.rect.w<=375-layout.PAD);
    }
  }
});
test('Missing artwork and foil still paint a complete foil pouch on frame one',()=>{
  const {c,ops}=context();
  for(const series of pack.SERIES)surface.paint(c,null,{x:0,y:0,w:139,h:278},series,{shadow:false});
  assert.equal(ops.filter(op=>op[0]==='fillRect'&&op[3]===139&&op[4]===278).length,3);
  const texts=ops.filter(op=>op[0]==='fillText').map(op=>op[1]);
  assert.ok(texts.includes('每日角色'));
  assert.ok(texts.includes('18张/包'));
  assert.ok(texts.includes('收容弹 · SCP-049'));
  assert.equal(ops.filter(op=>op[0]==='drawImage').length,0);assert.equal(c.globalAlpha,1);
  // materialOnly stays text-free for the cached translucent foil mask builder.
  const mat=context();
  surface.paint(mat.c,null,{x:0,y:0,w:139,h:278},pack.SERIES[0],{shadow:false,materialOnly:true,sheen:false});
  assert.equal(mat.ops.filter(op=>op[0]==='fillText').length,0);
});
test('Pouch has a clean straight outline and two 1px seal hairlines',()=>{
  const {c,ops}=context();surface.paint(c,null,{x:0,y:0,w:139,h:278},pack.SERIES[0],{shadow:false});
  const path=ops.slice(ops.findIndex(op=>op[0]==='beginPath')+1,ops.findIndex(op=>op[0]==='closePath'));
  assert.equal(path[0][0],'moveTo');assert.deepEqual(path[0].slice(1),[0,5]);
  // No serration: the top and bottom edges are straight, with no zigzag teeth.
  assert.equal(path.filter(op=>op[0]==='lineTo'&&op[2]===278*.001).length,0);
  assert.equal(path.filter(op=>op[0]==='lineTo'&&op[2]===278*.999).length,0);
  assert.ok(path.some(op=>op[0]==='lineTo'&&op[2]===0));
  // Clean 4-side rounded rect: one straight lineTo per edge, no collinear right-edge remnants.
  assert.deepEqual(path.filter(op=>op[0]==='lineTo').map(op=>op.slice(1)),[[0,273],[134,278],[139,5],[5,0]]);
  // One clean 1px metallic hairline at the inner edge of each seal, and no ridge lines.
  assert.equal(ops.filter(op=>op[0]==='fillRect'&&op[4]===1).length,2);
});
test('1:2 SCP-049 cover framing fills 139x278 without distortion, keeps 18张/包 below tear seam, and omits duplicate front typography',()=>{
  const {c,ops}=context(),image={width:900,height:1800};
  surface.paint(c,image,{x:10,y:20,w:139,h:278},pack.SERIES[0],{shadow:false});
  const drawOps=ops.filter(op=>op[0]==='drawImage');assert.equal(drawOps.length,4);
  for(const op of drawOps){
    const [,imgArg,sx,sy,sw,sh,dx,dy,dw,dh]=op;
    assert.equal(imgArg,image);
    assert.ok(Math.abs(sw/sh-dw/dh)<1e-9);
    assert.ok(dx>=0&&dx+dw<=139.001);
  }
  const [, , ,subjSy,subjSw,subjSh,subjDx,subjDy,subjDw,subjDh]=drawOps[0];
  assert.equal(subjSw,900);assert.equal(subjDx,0);assert.equal(subjDw,139);
  assert.ok(subjSy<=336&&subjSy+subjSh>=1480);
  assert.ok(subjDy<=278*.08+.5&&subjDy+subjDh>=278*.90-.5);
  // Top-right 18张/包 badge (srcY 46..93) stays safely below SEAM=46.5 + max jag 2.4 = 48.9.
  const [, , ,hdrSy, ,hdrSh, ,hdrDy, ,hdrDh]=drawOps[1];
  assert.ok(hdrDy+((46-hdrSy)/hdrSh)*hdrDh>surface.SEAM+2.4);
  // Bottom series line clears bottom heat seal (250.2).
  assert.ok(drawOps[3][7]+drawOps[3][9]<=278*.90);
  // No duplicate Canvas text over artwork that already has baked typography.
  assert.equal(ops.filter(op=>op[0]==='fillText').length,0);
});
test('Painter and flattened opening remain self-contained for the PAG texture builder',()=>{
  for(const painter of [surface.paint,surface.interior]) {
    const copy=vm.runInNewContext('('+painter.toString()+')');const {c}=context();
    if(painter===surface.paint)copy(c,null,{x:0,y:0,w:139,h:278},pack.SERIES[0],{shadow:false});
    else copy(c,{x:0,y:0,w:160,h:40},pack.SERIES[0],1);
    assert.equal(c.globalAlpha,1);
  }
});
test('All strip and body textures use the updated whole-booster print, and share the tear seam',()=>{
  const textures=require('../game/js/tear-textures.js'),calls=[];
  const painter=(c,image,rect)=>calls.push(rect);
  for(const t of spec.textures.filter(t=>t.name==='packet-body'||t.name.startsWith('strip-')))
    textures.paint(context().c,t.name,t.width,t.height,pack.SERIES[0],null,painter,null,null,spec.packet);
  assert.equal(calls.length,4);
  for(const r of calls)assert.deepEqual(r,{x:0,y:0,w:139,h:278});
  assert.equal(surface.SEAM,46.5);assert.ok(spec.textures.filter(t=>t.name.startsWith('strip-')).every(t=>t.height===64));
});
test('Seal masks have the correct new dimensions and remain small project assets',()=>{
  for(const series of pack.SERIES) {
    const data=fs.readFileSync(require('node:path').join(__dirname,'../game/assets/packet-foil-deep.png'));
    assert.equal(data.subarray(1,4).toString(),'PNG');assert.equal(data.readUInt32BE(16),surface.WIDTH*2);
    assert.equal(data.readUInt32BE(20),surface.HEIGHT*2);assert.ok(data.length<200000,'cached foil material should stay below 200KB');
  }
});
test('Dragging cached printing never rebuilds it; a late-loaded image or foil invalidates just the face',()=>{
  const canvases=[];let foil=null;
  const wx={createOffscreenCanvas:({width,height})=>{const {c}=context();const canvas={width,height,getContext:()=>c};canvases.push(canvas);return canvas;}};
  const scope={module:{exports:{}},require:name=>{
    if(name==='./env.js')return {getWx:()=>wx};if(name==='./assets.js')return {foil:()=>foil};throw Error('Unexpected '+name);
  }};
  vm.runInNewContext(fs.readFileSync(require.resolve('../game/js/packet-surface.js'),'utf8'),scope);
  const cache=scope.module.exports,{c}=context(),r={x:0,y:0,w:139,h:278},s=pack.SERIES[0];
  cache.draw(c,null,r,s);assert.equal(canvases.length,2);
  cache.draw(c,null,{...r,x:10,w:120,h:222.4},s);assert.equal(canvases.length,2);
  const image={width:512,height:768};cache.draw(c,image,r,s);assert.equal(canvases.length,3);
  foil={width:300,height:556};cache.draw(c,image,r,s);assert.equal(canvases.length,4);
  cache.draw(c,image,r,s);assert.equal(canvases.length,4);
  assert.deepEqual(canvases.slice(1).map(c=>[c.width,c.height]),[[417,834],[417,834],[417,834]]);
});
test('The sealed booster and its tear instruction stay above navigation on a small phone',()=>{
  const {vp,state,ops}=setup(540);state.anim={kind:'tear',series:'joy',p:0};
  require('../game/js/packview.js').render(vp,state);
  const r=pack.tearRect(layout.contentTop(vp));assert.ok(r.y+r.h<layout.contentBottom(vp));
  const hint=ops.find(op=>op[0]==='fillText'&&op[1]==='划一下，把包撕开');assert.ok(hint);
  assert.ok(hint[3]<layout.contentBottom(vp));assert.ok(hint[3]>r.y+r.h);
});

test('Actual 320px browser safe-area metrics leave a readable gap beneath the sealed pack',()=>{
  const height=543.75,win=()=>({windowWidth:375,windowHeight:height,pixelRatio:2,safeArea:{top:18.75,bottom:height-14.0625}});env.setWx({getWindowInfo:win,getSystemInfoSync:win});
  const {c,ops}=context();draw.init({width:750,height:height*2,getContext:()=>c});
  const vp=env.viewport(),state={status:'ready',tab:'today',offer:roles.slice(),picked:[],anim:{kind:'tear',series:'joy',p:0}};
  require('../game/js/packview.js').render(vp,state);
  const r=pack.tearRect(layout.contentTop(vp)),hint=ops.find(op=>op[0]==='fillText'&&op[1]==='划一下，把包撕开');
  assert.ok(hint[3]-6>=r.y+r.h+8);assert.ok(hint[3]+6<=layout.contentBottom(vp)-8);
});

test('Cosmetic pointer motion is bounded, time-based and returns to rest',()=>{
  const motion=require('../game/js/pack-motion.js'),r={x:0,y:0,w:139,h:278};motion.reset();
  motion.sample('joy',0);motion.move('joy',139,0,r);
  let pose;for(let t=16;t<=1500;t+=16)pose=motion.sample('joy',t);
  assert.ok(pose.ry>17.9&&pose.ry<=18);assert.ok(pose.rx>13.9&&pose.rx<=14);assert.ok(pose.glow>.99&&pose.glow<=1);
  const repeated=motion.sample('joy',1488);assert.deepEqual(repeated,pose);
  motion.leave();for(let t=1504;t<4500;t+=16)pose=motion.sample('joy',t);
  assert.equal(pose.rx,0);assert.equal(pose.ry,0);assert.equal(pose.glow,0);assert.equal(motion.busy(),false);
  motion.reset();
});
test('Only the hovered pouch lights up; hovering never selects or mutates the offer',()=>{
  const view=require('../game/js/packview.js'),motion=require('../game/js/pack-motion.js');motion.reset();
  const {vp,state}=setup(667),zones=view.render(vp,state).zones,before=JSON.stringify(state);
  const r=zones[0].rect;assert.equal(view.hover(vp,state,r.x+r.w,r.y+20),true);
  let pose;for(let t=16;t<=1600;t+=16)pose=motion.sample('joy',t);
  assert.ok(pose.glow>.99);assert.equal(JSON.stringify(state),before);
  view.hover(vp,state,0,0);for(let t=1616;t<=4600;t+=16)pose=motion.sample('joy',t);assert.equal(pose.glow,0);
  motion.reset();
});
test('Reduced motion keeps pointer light but disables bag tilting and bobbing',()=>{
  const motion=require('../game/js/pack-motion.js');const old=global.matchMedia;
  try{global.matchMedia=()=>({matches:true});motion.reset();motion.move('joy',139,0,{x:0,y:0,w:139,h:278});
    assert.deepEqual(motion.sample('joy',0),{rx:0,ry:0,mx:1,my:0,glow:1,reduced:true});assert.equal(motion.busy(),false);
    const {vp,state}=setup(667),view=require('../game/js/packview.js'),clock=require('../game/js/animation.js');
    const first=clock.withTime(0,()=>view.render(vp,state).zones),later=clock.withTime(2600,()=>view.render(vp,state).zones);
    assert.deepEqual(first,later);assert.equal(view.busy(state),false);
    motion.leave();motion.sample('joy',3000);assert.equal(motion.busy(),false);
  }finally{global.matchMedia=old;motion.reset();}
});

test('Hidden picker poses cannot keep the waiting tear stage rendering forever',()=>{
  const motion=require('../game/js/pack-motion.js'),view=require('../game/js/packview.js');motion.reset();
  // Motion accepts arbitrary ids: this hidden pose is not the torn joy series.
  const r={x:0,y:0,w:139,h:278};motion.move('change',139,0,r);motion.sample('change',0);motion.leave();
  const {vp,state}=setup(667);state.anim={kind:'tear',series:'joy',p:0};view.render(vp,state);
  assert.equal(motion.busy(),true);assert.equal(motion.busy('joy'),false);assert.equal(view.busy(state),false);motion.reset();
});
test('Short-screen packets shrink without stretching and extraction still ends in the same ring',()=>{
  const flight=require('../game/js/tear-flight.js');
  for(const height of [460,480,540,667]){
    const {vp,state,ops}=setup(height),top=layout.contentTop(vp),r=pack.tearRect(top,vp);state.anim={kind:'tear',series:'joy',p:0};
    require('../game/js/packview.js').render(vp,state);assert.equal(r.w/r.h,.5);
    const hint=ops.find(op=>op[0]==='fillText'&&op[1]==='划一下，把包撕开');assert.ok(hint[3]-6>=r.y+r.h+8);assert.ok(hint[3]+6<=layout.contentBottom(vp)-8);
    const local={...r,y:r.y-top};for(const item of flight.plan(10))assert.deepEqual(flight.sample(item,1,local),flight.sample(item,1));
  }
});

test('Pack back paints a dark tamper-seal band and coordinated SCP-049 editorial copy instead of wireframe placeholders',()=>{
  const {c,ops}=context();
  surface.paint(c,null,{x:0,y:0,w:139,h:278},pack.SERIES[0],{shadow:false,back:true});
  // seal band: full-width fillRect at y~36, h~20.85 (278*0.075), plus the containment wax-seal arc
  assert.ok(ops.some(op=>op[0]==='fillRect'&&op[3]===139&&Math.abs(op[2]-36)<1&&Math.abs(op[4]-20.85)<0.5));
  assert.ok(ops.some(op=>op[0]==='arc'));
  const texts=ops.filter(op=>op[0]==='fillText').map(op=>op[1]);
  assert.ok(texts.includes('每日角色'));
  assert.ok(texts.includes('今天先不当自己了'));
  assert.ok(texts.includes('收容弹 · SCP-049'));
  assert.ok(texts.includes('随机抽 1 张 · 当天有效'));
  assert.ok(texts.includes('收容弹')&&texts.includes('18张/包'));
});

test('Dragging the picker pack flips it with the finger; release past halfway completes the flip',()=>{
  const store=require('../game/js/store.js'),clock=require('../game/js/animation.js');
  store.state.anim={kind:'pack',series:'joy',at:0,flipAt:0,flipFrom:0,flipTo:0,flipP:null,flipDragFrom:null};
  assert.equal(store.beginFlipDrag(),true);
  store.dragFlip(120,200);
  assert.ok(Math.abs(store.state.anim.flipP-0.6)<0.01);
  clock.withTime(1000,()=>store.endFlipDrag());
  assert.equal(store.state.anim.flipTo,1);
  assert.equal(store.state.anim.flipP,null);
  assert.ok(store.flipProgress(store.state.anim,1000+pack.PACK_FLIP_MS)>=0.99);
});

test('Double-click opens the pack and resets any flip',()=>{
  const store=require('../game/js/store.js'),clock=require('../game/js/animation.js');
  store.state.anim={kind:'tear',series:'joy',p:0.2,doneAt:0,flipAt:0,flipFrom:0,flipTo:1};
  clock.withTime(2000,()=>store.openPack());
  assert.equal(store.state.anim.p,1);
  assert.ok(store.state.anim.doneAt>0);
  assert.equal(store.state.anim.flipTo,0);
  assert.equal(store.state.anim.flipAt,0);
});

test('Starting to tear resets a flipped pack to its front',()=>{
  const store=require('../game/js/store.js');
  store.state.anim={kind:'tear',series:'joy',p:0,doneAt:0,flipAt:0,flipFrom:0,flipTo:1};
  store.swipeTear(10,1);
  assert.equal(store.state.anim.flipTo,0);
  assert.ok(store.state.anim.p>0);
});

test('Dragging the picker pack less than halfway springs it back to the front',()=>{
  const store=require('../game/js/store.js'),clock=require('../game/js/animation.js');
  store.state.anim={kind:'pack',series:'joy',at:0,flipAt:0,flipFrom:0,flipTo:0,flipP:null,flipDragFrom:null};
  assert.equal(store.beginFlipDrag(),true);
  store.dragFlip(60,200);
  assert.ok(Math.abs(store.state.anim.flipP-0.3)<0.01);
  clock.withTime(2000,()=>store.endFlipDrag());
  assert.equal(store.state.anim.flipTo,0);
  assert.equal(store.state.anim.flipP,null);
});

test('Picker renders the sealed back when the pack is flipped',()=>{
  const {vp,state,ops}=setup(667),view=require('../game/js/packview.js');
  state.anim={kind:'pack',series:'joy',at:0,flipAt:0,flipFrom:0,flipTo:1};
  view.render(vp,state);
  assert.ok(ops.some(op=>op[0]==='fillRect'&&op[3]===139&&Math.abs(op[2]-36)<2&&Math.abs(op[4]-20.85)<1));
});

test('Edge-on pack draws the thin-shell side profile',()=>{
  const {vp,state,ops}=setup(667),view=require('../game/js/packview.js');
  state.anim={kind:'pack',series:'joy',at:0,flipP:0.5};
  view.render(vp,state);
  // The side is a sampled thickness profile (seal band + shoulder + card
  // region), drawn as a multi-point path, not a hairline or a fat bar.
  assert.ok(ops.filter(op=>op[0]==='lineTo').length>=40);
});
