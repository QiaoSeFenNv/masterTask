const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

function harness(width, height) {
  const root = path.resolve(__dirname, '../game/js') + path.sep;
  for (const key of Object.keys(require.cache)) if (key.startsWith(root)) delete require.cache[key];
  let size = {width, height};
  function canvas() {
    const texts = [], transforms = [], stack = [];
    const ctx = new Proxy({globalAlpha: 1, font: '12px sans-serif',
      save() { stack.push({globalAlpha: this.globalAlpha, font: this.font}); },
      restore() { Object.assign(this, stack.pop()); },
      measureText(text) { return {width: String(text).length * (parseFloat(this.font.match(/[\d.]+px/)?.[0]) || 12)}; },
      createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}),
      fillText(text, x, y) { texts.push({text: String(text), x, y, size: parseFloat(this.font.match(/[\d.]+px/)?.[0]) || 12}); },
      setTransform(...args) { transforms.push(args); }, clearRect() { texts.length = 0; },
    }, {get: (o, k) => k in o ? o[k] : () => {}});
    return {width: 1, height: 1, texts, transforms, getContext: () => ctx};
  }
  const screen = canvas(), env = require('../game/js/env.js');
  const info = () => ({windowWidth: size.width, windowHeight: size.height, pixelRatio: 2, platform: 'ios',
    safeArea: {top: 20, bottom: size.height - 20}});
  env.setWx({getWindowInfo: info, getSystemInfoSync: info, createOffscreenCanvas: canvas,
    createImage() { return {width: 750, height: 1125, set src(value) {this.onload();}}; }});
  env.refreshMetrics();
  const app = require('../game/js/app.js'), store = require('../game/js/store.js');
  const layout = require('../game/js/layout.js'), view = require('../game/js/render.js');
  const roles = require('../game/js/catalog.js').roles();
  app.setCanvas(screen);
  Object.assign(store.state, {status: 'ready', tab: 'collection', date: '2027-01-02', anim: {kind: ''},
    collection: {loading: false, cards: roles.map(role => ({...role, owned: true, times: 1}))}});
  const paint = () => { app.render(); return env.viewport(); };
  const resize = (width, height) => {size = {width, height}; env.refreshMetrics(); app.resize(); return paint();};
  return {app, store, env, layout, view, roles, screen, paint, resize};
}

for (const [width, height] of [[320, 568], [375, 568], [375, 812], [640, 900]]) {
  for (const count of [1, 3]) test('#200: exhausted label, refresh clock and gesture hint have separate rows at ' + width + 'x' + height + ', draws=' + count, () => {
    const h = harness(width, height);
    const draws = h.roles.slice(0, count).map(role => ({role, date: '2027-01-02'}));
    Object.assign(h.store.state, {tab: 'today', draw: draws[0], drawsToday: draws, scroll: 0,
      quota: {base: 1, cap: 3, used: 3, remaining: 0, adGrants: 2, adMax: 2}});
    const before = JSON.stringify(h.store.state.quota), vp = h.paint();
    const texts = h.screen.texts, clock = texts.find(t => /^距刷新 \d{2}:\d{2}:\d{2}$/.test(t.text));
    const label = texts.find(t => t.text === '今日次数已用完');
    const cue = texts.find(t => /看今日任务/.test(t.text));
    assert.ok(clock && label && cue, 'all three rows remain visible');
    assert.ok(clock.y - label.y >= 24, 'clock is below the disabled label');
    assert.ok(cue.y - clock.y >= 18, 'gesture hint clears the clock');
    assert.ok(clock.y + 4 <= h.layout.contentBottom(vp), 'clock stays above navigation');
    assert.ok(cue.y + 4 <= h.layout.contentBottom(vp), 'gesture hint stays above navigation');
    const zones = require('../game/js/today-card.js').render(vp, h.store.state).zones;
    assert.ok(!zones.some(z => ['resume-draw', 'watch-ad'].includes(z.id)));
    assert.equal(JSON.stringify(h.store.state.quota), before, 'layout cannot change quota');
  });
}

for (const width of [1280, 1920]) test('#208: wide collection fills its canvas and aligns added-column touch coordinates at ' + width, () => {
  const h = harness(width, 900), vp = h.paint();
  assert.ok(vp.width >= 900, 'wide collection has real horizontal design space');
  const cols = h.layout.collectionColumns(vp);
  assert.ok(cols >= 5, 'wide grid grows beyond the tablet three-column layout');
  assert.equal(h.env.scale(), width / vp.width);
  assert.equal(h.screen.transforms.at(-1)[0], h.screen.width / vp.width, 'canvas uses the same logical width');
  const cards = h.view.renderCollection(vp, h.store.state).zones.filter(z => z.id === 'card');
  const row = cards.filter(z => z.rect.y === cards[0].rect.y);
  assert.equal(row.length, cols);
  assert.ok(row.at(-1).rect.x + row.at(-1).rect.w > vp.width * .9, 'grid fills the wide canvas');
  assert.ok(row.every(z => Math.abs(h.layout.collectionCardRect(0, vp).h / z.rect.w - 1.5) < 1e-9));
  for (const z of cards) {
    assert.ok(z.rect.x >= h.layout.PAD && z.rect.x + z.rect.w <= vp.width - h.layout.PAD + 1e-9);
    assert.ok(z.rect.y + z.rect.h <= h.layout.contentBottom(vp) + 1e-9);
  }
  const tabs = h.view.renderTabbar(vp, 'collection');
  assert.equal(tabs.at(-1).x + tabs.at(-1).w, vp.width, 'navigation spans the full collection width');
  const target = row.at(-1), scale = h.env.scale();
  const touch = {identifier: 1, clientX: (target.rect.x + target.rect.w / 2) * scale, clientY: (target.rect.y + 20) * scale};
  h.app.render(); h.app.onTouchStart({touches: [touch]}); h.app.onTouchEnd({changedTouches: [touch]});
  assert.equal(h.store.state.selected?.id, target.card.id, 'the added column opens the card under the pointer');
  h.store.closeSelected(); h.paint();
  h.store.state.scroll = h.store.state.scrollMax; h.paint();
  const end = h.view.renderCollection(h.env.viewport(), h.store.state).zones.filter(z => z.id === 'card');
  assert.ok(end.some(z => z.card.id === 'pothos'), 'the final catalog card remains reachable');
  assert.ok(end.every(z => z.rect.y + z.rect.h <= h.layout.contentBottom(h.env.viewport()) + 1e-9));
});

test('#208: wide collection resizes back to the existing phone/tablet grid and other screens keep their layout', () => {
  const h = harness(1280, 900); h.paint();
  const narrow = h.resize(375, 812);
  assert.equal(narrow.width, 375); assert.equal(h.layout.collectionColumns(narrow), 2);
  const tablet = h.resize(640, 960);
  assert.equal(tablet.width, 375); assert.equal(h.layout.collectionColumns(tablet), 3);
  const wide = h.resize(1280, 900);
  assert.ok(h.layout.collectionColumns(wide) > 3);
  h.store.state.tab = 'today';
  assert.equal(h.paint().width, 375, 'pack and Today layout keep the established 375-unit space');
});
