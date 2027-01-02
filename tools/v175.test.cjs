const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {harness} = require('./v174-harness.cjs');

function swipe(h, x, y, dx, dy = 0) {
  const k=h.env.scale(), a={identifier:1,clientX:x*k,clientY:y*k}, b={identifier:1,clientX:(x+dx)*k,clientY:(y+dy)*k};
  require('../game/js/animation.js').withTime(20000, () => { h.app.onTouchStart({touches:[a]});h.app.onTouchMove({touches:[b]});h.app.onTouchEnd({changedTouches:[b]}); });
  h.settle();h.settle();
}

for (const height of [440,568,812,1000]) test('#222: the last visible story line completes reading and reopening resumes each role at '+height, () => {
  const h=harness(375,height);
  for (const card of h.store.state.collection.cards) {
    h.store.selectCard(card);h.settle();let m=h.view.sheetMetricsFor(h.env.viewport(),h.store.state);
    h.store.openSheetStory(m.storyScrollStart);h.paint();
    const last=m.storyLayout.blocks.filter(b=>b.kind==='paragraph').at(-1);
    const end=m.storyStartY+last.y+15+(last.lines.length-1)*last.lineH+4-m.bodyBottom;
    h.store.state.sheetScroll=Math.min(m.maxScroll,end);h.paint();
    assert.ok(h.screen.texts.some(t=>/故事已读完/.test(t.text)),card.id+' last line is fully readable');
    const saved=h.store.state.sheetScroll;
    h.store.returnToSheetDetail();h.store.openSheetStory(m.storyScrollStart);h.paint();
    assert.ok(Math.abs(h.store.state.sheetScroll-saved)<2,card.id+' returns to the saved reading position');
    h.store.closeSelected();h.store.selectCard(card);h.settle();h.store.openSheetStory(m.storyScrollStart);h.paint();
    assert.ok(Math.abs(h.store.state.sheetScroll-saved)<2,card.id+' survives reopening detail');
  }
});

for (const height of [440,568,812]) test('#233: visible complete-story actions respond from collapsed and expanded detail at '+height, () => {
  const h=harness(375,height);
  for (const tab of ['collection','today']) for (const expanded of [false,true]) for (const card of h.store.state.collection.cards) {
    h.store.state.tab=tab;h.store.selectCard(card);h.settle();
    if(expanded)h.store.toggleSheetIntro(true);
    let m=h.view.sheetMetricsFor(h.env.viewport(),h.store.state);
    if(expanded) h.store.state.sheetScroll=Math.max(0,m.actionRowBottom-m.bodyBottom+20);
    h.settle();
    const z=h.view.renderSheet(h.env.viewport(),h.store.state).find(z=>z.id==='sheet-story-jump');
    assert.ok(z,tab+' '+card.id+' story action exists');h.tap(z);
    assert.ok(h.store.state.sheetStoryReturn,tab+' '+card.id+' story action accepts tap');
    assert.ok(h.store.state.sheetScroll>=m.storyScrollStart-1);
    h.sheetTap('sheet-close');assert.equal(h.store.state.selected.id,card.id);assert.equal(h.store.state.sheetStoryReturn,null);
  }
});

test('#213: both synthesis celebrations use text without missing-glyph ornaments', () => {
  const h=harness();
  for(const target of ['holo','effect']) {
    const fusion=require('../game/js/fusion.js');
    h.store.state.fusion={version:1,roles:{muse:{plain:target==='holo'?fusion.COST_HOLO:0,holo:target==='effect'?fusion.COST_EFFECT:0,effect:0,seenTimes:2}}};
    const result=require('../game/js/animation.js').withTime(19000,()=>h.store.fuseCard('muse',target));assert.equal(result.ok,true);h.settle();
    assert.ok(h.screen.texts.some(t=>/合好啦/.test(t.text)));
    assert.ok(!h.screen.texts.some(t=>/[✦✨🌈]/u.test(t.text)),'ornaments must be Canvas paths');
  }
});

test('#230: home and picker explain one pack contains the currently available cards', () => {
  const h=harness();Object.assign(h.store.state,{tab:'today',inPackFlow:true,quota:{remaining:3,base:1,adGrants:2,adMax:2,cap:3,used:0}});
  for(const kind of ['pack','packPick']) {
    Object.assign(h.store.state,{anim:{kind,series:'joy',at:20000},packCarousel:{position:0,auto:null}});h.settle();h.settle();
    assert.ok(h.screen.texts.some(t=>/一包.*3.*张/.test(t.text)),kind+' explains pack size');
    assert.ok(!h.screen.texts.some(t=>/可用机会 3 次/.test(t.text)));
  }
});

test('#231: viewer describes an owned subset without suggesting the full catalogue is owned', () => {
  const h=harness();h.store.state.collection.cards.forEach((c,i)=>c.owned=i===0);
  h.store.selectCard(h.store.state.collection.cards[0]);h.settle();h.view.cardViewer.open(h.store.state);h.settle();
  assert.ok(h.screen.texts.some(t=>/图鉴 01 \/ 18 · 已拥有/.test(t.text)));
  assert.ok(!h.screen.texts.some(t=>/全部已拥有/.test(t.text)));
});

test('#232: a deliberate slow left/right swipe switches one pack while taps and vertical motion keep selection', () => {
  const h=harness();Object.assign(h.store.state,{tab:'today',inPackFlow:true,quota:{remaining:3},anim:{kind:'packPick',series:'joy',at:20000},packCarousel:{position:0,auto:null}});h.settle();
  const y=h.layout.contentTop(h.env.viewport())+170;
  swipe(h,240,y,-60);assert.equal(h.store.state.packCarousel.index,1);
  swipe(h,140,y,60);assert.equal(h.store.state.packCarousel.index,0);
  swipe(h,200,y,-8,100);assert.equal(h.store.state.packCarousel.index,0);
  assert.equal(h.store.stage(),'packPick');assert.equal(h.store.state.quota.remaining,3);
});

test('#224: a lost image callback has a bounded load and leaves an explicit retry action', t => {
  const h=harness(), assets=require('../game/js/assets.js');
  t.mock.timers.enable({apis:['setTimeout']});
  const pending=[];h.env.setWx({...h.env.getWx(),createImage:()=>{const img={width:1024,height:2048,set src(v){}};pending.push(img);return img;}});
  Object.assign(h.store.state,{tab:'today',anim:{kind:'pack',series:'joy'}});
  assets.pack('joy');assert.equal(assets.packState('joy'),'loading');
  t.mock.timers.tick(15000);assert.equal(assets.packState('joy'),'failed');assert.equal(assets.pending(),0);
  const out=h.packview.render(h.env.viewport(),h.store.state);
  assert.ok(out.zones.some(z=>z.id==='pack-art-retry'));
  assets.retryPack('joy');assert.equal(pending.length,2);assert.equal(assets.pending(),1);
  pending[0].onload();assert.equal(assets.packState('joy'),'loading','late callback cannot settle the replacement');
  pending[1].onload();assert.equal(assets.packState('joy'),'ready');assert.equal(assets.pending(),0);
});

// Independent visual landmarks in the original illustrations: the repeated portrait
// occupies the upper-right corner; the lower face must remain inside the source window.
const LANDMARKS = {
  psycheeros: [.53,0,.43,.16, .44,.42],
  hestia: [.82,.02,.18,.31, .37,.49], nyx: [.52,0,.48,.29, .48,.51],
  hades: [.73,.02,.27,.32, .40,.51], artemis: [.66,.02,.34,.34, .41,.53],
  muse: [.79,0,.21,.31, .38,.47], eros: [.80,0,.20,.33, .34,.49],
  ares: [.63,0,.37,.32, .53,.56], dionysus: [.60,0,.40,.32, .33,.51],
  momus: [.82,0,.18,.34, .47,.51], aphrodite: [.45,0,.55,.35, .43,.53],
  persephone: [.57,0,.43,.30, .37,.52], hebe: [.60,0,.40,.34, .34,.52],
  nike: [.44,0,.56,.34, .42,.54], pothos: [.53,0,.47,.35, .53,.57],
};
test('#216: every one of the 18 portraits uses the same audited single-composition crop in card and collection rendering', () => {
  const h=harness(), face=require('../game/js/cardface.js'), art=require('../game/js/role-art.js');
  for (const role of h.roles) {
    const calls=[];const c=h.screen.getContext('2d'), original=c.drawImage;
    c.drawImage=(...a)=>calls.push(a);
    try {
      face.paint(0,0,200,300,0,role);art.paint({x:0,y:0,w:200,h:300},role,{caption:false});
    } finally {c.drawImage=original;}
    assert.equal(calls.length,2,role.id+' has both card surfaces');
    assert.deepEqual(calls[0].slice(1),calls[1].slice(1),role.id+' uses identical composition');
    const [,sx,sy,sw,sh,,,dw,dh]=calls[0];
    assert.ok(Math.abs(sw/sh-dw/dh)<1e-9,'no squashing');
    const mark=LANDMARKS[role.id];
    if(mark) {
      const [x,y,w,hh,fx,fy]=mark, iw=750, ih=1125;
      assert.ok(Math.min(sx+sw,(x+w)*iw)<=Math.max(sx,x*iw) || Math.min(sy+sh,(y+hh)*ih)<=Math.max(sy,y*ih),role.id+' excludes the enlarged duplicate face');
      assert.ok(fx*iw>=sx && fx*iw<=sx+sw && fy*ih>=sy && fy*ih<=sy+sh,role.id+' retains the main face');
    } else {
      assert.equal(sx,0);assert.equal(sy,0);assert.equal(sw,750);assert.equal(sh,1125);
    }
  }
});

test('#222: partial story bookmarks survive a fresh store and changing screen height without changing other roles', () => {
  const storage=new Map(), h=harness(375,568), wx={...h.env.getWx(),getStorageSync:k=>storage.get(k),setStorageSync:(k,v)=>storage.set(k,v)};
  h.env.setWx(wx);const card=h.store.state.collection.cards.find(c=>c.id==='muse');
  h.store.selectCard(card);h.settle();let m=h.view.sheetMetricsFor(h.env.viewport(),h.store.state);
  h.store.openSheetStory(m.storyScrollStart);h.paint();h.store.state.sheetScroll=m.storyScrollStart+.62*(m.storyScrollEnd-m.storyScrollStart);h.paint();
  assert.ok(storage.has('roles.storyBookmarks.v1'));
  const fresh=harness(375,812);fresh.env.setWx({...fresh.env.getWx(),getStorageSync:k=>storage.get(k),setStorageSync:(k,v)=>storage.set(k,v)});
  delete require.cache[require.resolve('../game/js/store.js')];const s=require('../game/js/store.js');
  assert.ok(Math.abs(s.state.storyBookmarks.muse.progress-.62)<.001);
  Object.assign(s.state,{collection:h.store.state.collection,tab:'collection'});s.selectCard(card);
  m=fresh.view.sheetMetricsFor(fresh.env.viewport(),s.state);s.openSheetStory(m.storyScrollStart);
  m=fresh.view.sheetMetricsFor(fresh.env.viewport(),s.state);
  assert.ok(Math.abs((s.state.sheetScroll-m.storyScrollStart)/(m.storyScrollEnd-m.storyScrollStart)-.62)<.001);
  assert.equal(s.state.storyBookmarks.hades,undefined);
});

test('#224/#227: native offscreen WebGL is copied after rendering and stays visible across collection round trips', async () => {
  const h=harness(), THREE=await import('../web/vendor/three/three.module.js');
  const frames=new Map(), copies=[], contexts=[];let sequence=0,time=20000, host;
  class Renderer {
    constructor({canvas}) {this.canvas=canvas;this.capabilities={getMaxAnisotropy:()=>1,maxTextureSize:2048};this.info={memory:{textures:0},render:{calls:6}};}
    setPixelRatio(n){this.ratio=n;}getPixelRatio(){return this.ratio;}setClearColor(){}
    setSize(w,hh){this.canvas.width=w*this.ratio;this.canvas.height=hh*this.ratio;this.canvas.valid=false;}
    render(scene,camera){this.canvas.valid=true;scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);}
    dispose(){this.canvas.valid=false;}
  }
  const wx={...h.env.getWx(),loadSubpackage:o=>o.success(),createCanvas(){
    const c={width:1,height:1,valid:false,getContext(type,options){if(type==='webgl')contexts.push(options);return {MAX_TEXTURE_SIZE:3379,getParameter:()=>2048};},
      requestAnimationFrame(fn){frames.set(++sequence,{c,fn});return sequence;},cancelAnimationFrame:id=>frames.delete(id)};return c;
  }};h.env.setWx(wx);
  Object.assign(h.store.state,{tab:'today',inPackFlow:true,quota:{remaining:3},anim:{kind:'packPick',series:'joy'},packCarousel:{position:0,auto:null}});
  const game={store:h.store,render(){if(host)host.paint({drawImage:c=>copies.push(c.valid)});}};
  host=require('../game/js/pack3d-host-wx.js').installWxPack3D({wx,game,app:{setPack3DHost(){}},adapter:{createScopedThreejs:()=>({...THREE,WebGLRenderer:Renderer})}});
  const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
  await flush();assert.equal(host.snapshot().active,true);
  for(let round=0;round<3;round++) {
    const callbacks=[...frames.values()];frames.clear();
    for(const {c,fn} of callbacks){c.valid=false;fn(time+=16);}
    assert.ok(copies.length>0 && copies.every(Boolean),'the primary canvas never copies an empty previous WebGL frame');
    h.store.state.tab='collection';h.store.emit();assert.equal(h.store.state.pack3dActive,false);
    h.store.state.tab='today';h.store.emit();await flush();assert.equal(host.snapshot().active,true);
    host.paint({drawImage:c=>copies.push(c.valid)});
  }
  assert.ok(copies.every(Boolean));assert.ok(contexts.every(o=>o.preserveDrawingBuffer));
  assert.equal(h.store.state.quota.remaining,3);host.dispose();assert.equal(frames.size,0);
});

test('#224: cached pack cover is decoded from the saved file after restarting assets', () => {
  const h=harness(), files=new Set(), requests=[];
  h.env.setWx({...h.env.getWx(),env:{USER_DATA_PATH:'/user'},getFileSystemManager:()=>({accessSync:p=>{if(!files.has(p))throw Error('missing');}}),
    downloadFile(o){requests.push(o.url);files.add(o.filePath);o.success({statusCode:200,filePath:o.filePath});}});
  let a=require('../game/js/assets.js');assert.ok(a.pack('joy'));assert.equal(requests.length,1);
  delete require.cache[require.resolve('../game/js/assets.js')];a=require('../game/js/assets.js');assert.ok(a.pack('joy'));assert.equal(requests.length,1);
});

test('#233: story entry resolves its destination from fresh metrics even before the detail has a scroll limit', () => {
  const h=harness();h.store.selectCard(h.store.state.collection.cards.find(c=>c.id==='muse'));
  assert.equal(h.store.state.sheetScrollMax,0);
  assert.equal(h.store.openSheetStory(0),true);
  const m=h.view.sheetMetricsFor(h.env.viewport(),h.store.state);
  assert.ok(h.store.state.sheetScroll>=m.storyScrollStart && m.storyScrollStart>0);
  h.paint();assert.ok(h.screen.texts.some(t=>/阅读进度 0%/.test(t.text)));
});
