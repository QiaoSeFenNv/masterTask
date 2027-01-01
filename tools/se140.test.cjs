const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const roles = require('../shared/roles.json').roles;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function harness(date = '2026-12-26', nativeAd = null) {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(path.join(ROOT, 'game/js/'))) delete require.cache[key];
  }
  const { createPreviewAPI } = await import('../web/preview-api.js');
  const storage = new Map(), calls = [], texts = [], images = [], stack = [];
  const preview = createPreviewAPI(roles, {
    storage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) },
    getToday: () => date,
  });
  const ctx = new Proxy({
    globalAlpha: 1, globalCompositeOperation: 'source-over', font: '12px sans-serif',
    save() { stack.push(this.globalAlpha); }, restore() { this.globalAlpha = stack.pop() ?? 1; },
    measureText: s => ({ width: String(s).length * 6 }),
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    fillText(s, x, y) { texts.push({ text: String(s), x, y, alpha: this.globalAlpha }); },
    drawImage: (...args) => images.push(args),
  }, { get: (o, k) => k in o ? o[k] : () => {} });
  const canvas = { width: 750, height: 1624, getContext: () => ctx };
  const env = require('../game/js/env.js');
  env.setWx({
    getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778 } }),
    getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, platform: 'ios', safeArea: { top: 44, bottom: 778 } }),
    getStorageSync: k => storage.get(k) ?? '', setStorageSync: (k, v) => storage.set(k, v), removeStorageSync: k => storage.delete(k),
    login: o => o.success({ code: 'se140' }),
    request(o) {
      calls.push({ method: o.method || 'GET', url: o.url, data: o.data });
      queueMicrotask(() => o.success(preview.request(o.method || 'GET', o.url, o.data)));
    },
    createCanvas: () => canvas,
    ...(nativeAd ? { createRewardedVideoAd: () => nativeAd } : {}),
  });
  env.refreshMetrics();
  const app = require('../game/js/app.js');
  app.setCanvas(canvas);
  const store = require('../game/js/store.js'), packview = require('../game/js/packview.js');
  await store.loadToday({ nowDate: date });
  const vp = env.viewport();
  const render = () => { texts.length = 0; return packview.render(vp, store.state).zones; };
  const click = z => { assert.ok(z, '目标命中区存在'); app.dispatch(z.rect.x + z.rect.w / 2, z.rect.y + z.rect.h / 2); };
  const animation = require('../game/js/animation.js');
  const tap = (z, time) => animation.withTime(time, () => {
    assert.ok(z, '目标触摸区存在');
    const touch = { identifier: 1, clientX: z.rect.x + z.rect.w / 2, clientY: z.rect.y + z.rect.h / 2 };
    app.onTouchStart({ touches: [touch], changedTouches: [touch] });
    app.onTouchEnd({ touches: [], changedTouches: [touch] });
  });
  return { store, packview, app, vp, ctx, canvas, calls, texts, images, render, click, tap, animation, api: require('../game/js/api.js') };
}
function grants(h) { return h.calls.filter(c => c.url.endsWith('/api/draw/ad-grant')); }
function draws(h) { return h.calls.filter(c => c.url.endsWith('/api/draw') && c.method === 'POST'); }
function focus(h, index) {
  const at = h.animation.now();
  h.store.centerPack(index);
  h.store.tickPackCarousel(at + 300);
}
function select(h, first, count) {
  h.store.chooseSeries('joy');
  assert.equal(h.store.stage(), 'packPick');
  focus(h, first); h.store.choosePack(first);
  if (h.store.stage() === 'quantity') { h.store.setDrawCount(count); h.store.confirmDrawCount(); }
  assert.equal(h.store.stage(), 'opening');
  h.store.enterTear(); h.store.openPack();
}

// SE137 + #121: cancellation is observable at both the UI and API boundary.
test('SE140/137/121: 零机会取消不发奖、不扣次、不撕包，旧会话不能污染重看', async () => {
  const h = await harness();
  select(h, 4, 1); await h.store.completeTear(); h.store.finishReveal(); await h.store.resumeDraw();
  assert.equal(h.store.state.quota.remaining, 0);
  const before = structuredClone(h.store.state.quota), count = draws(h).length;
  const cancelled = h.store.watchAdForQuota({ mockDelayMs: 200 });
  assert.equal(h.store.state.adBusy, true);
  h.store.chooseSeries('joy'); h.store.choosePack(2); h.store.enterTear(); h.store.openPack();
  assert.deepEqual(await h.store.completeTear(), []);
  assert.equal(h.store.cancelAdMock(), true);
  const replay = h.store.watchAdForQuota({ mockDelayMs: 30 });
  assert.equal((await cancelled).ok, false);
  assert.equal(h.store.state.adBusy, true, '旧微任务不能清除新视频播放态');
  assert.deepEqual(h.store.state.quota, before);
  assert.equal(grants(h).length, 0);
  await Promise.all([replay, delay(50)]);
  assert.equal(grants(h).length, 1);
  assert.equal(draws(h).length, count, '领奖后不自动抽卡');
  assert.equal(h.store.state.quota.remaining, 1);
  assert.equal(h.store.stage(), 'packPick', '完整观看后直接进入多包选择');
  assert.deepEqual(h.store.state.selectedPacks, [], '领奖后不保留旧包选择');
  h.app.render(Date.now());
  const picks = h.render().filter(z => z.id === 'pack-option');
  assert.equal(picks.length, 1);
  assert.equal(h.render().filter(z => z.id === 'pack-side').length, 2);
  h.click(picks[0]);
  assert.equal(h.store.stage(), 'opening', '完播后直接选一个包进入撕包过场');
  assert.equal(draws(h).length, count, '选包与过场不扣次');
  await h.store.resumeDraw();
  h.store.state.quota.remaining = 0;
  const zones = h.render();
  assert.ok(!zones.some(z => z.id === 'series'), '零机会没有卡包点击入口');
  h.store.chooseSeries('joy');
  assert.equal(h.store.stage(), 'pack');
  for (const kind of ['opening', 'tear', 'tearFinish']) {
    h.store.state.anim = { kind, series: 'joy', at: 1, p: 0, doneAt: kind === 'tearFinish' ? 1 : 0 };
    h.store.enterTear(); h.store.swipeTear(300); h.store.openPack();
    assert.equal(h.store.state.anim.p || 0, 0, '无机会不推进撕包');
    assert.deepEqual(await h.store.completeTear(), []);
  }
  assert.equal(draws(h).length, count);
});

test('SE140/137: 原生视频只有 isEnded===true 发奖，加载/领奖期间点击和自动揭晓不穿透', async () => {
  let onClose, onError;
  const nativeAd = {
    onClose: f => { onClose = f; }, offClose() {}, onError: f => { onError = f; }, offError() {}, show: () => Promise.resolve(),
  };
  const h = await harness('2026-12-26', nativeAd);
  for (const result of [undefined, { isEnded: false }, { isEnded: 1 }]) {
    const before = structuredClone(h.store.state.quota);
    const p = h.store.watchAdForQuota({ adUnitId: 'adunit-se140' });
    h.store.chooseSeries('joy');
    assert.equal(h.store.stage(), 'pack');
    onClose(result); assert.equal((await p).ok, false);
    assert.deepEqual(h.store.state.quota, before);
  }
  const failed = h.store.watchAdForQuota({ adUnitId: 'adunit-se140' });
  onError({ errMsg: 'offline' }); assert.equal((await failed).ok, false);
  assert.equal(grants(h).length, 0);
  select(h, 0, 1); await h.store.completeTear();
  const oldAt = h.store.state.anim.at;
  const p = h.store.watchAdForQuota({ adUnitId: 'adunit-se140', stayOnPage: true });
  h.app.render(oldAt + 3000);
  assert.equal(h.store.stage(), 'reveal', '原生视频无模拟蒙层时也暂停自动揭晓');
  onClose({ isEnded: true }); assert.equal((await p).ok, true);
  assert.equal(h.store.stage(), 'packPick', '从揭晓完播也必须直接回多包选择');
  assert.equal(h.render().filter(z => z.id === 'pack-option').length, 1);
  assert.equal(h.render().filter(z => z.id === 'pack-side').length, 2);
  assert.equal(grants(h).length, 1);
  assert.equal(h.store.state.quota.remaining, 1);
});

test('SE140/138: 基础1+两次视频攒3次，真实点击多个卡包再选数量，扣次与逐张揭晓准确', async () => {
  const h = await harness();
  assert.equal(h.store.state.quota.remaining, 1);
  await h.store.watchAdForQuota({ mockDelayMs: 0 });
  await h.store.watchAdForQuota({ mockDelayMs: 0 });
  assert.equal(h.store.state.quota.remaining, 3);
  assert.equal((await h.store.watchAdForQuota({ mockDelayMs: 0 })).reason, 'limit');
  assert.equal(grants(h).length, 2);
  h.store.backToPackPick();
  assert.equal(h.store.stage(), 'pack');
  h.app.render(10000);
  h.click(h.render().find(z => z.id === 'series'));
  assert.equal(h.store.stage(), 'packPick');
  const options = h.render().filter(z => z.id === 'pack-option');
  assert.equal(options.length, 1, '中间大包才可选');
  assert.equal(h.render().filter(z => z.id === 'pack-side').length, 2, '相邻侧包入口保留');
  assert.equal(h.packview.busy(h.store.state), false, '视频补机会后重新进入选包保持静止');
  h.app.render(10001); h.click(h.render().find(z => z.id === 'pack-side' && z.packIndex === 19));
  assert.equal(h.store.stage(), 'packPick', '侧包只居中');
  h.app.render(h.store.state.packCarousel.snap.at + 260);
  assert.equal(h.store.state.packCarousel.auto, null, '侧包不触发自动轮播');
  assert.equal(h.packview.busy(h.store.state), false, '侧包吸附停稳后停止出帧');
  h.click(h.render().find(z => z.id === 'pack-option'));
  assert.equal(h.store.stage(), 'quantity');
  assert.equal(h.store.state.selectedPacks[0], 19);
  h.store.setDrawCount(2);
  assert.equal(h.store.state.selectedPacks.length, 2);
  h.store.togglePack(0); h.store.togglePack(3);
  assert.deepEqual(h.store.state.selectedPacks, [19, 3], '可以具体选多个包');
  assert.equal(h.store.state.drawCount, 2);
  h.store.confirmDrawCount(); h.store.enterTear(); h.store.openPack();
  const p = h.store.completeTear();
  assert.deepEqual(await h.store.completeTear(), [], '连点不重复抽取');
  const multi = await p;
  assert.equal(multi.length, 2); assert.equal(draws(h).length, 2);
  assert.equal(h.store.state.quota.remaining, 1); assert.equal(h.store.state.quota.used, 2);
  assert.equal(h.store.state.revealIndex, 0); assert.equal(h.store.state.draw, multi[0]);
  h.render();
  assert.ok(h.texts.some(t => t.text === '第 1 / 2 张'));
  assert.ok(h.texts.some(t => t.text === '下一张'));
  assert.ok(!h.texts.some(t => t.text === '去今日'), '还有卡未滑出时不能提前结束');
  assert.equal(h.store.advanceReveal(), true);
  assert.equal(h.store.state.draw, multi[1]);
  h.render(); assert.ok(h.texts.some(t => t.text === '第 2 / 2 张'));
  assert.equal(h.store.advanceReveal(), false); assert.equal(h.store.stage(), '');
  await h.store.resumeDraw();
  select(h, 2, 1); await h.store.completeTear(); h.store.finishReveal();
  assert.equal(h.store.state.quota.remaining, 0); assert.equal(draws(h).length, 3);
  assert.equal(h.store.state.drawsToday.length, 3);
});

test('SE141/140: 多开3包等待也不跳张，真实触摸下一张逐张揭晓，最后确认才汇总', async t => {
  // 保持触摸入口的跨日检查与 harness 的固定日期一致。
  t.mock.method(Date, 'now', () => Date.parse('2026-12-26T04:00:00Z'));
  const h = await harness();
  await h.store.watchAdForQuota({ mockDelayMs: 0 }); await h.store.watchAdForQuota({ mockDelayMs: 0 });
  h.store.chooseSeries('joy'); focus(h, 4); h.store.choosePack(4);
  h.store.setDrawCount(2); h.store.backToPackPick();
  assert.equal(h.store.stage(), 'packPick'); assert.equal(draws(h).length, 0);
  h.store.backToPackPick(); assert.equal(h.store.stage(), 'pack');
  select(h, 3, 3); const multi = await h.store.completeTear();
  const at = h.store.state.anim.at;
  const quota = structuredClone(h.store.state.quota);
  assert.equal(multi.length, 3);
  assert.equal(quota.remaining, 0); assert.equal(draws(h).length, 3);
  for (let i = 0; i < 3; i++) {
    const time = at + (i + 1) * 10000;
    h.app.render(time); h.app.render(time + 1);
    assert.equal(h.store.stage(), 'reveal', '等待不能自动进入汇总');
    assert.equal(h.store.state.revealIndex, i, '等待不能跳过尚未确认的卡');
    assert.equal(h.store.state.draw, multi[i]);
    if (i < 2) {
      h.store.finishReveal();
      assert.equal(h.store.stage(), 'reveal', '有卡未揭晓时结束入口不能提前汇总');
      assert.equal(h.store.state.revealIndex, i);
    }
    assert.equal(h.ctx.globalAlpha, 1, '绘制后恢复透明度');
    const zones = h.animation.withTime(time + 1, h.render);
    const counter = h.texts.find(t => t.text === `第 ${i + 1} / 3 张`);
    assert.ok(counter && counter.alpha > 0.9, '等待后的每张卡仍保持可见，最后一张也不提前淡出');
    assert.ok(h.texts.some(t => t.text === (i < 2 ? '下一张' : '去今日')));
    if (i < 2) assert.ok(!zones.some(z => z.id === 'finish-draw' || z.id === 'watch-ad'));
    h.tap(zones.find(z => z.id === 'reveal-continue'), time + 1);
    assert.equal(h.store.stage(), i < 2 ? 'reveal' : '');
    if (i < 2) {
      assert.equal(h.store.state.revealIndex, i + 1);
      assert.equal(h.store.state.draw, multi[i + 1]);
    }
    assert.deepEqual(h.store.state.quota, quota, '逐张揭晓不重复扣次');
    assert.equal(draws(h).length, 3, '逐张揭晓不重复抽取');
  }
  assert.equal(h.store.state.draw, multi[2]);
  assert.equal(h.store.state.drawsToday.length, 3);
  assert.deepEqual(h.store.state.revealDraws, []);
});

test('SE141/140: 单包揭晓仍按原时长自动进入今日', async () => {
  const h = await harness();
  select(h, 0, 1); await h.store.completeTear();
  const at = h.store.state.anim.at;
  h.app.render(at + 2399); assert.equal(h.store.stage(), 'reveal');
  h.app.render(at + 2400); assert.equal(h.store.stage(), '');
});

test('SE140/138: 服务端刷新额度为0时不发抽卡请求；多开中途失败只扣已成功张数', async () => {
  const h = await harness();
  await h.store.watchAdForQuota({ mockDelayMs: 0 }); await h.store.watchAdForQuota({ mockDelayMs: 0 });
  select(h, 0, 3);
  const originalPost = h.api.post;
  let attempted = 0;
  h.api.post = (url, data) => url === '/api/draw' && ++attempted === 2 ? Promise.reject({ message: 'network' }) : originalPost(url, data);
  const partial = await h.store.completeTear();
  assert.equal(partial.length, 1); assert.equal(h.store.state.quota.remaining, 2);
  assert.equal(h.store.state.revealDraws.length, 1); assert.equal(h.store.stage(), 'reveal');
  h.api.post = originalPost; h.store.finishReveal(); await h.store.resumeDraw(); select(h, 1, 2);
  h.store.state.offer = [];
  h.api.get = () => Promise.resolve({ offer: roles.slice(0, 9), quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 } });
  const before = draws(h).length;
  assert.deepEqual(await h.store.completeTear(), []);
  assert.equal(draws(h).length, before);
  assert.equal(h.store.stage(), 'pack');
});

test('SE140/139: 详情卡在可见主体区垂直居中，大小屏/未拥有/滚动命中一致', async () => {
  const h = await harness(), layout = require('../game/js/layout.js'), view = require('../game/js/render.js');
  for (const vp of [h.vp, { width: 375, height: 960, safeTop: 48, safeBottom: 34 }, { width: 375, height: 568, safeTop: 20, safeBottom: 0 }, { width: 390, height: 440, safeTop: 16, safeBottom: 12 }]) {
    const sheet = layout.sheetRect(vp), card = layout.sheetCardRect(vp);
    const bodyTop = vp.safeTop + 4, bodyBottom = vp.height - vp.safeBottom - 20 - 54;
    assert.equal(sheet.y, vp.safeTop, '详情从顶部安全区开始，不能在大屏留下上半空白');
    assert.ok(Math.abs(card.y + card.h / 2 - (bodyTop + bodyBottom) / 2) < 0.01);
    assert.ok(card.y >= bodyTop && card.y + card.h <= bodyBottom);
    for (const owned of [true, false]) {
      h.store.selectCard({ ...roles[0], intro: roles[0].intro.repeat(4), owned, times: owned ? 1 : 0, level: owned ? 1 : 0, tier: owned ? 1 : 0 });
      const zones = view.renderSheet(vp, h.store.state);
      const z = zones.find(z => z.id === 'sheet-card');
      assert.ok(z); assert.equal(z.rect.y, card.y); assert.equal(z.rect.h, card.h);
      assert.deepEqual(view.sheetHolo.rect(), card, '绘制卡与交互几何一致');
      assert.ok(!zones.some(z => /fusion|tier/.test(z.id)));
      if (owned) {
        const toggle = zones.find(z => z.id === 'sheet-intro-toggle');
        assert.ok(toggle, '居中后首屏仍能展开长简介');
        assert.ok(toggle.rect.y + toggle.rect.h <= sheet.y + sheet.h, '展开入口在可见 sheet 内');
        h.store.state.sheetScroll = Math.min(40, h.store.state.sheetScrollMax);
        const scroll = h.store.state.sheetScroll;
        const scrolled = view.renderSheet(vp, h.store.state).find(z => z.id === 'sheet-card');
        assert.ok(scrolled); assert.equal(scrolled.rect.y, Math.max(bodyTop, card.y - scroll));
      }
      h.store.closeSelected();
    }
    for (const kind of ['packPick', 'quantity']) {
      const st = { ...h.store.state, drawCount: 3, selectedPacks: [0, 2, 4], anim: { kind, series: 'joy' }, quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 0, remaining: 3 } };
      const zones = h.packview.render(vp, st).zones;
      for (const z of zones) assert.ok(z.rect.y >= layout.contentTop(vp) && z.rect.y + z.rect.h <= layout.contentBottom(vp) + 1, kind + ':' + z.id);
      assert.equal(h.packview.busy(st), false, '选包与数量页静止停帧');
    }
  }
});

test('SE140: 实际选中张数逐张从包口滑出，无九张环与每帧数组；构建标记v157', () => {
  const flow = require('../game/js/pack-flow.js');
  const out = {}, packet = { x: 90, y: 220, w: 195, h: 390 };
  for (const count of [1, 2, 3, 4]) {
    let previous = -1;
    for (const progress of [0, .11, .23, .35, .47, .7, 1]) {
      let visible = 0;
      for (let i = 0; i < count; i++) {
        const result = flow.sampleSlide(out, i, count, progress, packet);
        assert.equal(result, out);
        if (result.opacity > 0) visible++;
      }
      assert.ok(visible >= previous && visible <= count); previous = visible;
    }
    assert.equal(previous, count);
  }
  assert.equal(require('../game/js/config.js').BUILD_TAG, 'v157');
  assert.match(fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8'), />v157</);
  for (const file of ['web/main.js', 'tools/build-web.cjs']) assert.ok(fs.readFileSync(path.join(ROOT, file), 'utf8').includes("'v157'"));
});
