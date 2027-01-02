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

for (const height of [568, 812]) test('#175: all unowned cards keep only a preview and lock full intro, motto and story at ' + height, () => {
  const h = harness(height);
  for (const role of h.roles) {
    h.store.selectCard({...role, owned: false, times: 0});
    assert.equal(h.store.toggleSheetIntro(true), false, role.id + ' cannot expand via store');
    h.store.state.sheetIntroExpanded = true; // Stale state must not bypass the renderer gate.
    const m = h.render.sheetMetricsFor(h.vp, h.store.state);
    assert.equal(m.introExpanded, false);
    assert.ok(m.introLayout.lines.length <= 2 && !m.introLayout.needsExpand);
    assert.equal(m.mottoLayout, null);
    assert.equal(m.hasStoryJump, false);
    assert.ok(m.unlock.chapters.every(ch => !ch.unlocked && ch.paragraphs.length === 0));
    for (let scroll = 0; scroll <= m.maxScroll + 40; scroll += 40) {
      h.store.state.sheetScroll = scroll; h.reset();
      const zones = h.render.renderSheet(h.vp, h.store.state);
      assert.ok(!zones.some(z => /sheet-intro-toggle|sheet-story-jump/.test(z.id)));
      assert.ok(!h.texts.some(p => p.text === '寄语' || p.text === role.motto || p.text === '展开全文 ▾'));
    }
    assert.match(h.render.stageHintText(h.store.state), /抽到后解锁.*全文.*寄语/);
    h.store.selectCard({...role, owned: true, times: 1}); h.store.toggleSheetIntro(true);
    const owned = h.render.sheetMetricsFor(h.vp, h.store.state);
    assert.equal(owned.introExpanded, true); assert.ok(owned.mottoLayout.lines.length);
    assert.equal(owned.unlock.allUnlocked, true); assert.equal(owned.hasStoryJump, true);
  }
});

test('#176: Canvas and WebGL picker both explain the matching series covers without changing the 20 slots', () => {
  const h = harness(812, true);
  Object.assign(h.store.state, {tab: 'today', anim: {kind: 'packPick', series: 'joy'}, quota: {remaining: 1},
    packCarousel: {position: 0, auto: null}});
  for (const active of [false, true]) {
    h.store.state.pack3dActive = active; h.reset(); h.view.render(h.vp, h.store.state);
    assert.ok(h.texts.some(p => /同系列.*统一封面/.test(p.text)));
    assert.ok(h.texts.some(p => p.text.includes('01 / 20')));
  }
});

for (const picker of [false, true]) test('#177: cold/restarted ' + (picker ? 'carousel' : 'home') + ' waits for the real cover and supports failure retry', () => {
  const h = harness(), packets = [], surface = require('../game/js/packet-surface.js'), original = surface.draw;
  surface.draw = (...args) => { packets.push(args[1]); return original(...args); };
  Object.assign(h.store.state, {tab: 'today', anim: {kind: picker ? 'packPick' : 'pack', series: 'joy'}, quota: {remaining: 1},
    packCarousel: {position: 0, auto: null}});
  let zones = h.view.render(h.vp, h.store.state).zones;
  assert.equal(packets.length, 0, 'no blank/teal placeholder pouch is painted');
  assert.ok(h.texts.some(p => p.text === '封面加载中…'));
  assert.ok(!zones.some(z => /^(series|pack-option|pack-side)$/.test(z.id)));
  const cover = h.requests.find(img => img.source.includes('pack-front-')); assert.ok(cover);
  const quota = structuredClone(h.store.state.quota);
  cover.onerror(); h.reset(); zones = h.view.render(h.vp, h.store.state).zones;
  const retry = zones.find(z => z.id === 'pack-art-retry'); assert.ok(retry);
  const app = require('../game/js/app.js');
  // Exercise the actual dispatcher using the frame's published zones.
  app.setCanvas({width: 750, height: 1624, getContext: () => require('../game/js/draw.js').getCtx()});
  app.render(); app.dispatch(retry.rect.x + retry.rect.w / 2, retry.rect.y + retry.rect.h / 2);
  const retries = h.requests.filter(img => img.source.includes('pack-front-'));
  assert.equal(retries.length, 2); assert.equal(h.assets.packState('joy'), 'loading');
  retries[1].onload(); h.reset(); packets.length = 0; zones = h.view.render(h.vp, h.store.state).zones;
  assert.ok(packets.length > 0 && packets.every(img => img === retries[1]));
  assert.ok(zones.some(z => z.id === (picker ? 'pack-option' : 'series')));
  assert.ok(!h.texts.some(p => /封面加载/.test(p.text)));
  assert.deepEqual(h.store.state.quota, quota);
});

for (const height of [568, 812]) test('#178: exhausted Today uses disabled colors and has no draw hit target at ' + height, () => {
  const h = harness(height, true), today = require('../game/js/today-card.js'), theme = require('../game/js/theme.js');
  const draw = {id: 'today', date: '2027-01-02', role: h.roles.find(r => r.id === 'athena'), seed: 123};
  Object.assign(h.store.state, {tab: 'today', selected: null, draw, drawsToday: [draw], anim: {kind: ''}, scroll: 0,
    quota: {remaining: 0, adGrants: 2, adLimit: 2, exhausted: true, canWatchAd: false}});
  let result = today.render(h.vp, h.store.state); h.reset(); result = today.render(h.vp, h.store.state);
  const label = h.texts.find(p => p.text === '今日次数已用完'); assert.ok(label);
  assert.equal(label.color, theme.disabledText);
  assert.ok(h.surfaces.some(args => args[2] === 200 && args[5]?.baseFill === theme.disabledFill), 'button uses the shared disabled surface');
  assert.ok(!result.zones.some(z => z.id === 'resume-draw' || z.id === 'watch-ad'));
  assert.ok(!h.texts.some(p => p.text === '可用 0'), 'disabled button has no gold action badge');
  for (const quota of [{remaining: 1, adGrants: 2, adLimit: 2}, {remaining: 0, adGrants: 0, adLimit: 2, canWatchAd: true}]) {
    h.store.state.quota = quota; h.reset(); result = today.render(h.vp, h.store.state);
    assert.ok(result.zones.some(z => z.id === 'resume-draw'), 'available draws or video route remain actionable');
  }
});
