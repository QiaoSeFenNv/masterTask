const test = require('node:test');
const assert = require('node:assert/strict');
const {harness} = require('./v174-harness.cjs');

function today(h, multi = false) {
  const batch = h.roles.slice(0, multi ? 3 : 1).map(role => ({role, date:'2027-01-02', tasks:role.tasks}));
  Object.assign(h.store.state, {tab:'today', draw:batch[0], drawsToday:batch, activeDrawIndex:0, inPackFlow:false, anim:{kind:''},
    quota:{base:1,cap:3,used:3,remaining:0,adGrants:2,adMax:2}});
  h.settle();h.settle();
}

for (const [width,height] of [[900,568],[1280,900],[1920,1080]]) {
  test('#248 wide home, picker and tear fill the real canvas '+width+'x'+height, () => {
    const h=harness(width,height), flow=require('../game/js/pack-flow.js'), pack=require('../game/js/pack.js');
    Object.assign(h.store.state,{tab:'today',draw:null,inPackFlow:true,quota:{remaining:1},packCarousel:flow.createCarousel(6)});
    for(const kind of ['pack','packPick','tear']) {
      h.store.state.anim={kind,series:'joy',packIndex:6,at:20000,p:0};h.settle();h.settle();
      const vp=h.env.viewport();assert.equal(vp.width,width,kind+' retains full viewport');
      const out=h.packview.render(vp,h.store.state);
      if(kind==='packPick') {
        const r=out.zones.find(z=>z.id==='pack-option').rect;
        assert.ok(r.y-vp.safeTop<=90,'picker top gap '+(r.y-vp.safeTop));
        assert.ok(h.layout.contentBottom(vp)-r.y-r.h<=90,'picker lower gap');
        assert.ok(r.y+r.h<=h.layout.contentBottom(vp)-76,'entire lower crimp clears the footer clip');
        assert.ok(r.h>=(h.layout.contentBottom(vp)-vp.safeTop)*.65);
        assert.ok(Math.abs(r.x+r.w/2-width/2)<1);
        const title=h.screen.texts.find(t=>t.text==='选一个卡包');assert.ok(title.y-vp.safeTop<=42);
      } else if(kind==='tear') {
        const r=pack.tearRect(h.layout.packContentTop(vp),vp);
        assert.ok(r.y-vp.safeTop<=40);
        assert.ok(h.layout.contentBottom(vp)-r.y-r.h<=60);
        assert.ok(Math.abs(r.x+r.w/2-width/2)<1);
      } else {
        const r=out.zones.find(z=>z.id==='series').rect;
        assert.ok(Math.abs(r.x+r.w/2-width/2)<1);
        assert.ok(r.h>(h.layout.contentBottom(vp)-vp.safeTop)*.65);
      }
    }
  });
  test('#248 Today right column is aligned and contains the existing role copy '+width, () => {
    const h=harness(width,height);today(h,true);
    const vp=h.env.viewport(), zones=h.view.renderToday(vp,h.store.state).zones, task=zones.find(z=>z.id==='today-task').rect;
    assert.ok(task.y-h.layout.contentTop(vp)<=24,'task starts at top of right column');
    const texts=h.screen.texts.filter(t=>t.x>=task.x && t.y>task.y+task.h);
    assert.ok(texts.some(t=>t.text==='寄语'));
    const motto=require('../game/js/role-lines.js').mottoOf(h.roles[0].id);
    assert.ok(texts.map(t=>t.text).join('').includes(motto));
    assert.ok(texts.some(t=>t.y>h.layout.contentBottom(vp)-110),'right column actions use lower screen');
  });
  test('#248 wide detail puts existing story text under its introduction '+width, () => {
    const h=harness(width,height);h.store.selectCard(h.store.state.collection.cards.find(c=>c.id==='muse'));h.settle();
    const m=h.view.sheetMetricsFor(h.env.viewport(),h.store.state);
    assert.ok(m.detailPreview && m.detailPreview.lines.length,'visible story preview');
    const paragraphs=m.unlock.chapters.flatMap(c=>c.paragraphs||[]).join('');
    assert.ok(paragraphs.includes(m.detailPreview.lines.join('')),'preview uses unchanged story text');
    if(height>=900) assert.ok(m.detailPreview.lines.length>2,'use more than one paragraph in the available reading area');
    assert.ok(h.screen.texts.some(t=>t.x===m.textX && t.y>m.mottoStart+22 && m.detailPreview.lines.includes(t.text)));
    h.store.openSheetStory(m.storyScrollStart);h.paint();
    const reading=h.view.sheetMetricsFor(h.env.viewport(),h.store.state);
    assert.ok(Math.abs(reading.storyStartY-reading.sheetScroll-reading.bodyTop)<=6);
    h.store.returnToSheetDetail();h.paint();assert.equal(h.store.state.sheetScroll,0);
  });
}

for(const width of [320,375,900,1280,1920]) test('#242 locked unlock copy clears every introduction line '+width,()=>{
  const h=harness(width,812), card={...h.roles.find(c=>c.id==='psycheeros'),owned:false,times:0};
  h.store.state.collection.cards=[card];h.store.selectCard(card);h.settle();
  const m=h.view.sheetMetricsFor(h.env.viewport(),h.store.state);
  const hint=h.screen.texts.find(t=>t.text==='抽到后解锁立绘、故事全文与寄语');assert.ok(hint);
  const intro=h.screen.texts.find(t=>t.text===m.introLayout.lines[0]);assert.ok(intro);
  assert.ok(intro.y-intro.size>=hint.y+8,'unlock explanation must have a full line and padding');
  assert.equal(m.introLayout.needsExpand,false);assert.equal(m.mottoLayout,null);
  assert.ok(m.storyLayout.blocks.every(b=>b.kind!=='paragraph'));
});

for(const width of [320,375,1280]) test('#249 all 18 Today tasks have a visible hanging number and keep exact copy '+width,()=>{
  const h=harness(width,812), lines=require('../game/js/role-lines.js');
  for(const role of h.roles) {
    today(h);h.store.state.draw={role,date:'2027-01-02'};h.store.state.drawsToday=[h.store.state.draw];h.paint();
    h.store.state.scroll=h.store.state.scrollMax;h.paint();
    const ts=h.screen.texts, n=ts.findIndex(t=>t.text==='01' && t.size>=12);
    assert.ok(n>=0,role.id+' task number');
    const task=lines.taskOf(role), body=ts.slice(n+1);let text='';
    for(const t of body){if(text.length>=task.length)break;text+=t.text;}
    assert.equal(text,task,role.id+' exact canonical task');
    assert.ok(body[0].x>ts[n].x+20,'hanging indent');
    assert.equal(body[0].y,ts[n].y);
  }
});

test('#246 all twenty sleeves have different colors, names and emblems without slot numbers',()=>{
  const h=harness(),p=require('../game/js/pack-print.js'), variants=Array.from({length:20},(_,i)=>p.variantOf(i));
  assert.equal(p.count,20);assert.equal(new Set(variants.map(v=>v.color)).size,20);assert.equal(new Set(variants.map(v=>v.name)).size,20);
  const emblems=new Set();
  for(let i=0;i<20;i++){
    const calls=[];let recording=false,depth=0;
    const c=new Proxy({}, {get:(_,key)=> (...args)=>{
      if(key==='translate' && args[0]===114.5 && args[1]===28){recording=true;depth=1;}
      else if(recording && key==='save')depth++;
      if(recording)calls.push([key,...args]);
      if(recording && key==='restore' && --depth===0)recording=false;
    }});
    p.paint(c,{x:0,y:0,w:139,h:278},i,{identity:false});emblems.add(JSON.stringify(calls));
    const surface=h.canvas();p.paint(surface.getContext('2d'),{x:0,y:0,w:139,h:278},i);
    assert.equal(surface.texts.filter(t=>/^[0-9]{2}$/.test(t.text)).map(t=>t.text).join(''),String(i+1).padStart(2,'0'));
  }
  assert.equal(emblems.size,20,'twenty actual emblems, ignoring identities and stitch counts');
});

for(const [width,height] of [[900,440],[900,568],[1280,508]]) test('#248 short wide Today keeps sharing reachable after reading each role '+width+'x'+height,()=>{
  const h=harness(width,height);
  for(const role of h.roles) {
    today(h);h.store.state.draw={role,date:'2027-01-02'};h.store.state.drawsToday=[h.store.state.draw];
    h.paint();const card=h.view.renderToday(h.env.viewport(),h.store.state).zones.find(z=>z.id==='today-card').rect;
    h.store.state.scroll=h.store.state.scrollMax;h.paint();
    const out=h.view.renderToday(h.env.viewport(),h.store.state),z=out.zones.find(z=>z.id==='share-card');
    assert.deepEqual(out.zones.find(z=>z.id==='today-card').rect,card,'wide reading preserves the large appreciation card');
    assert.ok(z,role.id+' sharing stays visible and actionable at the end of the text');
    assert.ok(z.rect.h>=30 && z.rect.y+z.rect.h<=h.layout.contentBottom(h.env.viewport()));
  }
});
