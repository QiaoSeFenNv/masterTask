const test = require('node:test'), assert = require('node:assert/strict');
const {harness} = require('./v174-harness.cjs');
function today(h, multi = false) {
  const batch = h.roles.slice(0, multi ? 3 : 1).map(role => ({role, date:'2027-01-02', tasks:role.tasks}));
  Object.assign(h.store.state, {tab:'today', draw:batch[0], drawsToday:batch, inPackFlow:false, anim:{kind:''},
    quota:{base:1,cap:3,used:3,remaining:0,adGrants:2,adMax:2}}); h.settle(); h.settle();
}
for (const width of [900,1280,1920]) test('#237 detail, story, viewer and sharing retain the wide canvas '+width, () => {
  const h=harness(width,1000); today(h);
  h.store.selectCard(h.store.state.collection.cards.find(c=>c.id==='muse')); h.settle();
  assert.equal(h.env.viewport().width,width);
  const m=h.view.sheetMetricsFor(h.env.viewport(),h.store.state);
  assert.ok(h.layout.sheetCardRect(h.env.viewport()).w>=300);
  assert.ok(m.storyW>=600);
  h.store.openSheetStory(0);h.paint();
  const reading=h.view.sheetMetricsFor(h.env.viewport(),h.store.state);
  assert.ok(Math.abs(reading.storyStartY-reading.sheetScroll-reading.bodyTop)<=6,'wide story opens at its heading');
  h.store.returnToSheetDetail();h.paint();
  h.view.cardViewer.open(h.store.state); h.settle();
  const ctx=h.screen.getContext('2d'),fills=[],original=ctx.fillRect;
  ctx.fillRect=function(x,y,w,height){fills.push({x,y,w,height,color:this.fillStyle});return original.call(this,x,y,w,height);};
  h.view.renderSheet(h.env.viewport(),h.store.state);
  assert.ok(fills.some(r=>r.x===0 && r.y===0 && r.w===h.env.viewport().width && /rgba.*\.62/.test(r.color)));
  const card=h.view.renderSheet(h.env.viewport(),h.store.state).find(z=>z.id==='viewer-card').rect;
  assert.ok(card.w>=350); assert.ok(Math.abs(card.x+card.w/2-width/2)<5);
  h.view.cardViewer.close(); h.store.closeSelected(); h.store.openSharePreview(h.roles[0],'2027-01-02'); h.settle();
  assert.ok(h.view.renderSharePreview(h.env.viewport(),h.store.state).find(z=>z.id==='share-sheet').rect.w>=700);
});
for (const width of [375,1280]) test('#240 tapping outside the enlarged art dismisses only the viewer '+width, () => {
  const h=harness(width,812); h.store.selectCard(h.store.state.collection.cards[0]); h.settle();
  h.view.cardViewer.open(h.store.state); h.settle();
  h.tap({rect:{x:2,y:150,w:2,h:2}});
  assert.equal(h.view.cardViewer.isOpen(),false); assert.ok(h.store.state.selected);
});
for (const width of [375,1280]) test('#241 locked chapters give unlock feedback without revealing text '+width, () => {
  const h=harness(width,812), card={...h.roles.find(c=>c.id==='muse'),owned:false,times:0};
  h.store.state.collection.cards=[card]; h.store.state.quota={remaining:0,base:1,cap:3,adGrants:2,adMax:2};
  h.store.selectCard(card); h.settle();
  let m=h.view.sheetMetricsFor(h.env.viewport(),h.store.state);
  const locked=m.storyLayout.blocks.find(b=>b.kind==='lockedChapter');
  h.store.state.sheetScroll=Math.min(m.maxScroll,m.storyStartY+locked.y-m.bodyTop-30); h.paint();
  const z=h.view.renderSheet(h.env.viewport(),h.store.state).find(z=>z.id==='sheet-locked-chapter'); assert.ok(z); h.tap(z);
  assert.match(h.store.state.confirmModal.message,/抽到.*解锁/);
  assert.equal(h.store.state.confirmModal.confirmText,'知道了');
  assert.ok(m.storyLayout.blocks.every(b=>b.kind!=='paragraph'));
  h.store.resolveConfirm(true); assert.equal(h.store.state.selected.id,card.id); assert.equal(h.store.state.quota.remaining,0);
});
for (const width of [320,375,390]) test('#242 multi-card Today hints fit every character '+width, () => {
  const h=harness(width,812); today(h,true); const d=require('../game/js/draw.js');
  const cues=h.screen.texts.filter(t=>/按住看反光|往下划看今日任务|左右滑切卡/.test(t.text)); assert.ok(cues.length);
  assert.ok(h.screen.texts.some(t=>t.text==='往下划看今日任务 ↓'));
  assert.ok(cues.every(t=>t.size>=11.5));
  assert.ok(cues.every(t=>d.measure(t.text,t.size,'500',false)<=h.env.viewport().width-40),JSON.stringify(cues));
});
for (const [width,height] of [[320,568],[375,568],[375,812],[375,1000],[390,844]]) for (const count of [1,2,3]) test('#248 summary uses the lower screen '+width+'x'+height+','+count,()=>{
  const h=harness(width,height); Object.assign(h.store.state,{tab:'today',inPackFlow:true,anim:{kind:'summary'},
    revealSummaryDraws:h.roles.slice(0,count).map(role=>({role}))}); h.settle();
  const vp=h.env.viewport(),out=h.packview.render(vp,h.store.state),b=out.zones.find(z=>z.id==='finish-draw').rect;
  const gap=h.layout.contentBottom(vp)-(b.y+b.h);
  assert.ok(gap<=Math.max(44,h.layout.contentH(vp)*.1),'unused lower space '+gap);
});
test('#249 viewer has one stable catalog identity when filtered',()=>{
  const h=harness(); h.store.state.collectionFilter='owned'; h.store.state.collection.cards=h.store.state.collection.cards.slice(4,8);
  h.store.selectCard(h.store.state.collection.cards[0]); h.settle(); h.view.cardViewer.open(h.store.state); h.settle();
  const text=h.screen.texts.map(t=>t.text).join('');
  assert.equal((text.match(/\d+\s*\/\s*\d+/g)||[]).length,1); assert.match(text,/图鉴 05 \/ 18/);
});
test('#249 Today shows the canonical task once and keeps the approved Psyche source intact',()=>{
  const h=harness(1280,1000); today(h); const text=h.screen.texts.map(t=>t.text).join('');
  assert.equal(text.split(h.roles[0].trait).length-1,1);
  assert.ok(!text.includes(h.roles[0].tagline));
  assert.equal(require('../game/js/role-lines.js').mottoOf('psycheeros'),"For the one who doesn't know. 心有所向，行有所往。");
});
test('#246 supplementary: twenty full sleeve prints retain identities and distinct monochrome paths',()=>{
  const h=harness(),assets=require('../game/js/assets.js'),source=h.canvas(),paths=new Set();
  source.width=512;source.height=1024;assets.setPackSurface('joy',source);
  for(let i=0;i<20;i++){
    const image=assets.pack('joy',i);
    assert.ok(image.images.some(entry=>entry.img===source),'the original illustration stays in sleeve '+i);
    assert.equal(image.texts.filter(t=>/^\d{2}$/.test(t.text)).map(t=>t.text).join(''),String(i+1).padStart(2,'0'));
    paths.add(JSON.stringify(image.paths));
  }
  assert.equal(paths.size,20,'emblem and stitch geometry distinguish equal-color groups');
});
for(const height of [508,786,966]) test('#237 wide sharing keeps all 18 complete tasks '+height,()=>{
  const h=harness(1280,height),share=require('../game/js/share-card.js');today(h);
  for(const role of h.roles){
    h.store.openSharePreview(role,'2027-01-02');h.settle();
    h.store.state.sharePreview.scroll=h.store.state.sharePreview.scrollMax;h.paint();
    const texts=h.screen.texts,start=texts.findIndex(t=>t.text==='今日任务'),end=texts.findIndex(t=>t.text===share.BRAND_FOOTER);
    const body=texts.slice(start+1,end);
    assert.equal(body.map(t=>t.text).join(''),share.shareContentOf(role,'2027-01-02').taskText,role.id);
    const zones=h.view.renderSharePreview(h.env.viewport(),h.store.state),save=zones.find(z=>z.id==='share-save').rect;
    assert.ok(save.y+save.h<h.env.viewport().height);h.store.closeSharePreview();
  }
});
