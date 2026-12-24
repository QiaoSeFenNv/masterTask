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
  assert.ok(ops.some(op=>op[0]==='fillRect'&&op[3]===139&&op[4]===278));
  assert.ok(!ops.some(op=>op[0]==='fillText'));
  assert.equal(ops.filter(op=>op[0]==='drawImage').length,0);assert.equal(c.globalAlpha,1);
  // materialOnly stays text-free for the cached translucent foil mask builder.
  const mat=context();
  surface.paint(mat.c,null,{x:0,y:0,w:139,h:278},pack.SERIES[0],{shadow:false,materialOnly:true,sheen:false});
  assert.equal(mat.ops.filter(op=>op[0]==='fillText').length,0);
});
test('Pouch has a clean straight outline and matte foil top, bottom and narrow side heat-seal crimp edges',()=>{
  const {c,ops}=context();surface.paint(c,null,{x:0,y:0,w:139,h:278},pack.SERIES[0],{shadow:false});
  const path=ops.slice(ops.findIndex(op=>op[0]==='beginPath')+1,ops.findIndex(op=>op[0]==='closePath'));
  assert.equal(path[0][0],'moveTo');assert.deepEqual(path[0].slice(1),[0,5]);
  // No serration on outer clip path: the top and bottom edges are straight, with no zigzag teeth.
  assert.equal(path.filter(op=>op[0]==='lineTo'&&op[2]===278*.001).length,0);
  assert.equal(path.filter(op=>op[0]==='lineTo'&&op[2]===278*.999).length,0);
  assert.ok(path.some(op=>op[0]==='lineTo'&&op[2]===0));
  // Clean 4-side rounded rect: one straight lineTo per edge, no collinear right-edge remnants.
  assert.deepEqual(path.filter(op=>op[0]==='lineTo').map(op=>op.slice(1)),[[0,273],[134,278],[139,5],[5,0]]);
  assert.ok(ops.filter(op=>op[0]==='rect'&&op[3]<1&&op[4]>15).length>180);
  assert.equal(ops.filter(op=>op[0]==='fillRect'&&op[4]===1).length,2);
  // Narrow left & right matte foil heat-seal flanges (<= 4du wide, no wide smooth gray tube bands).
  assert.ok(ops.some(op=>op[0]==='fillRect'&&op[1]===0&&op[3]>2&&op[3]<=4&&op[4]>200));
  assert.ok(ops.some(op=>op[0]==='fillRect'&&Math.abs(op[1]+op[3]-139)<1e-6&&op[3]>2&&op[3]<=4&&op[4]>200));
  // Vertical pressed crimp flutes + micro-serrated teeth + explicit press/fold seam lines on both sides.
  assert.ok(ops.filter(op=>op[0]==='rect'&&op[1]<4&&op[3]<1&&op[4]>200).length>=4);
  assert.ok(ops.filter(op=>op[0]==='rect'&&op[1]>135&&op[3]<1&&op[4]>200).length>=4);
  assert.ok(ops.filter(op=>op[0]==='rect'&&op[1]<4&&op[4]<1&&op[3]>2&&op[3]<4).length>=100);
  assert.ok(ops.filter(op=>op[0]==='rect'&&op[1]>134&&op[4]<1&&op[3]>2&&op[3]<4).length>=100);
  assert.ok(ops.filter(op=>op[0]==='fillRect'&&op[1]>=3&&op[1]<=4.5&&op[3]<1&&op[4]>200).length>=2);
  assert.ok(ops.filter(op=>op[0]==='fillRect'&&op[1]>=134&&op[1]<=136&&op[3]<1&&op[4]>200).length>=2);
  // No tall wide smooth gray vertical side reflection ovals (plastic tube artifact).
  assert.equal(ops.filter(op=>op[0]==='scale'&&op[1]>=10&&op[2]>=50).length,0);
});
test('Greek 9:16 1152x2048 cover fills inside the seals in one pass without stretching or overlay text over faces, and keeps fresh blue-cyan/warm-gold foil seals',()=>{
  const {c,ops}=context(),image={width:1152,height:2048};
  surface.paint(c,image,{x:10,y:20,w:139,h:278},pack.SERIES[0],{shadow:false});
  const imgs=ops.filter(op=>op[0]==='drawImage');
  assert.equal(imgs.length,1,'single cover-cropped draw avoids duplicated art or text');
  const [,img,sx,sy,sw,sh,dx,dy,dw,dh]=imgs[0];
  assert.equal(img,image);
  assert.equal(sx,0);assert.equal(sw,1152);
  assert.ok(Math.abs((sw/sh)-(dw/dh))<1e-6,'9:16 cover preserves exact aspect ratio without stretching');
  assert.ok(sy>=0&&sy<=40&&sy+sh<=2048,'upper-biased vertical crop preserves two-person headroom and faces');
  assert.ok(dx>=2.5&&dx<=3.5&&dx+dw>=135.5&&dx+dw<=136.5,'fits full-bleed cleanly between the 3.4u narrow side heat-seal flanges');
  assert.ok(dy<=278*.08&&dy+dh>=278*.90,'spans full inner height seamlessly between top and bottom seals');
  assert.ok(!ops.some(op=>op[0]==='fillText'),'zero text drawn over the 9:16 two-person cover');
  // Fresh blue-cyan seals (blue channel > red channel, not dark black/charcoal).
  const topSealGrad=ops.find(op=>op[0]==='gradient'&&op[1][0]===0&&op[1][1]===0&&op[1][2]===0&&Math.abs(op[1][3]-278*.08)<1&&/^#[0-9a-f]{6}$/i.test(op[2][0]?.[1]||''));
  assert.ok(topSealGrad,'top seal base gradient present');
  const hex=topSealGrad[2][0][1];
  const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);
  assert.ok(b>r+40&&g>r+20,'top seal shifts to fresh blue-cyan instead of dark charcoal/black');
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

test('Pack back paints a blue-gold seal band and concise Greek 2-card test copy instead of wireframe placeholders',()=>{
  const {c,ops}=context();
  surface.paint(c,null,{x:0,y:0,w:139,h:278},pack.SERIES[0],{shadow:false,back:true});
  // seal band: full-width fillRect at y~36, h~20.85 (278*0.075), plus the wax-seal arc
  assert.ok(ops.some(op=>op[0]==='fillRect'&&op[3]===139&&Math.abs(op[2]-36)<1&&Math.abs(op[4]-20.85)<0.5));
  assert.ok(ops.some(op=>op[0]==='arc'));
  const texts=ops.filter(op=>op[0]==='fillText').map(op=>op[1]);
  assert.ok(texts.includes('每日角色'));
  assert.ok(!texts.includes('今天先不当自己了'));
  assert.ok(texts.includes('希腊神话角色卡包'));
  assert.ok(texts.includes('希腊神话'));
  assert.ok(texts.includes('九张盲抽 · 翻一张'));
  assert.ok(texts.includes('每日一抽'));
  assert.ok(texts.includes('每天抽一张 · 扮演这个角色'));
  assert.ok(!texts.some(t=>/扮演[他她]/.test(t)));
  assert.ok(!texts.some(t=>/测试|stub|SCP|收容|童话弹|18/.test(t)));
});

test('Card back prefers remote CARD_BASE_URL/card-back-greek.jpg with zero text overlay, and falls back to deep-blue gold-frame gradient without text on 9-slot ring and mid-flip',()=>{
  const offer9=Array.from({length:9},(_,i)=>roles[i%roles.length]);
  // 1. Fallback mode (no image API): deep blue glass gradient + gold border/emblem on all 9 ring cards, zero 希腊弹 / 每日角色 text overlay.
  const {vp,state,ops}=setup(667),view=require('../game/js/packview.js');
  const clock=require('../game/js/animation.js');
  state.offer=offer9;
  state.anim={kind:'ring',series:'joy',at:0};
  view.render(vp,state);
  const backTexts=ops.filter(op=>op[0]==='fillText').map(op=>op[1]);
  assert.equal(backTexts.filter(t=>t==='希腊弹').length,0,'fallback card-back never overlays 希腊弹 text');
  assert.ok(!backTexts.includes('童话弹'),'fallback card-back never overlays 童话弹 text');
  assert.ok(!backTexts.includes('每日角色'),'fallback stays clean without extra footer text');
  assert.ok(!backTexts.some(t=>String(t).includes('For the one who doesn')),'motto never appears on draw-ring card-back');
  const skyStops=ops.filter(op=>op[0]==='gradient').flatMap(op=>op[2].map(s=>s[1]));
  assert.ok(skyStops.includes('#152c52')&&skyStops.includes('#0e1d3b'),'fallback uses deep blue glass gradient matching card-back-greek.jpg');

  // 2. Remote card-back-greek.jpg loaded: draws remote image on all 9 ring cards AND during mid-flip (p < 0.5) with zero code-drawn card-back text.
  const requests=[];
  const win=()=>({windowWidth:375,windowHeight:667,pixelRatio:2,safeArea:{top:0,bottom:667}});
  env.setWx({
    getWindowInfo:win,getSystemInfoSync:win,
    createImage:()=>{
      const img={width:800,height:1200};
      Object.defineProperty(img,'src',{set(src){img.source=src;requests.push(img);}});
      return img;
    },
  });
  for(const mod of ['assets','cardback','packview'])delete require.cache[require.resolve('../game/js/'+mod+'.js')];
  const imgCtx=context();draw.init({width:750,height:1334,getContext:()=>imgCtx.c});
  const freshView=require('../game/js/packview.js');
  const freshAssets=require('../game/js/assets.js');
  assert.equal(freshAssets.cardBack(),null);
  assert.equal(requests.length,1);
  assert.equal(requests[0].source,'https://roles-api.keyseek.online/cards/card-back-greek.jpg');
  requests[0].onload();

  imgCtx.ops.length=0;
  clock.withTime(1000,()=>freshView.render(vp,{
    status:'ready',tab:'today',offer:offer9,picked:[],pickedIndex:-1,pickedAt:{},
    anim:{kind:'ring',series:'joy',at:0},scroll:0,
  }));
  const ringDraws=imgCtx.ops.filter(op=>op[0]==='drawImage'&&op[1]===requests[0]);
  assert.equal(ringDraws.length,9,'all 9 ring cards render remote card-back-greek.jpg');
  assert.ok(!requests.some(r=>r.source.includes('back-psyche-eros')),'draw ring blind-pick never requests exclusive card-back');
  assert.ok(ringDraws.some(op=>op.length===10),'front upright ring card uses cover drawImage');
  assert.ok(ringDraws.some(op=>op.length===6),'foreshortened side ring cards switch to stretch drawImage instead of zooming/cropping');
  const ringBackTexts=imgCtx.ops.filter(op=>op[0]==='fillText').map(op=>op[1]);
  assert.ok(!ringBackTexts.includes('希腊弹'),'remote card-back draws zero double-layered text');
  assert.ok(!ringBackTexts.includes('童话弹'),'remote card-back draws zero double-layered 童话弹 text');
  assert.ok(!ringBackTexts.includes('每日角色'),'remote card-back draws zero extra footer text');

  // Mid-flip (p = 0.25 < 0.5) on a ring with duplicate ids: flipping slot 2 renders card-back for all 9 (only slot 2 flips), zero double text.
  imgCtx.ops.length=0;
  clock.withTime(1000+pack.FLIP_MS*0.25,()=>freshView.render(vp,{
    status:'ready',tab:'today',offer:offer9,picked:[offer9[2].id],pickedIndex:2,pickedAt:{[offer9[2].id]:1000},
    anim:{kind:'ring',series:'joy',at:0},scroll:0,
  }));
  const flipDraws=imgCtx.ops.filter(op=>op[0]==='drawImage'&&op[1]===requests[0]);
  assert.equal(flipDraws.length,9,'mid-flip card (p < 0.5) plus 8 other ring cards all render remote card-back-greek.jpg');
  const flipTexts=imgCtx.ops.filter(op=>op[0]==='fillText').map(op=>op[1]);
  assert.ok(!flipTexts.includes('希腊弹')&&!flipTexts.includes('童话弹'),'mid-flip remote card-back draws zero double-layered text');

  // Past mid-flip (p = 0.75 > 0.5) on duplicate-id ring: ONLY slot 2 shows card face; the other 8 slots remain card-back!
  imgCtx.ops.length=0;
  clock.withTime(1000+pack.FLIP_MS*0.75,()=>freshView.render(vp,{
    status:'ready',tab:'today',offer:offer9,picked:[offer9[2].id],pickedIndex:2,pickedAt:{[offer9[2].id]:1000},
    anim:{kind:'ring',series:'joy',at:0},scroll:0,
  }));
  const postFlipBackDraws=imgCtx.ops.filter(op=>op[0]==='drawImage'&&op[1]===requests[0]);
  assert.equal(postFlipBackDraws.length,8,'only the 1 picked slot flips face-up on a duplicate-id ring; the other 8 stay card-back');

  // Restore cached module state for subsequent tests.
  env.setWx({getWindowInfo:win,getSystemInfoSync:win});
  for(const mod of ['assets','cardback','packview'])delete require.cache[require.resolve('../game/js/'+mod+'.js')];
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

test('Foil lighting gives directional light-to-shadow hierarchy without washing out art or dead-black crushing',()=>{
  function hexLum(hex){
    const m=/^#([0-9a-f]{6})$/i.exec(hex);if(!m)return null;
    const n=parseInt(m[1],16);return 0.2126*((n>>16)&255)+0.7152*((n>>8)&255)+0.0722*(n&255);
  }
  const {c,ops}=context(),image={width:900,height:1800};
  surface.paint(c,image,{x:0,y:0,w:139,h:278},pack.SERIES[0],{shadow:false});
  const grads=ops.filter(op=>op[0]==='gradient');
  // 1. Inner body diagonal directional lighting gradient (top-left lit, crisp translucent center, cool pewter shadow + bounce at bottom-right).
  const bodyDiag=grads.find(([,a])=>a[0]>0&&a[0]<10&&a[1]>15&&a[1]<30&&a[2]>130&&a[3]>240);
  assert.ok(bodyDiag,'expected restrained diagonal body lighting gradient');
  const midStop=bodyDiag[2].find(([o])=>o>=0.4&&o<=0.55);
  assert.ok(midStop&&parseFloat(midStop[1].split(',')[3])<=0.05,'center stays translucent so 049 artwork is not washed out');
  const endStop=bodyDiag[2][bodyDiag[2].length-1];
  assert.ok(endStop&&parseFloat(endStop[1].split(',')[0].replace(/\D/g,''))>=140,'bottom-right shadow includes cool pewter bounce');
  // 2. Top seal vs bottom seal directional contrast (top lit brighter than bottom, bottom not dead black).
  const topSealGrad=grads.find(([,a,st])=>a[0]===0&&a[1]===0&&a[2]===0&&Math.abs(a[3]-278*.08)<1&&st.every(([,col])=>hexLum(col)!==null));
  const botSealGrad=grads.find(([,a,st])=>a[0]===0&&Math.abs(a[1]-278*.90)<1&&a[2]===0&&Math.abs(a[3]-278)<1&&st.every(([,col])=>hexLum(col)!==null));
  assert.ok(topSealGrad&&botSealGrad,'expected vertical top and bottom seal base gradients');
  const topAvg=topSealGrad[2].reduce((s,[,col])=>s+hexLum(col),0)/topSealGrad[2].length;
  const botAvg=botSealGrad[2].reduce((s,[,col])=>s+hexLum(col),0)/botSealGrad[2].length;
  assert.ok(topAvg>botAvg+12,'top seal catches stronger overhead key light than bottom seal');
  assert.ok(Math.min(...botSealGrad[2].map(([,col])=>hexLum(col)))>=22,'bottom seal shadow avoids dead black');
  // 3. Left vs right side heat-seal flange lighting difference (left brighter, flanges stay narrow).
  const leftFlange=grads.find(([,a,st])=>a[0]===0&&a[1]===0&&a[2]>2&&a[2]<=4&&a[3]===0&&st.every(([,col])=>hexLum(col)!==null));
  const rightFlange=grads.find(([,a,st])=>a[0]===139&&a[1]===0&&a[2]>=135&&a[2]<137&&a[3]===0&&st.every(([,col])=>hexLum(col)!==null));
  assert.ok(leftFlange&&rightFlange,'expected left and right heat-seal flange gradients');
  assert.ok(hexLum(leftFlange[2][0][1])>hexLum(rightFlange[2][0][1])+10,'left flange catches stronger key light than right flange');
  // 4. Pack back directional base lighting (top-left brighter than bottom-right, never dead black).
  const backRes=context();
  surface.paint(backRes.c,null,{x:0,y:0,w:139,h:278},pack.SERIES[0],{shadow:false,back:true});
  const backBase=backRes.ops.find(op=>op[0]==='gradient'&&op[1][0]===0&&op[1][1]===0&&op[1][2]===139&&op[1][3]===278&&op[2].every(([,col])=>hexLum(col)!==null));
  assert.ok(backBase,'expected diagonal directional lighting base on pack back');
  assert.ok(hexLum(backBase[2][0][1])>hexLum(backBase[2][backBase[2].length-1][1])+28,'back top-left brighter than bottom-right');
  assert.ok(hexLum(backBase[2][backBase[2].length-1][1])>=22,'back shadow side avoids dead black');
});

test('Hover tilt and 3D flip modulate foil sheen and directional shading with angle',()=>{
  const rect={x:20,y:30,w:139,h:278},s=pack.SERIES[0];
  const rest=context();
  surface.draw(rest.c,null,rect,s,{shadow:false,pose:{rx:0,ry:0,mx:.5,my:.5,glow:0}});
  const hoverTL=context();
  surface.draw(hoverTL.c,null,rect,s,{shadow:false,pose:{rx:10,ry:-12,mx:.15,my:.15,glow:1}});
  const hoverBR=context();
  surface.draw(hoverBR.c,null,rect,s,{shadow:false,pose:{rx:-10,ry:12,mx:.85,my:.85,glow:1}});
  const restGrads=rest.ops.filter(op=>op[0]==='gradient').length;
  const tlGrads=hoverTL.ops.filter(op=>op[0]==='gradient');
  const brGrads=hoverBR.ops.filter(op=>op[0]==='gradient');
  assert.ok(tlGrads.length>restGrads+1,'hover adds dynamic sheen and directional tilt gradients');
  // Moving pointer from top-left to bottom-right shifts the dynamic sheen/tilt gradient coordinates.
  assert.notDeepEqual(tlGrads.slice(restGrads),brGrads.slice(restGrads));

  // Flip mid-angles add traveling sheen & turning shade while resting 0°/180° stay clean.
  const view=require('../game/js/packview.js');
  const flat=setup(667);flat.state.anim={kind:'pack',series:'joy',at:0,flipP:0};view.render(flat.vp,flat.state);
  const mid=setup(667);mid.state.anim={kind:'pack',series:'joy',at:0,flipP:0.25};view.render(mid.vp,mid.state);
  const midBack=setup(667);midBack.state.anim={kind:'pack',series:'joy',at:0,flipP:0.75};view.render(midBack.vp,midBack.state);
  assert.ok(mid.ops.filter(op=>op[0]==='gradient').length>flat.ops.filter(op=>op[0]==='gradient').length+2,'45° flip paints traveling face sheen and lit side profile');
  assert.ok(midBack.ops.filter(op=>op[0]==='gradient').length>flat.ops.filter(op=>op[0]==='gradient').length+2,'135° flip coordinates back face sheen with lit side profile');
});
