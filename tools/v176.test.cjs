const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {harness} = require('./v174-harness.cjs');

function today(h, quota = {}) {
  const draw = {role:h.roles.find(r=>r.id==='muse'),date:'2027-01-02',tasks:[]};
  Object.assign(h.store.state,{tab:'today',draw,drawsToday:[draw],activeDrawIndex:0,inPackFlow:false,
    anim:{kind:''},offer:h.roles.slice(0,9),fusion:{version:1,roles:{}},
    quota:{base:1,cap:3,used:3,remaining:0,adGrants:2,adMax:2,...quota}});
  h.settle();h.settle();return draw;
}

test('#234: Today navigation exits the exhausted draw page, including a repeated tap on the active tab', () => {
  const h=harness(), draw=today(h);
  for(const origin of ['today','fusion','collection']) {
    Object.assign(h.store.state,{tab:origin,inPackFlow:true,anim:{kind:'pack',series:'joy'}});
    h.store.setTab('today');h.settle();h.settle();
    assert.equal(h.store.stage(),'');assert.equal(h.store.state.draw,draw);
    assert.ok(h.screen.texts.some(t=>/看今日任务/.test(t.text)));
    assert.ok(h.screen.texts.some(t=>/^距刷新/.test(t.text)));
  }
});

for(const count of [1,3]) test('#234: the final reveal and summary finish at the same Today card and tasks, count='+count, () => {
  const h=harness(), draw=today(h), batch=Array.from({length:count},()=>({...draw}));
  Object.assign(h.store.state,{draw:batch.at(-1),drawsToday:batch,revealDraws:batch,revealIndex:count-1,
    inPackFlow:false,anim:{kind:'reveal',at:20000}});
  h.store.advanceReveal();if(count>1)h.store.finishDrawing();h.settle();h.settle();
  assert.equal(h.store.stage(),'');assert.equal(h.store.state.inPackFlow,false);
  const out=require('../game/js/today-card.js').render(h.env.viewport(),h.store.state);
  h.store.state.scroll=out.contentH-h.layout.contentH(h.env.viewport());h.paint();
  assert.ok(h.screen.texts.some(t=>t.text==='今日小任务'));
  assert.ok(h.screen.texts.some(t=>draw.role.trait.includes(t.text) && t.text.length>3));
});

test('#235: the zero-chance video action starts playback on its first tap and rejects reentry', async () => {
  const h=harness();today(h,{used:1,adGrants:0});
  assert.ok(h.screen.texts.some(t=>t.text==='看视频得抽卡机会'));
  assert.ok(!h.screen.texts.some(t=>t.text==='可用 0'));
  const ad=require('../game/js/ad.js'), original=ad.showRewardedAd;let calls=0,finish;
  ad.showRewardedAd=()=>{calls++;return new Promise(resolve=>finish=resolve);};
  try {
    const z=require('../game/js/today-card.js').render(h.env.viewport(),h.store.state).zones.find(z=>z.id==='resume-draw');
    assert.ok(z);h.tap(z);assert.equal(calls,1);assert.equal(h.store.state.adBusy,true);
    h.tap(z);assert.equal(calls,1);assert.equal(h.store.state.inPackFlow,false);
    finish({completed:false,reason:'cancelled'});await new Promise(resolve=>setImmediate(resolve));
    assert.equal(h.store.state.quota.remaining,0);assert.equal(h.store.state.adBusy,false);
  } finally {ad.showRewardedAd=original;}
});

test('#236: locked and owned synthesis shortages name the material and the intended result', () => {
  const h=harness();h.store.state.tab='fusion';h.store.selectFusionRole('muse');
  for(const owned of [false,true]) {
    h.store.state.collection.cards.find(c=>c.id==='muse').owned=owned;h.settle();
    assert.ok(h.screen.texts.some(t=>/^缺2张普卡.*彩光/.test(t.text)));
    assert.ok(h.screen.texts.some(t=>/^缺2张彩光.*特效/.test(t.text)));
    assert.ok(!h.screen.texts.some(t=>/彩光还差|特效还差/.test(t.text)));
    const zone=h.view.renderFusion(h.env.viewport(),h.store.state).zones.find(z=>z.id==='fuse-holo');h.tap(zone);
    assert.match(h.store.state.confirmModal.message,/普卡/);assert.equal(h.store.state.fusion.roles.muse,undefined);
    h.store.resolveConfirm(false);
  }
});

for(const height of [440,568,812]) test('#237: empty inventory keeps a legible card and complete first-screen actions at '+height, () => {
  const h=harness(375,height);h.store.state.tab='fusion';h.store.state.collection.cards.forEach(c=>c.owned=false);h.settle();
  const vp=h.env.viewport(),out=h.view.renderFusion(vp,h.store.state),card=out.zones.find(z=>z.id==='fusion-card');
  assert.ok(card.rect.h>=(height>=568?140:60));
  for(const id of ['fuse-holo','fuse-effect','fusion-get-cards']) {
    const z=out.zones.find(z=>z.id===id);assert.ok(z);assert.ok(z.rect.y+z.rect.h<=h.layout.contentBottom(vp)-8);
  }
});

for(const height of [440,568,812]) test('#238: the card back has a visible return hint and reveal sharing belongs to the action row at '+height, () => {
  const h=harness(375,height);today(h);
  const tc=require('../game/js/today-card.js');require('../game/js/animation.js').withTime(20700,()=>tc.flip());h.settle();h.settle();
  assert.equal(tc.snapshot().back,true);
  const hint=h.screen.texts.find(t=>/点一下翻回正面/.test(t.text));
  assert.ok(hint);assert.ok(hint.y+4<=h.layout.contentBottom(h.env.viewport()));
  Object.assign(h.store.state,{anim:{kind:'reveal',at:20000},revealDraws:[h.store.state.draw,h.store.state.draw],revealIndex:1});
  const out=require('../game/js/animation.js').withTime(21000,()=>h.packview.render(h.env.viewport(),h.store.state));
  const share=out.zones.find(z=>z.id==='share-card'),next=out.zones.find(z=>z.id==='reveal-continue');
  assert.equal(share.rect.y,next.rect.y);assert.ok(share.rect.x>=next.rect.x+next.rect.w+6);
  h.app.render(21000);
  require('../game/js/animation.js').withTime(21000,()=>h.tap(share));assert.equal(h.store.state.sharePreview.role.id,'muse');
});

test('#239: holding a plain card has visible white glare, no holo, and fully settles after release', () => {
  const h=harness();today(h,{used:1,adGrants:0});
  const tc=require('../game/js/today-card.js'),r=tc.render(h.env.viewport(),h.store.state).zones.find(z=>z.id==='today-card').rect;
  const k=h.env.scale(),p={identifier:1,clientX:(r.x+r.w/2)*k,clientY:(r.y+r.h/2)*k};
  h.app.onTouchStart({touches:[p]});h.paint();
  assert.ok(tc.snapshot().glareAlpha>=.2);assert.equal(tc.snapshot().holoMaterial,false);
  h.app.onTouchEnd({changedTouches:[p]});h.settle();h.settle();
  assert.equal(tc.snapshot().glareAlpha,0);
});

test('#239: auxiliary and disabled labels remain readable without adding disabled hit zones', () => {
  const h=harness();today(h);
  const text=h.screen.texts.find(t=>t.text==='今日次数已用完');assert.ok(text.size>=12.5);
  h.store.state.tab='fusion';h.settle();
  for(const t of h.screen.texts.filter(t=>/^缺[0-9]+张/.test(t.text)))assert.ok(t.size>=12);
  const css=fs.readFileSync(require.resolve('../web/style.css'),'utf8');
  assert.ok(css.includes('.phone-frame.workspace-wide { width: 100%; max-height: none; }'));
});

test('#238: sharing stays with the Today action row and never jumps to a detached header on scroll', () => {
  const h=harness();today(h);
  const label=h.screen.texts.find(t=>t.text==='分享卡图'),exhausted=h.screen.texts.find(t=>t.text==='今日次数已用完');
  assert.equal(label.y,exhausted.y);
  h.store.state.scroll=h.store.state.scrollMax;h.paint();
  assert.ok(!h.screen.texts.some(t=>t.text==='分享卡图'));
});

test('#235: completing the first-tap video grants once, keeps Today visible and lets the next tap draw', async () => {
  const h=harness();today(h,{used:1,adGrants:0});
  const ad=require('../game/js/ad.js'),api=require('../game/js/api.js');
  const oldAd=ad.showRewardedAd,oldPost=api.post;let plays=0,grants=0;
  ad.showRewardedAd=()=>{plays++;return Promise.resolve({completed:true});};
  api.post=async path=>{assert.equal(path,'/api/draw/ad-grant');grants++;return {quota:{base:1,cap:3,used:1,remaining:1,adGrants:1,adMax:2}};};
  try {
    const action=()=>require('../game/js/today-card.js').render(h.env.viewport(),h.store.state).zones.find(z=>z.id==='resume-draw');
    h.tap(action());await new Promise(resolve=>setImmediate(resolve));h.settle();h.settle();
    assert.equal(plays,1);assert.equal(grants,1);assert.equal(h.store.state.quota.remaining,1);
    assert.equal(h.store.stage(),'');h.tap(action());assert.equal(h.store.stage(),'pack');assert.equal(plays,1);
  } finally {ad.showRewardedAd=oldAd;api.post=oldPost;}
});
