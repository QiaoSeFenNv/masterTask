const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {harness} = require('./v174-harness.cjs');

function today(h) {
  const draw = {role:h.roles.find(r=>r.id==='muse'),date:'2027-01-02',tasks:[]};
  Object.assign(h.store.state,{tab:'today',draw,drawsToday:[draw],activeDrawIndex:0,inPackFlow:false,
    anim:{kind:''},offer:h.roles.slice(0,9),fusion:{version:1,roles:{}},scroll:0,
    quota:{base:1,cap:3,used:3,remaining:0,adGrants:2,adMax:2}});
  h.settle();h.settle();
}

// At the 900px browser breakpoint, padding and borders leave only 850px for Canvas.
for (const width of [848,850,900,1232,1872]) test('#237: wide synthesis uses a large card and a separate action column at '+width, () => {
  const h=harness(width,780);h.store.state.tab='fusion';
  h.store.state.collection.cards.forEach(c=>c.owned=false);h.settle();h.settle();
  const vp=h.env.viewport(),out=h.view.renderFusion(vp,h.store.state);
  assert.equal(vp.width,width);assert.equal(h.env.scale(),1);
  const card=out.zones.find(z=>z.id==='fusion-card').rect;
  assert.ok(card.h>=320,'desktop empty card is a full-size focus');
  for (const id of ['fuse-holo','fuse-effect','fusion-get-cards']) {
    const z=out.zones.find(z=>z.id===id);assert.ok(z,id);
    assert.ok(z.rect.x>=width/2,id+' uses the right column');
    assert.ok(z.rect.x+z.rect.w<=width-20);
    assert.ok(z.rect.y+z.rect.h<=h.layout.contentBottom(vp)-8);
  }
  assert.equal(h.store.state.scrollMax,0);
  h.tap(out.zones.find(z=>z.id==='fuse-holo'));
  assert.match(h.store.state.confirmModal.message,/普卡/,'actual pointer coordinates reach the action');
});

for (const width of [848,1232,1872]) test('#237: wide Today shows the card and its task together at '+width, () => {
  const h=harness(width,780);today(h);
  const out=require('../game/js/today-card.js').render(h.env.viewport(),h.store.state);
  const card=out.zones.find(z=>z.id==='today-card').rect,task=out.zones.find(z=>z.id==='today-task');
  assert.equal(h.env.viewport().width,width);
  assert.ok(task,'task is visible without scrolling');assert.ok(task.rect.x>card.x+card.w+24);
  assert.equal(h.store.state.scrollMax,0);
  assert.ok(out.zones.find(z=>z.id==='share-card').rect.x>width/2,'#248 share action anchors the task column');
  h.tap(task);assert.equal(require('../game/js/today-card.js').isTaskDone('2027-01-02','muse'),true);
});

test('#237: desktop CSS and preview state widen Today and synthesis, without a phone-aspect cap', () => {
  const css=fs.readFileSync(require.resolve('../web/style.css'),'utf8').split('@media (min-width: 900px)')[1];
  assert.ok(css.includes('.phone-frame.workspace-wide'));
  assert.ok(!css.includes('420px'));assert.ok(!css.includes('* 0.56'));
  const main=fs.readFileSync(require.resolve('../web/main.js'),'utf8');
  assert.ok(main.includes("'workspace-wide'"));
});

for (const offscreen of [true,false]) for (const surface of ['today','sheet','viewer']) {
  test('#239: '+surface+' has visible stationary glare and hold release keeps its face, offscreen='+offscreen, () => {
    const h=harness(375,812,offscreen),animation=require('../game/js/animation.js');
    today(h);
    let controller=require('../game/js/today-card.js');
    if(surface!=='today') {
      h.store.selectCard(h.store.state.collection.cards.find(c=>c.id==='muse'));h.settle();h.settle();
      if(surface==='viewer') {h.view.cardViewer.open(h.store.state);h.settle();h.settle();}
      controller=surface==='viewer'?h.view.cardViewer:h.view.sheetHolo;
    }
    const gradients=[],draw=require('../game/js/draw.js'),original=draw.gradient;
    draw.gradient=(...args)=>{gradients.push(args);return original(...args);};
    try {
      const r=controller.rect(h.env.viewport());
      animation.withTime(23000,()=>controller.begin(r.x+r.w/2,r.y+r.h/2));
      h.app.render(23600);
      assert.ok(controller.snapshot().glareAlpha>=.4,'center press remains visibly reflective');
      assert.equal(controller.snapshot().holoMaterial,false,'plain cards never acquire foil');
      assert.ok(gradients.some(args=>args[4]?.some(stop=>stop[1]==='rgba(255,255,255,0.9)')),'real paint path emits the white reflection');
      animation.withTime(23700,()=>controller.end(false,true));
      h.app.render(24300);
      assert.equal(controller.snapshot().back,false,'holding is not a tap');
      if(surface==='sheet') assert.equal(h.view.cardViewer.isOpen(),false,'hold does not open appreciation');
      assert.equal(controller.snapshot().glareAlpha,0);
      animation.withTime(24400,()=>controller.begin(r.x+r.w/2,r.y+r.h/2));
      animation.withTime(24500,()=>controller.end(false,true));
      h.app.render(25100);
      if(surface==='sheet') assert.equal(h.view.cardViewer.isOpen(),true,'short tap still opens appreciation');
      else assert.equal(controller.snapshot().back,true,'short tap still flips');
    } finally {draw.gradient=original;}
  });
}

test('#239: native touch holds preserve face while a short tap still flips', () => {
  const h=harness(),a=require('../game/js/animation.js');today(h);
  const tc=require('../game/js/today-card.js'),r=tc.rect(h.env.viewport()),k=h.env.scale();
  const p={identifier:5,clientX:(r.x+r.w/2)*k,clientY:(r.y+r.h/2)*k};
  a.withTime(22000,()=>h.app.onTouchStart({touches:[p]}));h.app.render(22600);
  a.withTime(22700,()=>h.app.onTouchEnd({changedTouches:[p]}));h.app.render(23300);
  assert.equal(tc.snapshot().back,false);
  a.withTime(23400,()=>h.app.onTouchStart({touches:[p]}));
  a.withTime(23500,()=>h.app.onTouchEnd({changedTouches:[p]}));h.app.render(24100);
  assert.equal(tc.snapshot().back,true);
});

for (const surface of ['today','sheet','viewer']) test('#239: '+surface+' holds on either face and cancellation never count as a tap', () => {
  const h=harness(),a=require('../game/js/animation.js');today(h);
  let controller=require('../game/js/today-card.js');
  if(surface!=='today') {
    h.store.selectCard(h.store.state.collection.cards.find(c=>c.id==='muse'));h.settle();h.settle();
    if(surface==='viewer') {h.view.cardViewer.open(h.store.state);h.settle();h.settle();}
    controller=surface==='viewer'?h.view.cardViewer:h.view.sheetHolo;
  }
  const r=controller.rect(h.env.viewport());
  let now=30000;
  for(const back of [false,true]) {
    if(back) {a.withTime(now,()=>controller.flip());now+=650;h.app.render(now);}
    assert.equal(controller.snapshot().back,back);
    for(const [duration,cancelled] of [[301,false],[100,true]]) {
      now+=100;a.withTime(now,()=>controller.begin(r.x+r.w/2,r.y+r.h/2));
      h.app.render(now+50);
      assert.equal(controller.snapshot().glareAlpha>0,!back);
      now+=duration;a.withTime(now,()=>controller.end(cancelled,true));
      now+=650;h.app.render(now);
      assert.equal(controller.snapshot().back,back);
      assert.equal(controller.snapshot().glareAlpha,0);
      if(surface==='sheet') assert.equal(h.view.cardViewer.isOpen(),false);
    }
  }
});
