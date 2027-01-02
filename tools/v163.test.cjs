const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

async function harness({height = 812} = {}) {
  const root = path.resolve(__dirname, '../game/js') + path.sep;
  for (const name of Object.keys(require.cache)) if (name.startsWith(root)) delete require.cache[name];
  const roles = require('../shared/roles.json').roles, memory = new Map(), requests = [], images = [], texts = [], stack = [];
  const {createPreviewAPI} = await import('../web/preview-api.js');
  const preview = createPreviewAPI(roles, {getToday: () => '2027-01-02', storage: {
    getItem: k => memory.get(k) || null, setItem: (k,v) => memory.set(k,v), removeItem: k => memory.delete(k),
  }});
  const ctx = new Proxy({
    globalAlpha: 1, save() { stack.push(this.globalAlpha); }, restore() { this.globalAlpha = stack.pop() ?? 1; },
    measureText(s) { return {width: String(s).length * 12.5}; },
    createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}),
    fillText(s, x, y) { texts.push({text: String(s), x, y, alpha: this.globalAlpha}); },
    drawImage(img) { images.push({img, alpha: this.globalAlpha}); },
  }, {get: (o,k) => k in o ? o[k] : () => {}});
  const canvas = {width: 750, height: height * 2, getContext: () => ctx};
  const env = require('../game/js/env.js');
  const info = () => ({windowWidth: 375, windowHeight: height, pixelRatio: 2, safeArea: {top: 20, bottom: height}});
  env.setWx({getWindowInfo: info, getSystemInfoSync: info, createCanvas: () => canvas,
    createImage() {
      const img = {width: 768, height: 1152};
      Object.defineProperty(img, 'src', {set(src) { img.source = src; requests.push(img); }});
      return img;
    },
    getStorageSync: k => memory.get(k) || '', setStorageSync: (k,v) => memory.set(k,v), removeStorageSync: k => memory.delete(k),
    login: o => o.success({code: 'v163-regression'}),
    request: o => queueMicrotask(() => o.success(preview.request(o.method, o.url, o.data))),
  });
  env.refreshMetrics();
  const app = require('../game/js/app.js'), store = require('../game/js/store.js'), animation = require('../game/js/animation.js');
  const view = require('../game/js/packview.js'), render = require('../game/js/render.js'), assets = require('../game/js/assets.js'), vp = env.viewport();
  app.setCanvas(canvas);
  await store.loadToday({nowDate: '2027-01-02'});
  const paint = time => { images.length = 0; texts.length = 0; app.render(time); };
  return {app, store, view, render, animation, assets, vp, roles, requests, images, texts, paint};
}

for (const count of [1, 3]) {
  test('#171: a cold first portrait holds the back and metadata together, then gets its full reveal (' + count + ' draws)', async t => {
    const h = await harness();
    t.mock.method(require('../game/js/pag-reveal.js'), 'paint', () => false);
    while (h.store.state.quota.remaining < count) await h.store.watchAdForQuota({mockDelayMs: 0});
    h.store.chooseSeries('joy'); h.store.choosePack(0); h.store.enterTear(); h.store.openPack();
    h.store.state.drawCount = count;
    const draws = await h.store.completeTear();
    draws.forEach((d,i) => { d.role = h.roles.find(r => r.id === ['chronos','hebe','athena'][i]); });
    const first = draws[0], at = h.store.state.anim.at;
    for (const elapsed of [0, 700, 5000]) {
      h.paint(at + elapsed);
      assert.equal(h.store.stage(), 'reveal', 'a single card must not auto-finish while its portrait loads');
      assert.equal(h.store.state.draw, first);
      assert.equal(h.view.revealReady(h.store.state), false, 'gradient/scenery is never accepted as the front');
      assert.ok(!h.texts.some(p => p.alpha > .001 && (p.text.startsWith('今天你是') || p.text === '下一张' || p.text === '去今日')));
      const zones = h.animation.withTime(at + elapsed, () => h.view.render(h.vp, h.store.state).zones);
      assert.ok(!zones.some(z => z.id === 'reveal-continue' || z.id === 'reveal'));
    }
    assert.ok(h.texts.some(p => p.text === '卡面加载中…' && p.alpha > .9));
    const portrait = h.requests.find(img => img.source.endsWith('/03-chronos.jpg'));
    assert.ok(portrait, 'real portrait request starts on the first reveal frame');
    h.requests.filter(img => img.source.includes('bg-')).forEach(img => img.onload());
    h.paint(at + 5100);
    assert.equal(h.view.revealReady(h.store.state), false, 'loaded scenery cannot release the portrait gate');
    portrait.onload();
    h.paint(at + 5200);
    const readyAt = h.store.state.anim.at;
    assert.equal(readyAt, at + 5200, 'the reveal clock begins when the actual portrait becomes available');
    assert.equal(h.view.revealReady(h.store.state), false, 'image readiness still cannot skip the back-to-front turn');
    h.paint(readyAt + 700);
    assert.ok(h.images.some(p => p.img === portrait && p.alpha > .9), 'actual first portrait is painted at full opacity');
    assert.ok(h.texts.some(p => p.text === '今天你是' + first.role.name && p.alpha > .9));
    assert.ok(h.texts.some(p => p.text === (count > 1 ? '下一张' : '去今日') && p.alpha > .9));
    assert.equal(h.view.revealReady(h.store.state), true);
    assert.equal(h.store.state.draw, first);
  });
}

for (const height of [568, 812]) {
  test('#172/#173: Pothos has its own story and expanding keeps the motto visible or explicitly signposted at ' + height, async () => {
    const h = await harness({height}), role = h.roles.find(r => r.id === 'pothos');
    h.store.setTab('collection');
    h.store.selectCard({...role, owned: true, times: 1});
    h.render.renderSheet(h.vp, h.store.state);
    h.store.toggleSheetIntro();
    h.texts.length = 0;
    const zones = h.render.renderSheet(h.vp, h.store.state), m = h.render.sheetMetricsFor(h.vp, h.store.state);
    assert.equal(m.unlock?.roleId, 'pothos');
    assert.equal(m.unlock?.totalCount, 3);
    assert.ok(m.hasStoryJump);
    assert.ok(zones.some(z => z.id === 'sheet-story-jump'));
    const mottoVisible = h.texts.some(p => p.text === role.motto && p.y >= m.bodyTop + 8 && p.y <= m.bodyBottom - 2);
    const moreVisible = h.texts.some(p => p.text.includes('寄语') && p.text.includes('↓') && p.y >= m.bodyBottom);
    assert.ok(mottoVisible || moreVisible, 'motto stays in view or has an explicit scroll cue');
    for (const chapter of m.unlock.chapters) {
      assert.ok(chapter.unlocked && chapter.paragraphs.length);
      const block = m.storyLayout.blocks.find(b => b.title === chapter.title);
      h.store.state.sheetScroll = m.storyStartY + block.y - m.bodyTop - 12;
      h.texts.length = 0; h.render.renderSheet(h.vp, h.store.state);
      assert.ok(h.texts.some(p => p.text === chapter.title));
    }
  });
}

test('#171: failed art offers a retry without advancing or spending another draw', async () => {
  const h = await harness();
  h.store.chooseSeries('joy'); h.store.choosePack(0); h.store.enterTear(); h.store.openPack();
  const draws = await h.store.completeTear();
  draws[0].role = h.roles.find(r => r.id === 'pothos');
  const at = h.store.state.anim.at, quota = structuredClone(h.store.state.quota), draw = h.store.state.draw;
  h.paint(at);
  const portrait = h.requests.find(img => img.source.endsWith('/18-pothos.jpg'));
  portrait.onerror();
  h.paint(at + 5000);
  assert.equal(h.view.busy(h.store.state), false, 'failed load does not spin RAF');
  assert.equal(h.view.revealReady(h.store.state), false);
  assert.ok(h.texts.some(p => p.text === '卡面加载失败'));
  h.animation.withTime(at + 5000, () => {
    const z = h.view.render(h.vp, h.store.state).zones.find(z => z.id === 'reveal-art-retry');
    assert.ok(z);
    h.app.dispatch(z.rect.x + z.rect.w / 2, z.rect.y + z.rect.h / 2);
  });
  const retry = h.requests.filter(img => img.source.endsWith('/18-pothos.jpg'));
  assert.equal(retry.length, 2);
  retry[1].onload();
  h.paint(at + 5100); h.paint(at + 5800);
  assert.equal(h.view.revealReady(h.store.state), true);
  assert.equal(h.store.state.draw, draw);
  assert.deepEqual(h.store.state.quota, quota);
});

test('#168/#172: every catalog role resolves to its own story, locks independently, and renders its own chapter text', async () => {
  const h = await harness(), story = require('../game/js/story.js'), ids = new Set();
  for (const role of h.roles) {
    const source = story.storyForRole(role.id);
    assert.ok(source, role.id + ' story');
    assert.equal(source.roleId, role.id);
    assert.ok(!ids.has(source.id), role.id + ' has a separate narrative'); ids.add(source.id);
    const locked = story.storyUnlockState(h.roles.filter(r => r.id !== role.id).map(r => r.id), source);
    assert.equal(locked.unlockedSections, 0, role.id + ' cannot be unlocked by owning other cards');
    assert.ok(locked.chapters.every(ch => ch.paragraphs.length === 0));
    h.store.selectCard({...role, owned: true, times: 1});
    const m = h.render.sheetMetricsFor(h.vp, h.store.state);
    assert.equal(m.unlock.allUnlocked, true); assert.equal(m.hasStoryJump, true);
    for (const chapter of m.unlock.chapters) {
      assert.equal(chapter.cardId, role.id);
      assert.ok(chapter.paragraphs.length > 0);
      const block = m.storyLayout.blocks.find(b => b.kind === 'paragraph' && b.chapterTitle === chapter.title);
      assert.ok(block);
      h.store.state.sheetScroll = m.storyStartY + block.y - m.bodyTop - 12;
      h.texts.length = 0; h.render.renderSheet(h.vp, h.store.state);
      assert.ok(h.texts.some(p => p.text === block.lines[0]), role.id + ' chapter body is rendered');
    }
  }
  assert.equal(ids.size, 18);
});
