const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function harness() {
  const root = path.resolve(__dirname, '../game/js') + path.sep;
  for (const name of Object.keys(require.cache)) if (name.startsWith(root)) delete require.cache[name];
  const {createPreviewAPI} = await import('../web/preview-api.js');
  const memory = new Map(), calls = [], texts = [], roles = require('../shared/roles.json').roles;
  const api = createPreviewAPI(roles, {getToday: () => '2027-01-01', storage: {getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}});
  const ctx = new Proxy({globalAlpha:1, measureText:s=>({width:String(s).length*6}),fillText:s=>texts.push(String(s)),createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})}, {get:(o,k)=>k in o?o[k]:()=>{}});
  const canvas = {width:750,height:1624,getContext:()=>ctx};
  const env = require('../game/js/env.js');
  env.setWx({getWindowInfo:()=>({windowWidth:375,windowHeight:812,pixelRatio:2,safeArea:{top:44,bottom:778}}),
    getSystemInfoSync:()=>({windowWidth:375,windowHeight:812,pixelRatio:2,platform:'ios',safeArea:{top:44,bottom:778}}),
    createCanvas:()=>canvas,getStorageSync:k=>memory.get(k)||'',setStorageSync:(k,v)=>memory.set(k,v),removeStorageSync:k=>memory.delete(k),
    login:o=>o.success({code:'v161'}),request:o=>{calls.push(o.url);queueMicrotask(()=>o.success(api.request(o.method,o.url,o.data)));}});
  env.refreshMetrics();
  const app = require('../game/js/app.js'), store = require('../game/js/store.js'), render = require('../game/js/render.js');
  app.setCanvas(canvas); await store.loadToday({nowDate:'2027-01-01'});
  const vp = env.viewport();
  return {app,store,render,vp,calls,texts,roles,memory};
}
test('#162: pressing cancel before expiry consumes the entire gesture and never grants or spends', async () => {
  const h = await harness(), before = structuredClone(h.store.state.quota);
  for (let attempt=0;attempt<2;attempt++) {
    const pending = h.store.watchAdForQuota({mockDelayMs:80});
    h.app.render(1000);
    const z = h.render.renderAdMockOverlay(h.vp,h.store.state).find(z=>z.id==='ad-mock-cancel');
    const t = {identifier:1,clientX:z.rect.x+z.rect.w/2,clientY:z.rect.y+z.rect.h/2};
    h.app.onTouchStart({touches:[t],changedTouches:[t]});
    await delay(100); // release after the old countdown would have finished
    h.app.render(1100);
    h.app.onTouchEnd({touches:[],changedTouches:[t]});
    assert.equal((await pending).ok,false);
    assert.deepEqual(h.store.state.quota,before);
    assert.equal(h.store.stage(),'pack');
    assert.equal(h.calls.filter(p=>p.endsWith('/ad-grant')).length,0);
  }
  assert.equal((await h.store.watchAdForQuota({mockDelayMs:0})).ok,true);
  assert.equal(h.store.state.quota.adGrants,1);
  assert.equal(h.store.state.quota.remaining,3);
  assert.equal((await h.store.watchAdForQuota({mockDelayMs:0})).ok,true);
  assert.equal(h.store.state.quota.adGrants,2);
  assert.equal(h.store.state.quota.remaining,4);
  assert.equal((await h.store.watchAdForQuota({mockDelayMs:0})).reason,'limit');
  assert.equal(h.calls.filter(p=>p.endsWith('/ad-grant')).length,2);
});
test('#166: two complete videos retain the originating page, allowing another video immediately', async () => {
  const h = await harness();
  for(let i=1;i<=2;i++) {
    assert.equal((await h.store.watchAdForQuota({mockDelayMs:0})).ok,true);
    assert.equal(h.store.stage(),'pack');
    assert.equal(h.store.state.quota.adGrants,i);
    assert.equal(h.store.state.quota.remaining,2+i);
  }
  assert.equal((await h.store.watchAdForQuota({mockDelayMs:0})).reason,'limit');
  assert.equal(h.calls.filter(p=>p.endsWith('/ad-grant')).length,2);
});
test('#164/#175: all 18 sheets contain series; full story text and motto require ownership', async () => {
  const h = await harness();
  for(const role of h.roles) for(const owned of [false,true]) {
    h.store.selectCard({...role,owned,times:owned?1:0});
    h.store.state.sheetIntroExpanded=true; h.texts.length=0;
    const m=h.render.sheetMetricsFor(h.vp,h.store.state);
    if(owned) assert.ok(m.introLayout?.allLines.join('').includes(role.intro),role.id+' owned story remains available');
    else assert.ok(m.introLayout?.lines.length <= 2 && !m.introLayout.needsExpand,role.id+' locked preview cannot expand');
    assert.equal(m.seriesText,'希腊神话 · '+String(require('../game/js/catalog.js').numberOf(role)).padStart(2,'0')+'/18');
    assert.equal(Boolean(m.mottoLayout?.lines.length),owned,role.id+' motto requires ownership');
    h.store.state.sheetScroll=Math.max(0,m.infoTop-m.bodyTop-24);
    h.render.renderSheet(h.vp,h.store.state);
    assert.ok(h.texts.includes(m.seriesText),role.id+' series is painted');
    h.texts.length=0;
    h.store.state.sheetScroll=Math.max(0,m.mottoStart-m.bodyTop-24);
    h.render.renderSheet(h.vp,h.store.state);
    if(owned) for(const line of m.mottoLayout.lines) assert.ok(h.texts.includes(line),role.id+' motto is painted');
    else assert.ok(!h.texts.includes(role.motto),role.id+' locked motto stays hidden');
  }
});
test('#167 / #169: holiday name and owned detail gestures use consistent copy', async () => {
  const h=await harness(), layout=require('../game/js/layout.js'), lines=require('../game/js/role-lines.js');
  assert.equal(layout.holidayBonusLabel('2027-01-01',h.store.state.quota,[]),'元旦 +1');
  for(const role of h.roles) {
    const st={...h.store.state,tab:'collection',selected:{...role,owned:true},sheetScrollMax:100};
    assert.ok(h.render.stageHintText(st,{viewerOpen:false}).startsWith(lines.DETAIL_HINT),role.id);
  }
});
