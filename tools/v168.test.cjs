const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

function harness(height = 812, platform = 'ios', cached = false, width = 375) {
  const root = path.resolve(__dirname, '../game/js') + path.sep;
  for (const name of Object.keys(require.cache)) if (name.startsWith(root)) delete require.cache[name];
  function canvas() {
    const target = {width: 750, height: height * 2, texts: []}, stack = [];
    const ctx = new Proxy({
      globalAlpha: 1, font: '12px sans-serif', textAlign: 'left',
      save() { stack.push({globalAlpha: this.globalAlpha, font: this.font, textAlign: this.textAlign}); },
      restore() { Object.assign(this, stack.pop()); },
      measureText(s) { return {width: Array.from(String(s)).reduce((w, ch) => w + (/[^\x00-\x7f]/.test(ch) ? 1 : .55), 0) * (parseFloat(this.font.match(/[\d.]+px/)?.[0]) || 12)}; },
      createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}),
      fillText(s, x, y) { target.texts.push({text: String(s), x, y, color: this.fillStyle, font: this.font}); },
      clearRect() { target.texts.length = 0; },
      drawImage(img) { if (img.texts) target.texts.push(...img.texts); },
    }, {get: (o, k) => k in o ? o[k] : () => {}});
    target.getContext = () => ctx;
    return target;
  }
  const requests = [];
  const main = canvas(), env = require('../game/js/env.js');
  const info = () => ({windowWidth: width, windowHeight: height, pixelRatio: 2, platform,
    safeArea: {top: 20, bottom: height - 20}});
  env.setWx({getWindowInfo: info, getSystemInfoSync: info, showModal(o) { o.success({confirm: true, content: '雅典娜'}); }, createImage() { return {width: 750, height: 1125, set src(v) { this.source = v; requests.push(this); if (cached) this.onload(); }}; }, ...(cached ? {createOffscreenCanvas: canvas} : {})});
  env.refreshMetrics();
  const app = require('../game/js/app.js'), store = require('../game/js/store.js'), render = require('../game/js/render.js');
  const roles = require('../game/js/catalog.js').roles(), vp = env.viewport();
  app.setCanvas(main);
  Object.assign(store.state, {status: 'ready', tab: 'collection', date: '2027-01-02',
    collection: {cards: roles.map(r => ({...r, owned: true, times: 1})), loading: false}});
  const paint = () => { main.texts.length = 0; app.render(); return render.sheetMetricsFor(vp, store.state); };
  const tap = id => {
    paint();
    const zone = render.renderSheet(vp, store.state).find(z => z.id === id);
    assert.ok(zone, id + ' is available');
    app.dispatch(zone.rect.x + zone.rect.w / 2, zone.rect.y + zone.rect.h / 2);
    return paint();
  };
  const open = id => { store.selectCard(store.state.collection.cards.find(r => r.id === id)); paint(); return tap('sheet-story-jump'); };
  const footer = () => {
    const m = render.sheetMetricsFor(vp, store.state);
    return main.texts.filter(p => p.y === m.close.y + 19.5).map(p => p.text).join('');
  };
  const scrollBy = distance => {
    const start = {clientX: 25, clientY: vp.height / 2}, end = {...start, clientY: start.clientY - distance};
    app.onTouchStart({touches: [start], scrollOnly: platform === 'web'});
    app.onTouchMove({touches: [end], scrollOnly: platform === 'web'});
    app.onTouchEnd({touches: [], changedTouches: [end], scrollOnly: platform === 'web'});
    return paint();
  };
  return {app, store, render, roles, vp, main, requests, paint, tap, open, footer, scrollBy};
}


function hit(h, id, render = () => h.render.renderCollection(h.vp, h.store.state)) {
  h.paint(); const z = render().zones.find(z => z.id === id); assert.ok(z, id);
  h.app.dispatch(z.rect.x + z.rect.w / 2, z.rect.y + z.rect.h / 2); h.paint(); return z;
}
test('#195: cold role portraits show a skeleton and request actual art once', () => {
  const h = harness(); h.paint();
  assert.ok(h.main.texts.some(p => p.text === '卡图加载中…'));
  const assets = require('../game/js/assets.js');
  assert.equal(assets.roleState(h.roles[0].id), 'loading');
  const first = h.requests.filter(r => r.source.includes('01-psyche-eros')); assert.equal(first.length, 1);
  first[0].onload(); h.paint(); assert.equal(assets.roleState(h.roles[0].id), 'ready');
  first[0].onerror(); h.paint(); assert.equal(h.requests.filter(r => r.source.includes('01-psyche-eros')).length, 1);
});
test('#196: detail and viewer keep collection scroll; closing highlights the original anchor', () => {
  const h = harness(568, 'ios', true); h.paint(); h.store.state.scroll = 500; h.paint();
  const card = h.render.renderCollection(h.vp, h.store.state).zones.find(z => z.id === 'card').card;
  h.store.selectCard(card); h.paint(); const before = h.store.state.scroll;
  assert.equal(h.render.cardViewer.open(h.store.state), true); h.paint();
  assert.equal(h.store.state.scroll, before); h.render.cardViewer.next(); h.paint(); h.render.cardViewer.close();
  h.store.closeSelected(); h.paint(); assert.equal(h.store.state.scroll, 500);
  assert.equal(h.store.state.collectionAnchor.roleId, card.id);
  assert.ok(h.main.texts.some(p => p.text === '刚刚查看'));
});
for (const identifier of [undefined, 0, 9]) test('#197: fusion drag switches for mouse/touch id=' + identifier, () => {
  const h = harness(812, 'web', true); h.store.state.tab = 'fusion'; h.store.state.fusionRoleId = h.roles[1].id; h.paint();
  const z = h.render.renderFusion(h.vp, h.store.state).zones.find(z => z.id === 'fusion-card');
  const start = {identifier, clientX: z.rect.x + z.rect.w / 2, clientY: z.rect.y + z.rect.h / 2};
  const end = {...start, clientX: start.clientX - 100};
  h.app.onTouchStart({touches: [start]}); h.app.onTouchMove({touches: [end]});
  assert.ok(h.store.state.fusionSwipeOffset < 0); h.app.onTouchEnd({changedTouches: [end]});
  assert.equal(h.store.state.fusionRoleId, h.roles[2].id); assert.equal(h.store.state.fusionSwipeOffset, 0);
});
test('#198: filters and search compose, reset scroll and expose empty state and clear action', () => {
  const h = harness(); h.store.state.collection.cards.forEach((r, i) => r.owned = i < 2);
  h.store.state.fusion = {version: 1, roles: {[h.roles[1].id]: {plain: 3, holo: 0, effect: 0}}};
  const cat = require('../game/js/catalog.js');
  hit(h, 'collection-filter-missing'); assert.equal(cat.collectionCards(h.store.state).length, 16);
  hit(h, 'collection-filter-fusible'); assert.deepEqual(cat.collectionCards(h.store.state).map(c => c.id), [h.roles[1].id]);
  hit(h, 'collection-search'); assert.equal(h.store.state.collectionQuery, '雅典娜');
  assert.equal(cat.collectionCards(h.store.state)[0].id, 'athena');
  h.store.setCollectionQuery('无此卡'); h.paint(); assert.ok(h.main.texts.some(p => p.text === '没有匹配的卡牌'));
  hit(h, 'collection-clear'); assert.equal(h.store.state.collectionQuery, ''); assert.equal(h.store.state.collectionFilter, 'all');
});
test('#199/#205: insufficient fusion is a clickable warning with a draw route; inventory stays intact', () => {
  const h = harness(812, 'ios', true); h.store.state.tab = 'fusion'; h.store.state.fusionRoleId = 'athena'; h.paint();
  const stock = JSON.stringify(h.store.state.fusion);
  hit(h, 'fuse-holo', () => h.render.renderFusion(h.vp, h.store.state));
  assert.ok(h.store.state.confirmModal); assert.equal(h.store.state.confirmModal.confirmText, '去抽卡');
  assert.equal(JSON.stringify(h.store.state.fusion), stock);
  h.store.resolveConfirm(false); h.paint();
  assert.ok(h.main.texts.some(p => /缺[0-9]+张(?:普卡|彩光)/.test(p.text) && p.color === '#8a4b08'));
  hit(h, 'fusion-get-cards', () => h.render.renderFusion(h.vp, h.store.state)); assert.equal(h.store.state.tab, 'today');
});
test('#200: refresh countdown follows Shanghai midnight including the date boundary', () => {
  const h = harness();
  assert.equal(h.store.quotaRefreshText(Date.parse('2027-01-02T15:59:59Z')), '距刷新 00:00:01');
  assert.equal(h.store.quotaRefreshText(Date.parse('2027-01-02T16:00:00Z')), '距刷新 24:00:00');
});
test('#201: checking and undoing a task keeps scroll and offers an undo overlay', () => {
  const h = harness(568, 'ios', true), today = require('../game/js/today-card.js');
  const d = {date: '2027-01-02', role: h.roles[1], seed: 'task'};
  Object.assign(h.store.state, {tab: 'today', draw: d, drawsToday: [d], anim: {kind: ''}, quota: {remaining: 1}});
  h.paint(); h.store.state.scroll = h.store.state.scrollMax; h.paint(); const before = h.store.state.scroll;
  hit(h, 'today-task', () => today.render(h.vp, h.store.state));
  assert.equal(h.store.state.scroll, before); assert.equal(today.isTaskDone(d.date, d.role.id), true);
  assert.ok(h.main.texts.some(p => p.text === '撤销'));
  hit(h, 'task-undo', () => ({zones: h.render.renderTaskUndo(h.vp, h.store.state)}));
  assert.equal(today.isTaskDone(d.date, d.role.id), false); assert.equal(h.store.state.scroll, before);
});
test('#202: viewer uses the filtered owned order and keeps filtered scope and a single stable catalog index', () => {
  const h = harness(812, 'ios', true); h.store.state.collectionFilter = 'owned'; h.store.state.collectionQuery = '雅典娜';
  h.store.selectCard(h.store.state.collection.cards.find(r => r.id === 'athena')); h.paint(); h.render.cardViewer.open(h.store.state); h.paint();
  assert.equal(h.render.cardViewer.next(), false);
  assert.ok(h.main.texts.some(p => /图鉴 02 \/ 18 · 当前筛选/.test(p.text)));
  assert.ok(h.main.texts.some(p => /图鉴.*02.*18/.test(p.text)));
});
test('#203: every exported poster leaves safe footer spacing and fits its full role name', () => {
  const h = harness(812, 'ios', true), share = require('../game/js/share-card.js'), ctx = require('../game/js/draw.js').getCtx();
  for (const r of h.roles) {
    h.main.texts.length = 0; share.renderSharePoster(h.main, share.shareContentOf(r, '2027-01-02'), null);
    const texts = h.main.texts, footer = texts.find(t => t.text.includes('每日角色 · 希腊神话'));
    assert.ok(footer); assert.ok(texts.filter(t => t.y > 750 && t !== footer).every(t => t.y < footer.y - 45), r.id);
    assert.ok(texts.every(t => t.y < 1180 - 35));
  }
});
test('#204/#206: collection marks ownership and encounters explain both counts', () => {
  const h = harness(812, 'ios', true); h.store.state.collection.cards[1].owned = false; h.paint();
  assert.ok(h.main.texts.some(p => p.text === '已拥有 ✓')); assert.ok(h.main.texts.some(p => p.text === '未拥有 · 锁定'));
  h.store.selectCard({...h.roles[0], owned: true, times: 5, days: 2}); h.paint();
  assert.ok(h.main.texts.some(p => /相遇天数 2 天.*累计抽到 5 次/.test(p.text)));
});
test('#207/#208: details cap top whitespace and wider canvases gain columns with matching geometry', () => {
  const h = harness(960), l = require('../game/js/layout.js');
  assert.ok(l.sheetCardRect(h.vp).y - l.sheetRect(h.vp).y <= 58);
  const narrow = l.collectionCardRect(2, {...h.vp, displayWidth: 375});
  const wide = l.collectionCardRect(2, {...h.vp, displayWidth: 640});
  assert.equal(narrow.x, 20); assert.ok(wide.x > narrow.x);
  assert.ok(l.collectionContentH(18, {...h.vp, displayWidth: 640}) < l.collectionContentH(18, h.vp));
});

for (const height of [440, 568, 812]) test('#203: share preview keeps every CTA and all body text above the safe inset at ' + height, () => {
  const h = harness(height, 'ios', true);
  for (const r of h.roles) {
    h.main.texts.length = 0; h.store.state.sharePreview = {role:r,date:'2027-01-02'};
    const zones = h.render.renderSharePreview(h.vp, h.store.state);
    const save = zones.find(z => z.id === 'share-save').rect;
    assert.ok(save.y + save.h <= h.vp.height - h.vp.safeBottom - 10, r.id + ' keeps the full inset');
    const footer = h.main.texts.find(p => p.text.includes('每日角色 · 希腊神话'));
    assert.ok(footer.y <= save.y - 20, r.id + ' leaves separate room for the brand');
    const body = h.main.texts.filter(p => p.y > zones.find(z => z.id === 'share-sheet').rect.y + 30 && p.y < footer.y);
    assert.ok(body.every(p => p.y < footer.y - 10), r.id + ' task does not overlap footer');
  }
});
for (const height of [568,812]) test('#200: exhausted Today paints the clock without restoring a draw action at ' + height, () => {
  const h = harness(height, 'ios', true), today = require('../game/js/today-card.js');
  const d = {role:h.roles[1],date:'2027-01-02'};
  Object.assign(h.store.state,{tab:'today',draw:d,drawsToday:[d],anim:{kind:''},quota:{remaining:0,adGrants:2,adMax:2,exhausted:true}});
  h.paint();
  assert.ok(h.main.texts.some(p => /^距刷新 \d{2}:\d{2}:\d{2}$/.test(p.text) && p.y < require('../game/js/layout.js').contentBottom(h.vp)));
  assert.ok(!today.render(h.vp,h.store.state).zones.some(z => ['resume-draw','watch-ad'].includes(z.id)));
});
for (const kind of ['vertical','cancelled','secondary']) test('#197: ' + kind + ' fusion gesture cannot switch cards or mutate inventory', () => {
  const h = harness(812, 'web', true); h.store.state.tab='fusion'; h.store.state.fusionRoleId=h.roles[1].id; h.paint();
  const z=h.render.renderFusion(h.vp,h.store.state).zones.find(z=>z.id==='fusion-card');
  const a={identifier:3,clientX:z.rect.x+z.rect.w/2,clientY:z.rect.y+z.rect.h/2};
  const b={...a,identifier:kind==='secondary'?4:3,clientX:a.clientX-110,clientY:a.clientY+(kind==='vertical'?160:0)};
  const inv=JSON.stringify(h.store.state.fusion);
  h.app.onTouchStart({touches:[a]}); h.app.onTouchMove({touches:[b]}); h.app.onTouchEnd({changedTouches:[b],canceled:kind==='cancelled'});
  assert.equal(h.store.state.fusionRoleId,h.roles[1].id); assert.equal(JSON.stringify(h.store.state.fusion),inv);
});
