const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

async function harness({height = 812, day = '2027-01-02'} = {}) {
  const root = path.resolve(__dirname, '../game/js') + path.sep;
  for (const name of Object.keys(require.cache)) if (name.startsWith(root)) delete require.cache[name];
  const roles = require('../shared/roles.json').roles, memory = new Map(), images = [], texts = [], stack = [];
  const {createPreviewAPI} = await import('../web/preview-api.js');
  const preview = createPreviewAPI(roles, {getToday: () => day, storage: {
    getItem: k => memory.get(k) || null, setItem: (k,v) => memory.set(k,v), removeItem: k => memory.delete(k),
  }});
  const ctx = new Proxy({
    globalAlpha: 1, save() { stack.push(this.globalAlpha); }, restore() { this.globalAlpha = stack.pop() ?? 1; },
    measureText: s => ({width: String(s).length * 6}),
    createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}),
    fillText(s) { texts.push({text: String(s), alpha: this.globalAlpha}); },
    drawImage(img) { images.push({img, alpha: this.globalAlpha}); },
  }, {get: (o,k) => k in o ? o[k] : () => {}});
  const canvas = {width: 750, height: height * 2, getContext: () => ctx};
  const env = require('../game/js/env.js');
  const info = () => ({windowWidth: 375, windowHeight: height, pixelRatio: 2, safeArea: {top: 20, bottom: height}});
  env.setWx({getWindowInfo: info, getSystemInfoSync: info, createCanvas: () => canvas,
    getStorageSync: k => memory.get(k) || '', setStorageSync: (k,v) => memory.set(k,v), removeStorageSync: k => memory.delete(k),
    login: o => o.success({code: 'v162-regression'}),
    request: o => queueMicrotask(() => o.success(preview.request(o.method, o.url, o.data))),
  });
  env.refreshMetrics();
  const app = require('../game/js/app.js'), store = require('../game/js/store.js'), animation = require('../game/js/animation.js');
  const view = require('../game/js/packview.js'), render = require('../game/js/render.js'), vp = env.viewport();
  app.setCanvas(canvas);
  await store.loadToday({nowDate: day});
  const paint = time => { images.length = 0; texts.length = 0; app.render(time); };
  const tap = (id, time) => animation.withTime(time, () => {
    const z = view.render(vp, store.state).zones.find(z => z.id === id);
    assert.ok(z, id + ' hit zone');
    const touch = {identifier: 1, clientX: z.rect.x + z.rect.w / 2, clientY: z.rect.y + z.rect.h / 2};
    app.onTouchStart({touches: [touch], changedTouches: [touch]});
    app.onTouchEnd({touches: [], changedTouches: [touch]});
  });
  return {app, store, view, render, animation, vp, roles, images, texts, paint, tap};
}

for (const {count, height, duplicate} of [{count: 2, height: 812}, {count: 3, height: 568}, {count: 3, height: 812, duplicate: true}, {count: 4, height: 812}]) {
  test('#170: ' + count + ' draws show every front from 1/' + count + ' before a tap may advance' + (duplicate ? ' (duplicate roles)' : ''), async t => {
    const day = count === 4 ? '2027-01-01' : '2027-01-02';
    t.mock.method(Date, 'now', () => Date.parse(day + 'T04:00:00Z'));
    const h = await harness({height, day});
    while (h.store.state.quota.remaining < count) await h.store.watchAdForQuota({mockDelayMs: 0});
    h.store.chooseSeries('joy'); h.store.choosePack(0); h.store.enterTear(); h.store.openPack();
    const draws = await h.store.completeTear();
    assert.equal(draws.length, count); assert.equal(h.store.state.quota.remaining, 0);
    // Use the reported first two roles, plus a distinct third role; keep each draw/seed separate.
    draws.forEach((d,i) => { d.role = h.roles.find(r => r.id === (duplicate ? 'chronos' : ['chronos','hebe','athena','eros'][i])); });
    const art = new Map(h.roles.map(r => [r.id, {width: 768, height: 1152, roleId: r.id}]));
    t.mock.method(require('../game/js/assets.js'), 'role', id => art.get(id));
    t.mock.method(require('../game/js/assets.js'), 'preloadRole', id => art.get(id));
    t.mock.method(require('../game/js/assets.js'), 'peekRole', id => art.get(id));
    t.mock.method(require('../game/js/pag-reveal.js'), 'paint', () => false);
    const fronts = [];
    for (let i = 0; i < count; i++) {
      const at = h.store.state.anim.at;
      h.paint(at);
      assert.equal(h.store.state.draw, draws[i]);
      assert.ok(!h.images.some(p => p.img === art.get(draws[i].role.id) && p.alpha > .9), 'opening frame is still the back');
      h.tap('reveal-continue', at);
      assert.equal(h.store.state.revealIndex, i, 'a tap on the back cannot skip the current front');
      assert.equal(h.store.stage(), 'reveal');
      for (const elapsed of [120, 239]) {
        h.paint(at + elapsed);
        h.tap('reveal', at + elapsed);
        h.tap('reveal-continue', at + elapsed);
        assert.equal(h.store.state.revealIndex, i, 'neither card nor button can skip a turning card');
      }
      h.paint(at + 700);
      assert.ok(h.images.some(p => p.img === art.get(draws[i].role.id) && p.alpha > .9), 'current front is actually painted: ' + JSON.stringify({i, role: draws[i].role.id, images: h.images.map(p => ({role: p.img?.roleId, alpha: p.alpha}))}));
      assert.ok(h.texts.some(p => p.text === '第 ' + (i + 1) + ' / ' + count + ' 张' && p.alpha > .9));
      fronts.push(h.store.state.draw.seed);
      h.tap('reveal-continue', at + 700);
      if (i < count - 1) {
        assert.equal(h.store.state.revealIndex, i + 1);
        assert.equal(h.store.state.draw, draws[i + 1]);
        // The previous front must never authorize a second tap on the next card's back.
        h.tap('reveal-continue', at + 700);
        assert.equal(h.store.state.revealIndex, i + 1);
      }
    }
    assert.deepEqual(fronts, draws.map(d => d.seed));
    assert.equal(h.store.stage(), 'summary');
    assert.deepEqual(h.store.state.revealSummaryDraws, draws);
    h.store.finishDrawing(); assert.equal(h.store.stage(), '');
    assert.equal(h.store.state.drawsToday.length, count);
  });
}

test('#164: real collection records retain all 18 mottos, and Chronos/Hebe expose their own locked/owned chapters', async () => {
  const h = await harness();
  await h.store.loadCollection();
  const story = require('../game/js/story.js');
  for (const card of h.store.state.collection.cards) {
    h.store.selectCard(card);
    const m = h.render.sheetMetricsFor(h.vp, h.store.state);
    assert.ok(card.motto, card.id + ' collection motto survives projection');
    assert.equal(Boolean(m.mottoLayout?.lines.length), card.owned !== false, card.id + ' motto unlock follows ownership');
  }
  h.store.state.collection.cards = [];
  h.store.setTab('fusion');
  const local = h.store.state.collection.cards;
  for (const card of local) assert.ok(card.motto, card.id + ' local collection motto');
  for (const id of ['chronos','hebe']) for (const owned of [false,true]) {
    const card = h.store.state.collection.cards.find(c => c.id === id);
    h.store.selectCard({...card, owned, times: owned ? 1 : 0});
    const m = h.render.sheetMetricsFor(h.vp, h.store.state), source = story.storyForRole(id);
    assert.ok(source?.chapters.length > 1, id + ' has its own chapters');
    assert.equal(m.unlock.roleId, id); assert.equal(m.unlock.allUnlocked, owned);
    h.store.state.sheetScroll = Math.max(0, m.mottoStart - m.bodyTop - 24);
    h.texts.length = 0; h.render.renderSheet(h.vp, h.store.state);
    assert.equal(h.texts.some(p => p.text === '寄语'), owned);
    for (const chapter of m.unlock.chapters) {
      assert.equal(chapter.unlocked, owned);
      assert.equal(chapter.paragraphs.length > 0, owned);
      const block = m.storyLayout.blocks.find(b => b.title === chapter.title);
      assert.ok(block);
      h.store.state.sheetScroll = Math.max(0, m.storyStartY + block.y - m.bodyTop - 12);
      h.texts.length = 0; h.render.renderSheet(h.vp, h.store.state);
      assert.ok(h.texts.some(p => p.text === chapter.title), id + ' chapter title is painted');
    }
    const header = m.storyLayout.blocks.find(b => b.kind === 'storyHeader');
    assert.ok(!header.statusText.includes('普绪克'), id + ' uses its own unlock hint');
    assert.ok(!header.statusText.includes('尾声'), id + ' does not claim a nonexistent epilogue');
  }
});
