const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

function harness(height = 812, cached = false) {
  const root = path.resolve(__dirname, '../game/js') + path.sep;
  for (const key of Object.keys(require.cache)) if (key.startsWith(root)) delete require.cache[key];
  const texts = [], images = [], requests = [], surfaces = [], stack = [];
  const ctx = new Proxy({
    globalAlpha: 1, font: '12px sans-serif', textAlign: 'left',
    save() { stack.push({globalAlpha: this.globalAlpha, font: this.font, textAlign: this.textAlign}); },
    restore() { Object.assign(this, stack.pop()); },
    measureText(s) { return {width: Array.from(String(s)).reduce((w, ch) => w + (/[^\x00-\x7f]/.test(ch) ? 1 : .55), 0) * (parseFloat(this.font.match(/[\d.]+px/)?.[0]) || 12)}; },
    createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}),
    fillText(s, x, y) { texts.push({text: String(s), x, y, color: this.fillStyle}); },
    drawImage(img) { images.push(img); },
  }, {get: (o, k) => k in o ? o[k] : () => {}});
  const canvas = {width: 750, height: height * 2, getContext: () => ctx};
  const env = require('../game/js/env.js');
  const info = () => ({windowWidth: 375, windowHeight: height, pixelRatio: 2, platform: 'ios', safeArea: {top: 20, bottom: height - 20}});
  env.setWx({getWindowInfo: info, getSystemInfoSync: info, createImage() {
    const img = {width: 1024, height: 2048, set src(value) { this.source = value; requests.push(this); if (cached) this.onload(); }};
    return img;
  }});
  env.refreshMetrics();
  const draw = require('../game/js/draw.js'); draw.init(canvas);
  const paintSurface = draw.paintLightSurface;
  draw.paintLightSurface = (...args) => { surfaces.push(args); return paintSurface(...args); };
  const store = require('../game/js/store.js'), render = require('../game/js/render.js');
  const assets = require('../game/js/assets.js'), view = require('../game/js/packview.js');
  const roles = require('../game/data/roles.js').roles;
  Object.assign(store.state, {status: 'ready', tab: 'collection', collection: {cards: [], loading: false}, date: '2027-01-02'});
  const reset = () => { texts.length = 0; images.length = 0; surfaces.length = 0; };
  return {store, render, assets, view, roles, requests, texts, images, surfaces, env, reset, vp: env.viewport()};
}


for (const height of [440, 568, 812, 960]) test('#139: card, title and intro actions fit as one group at ' + height, () => {
  const h = harness(height, true), layout = require('../game/js/layout.js');
  for (const owned of [false, true]) {
    h.store.selectCard({...h.roles[1], owned, times: owned ? 1 : 0});
    const m = h.render.sheetMetricsFor(h.vp, h.store.state), card = layout.sheetCardRect(h.vp);
    assert.ok(card.y - 34 >= m.bodyTop, 'title has its own space above the card');
    assert.ok(m.actionRowBottom <= m.bodyBottom, 'intro and story entry fit on the opening screen');
    assert.ok(card.y + card.h / 2 <= (m.bodyTop + m.bodyBottom) / 2 - 40, 'details reserve real room below the art');
    h.render.renderSheet(h.vp, h.store.state);
    assert.deepEqual(h.render.sheetHolo.rect(), card);
    h.store.closeSelected();
  }
});

for (const count of [2, 3, 4]) test('#140: last confirmation retains only this batch in a stable summary, count ' + count, () => {
  const h = harness(568, true), animation = require('../game/js/animation.js');
  const batch = Array.from({length: count}, (_, i) => ({id: 'new-' + i, date: '2027-01-02', role: h.roles[i % 2], tier: 1}));
  const quota = {remaining: 0, used: count};
  Object.assign(h.store.state, {tab: 'today', draw: batch[0], drawsToday: [{id: 'old', role: h.roles[17]}, ...batch],
    revealDraws: batch, revealIndex: 0, quota, inPackFlow: true, anim: {kind: 'reveal', series: 'joy', at: 1}});
  for (let i = 0; i < count - 1; i++) {
    h.store.finishReveal(); assert.equal(h.store.stage(), 'reveal');
    assert.equal(h.store.advanceReveal(), true);
  }
  assert.equal(h.store.advanceReveal(), false);
  assert.equal(h.store.stage(), 'summary');
  assert.deepEqual(h.store.state.revealSummaryDraws, batch);
  assert.deepEqual(h.store.state.quota, quota);
  const view = require('../game/js/packview.js');
  h.reset(); const zones = animation.withTime(999999, () => view.render(h.vp, h.store.state).zones);
  assert.ok(h.texts.some(p => p.text === '本次收获'));
  assert.ok(h.texts.some(p => p.text === '共 ' + count + ' 张 · 已加入图鉴'));
  for (const item of batch) assert.ok(h.texts.some(p => p.text.includes(item.role.name.slice(0, 3))));
  assert.ok(!h.texts.some(p => p.text.includes(h.roles[17].name)));
  assert.equal(view.busy(h.store.state), false);
  assert.ok(zones.some(z => z.id === 'finish-draw'));
  for (const z of zones) assert.ok(z.rect.y >= 0 && z.rect.y + z.rect.h <= h.vp.height);
  h.store.finishDrawing(); assert.equal(h.store.stage(), '');
  assert.deepEqual(h.store.state.revealSummaryDraws, []);
});

test('#141: Athena effect animates at rest; plain, holo, back, offscreen and reduced motion stay quiet', () => {
  const h = harness(812, true), fx = require('../game/js/athena-fx.js'), calls = [], paint = fx.paint;
  fx.paint = (c, r, time, opts) => { calls.push({r, time, opts}); return paint(c, r, time, opts); };
  const athena = h.roles.find(r => r.id === 'athena');
  for (const tier of [1, 2, 3]) {
    Object.assign(h.store.state, {fusion: {version: 1, roles: {athena: {plain: 1, holo: tier === 2 ? 1 : 0, effect: tier === 3 ? 1 : 0, seenTimes: 4, displayTier: tier}}}});
    h.store.selectCard({...athena, owned: true, times: 4, tier, level: tier}); calls.length = 0;
    h.render.renderSheet(h.vp, h.store.state);
    if (tier < 3) { assert.equal(calls.length, 0); assert.equal(h.render.sheetHolo.snapshot().athenaFx, false); }
    else {
      assert.ok(calls.length && calls.every(p => p.opts.reduced === false), 'idle effect must run at real time');
      assert.equal(h.render.sheetHolo.snapshot().busy, true, 'effect requests future frames');
      const mm = h.render.sheetMetricsFor(h.vp, h.store.state);
      h.store.state.sheetScroll = mm.maxScroll; h.render.renderSheet(h.vp, h.store.state);
      assert.equal(h.render.sheetHolo.snapshot().athenaFx, false, 'offscreen effect stops');
      h.store.state.sheetScroll = 0;
      global.matchMedia = () => ({matches: true});
      try { calls.length = 0; h.render.renderSheet(h.vp, h.store.state);
        assert.ok(calls.length && calls.every(p => p.opts.reduced));
        assert.equal(h.render.sheetHolo.snapshot().busy, false);
      } finally { delete global.matchMedia; }
    }
    h.store.closeSelected();
  }
});

test('#176/#246: twenty slots have twenty cover designs with distinct color and pattern in Canvas and WebGL', () => {
  const h = harness(812, true), print = require('../game/js/pack-print.js');
  const palettes = Array.from({length: 20}, (_, i) => print.variantOf(i));
  assert.equal(new Set(palettes.map(v => v.color)).size, 20);
  assert.equal(new Set(palettes.map(v => v.name)).size, 20);
  assert.deepEqual(print.variantOf(-1), print.variantOf(19));
  const calls = [], original = print.paint;
  print.paint = (...args) => { calls.push(args[2]); return original(...args); };
  Object.assign(h.store.state, {tab: 'today', anim: {kind: 'packPick', series: 'joy'}, quota: {remaining: 1}, packCarousel: {position: 0}});
  h.view.render(h.vp, h.store.state);
  assert.ok(new Set(calls.map(i => print.variantOf(i).color)).size >= 3, 'adjacent Canvas packs visibly differ');
  const fs = require('node:fs');
  assert.match(fs.readFileSync(require.resolve('../game/js/pack3d-scene.js'), 'utf8'), /packPrint/);
});

test('#141: dynamic face is composed into one reusable texture before 3D projection', () => {
  const h = harness(812, true), draw = require('../game/js/draw.js'), fx = require('../game/js/athena-fx.js');
  const ctx = draw.getCtx(), arcs = []; let allocations = 0;
  ctx.arc = (...args) => arcs.push(args);
  h.env.getWx().createOffscreenCanvas = opts => { allocations++; return {width: opts.width, height: opts.height, getContext: () => ctx}; };
  const renderer = fx.createRenderer(), source = {width: 300, height: 450};
  const first = renderer.surface(source, 1000, {reduced: false});
  assert.ok(first); assert.deepEqual([first.width, first.height], [300, 450]);
  const geometry = JSON.stringify(arcs); arcs.length = 0;
  const second = renderer.surface(source, 1800, {reduced: false});
  assert.equal(second, first); assert.equal(allocations, 1);
  assert.notEqual(JSON.stringify(arcs), geometry, 'resting frames contain changing effect geometry');
  assert.ok(h.images.includes(source), 'the actual art and the effect share the resulting texture');
  arcs.length = 0; renderer.surface(source, 1000, {reduced: true}); const still = JSON.stringify(arcs);
  arcs.length = 0; renderer.surface(source, 1800, {reduced: true}); assert.equal(JSON.stringify(arcs), still);
  assert.deepEqual(fx.ANCHORS.owlL, [.806, .574]); assert.deepEqual(fx.ANCHORS.owlR, [.884, .564]);
  renderer.release(); assert.deepEqual([first.width, first.height], [1, 1]);
});
