const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const env=require('../game/js/env.js'),draw=require('../game/js/draw.js'),layout=require('../game/js/layout.js');
const animation=require('../game/js/animation.js'),roles=require('../game/data/roles.js').roles;
function setup(){
 const ops=[],stack=[];
 const win=()=>({windowWidth:375,windowHeight:812,pixelRatio:2,safeArea:{top:44,bottom:778}});
 env.setWx({getWindowInfo:win,getSystemInfoSync:win});
 const ctx=new Proxy({globalAlpha:1,save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()??1;},
  measureText:s=>({width:String(s).length*6}),createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),
  fillText:(...args)=>ops.push(args)}, {get:(o,k)=>k in o?o[k]:()=>{}});
 draw.init({width:750,height:1624,getContext:()=>ctx});
 const vp=env.viewport(),state={status:'ready',tab:'today',draw:{date:'2026-11-27',seed:'a',role:roles[0],tasks:[]},anim:{kind:''},scratch:{complete:false},scroll:250};
 return {vp,state,ops};
}
test('The active today page renders large centered 3D card on first screen and reveals clickable task panel on scroll without old scratch UI or motto duplication',()=>{
 const {vp,state,ops}=setup(),viewer=require('../game/js/today-card.js');viewer.reset();
 const psycheeros=roles.find(r=>r.id==='psycheeros');
 const viewH=layout.contentH(vp),contentTop=layout.contentTop(vp),contentBottom=layout.contentBottom(vp);
 const peTopState={...state,scroll:0,draw:{...state.draw,seed:'pe',role:psycheeros}};
 ops.length=0;
 const topResult=require('../game/js/render.js').renderToday(vp,peTopState);
 const cardRect=viewer.rect(vp);
 const legacyH=Math.max(216,Math.min(348,viewH-216));
 assert.ok(cardRect.h>legacyH && Math.abs(cardRect.w/cardRect.h-2/3)<1e-9,'first-screen card is significantly larger than legacy reserved height');
 assert.ok(cardRect.y>=contentTop && cardRect.y+cardRect.h<contentBottom,'card fits cleanly inside first-screen content area');
 assert.deepEqual(topResult.zones.map(z=>z.id),['today-card'],'first screen (scroll=0) exposes only card zone, hiding task panel below fold');
 assert.ok(topResult.contentH>viewH,'today page exposes vertical scroll range for task panel below fold');

 const maxScroll=topResult.contentH-viewH;
 const peBottomState={...peTopState,scroll:maxScroll};
 ops.length=0;
 const bottomResult=require('../game/js/render.js').renderToday(vp,peBottomState);
 assert.deepEqual(bottomResult.zones.map(z=>z.id),['today-card','today-task']);
 const taskZone=bottomResult.zones.find(z=>z.id==='today-task');
 assert.ok(taskZone.rect.y>=contentTop && taskZone.rect.y+taskZone.rect.h<=contentBottom,'scrolled task panel fits completely within viewport above tabbar');
 assert.ok(taskZone.rect.y>cardRect.y-maxScroll+cardRect.h,'task panel sits cleanly below scrolled card artwork');
 const frontTexts=ops.map(op=>op[0]).join(' ');
 assert.ok(!frontTexts.includes("For the one who doesn") && !frontTexts.includes('心有所向'),'today task panel excludes motto');

 // Flipping today card draws exclusive/unified card-back full artwork with zero code-drawn fillText motto (no legacy cream copy).
 animation.withTime(1000,()=>viewer.flip());
 ops.length=0;
 animation.withTime(1000+viewer.TURN_MS,()=>viewer.render(vp,peTopState,{hint:false}));
 assert.equal(ops.length,0,'psycheeros today back draws zero fillText motto (baked into exclusive back art)');

 viewer.reset();
 const athena=roles.find(r=>r.id==='athena');
 const atState={...state,scroll:0,draw:{...state.draw,seed:'at',role:athena}};
 animation.withTime(2000,()=>{viewer.render(vp,atState,{hint:false});viewer.flip();});
 ops.length=0;
 animation.withTime(2000+viewer.TURN_MS,()=>viewer.render(vp,atState,{hint:false}));
 assert.equal(ops.length,0,'athena today back renders unified card-back with no text');
 viewer.reset();
});
test('A same-role redraw with a new server seed resets the 3D card to its front',()=>{
 const {vp,state}=setup(),v=require('../game/js/today-card.js').create();
 animation.withTime(1000,()=>{v.render(vp,state);v.flip();});
 animation.withTime(1000+v.TURN_MS,()=>{v.render(vp,state);assert.equal(v.snapshot().back,true);});
 animation.withTime(2000,()=>{v.render(vp,{...state,draw:{...state.draw,seed:'b'}});assert.equal(v.snapshot().back,false);assert.equal(v.snapshot().busy,false);});
});
test('Today and history viewers keep independent poses and release canceled gestures',()=>{
 const {vp,state}=setup(),factory=require('../game/js/today-card.js'),a=factory.create(),b=factory.create();
 animation.withTime(1000,()=>{a.render(vp,state);b.render(vp,state);a.flip();});
 animation.withTime(1500,()=>{a.render(vp,state);assert.equal(a.snapshot().back,true);assert.equal(b.snapshot().back,false);
  const r=b.rect(vp);b.begin(r.x,r.y);b.move(r.x+r.w*.7,r.y+50);assert.equal(b.snapshot().dragging,true);b.cancel();assert.equal(b.snapshot().dragging,false);assert.equal(b.snapshot().pitch,0);});
});
test('Every role fits the centered 2:3 today card without requiring the old scroll layout',()=>{
 const {state}=setup(),v=require('../game/js/today-card.js').create();
 for(const height of [540,667,812]){
  const vp={...env.viewport(),height,safeBottom:0};
  for(const role of roles){const result=v.render(vp,{...state,draw:{...state.draw,role}}),r=v.rect(vp);
   assert.equal(result.zones.length,1);assert.ok(Math.abs(r.w/r.h-2/3)<1e-9);assert.ok(r.y>=layout.contentTop(vp));assert.ok(r.y+r.h<layout.contentBottom(vp));}
 }
});
test('Foil textures are registered locally and lazy, with remote cover preloaded first and gradient-compatible failure',()=>{
 const requests=[];env.setWx({createImage:()=>{const image={width:64,height:64};Object.defineProperty(image,'src',{set(src){requests.push({image,src});}});return image;}});
 delete require.cache[require.resolve('../game/js/assets.js')];const assets=require('../game/js/assets.js');assets.preload();
 assert.equal(requests.length,2);
 assert.equal(requests[0].src,'https://roles-api.keyseek.online/cards/greek-psyche-eros.jpg');
 assert.equal(requests[1].src,'assets/bg-light.jpg');
 assert.equal(assets.foil('joy'),null);assert.equal(requests.length,3);
 assert.equal(requests[2].src,'assets/packet-foil-deep.png');
 assets.foil('joy');assert.equal(requests.length,3);
 requests[2].image.onerror();assert.equal(assets.foil('joy'),null);assert.equal(requests.length,3);
 assert.deepEqual(Object.keys(assets.FILES).sort(),['bg:joy','bg:light','foil:shared']);
 if(fs.existsSync('game/assets'))for(const file of Object.values(assets.FILES))assert.ok(fs.existsSync('game/assets/'+file));
});
test('The integrated entrypoint uses the new viewers, removes calendar tab UI, and preserves oil collection rendering',()=>{
 const app=fs.readFileSync('game/js/app.js','utf8'),renderSrc=fs.readFileSync('game/js/render.js','utf8');
 const renderMod=require('../game/js/render.js');
 assert.match(app,/require\("\.\/today-card\.js"\)/);assert.doesNotMatch(app,/require\("\.\/calendar-card\.js"\)/);
 assert.deepEqual(renderMod.TABS.map(t=>t.id),['today','fusion','collection']);
 assert.match(renderSrc,/return todayCard\.render\(vp, state, \{holoEnabled:/);assert.match(renderSrc,/roleArt\.paint/);
 const pick=fs.readFileSync('game/js/packview.js','utf8');assert.doesNotMatch(pick,/亲手刮开/);assert.match(pick,/去今日/);
 assert.doesNotMatch(app,/drag\.scratch|scratchPoint/);assert.doesNotMatch(renderSrc,/scratchView\.paint|刮开卡背/);
});
