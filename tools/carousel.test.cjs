const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const roles = require('../shared/roles.json').roles;

// 触摸入口会检查跨日；真实日期必须与固定的预览数据一致。
test.beforeEach(t => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-26T04:00:00Z'));
});

async function harness(width = 375, height = 812, cachedTextures = false) {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(path.join(ROOT, 'game/js/'))) delete require.cache[key];
  }
  const { createPreviewAPI } = await import('../web/preview-api.js');
  const storage = new Map(), calls = [], frames = new Map(), packets = [], stack = [];
  const faces = [], backs = [], flashes = [], flashPaint = [];
  const material = { canvases: 0, linear: 0, radial: 0, transforms: [] };
  let paintingFlash = false;
  let time = Date.now() + 1000;
  const preview = createPreviewAPI(roles, {
    storage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) },
    getToday: () => '2026-12-26',
  });
  const ctx = new Proxy({
    globalAlpha: 1, font: '12px sans-serif',
    save() { stack.push(this.globalAlpha); }, restore() { this.globalAlpha = stack.pop() ?? 1; },
    measureText: s => ({ width: String(s).length * 6 }),
    createLinearGradient: () => { material.linear++; return { addColorStop() {} }; },
    createRadialGradient: () => { material.radial++; return { stops: [], addColorStop(at, color) { this.stops.push({ at, color }); } }; },
    transform(...args) { material.transforms.push(args); },
    fillRect(...rect) { if (paintingFlash) flashPaint.push({ alpha: this.globalAlpha, stops: this.fillStyle.stops || [], rect }); },
    stroke() { if (paintingFlash) flashPaint.push({ alpha: this.globalAlpha, color: this.strokeStyle }); },
  }, { get: (o, k) => k in o ? o[k] : () => {} });
  let frameId = 0;
  const canvas = { width: width * 2, height: height * 2, getContext: () => ctx,
    requestAnimationFrame(fn) { const id = ++frameId; frames.set(id, fn); return id; },
    cancelAnimationFrame(id) { frames.delete(id); } };
  const env = require('../game/js/env.js');
  const windowInfo = () => ({ windowWidth: width, windowHeight: height, pixelRatio: 2,
    platform: 'ios', safeArea: { top: 20, bottom: height } });
  env.setWx({
    getWindowInfo: windowInfo, getSystemInfoSync: windowInfo,
    getStorageSync: k => storage.get(k) ?? '', setStorageSync: (k, v) => storage.set(k, v), removeStorageSync: k => storage.delete(k),
    login: o => o.success({ code: 'carousel' }),
    request(o) { calls.push({ url: o.url, method: o.method || 'GET' });
      queueMicrotask(() => o.success(preview.request(o.method || 'GET', o.url, o.data))); },
    ...(cachedTextures ? { createOffscreenCanvas: ({ width, height }) => {
      material.canvases++; return { width, height, getContext: () => ctx };
    } } : {}),
  });
  env.refreshMetrics();
  const animation = require('../game/js/animation.js'), createLoop = animation.createLoop;
  // RAF 时间戳映射与触摸/手动渲染共用虚拟时钟，避免回调退回真实 Date.now()。
  let appLoop;
  animation.createLoop = options => (appLoop = createLoop({ ...options, now: () => time }));
  // 接口 Promise 回调也用虚拟时钟；帧内仍保留 withTime 的精确采样。
  const originalNow = animation.now, originalWithTime = animation.withTime;
  let clockDepth = 0;
  animation.now = () => clockDepth ? originalNow() : time;
  animation.withTime = (stamp, fn) => originalWithTime(stamp, () => {
    clockDepth++;
    try { return fn(); } finally { clockDepth--; }
  });
  const face = require('../game/js/cardface.js'), originalFace = face.paint;
  face.paint = (...args) => { faces.push(args[5].id); return originalFace(...args); };
  const back = require('../game/js/cardback.js'), originalBack = back.paint;
  back.paint = (...args) => { backs.push({ x: args[0], y: args[1], w: args[2], h: args[3] }); return originalBack(...args); };
  const app = require('../game/js/app.js');
  app.setCanvas(canvas);
  const store = require('../game/js/store.js'), packview = require('../game/js/packview.js');
  // 对应 app.start 的 store.subscribe(requestFrame)，不用启动滚动监听/真实定时器。
  store.subscribe(() => appLoop.request());
  const effects = require('../game/js/effects.js'), originalFlash = effects.tearFlash;
  effects.tearFlash = (seam, p, opts) => {
    flashes.push({ p, time, reduced: opts.reduced }); paintingFlash = true;
    try { return originalFlash(seam, p, opts); } finally { paintingFlash = false; }
  };
  const flow = require('../game/js/pack-flow.js'), layout = require('../game/js/layout.js'), pack = require('../game/js/pack.js');
  const surface = require('../game/js/packet-surface.js'), originalDraw = surface.draw;
  // 记录真实 render 传给包面绘制器的几何，仍运行原绘制器和完整触摸分发。
  surface.draw = (c, image, rect, series, opts) => { packets.push({ ...rect }); return originalDraw(c, image, rect, series, opts); };
  await store.loadToday({ nowDate: '2026-12-26' });
  const vp = env.viewport();
  const at = fn => animation.withTime(time, fn);
  const clearPaint = () => { for (const a of [packets, faces, backs, flashes, flashPaint]) a.length = 0; };
  const render = (ms = 0) => { time += ms; clearPaint(); return app.render(time); };
  const frame = (ms = 16) => {
    time += ms; clearPaint();
    const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn(time));
    return callbacks.length;
  };
  const zones = () => at(() => packview.render(vp, store.state).zones);
  const zone = (id, index) => zones().find(z => z.id === id && (index == null || z.packIndex === index));
  const pointOf = z => { assert.ok(z, '目标命中区存在'); return { x: z.rect.x + z.rect.w / 2, y: z.rect.y + z.rect.h / 2 }; };
  const touch = (p, id = 1) => ({ identifier: id, clientX: p.x * width / 375, clientY: p.y * width / 375 });
  const start = (p, id = 1) => at(() => app.onTouchStart({ touches: [touch(p, id)] }));
  const move = (p, ms = 16, id = 1) => { time += ms; at(() => app.onTouchMove({ touches: [touch(p, id)] })); };
  const end = (p, ms = 16, canceled = false, id = 1) => { time += ms; at(() => app.onTouchEnd({ touches: [], changedTouches: [touch(p, id)], canceled })); };
  const tap = z => { render(); const p = pointOf(z); start(p); end(p); };
  const enter = () => { render(); render(300); tap(zone('series')); assert.equal(store.stage(), 'packPick'); render(); };
  const draws = () => calls.filter(c => c.url.endsWith('/api/draw') && c.method === 'POST');
  const settle = () => render(420);
  const focus = index => { at(() => store.centerPack(index)); settle(); };
  const busy = () => at(() => packview.busy(store.state));
  const flush = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };
  return { store, app, packview, flow, layout, pack, vp, canvas, packets, frames, at, render, zone, zones, pointOf,
    start, move, end, tap, enter, draws, settle, focus, busy, frame, flush, faces, backs, flashes, flashPaint, material, time: () => time };
}

function near(actual, expected, message) { assert.ok(Math.abs(actual - expected) < 1e-8, `${message}: ${actual} / ${expected}`); }
function startDemoRotation(h) { h.store.state.packCarousel.auto = { from: 0, at: h.time() }; }

function assertCentered(h, index) {
  const zones = h.zones(), center = zones.find(z => z.id === 'pack-option');
  assert.ok(center); assert.equal(center.packIndex, index);
  near(center.rect.x + center.rect.w / 2, 187.5, '中间包精确居中');
  assert.equal(zones.filter(z => z.id === 'pack-option').length, 1);
  assert.equal(zones.filter(z => z.id === 'pack-side').length, 2);
  const top = h.layout.contentTop(h.vp), bottom = h.layout.contentBottom(h.vp);
  const left = h.flow.carouselRect(top, bottom, -1), right = h.flow.carouselRect(top, bottom, 1);
  assert.ok(center.rect.w > left.w * 1.8 && center.rect.w < left.w * 2.2 && center.rect.h > left.h, '邻包露出可辨认包面，中央完整包保持唯一重点');
  assert.ok(left.x + left.w + 20 < center.rect.x && center.rect.x + center.rect.w + 20 < right.x, '主包两边留空');
  const leftZone = zones.find(z => z.id === 'pack-side' && z.rect.x < center.rect.x);
  const rightZone = zones.find(z => z.id === 'pack-side' && z.rect.x > 187.5);
  near(leftZone.rect.w, Math.min(375, left.x + left.w) - Math.max(0, left.x), '邻包屏内部分完整可点');
  near(rightZone.rect.w, Math.min(375, right.x + right.w) - Math.max(0, right.x), '邻包屏内部分完整可点');
  assert.equal(leftZone.packIndex, h.flow.packIndex(index - 1)); assert.equal(rightZone.packIndex, h.flow.packIndex(index + 1));
  const back = zones.find(z => z.id === 'pack-pick-back');
  for (const z of zones.filter(z => /^pack-(option|side)$/.test(z.id))) {
    assert.ok(z.rect.y >= top && z.rect.y + z.rect.h < back.rect.y, '包区不碰标题/返回');
  }
  const packets = h.packets.slice(-3);
  assert.equal(packets.length, 3, '停稳仅绘制中包与两条侧包');
  assert.deepEqual(packets.at(-1), h.flow.carouselRect(top, bottom, 0), '正面最后画，尺寸与 opening 起点相同');
  assert.equal(h.flow.PACK_COUNT, 20);
  for (const offset of [-2, 2, 10]) assert.equal(h.flow.carouselPose(offset).visible, false, '后圈不露出封口');
}

function assertQuantityActions(h) {
  const zones = h.zones(), back = zones.find(z => z.id === 'draw-count-back');
  assert.ok(back, 'quantity返回选包始终存在');
  assert.ok(zones.some(z => z.id === 'draw-count-confirm'), 'quantity确认按钮存在');
  assert.equal(zones.filter(z => z.id === 'draw-count').length, h.store.state.quota.remaining);
  const actions = zones.filter(z => z.id.startsWith('draw-count'));
  for (const z of actions) {
    const r = z.rect;
    assert.ok(r.x >= 0 && r.x + r.w <= 375 && r.y >= h.layout.contentTop(h.vp) &&
      r.y + r.h <= h.layout.contentBottom(h.vp), 'quantity按钮在可见内容区内:' + z.id);
    for (const other of actions) {
      if (z === other) continue;
      const b = other.rect;
      assert.ok(r.x + r.w <= b.x || b.x + b.w <= r.x || r.y + r.h <= b.y || b.y + b.h <= r.y,
        'quantity按钮互不重叠:' + z.id + '/' + other.id);
    }
  }
}

test('v155: 二十槽转盘在拖动和首尾保持连续，后圈不绘制，左右侧包窄且压暗', async () => {
  for (const [width, height] of [[375, 812], [375, 440], [320, 480]]) {
    const h = await harness(width, height); h.enter();
    const top = h.layout.contentTop(h.vp), bottom = h.layout.contentBottom(h.vp);
    const c = h.store.state.packCarousel; c.auto = null;
    for (const position of [-.25, 0, .125, .25, .49, .5, .51, .75, 1, 19, 19.5, 19.99, 20, 40]) {
      c.position = position; h.render();
      const geometry = Array.from({length: 20}, (_, index) => {
        const offset = index + Math.round((position - index) / 20) * 20 - position;
        return {index, rect: h.flow.carouselRect(top, bottom, offset), pose: h.flow.carouselPose(offset)};
      }).filter(p => p.pose.visible);
      const packets = h.packets.slice();
      assert.equal(packets.length, geometry.length);
      assert.ok(packets.length >= 2 && packets.length <= 3, '仅近场两到三个实体参与绘制');
      const order = packets.map(r => geometry.find(p => Math.abs(p.rect.x - r.x) < 1e-8 && Math.abs(p.rect.y - r.y) < 1e-8));
      assert.equal(new Set(order.map(p => p.index)).size, packets.length);
      for (let i = 0; i < order.length; i++) {
        const p = order[i], r = p.rect;
        assert.ok(r.y >= top + 50 && r.y + r.h < bottom - 48, '包面不碰上下控件');
        if (i) assert.ok(p.pose.depth >= order[i - 1].pose.depth - 1e-10, '近包最后绘制');
      }
    }
    for (const position of [0, 19, 20, 40]) for (let index = 0; index < 20; index++) {
      const before = h.flow.carouselRect(top, bottom, index - position + 1e-5);
      const after = h.flow.carouselRect(top, bottom, index - position - 1e-5);
      assert.ok(Math.abs(before.x - after.x) < .02 && Math.abs(before.y - after.y) < .02 && Math.abs(before.w - after.w) < .02, '循环连续');
    }
  }
});

test('v147: 前排命中优先、侧包只居中，后排不抢中心或左右点击', async () => {
  const h = await harness(); h.enter();
  for (const position of [0, .25, .48, .5, .75, 5.9, 6]) {
    h.store.state.packCarousel.auto = null; h.store.state.packCarousel.position = position; h.render();
    const zones = h.zones(), center = zones.find(z => z.id === 'pack-option');
    assert.equal(zones.filter(z => z.id === 'pack-side').length, [-1, 1].filter(n => { const offset = Math.round(position) + n - position, r = h.flow.carouselRect(h.layout.contentTop(h.vp), h.layout.contentBottom(h.vp), offset); return h.flow.carouselPose(offset).visible && r.x < 375 && r.x + r.w > 0; }).length);
    const topAt = p => zones.slice().reverse().find(z => p.x >= z.rect.x && p.x <= z.rect.x + z.rect.w && p.y >= z.rect.y && p.y <= z.rect.y + z.rect.h);
    assert.equal(topAt(h.pointOf(center)), center, '中间最大正面包命中优先');
    for (const side of zones.filter(z => z.id === 'pack-side')) {
      assert.equal(topAt(h.pointOf(side)), side, '侧包的点击区来自露出的部分');
      assert.ok(Math.abs(side.carouselSlot - center.carouselSlot) === 1, '只有前排相邻包可点，背面只展示');
    }
  }
  h.focus(0); h.render();
  const center = h.zone('pack-option'), p = { x: center.rect.x, y: center.rect.y + center.rect.h / 2 };
  h.start(p); h.end(p); assert.equal(h.store.stage(), 'opening', '重叠边界点击由前排中心包接收');
  assert.deepEqual(h.store.state.selectedPacks, [0]);
});

test('v147: 圆柱朝向控制压缩、斜边、厚度和镜面亮带，默认包面/PAG保持原路径', async () => {
  const flow = require('../game/js/pack-flow.js');
  const front = flow.carouselPose(0), left = flow.carouselPose(-1), right = flow.carouselPose(1), back = flow.carouselPose(3);
  assert.equal(front.depth, 1); near(front.skew, 0, '正面无斜边'); assert.ok(front.thickness > 0, '正面仍有轻微厚度');
  assert.ok(left.skew > 0 && right.skew < 0 && Math.abs(left.thickness) > front.thickness && right.thickness > front.thickness);
  assert.ok(left.sheen < front.sheen && right.sheen > front.sheen, '亮带随朝向移动');
  assert.ok(!back.visible && left.light >= front.light * .6 && left.light < front.light, '后圈隐藏，邻包保留可辨认包面色');
  const h = await harness(); h.enter(); h.render();
  near(h.packets.at(-1).w / h.packets.at(-1).h, .5, '正面封面比例仍为1:2');
  h.tap(h.zone('pack-option')); h.render();
  assert.deepEqual(h.packets.at(-1), flow.carouselRect(h.layout.contentTop(h.vp), h.layout.contentBottom(h.vp), 0), '新铝箔层不改变 opening 起点 rect');
});

test('v147: 自动旋转复用铝箔/亮带/侧封边/地影纹理，不逐帧创建位图或渐变', async () => {
  const h = await harness(375, 812, true); h.enter(); h.zones();
  const warmed = { canvases: h.material.canvases, linear: h.material.linear, radial: h.material.radial };
  assert.ok(warmed.canvases >= 4 && warmed.linear > 0, '首帧生成真实材质缓存');
  for (let i = 0; i <= 24; i++) {
    h.store.state.packCarousel.auto = null; h.store.state.packCarousel.position = i / 4;
    h.zones();
    assert.deepEqual({ canvases: h.material.canvases, linear: h.material.linear, radial: h.material.radial }, warmed, '角度变化只移动缓存材质');
  }
  assert.ok(h.material.transforms.some(t => t[1] > .05) && h.material.transforms.some(t => t[1] < -.05), '实际绘制使用左右不同朝向斜边');
});

test('v147: 点 series 进入二十槽转盘，中包孤立、侧包窄边、后圈隐藏', async () => {
  const h = await harness(); h.enter();
  assertCentered(h, 0); assert.equal(h.busy(), false); h.render(9000); assertCentered(h, 0);
  h.render();
  assert.ok(h.packets.length >= 2 && h.packets.length <= 3);
  assert.equal(h.packets.filter(r => r.x < 0 || r.x + r.w > 375).length, 0, '圆柱投影收在屏幕内');
  for (let index = 1; index <= 20; index++) {
    h.tap(h.zone('pack-side', index % 20));
    assert.equal(h.store.stage(), 'packPick'); assert.deepEqual(h.store.state.selectedPacks, []);
    assert.equal(h.busy(), true); h.settle(); assertCentered(h, index % 20);
  }
  assert.equal(h.draws().length, 0); assert.equal(h.store.state.quota.remaining, 1);
});

test('v147: 横拖实时跟手，松手平滑吸附邻包，拖后不选包不扣次，静止停帧', async () => {
  const h = await harness(); h.enter();
  const p = h.pointOf(h.zone('pack-option')), before = structuredClone(h.store.state.quota);
  h.start(p);
  h.move({ x: p.x - 40, y: p.y }, 80); h.render();
  const center1 = h.packets.find(r => r.w === Math.max(...h.packets.map(r => r.w)));
  const projected = h.flow.carouselRect(h.layout.contentTop(h.vp), h.layout.contentBottom(h.vp), -40 / h.flow.CAROUSEL_STEP);
  near(center1.x + center1.w / 2, projected.x + projected.w / 2, '拖动按连续槽位沿圆环切线移动');
  assert.ok(center1.x + center1.w / 2 < 187.5 && center1.x + center1.w / 2 > 140, '圆柱投影随手移动而非线性平排');
  assert.equal(h.busy(), true); assert.equal(h.app.render(h.time()), true, '拖动续帧');
  h.move({ x: p.x - 110, y: p.y }, 160); h.render();
  assert.ok(h.packets.length >= 2 && h.packets.length <= 3);
  h.end({ x: p.x - 110, y: p.y }, 130);
  assert.equal(h.store.stage(), 'packPick'); assert.deepEqual(h.store.state.selectedPacks, []);
  assert.deepEqual(h.store.state.quota, before); assert.equal(h.draws().length, 0);
  assert.equal(h.busy(), true); assert.equal(h.store.state.packCarousel.snap.to, 1);
  h.render(80); const mid = h.store.state.packCarousel.position;
  assert.ok(mid > 110 / h.flow.CAROUSEL_STEP && mid < 1, '吸附中间帧连续推进，非松手跳变');
  h.render(h.store.state.packCarousel.snap.ms - 80); assertCentered(h, 1); assert.equal(h.store.state.packCarousel.snap, null);
  assert.equal(h.busy(), false); assert.equal(h.render(2500), false, '所有短动画完成后渲染循环停止');
});

test('v147: 短促快划跨一个包，慢拖不足半包回原位，首尾可反向循环', async () => {
  const h = await harness(); h.enter();
  let p = h.pointOf(h.zone('pack-option'));
  h.start(p); h.move({ x: p.x - 45, y: p.y }, 30); h.end({ x: p.x - 45, y: p.y }, 10);
  assert.equal(h.store.state.packCarousel.snap.to, 1); h.settle(); assertCentered(h, 1);
  p = h.pointOf(h.zone('pack-option'));
  h.start(p); h.move({ x: p.x - 45, y: p.y }, 250); h.end({ x: p.x - 45, y: p.y }, 150);
  assert.equal(h.store.state.packCarousel.snap.to, 1); h.settle(); assertCentered(h, 1);
  h.focus(0); p = h.pointOf(h.zone('pack-option'));
  h.start(p); h.move({ x: p.x + 130, y: p.y }, 300); h.end({ x: p.x + 130, y: p.y }, 150);
  assert.equal(h.store.state.packCarousel.snap.to, -1); h.settle(); assertCentered(h, 19);
});

test('v147: 纵滑/斜滑/拖回原点/取消/副手指都不误选，不触发撕包', async () => {
  for (const kind of ['vertical', 'diagonal', 'return', 'cancel', 'end-only', 'second-finger']) {
    const h = await harness(); h.enter(); const p = h.pointOf(h.zone('pack-option'));
    h.start(p);
    if (kind === 'vertical') {
      h.move({ x: p.x + 8, y: p.y + 80 });
      h.move({ x: p.x - 100, y: p.y + 80 }); // 纵向意图锁定后也不能转为轮播
      assert.equal(h.store.state.packCarousel.position, 0);
      h.end({ x: p.x - 100, y: p.y + 80 });
    } else if (kind === 'diagonal') {
      h.move({ x: p.x - 40, y: p.y - 40 }); h.end({ x: p.x - 40, y: p.y - 40 });
      assert.equal(h.store.state.packCarousel.position, 0);
    } else if (kind === 'return') {
      h.move({ x: p.x - 70, y: p.y }); h.move(p, 160); h.end(p, 160);
    } else if (kind === 'cancel') {
      h.move({ x: p.x - 100, y: p.y }); h.end(p, 10, true);
    } else if (kind === 'end-only') {
      h.end({ x: p.x - 100, y: p.y }); // 没有 move 事件也不能把位移当点击
    } else {
      h.move({ x: p.x - 100, y: p.y }, 50, 2); h.end(p, 16, false, 2);
      assert.equal(h.store.state.packCarousel.position, 0);
      h.end(p, 16, true, 1);
    }
    h.settle(); assert.equal(h.store.stage(), 'packPick', kind);
    assert.deepEqual(h.store.state.selectedPacks, []); assert.equal(h.store.state.quota.remaining, 1);
    assert.equal(h.draws().length, 0); assert.equal(h.busy(), false);
  }
});

test('v147: 侧包只居中，点空白不选，点中间才opening；过场从中间包平滑放大至tearRect', async () => {
  const h = await harness(); h.enter();
  h.start({ x: 90, y: h.layout.contentTop(h.vp) + 46 }); h.end({ x: 90, y: h.layout.contentTop(h.vp) + 46 });
  assert.equal(h.store.stage(), 'packPick');
  h.tap(h.zone('pack-side', 19)); assert.equal(h.store.stage(), 'packPick');
  assert.deepEqual(h.store.state.selectedPacks, []); h.settle(); assertCentered(h, 19);
  const from = { ...h.zone('pack-option').rect };
  h.tap(h.zone('pack-option')); assert.equal(h.store.stage(), 'opening');
  assert.deepEqual(h.store.state.selectedPacks, [19]); assert.equal(h.store.state.quota.remaining, 1);
  const at = h.store.state.anim.at;
  h.app.render(at); assert.deepEqual(h.packets.at(-1), from, 'opening首帧就是中间大包');
  h.app.render(at + h.pack.OPEN_MS / 2);
  const halfway = h.packets.at(-1), target = h.pack.tearRect(h.layout.contentTop(h.vp), h.vp);
  assert.ok(halfway.w > from.w && halfway.w < target.w, '放大动画有连续中间尺寸');
  near(halfway.x + halfway.w / 2, 187.5, 'opening保持横向居中');
  h.at(() => h.packview.render(h.vp, { ...h.store.state, anim: { ...h.store.state.anim, at: h.time() - h.pack.OPEN_MS } }));
  assert.deepEqual(h.packets.at(-1), target, '终点精确tearRect');
  h.app.render(at + h.pack.OPEN_MS); assert.equal(h.store.stage(), 'tear'); assert.equal(h.draws().length, 0);
});

test('v147: >1次点中间进quantity，保留6包多选、返回轮播和多开扣次', async () => {
  const h = await harness();
  await h.store.watchAdForQuota({ mockDelayMs: 0 }); await h.store.watchAdForQuota({ mockDelayMs: 0 });
  h.render(); h.render(300); h.focus(4); assertCentered(h, 4);
  h.tap(h.zone('pack-option')); assert.equal(h.store.stage(), 'quantity');
  assert.equal(h.store.state.drawCount, 3); assert.equal(h.store.state.selectedPacks[0], 4);
  assert.equal(h.zones().filter(z => z.id === 'pack-option').length, 6, 'quantity保留网格');
  assertQuantityActions(h);
  h.tap(h.zone('draw-count-back')); assert.equal(h.store.stage(), 'packPick'); assertCentered(h, 4);
  h.tap(h.zone('pack-side', 5)); h.settle(); h.tap(h.zone('pack-option'));
  assert.equal(h.store.stage(), 'quantity'); assert.equal(h.store.state.selectedPacks[0], 5);
  h.at(() => h.store.setDrawCount(2)); h.at(() => h.store.togglePack(0)); h.at(() => h.store.togglePack(3));
  assert.deepEqual(h.store.state.selectedPacks, [5, 3]);
  h.tap(h.zone('draw-count-confirm')); assert.equal(h.store.stage(), 'opening');
  assert.equal(h.store.state.quota.remaining, 3, '选包/数量/确认都不提前扣次');
  const anim = h.store.state.anim;
  h.app.render(anim.at); assert.deepEqual(h.packets.at(-1), h.flow.pickerRect(h.layout.contentTop(h.vp), h.layout.contentBottom(h.vp), 5, true), 'quantity仍从网格选中包开场');
  h.at(() => { h.store.enterTear(); h.store.openPack(); });
  const result = await h.store.completeTear();
  assert.equal(result.length, 2); assert.equal(h.draws().length, 2); assert.equal(h.store.state.quota.remaining, 1);
  assert.equal(h.store.state.revealDraws.length, 2);
});

test('v155: 第20包进入数量页保留全部选中包，六格位置不溢出，确认从该包放大', async () => {
  const h = await harness();
  await h.store.watchAdForQuota({mockDelayMs: 0}); await h.store.watchAdForQuota({mockDelayMs: 0});
  h.store.backToPackPick(); h.enter(); h.focus(19); h.tap(h.zone('pack-option'));
  assert.equal(h.store.stage(), 'quantity');
  const selected = h.store.state.selectedPacks.slice(), choices = h.zones().filter(z => z.id === 'pack-option');
  assert.deepEqual(selected, [19, 0, 1]); assert.equal(choices.length, 6);
  assert.equal(new Set(choices.map(z => z.packIndex)).size, 6);
  for (const index of selected) assert.ok(choices.some(z => z.packIndex === index), '每个已选包都能看到');
  assertQuantityActions(h);
  const first = choices.find(z => z.packIndex === 19);
  for (const choice of choices) {
    assert.ok(choice.rect.y + choice.rect.h < h.zone('draw-count-confirm').rect.y);
    for (const other of choices) if (choice !== other) assert.notDeepEqual(choice.rect, other.rect);
  }
  h.tap(h.zone('draw-count-confirm')); assert.equal(h.store.stage(), 'opening'); h.render();
  assert.deepEqual(h.packets.at(-1), first.rect);
  assert.equal(h.draws().length, 0); assert.equal(h.store.state.quota.remaining, 3);
});

test('v147: 返回后可再次进轮播，零机会/广告期间无选包命中且不能撕包', async () => {
  const h = await harness(); h.enter(); h.focus(3);
  h.tap(h.zone('pack-pick-back')); assert.equal(h.store.stage(), 'pack');
  h.render(); h.tap(h.zone('series')); h.render(); assertCentered(h, 0);
  for (const blocker of ['quota', 'adBusy', 'adMock']) {
    if (blocker === 'quota') h.store.state.quota.remaining = 0;
    else h.store.state[blocker] = blocker === 'adMock' ? { active: true } : true;
    assert.equal(h.zones().filter(z => /^pack-(option|side)$/.test(z.id)).length, 0);
    h.at(() => { h.store.centerPack(1); h.store.choosePack(0); h.store.enterTear(); h.store.openPack(); });
    assert.equal(h.store.stage(), 'packPick'); assert.equal(h.draws().length, 0);
    h.store.state.quota.remaining = 1; h.store.state.adBusy = false; h.store.state.adMock = null;
  }
  h.tap(h.zone('pack-pick-back')); h.store.state.quota.remaining = 0;
  h.at(() => h.store.chooseSeries('joy')); assert.equal(h.store.stage(), 'pack');
});

test('v147: 320px/短屏/长屏几何不越界，触摸坐标按375设计宽度换算', async () => {
  for (const [width, height] of [[320, 568], [375, 440], [390, 960]]) {
    const h = await harness(width, height); h.enter(); assertCentered(h, 0);
    const p = h.pointOf(h.zone('pack-option'));
    h.start(p); h.move({ x: p.x - 120, y: p.y }, 300); h.end({ x: p.x - 120, y: p.y }, 150);
    h.settle(); assertCentered(h, 1);
    await h.store.watchAdForQuota({ mockDelayMs: 0 }); await h.store.watchAdForQuota({ mockDelayMs: 0 });
    h.focus(1); h.tap(h.zone('pack-option')); assert.equal(h.store.stage(), 'quantity');
    assertQuantityActions(h);
    h.tap(h.zone('draw-count-back')); assert.equal(h.store.stage(), 'packPick'); assertCentered(h, 1);
  }
});

test('v147: 吸附途中再拖从当前画面接管，精确落位；按需RAF最终没有待续帧', async () => {
  const h = await harness(); h.enter(); h.tap(h.zone('pack-side', 1));
  assert.equal(h.frames.size, 1, '侧包居中只排一条RAF'); h.frame(70);
  assert.equal(h.frames.size, 1, '侧包居中动画续帧');
  const position = h.store.state.packCarousel.position;
  const p = { x: 187.5, y: h.layout.contentTop(h.vp) + 180 };
  h.start(p); near(h.store.state.packCarousel.position, position, '接管不跳回原槽位');
  h.move({ x: p.x + 40, y: p.y }, 100);
  near(h.store.state.packCarousel.position, position - 40 / h.flow.CAROUSEL_STEP, '新拖动从当前位移连续接管');
  h.frame(0); assert.equal(h.frames.size, 1, '拖动中续帧且只有一条RAF');
  h.end({ x: p.x + 40, y: p.y }, 150);
  assert.equal(h.busy(), true); h.frame(130); assert.equal(h.frames.size, 1, '吸附中续帧');
  assert.equal(h.busy(), true); h.frame(h.store.state.packCarousel.snap.ms - 130);
  assert.equal(h.store.stage(), 'packPick'); assert.equal(h.busy(), false);
  assertCentered(h, h.store.state.packCarousel.index);
  assert.equal(h.frames.size, 0, '吸附完成的RAF立即停帧');
  assert.equal(h.render(3000), false, '所有短动画完成后不再续帧');
  for (let n = 0; n < 3 && h.frames.size; n++) {
    h.frame(n * 16);
  }
  assert.equal(h.frames.size, 0, '静止后无常驻RAF');
});

test('v147: 自动轮播每包3.6秒持续推进，三圈首尾连续，自动期间只有一条续帧', async () => {
  const h = await harness(); h.enter(); startDemoRotation(h);
  assert.ok(h.flow.CAROUSEL_AUTO_MS === 3600);
  const quota = structuredClone(h.store.state.quota), centers = [];
  let previous = 0;
  for (let step = 1; step <= 600; step++) {
    assert.equal(h.frames.size, 1, '自动轮播只排一条RAF');
    assert.equal(h.frame(h.flow.CAROUSEL_AUTO_MS / 10), 1);
    const c = h.store.state.packCarousel;
    near(c.position, step / 10, '位置随时间连续推进，不在首尾归零');
    near(c.position - previous, 0.1, '每帧跨首尾仍按相同速度推进'); previous = c.position;
    assert.equal(c.index, h.flow.packIndex(Math.round(c.position)));
    const center = h.zone('pack-option');
    assert.equal(center.packIndex, c.index, '自动移动期间最近的中间包始终可点');
    const target = h.flow.carouselRect(h.layout.contentTop(h.vp), h.layout.contentBottom(h.vp), Math.round(c.position) - c.position);
    const painted = h.packets.find(r => r.x === target.x && r.w === target.w);
    assert.ok(h.packets.length / 2 >= 2 && h.packets.length / 2 <= 3);
    assert.deepEqual(h.packets.slice(0, h.packets.length / 2), h.packets.slice(h.packets.length / 2), '命中读取与实际RAF画面一致');
    near(target.w, Math.max(...h.packets.map(p => p.w)), '命中最近的最大包，半包处允许两包等大');
    assert.deepEqual(painted, target, '实际画面与连续槽位一致');
    if ([199, 200, 201].includes(step)) centers.push(center.rect.x + center.rect.w / 2);
    assert.equal(h.busy(), true); assert.equal(h.frames.size, 1);
  }
  assert.ok(centers[1] - centers[0] < 0 && Math.abs(centers[1] - centers[0]) < 20, '末包到首包沿正弦投影连续移动');
  near(centers[1] - centers[0], centers[2] - centers[1], '首包两侧的切线速度连续且对称');
  assertCentered(h, 0);
  assert.equal(h.store.stage(), 'packPick'); assert.deepEqual(h.store.state.selectedPacks, []);
  assert.deepEqual(h.store.state.quota, quota); assert.equal(h.draws().length, 0);
});

test('v147: 自动中间包按下瞬间冻结，跨半包/首尾长按抬手仍准确选中，opening从冻结画面起步', async () => {
  for (const position of [0.48, 0.51, 5.51, 6.25]) {
    const h = await harness(); h.enter(); startDemoRotation(h); h.frame(position * h.flow.CAROUSEL_AUTO_MS);
    const zone = h.zone('pack-option'), expected = h.flow.packIndex(Math.round(position));
    assert.equal(zone.packIndex, expected);
    const p = h.pointOf(zone), from = h.flow.carouselRect(h.layout.contentTop(h.vp), h.layout.contentBottom(h.vp), Math.round(position) - position);
    h.start(p);
    assert.equal(h.store.state.packCarousel.auto, null, '按下当帧停止自动');
    near(h.store.state.packCarousel.position, position, '冻结不跳位');
    assert.equal(h.busy(), false, '仅按住不空转');
    h.frame(5000);
    near(h.store.state.packCarousel.position, position, '长按不能换到别包');
    assert.equal(h.frames.size, 0, '按住停帧'); assert.deepEqual(h.store.state.selectedPacks, []);
    h.end(p, 0); assert.equal(h.store.stage(), 'opening');
    assert.deepEqual(h.store.state.selectedPacks, [expected]);
    h.render(); assert.deepEqual(h.packets.at(-1), from, 'opening第一帧保留冻结包的位置/大小');
    assert.equal(h.draws().length, 0); assert.equal(h.store.state.quota.remaining, 1);
  }
});

test('v147: 自动期间拖动从当前画面跟手接管，吸附停稳后保持静止等点选', async () => {
  const h = await harness(); h.enter(); startDemoRotation(h); h.frame(h.flow.CAROUSEL_AUTO_MS * .28);
  const c = h.store.state.packCarousel, p = h.pointOf(h.zone('pack-option'));
  const from = h.flow.carouselRect(h.layout.contentTop(h.vp), h.layout.contentBottom(h.vp), -0.28);
  h.start(p); near(c.position, 0.28, '按下冻结当前连续位置');
  h.move({ x: p.x - 40, y: p.y }, 120); h.render();
  near(c.position, 0.28 + 40 / h.flow.CAROUSEL_STEP, '拖动从冻结位置推进');
  const dragged = h.flow.carouselRect(h.layout.contentTop(h.vp), h.layout.contentBottom(h.vp), -c.position);
  const painted = h.packets.find(r => Math.abs(r.x - dragged.x) < 1e-8 && Math.abs(r.w - dragged.w) < 1e-8);
  assert.deepEqual(painted, dragged, '冻结的同一实体包继续沿圆环移动，过半槽也不换成别包');
  assert.ok(dragged.x + dragged.w / 2 < from.x + from.w / 2, '圆环切线保持拖动方向');
  h.move({ x: p.x - 110, y: p.y }, 120); h.end({ x: p.x - 110, y: p.y }, 150);
  assert.equal(c.snap.to, 1); assert.equal(c.auto, null);
  h.frame(130); assert.ok(c.position > 0.28 + 110 / h.flow.CAROUSEL_STEP && c.position < 1);
  h.frame(c.snap.ms - 130); assertCentered(h, 1); assert.equal(h.busy(), false);
  h.frame(3000); near(c.position, 1, '吸附后不自行换包'); assert.equal(h.frames.size, 0);
  assert.deepEqual(h.store.state.selectedPacks, []); assert.equal(h.draws().length, 0);
  h.tap(h.zone('pack-option')); assert.equal(h.store.stage(), 'opening');
  assert.deepEqual(h.store.state.selectedPacks, [1]);
});

test('v147: 自动期间点侧包跨首尾居中，停稳后可以准确点选', async () => {
  const h = await harness(); h.enter(); startDemoRotation(h); h.frame(20.125 * h.flow.CAROUSEL_AUTO_MS);
  h.tap(h.zone('pack-side', 1));
  assert.equal(h.store.stage(), 'packPick'); assert.deepEqual(h.store.state.selectedPacks, []);
  assert.equal(h.store.state.packCarousel.auto, null);
  assert.equal(h.store.state.packCarousel.snap.to, 21, '首包右侧仍是连续槽位21');
  h.frame(130); assert.equal(h.busy(), true); h.frame(130);
  assertCentered(h, 1); h.frame(3000); assertCentered(h, 1);
  assert.equal(h.frames.size, 0); h.tap(h.zone('pack-option'));
  assert.deepEqual(h.store.state.selectedPacks, [1]); assert.equal(h.store.stage(), 'opening');
});

test('v147: 自动轮播返回/切页/零机会/广告/领奖期间停转停帧，再进选包保持静止', async () => {
  for (const blocker of ['back', 'tab', 'quota', 'adBusy', 'adMock', 'shifting']) {
    const h = await harness(); h.enter(); startDemoRotation(h); h.frame(1600);
    const c = h.store.state.packCarousel, position = c.position;
    if (blocker === 'back') h.tap(h.zone('pack-pick-back'));
    else if (blocker === 'tab') h.at(() => h.store.setTab('collection'));
    else if (blocker === 'quota') h.store.state.quota.remaining = 0;
    else h.store.state[blocker] = blocker === 'adMock' ? { active: true } : true;
    h.frame(3000); h.frame(3000);
    // 页面/包面已有短暂收光独立结束，轮播本身从离开当帧就停转。
    for (let i = 0; i < 80 && h.frames.size; i++) h.frame(32);
    near(c.position, position, '离开/阻断期间位置不推进:' + blocker);
    assert.equal(h.busy(), false, blocker); assert.equal(h.frames.size, 0, '无常驻RAF:' + blocker);
    assert.equal(h.draws().length, 0); assert.deepEqual(h.store.state.selectedPacks, []);
    if (blocker === 'back') {
      h.render(); h.tap(h.zone('series')); h.render(9000); assert.equal(h.busy(), false); assertCentered(h, 0);
    } else if (blocker === 'tab') {
      h.at(() => h.store.setTab('today')); h.frame(3000);
      near(c.position, position, '切回不补算离页时间'); assert.equal(c.auto, null);
    } else {
      h.store.state.quota.remaining = 1; h.store.state.adBusy = false; h.store.state.adMock = null; h.store.state.shifting = false;
      h.render(3000); near(c.position, position, '阻断结束不补算自动位移');
    }
  }
});

test('v147: reduced motion不自动轮播，动态启用也停转；手动选包和吸附仍可用', async t => {
  const original = global.matchMedia;
  let reduced = true;
  global.matchMedia = () => ({ matches: reduced });
  t.after(() => { if (original === undefined) delete global.matchMedia; else global.matchMedia = original; });
  const h = await harness(); h.enter(); assert.equal(h.store.state.packCarousel.auto, null);
  h.frame(5000); assertCentered(h, 0); assert.equal(h.busy(), false); assert.equal(h.frames.size, 0);
  const p = h.pointOf(h.zone('pack-option'));
  h.start(p); h.move({ x: p.x - 120, y: p.y }, 300); h.end({ x: p.x - 120, y: p.y }, 150);
  h.frame(130); assert.equal(h.busy(), true); h.frame(h.store.state.packCarousel.snap.ms - 130); assertCentered(h, 1);
  h.tap(h.zone('pack-pick-back')); reduced = false; h.render(); h.tap(h.zone('series')); startDemoRotation(h); h.frame(400);
  const position = h.store.state.packCarousel.position;
  reduced = true; h.frame(4000); h.frame(4000);
  near(h.store.state.packCarousel.position, position, '动态减弱动效也冻结最新画面');
  assert.equal(h.store.state.packCarousel.auto, null); assert.equal(h.frames.size, 0);
});

test('v147: 完播后慢数据补齐期间不自动转，领奖结束的新选包页保持静止', async t => {
  const h = await harness(), api = require('../game/js/api.js'), originalGet = api.get;
  let release;
  h.store.state.offer = [];
  api.get = (url, data) => url === '/api/draw/today' ? new Promise(resolve => {
    release = () => resolve(originalGet(url, data));
  }) : originalGet(url, data);
  t.after(() => { api.get = originalGet; });
  const watching = h.store.watchAdForQuota({ mockDelayMs: 0 }); await h.flush();
  assert.ok(release, '已进入慢数据等待'); assert.equal(h.store.stage(), 'packPick');
  assert.equal(h.store.state.adBusy, true);
  h.frame(3000); h.frame(3000);
  near(h.store.state.packCarousel.position, 0, '领奖等待期间停转'); assert.equal(h.busy(), false);
  release(); const result = await watching;
  assert.equal(result.ok, true); assert.equal(h.store.state.adBusy, false);
  h.render(9000); assert.equal(h.busy(), false); assertCentered(h, 0);
  assert.equal(h.draws().length, 0); assert.equal(h.store.state.quota.remaining, 2);
});

test('v147: 全流程点卡包→静止选包→滑动→中间撕包→短白闪→滑出→单卡逐张揭晓', async () => {
  for (const count of [1, 3]) {
    const h = await harness(); h.enter();
    if (count > 1) { await h.store.watchAdForQuota({ mockDelayMs: 0 }); await h.store.watchAdForQuota({ mockDelayMs: 0 }); h.render(); }
    h.frame(9000); near(h.store.state.packCarousel.position, 0, '静置时选包编号不变');
    let p = h.pointOf(h.zone('pack-option'));
    h.start(p); h.move({ x: p.x - 130, y: p.y }, 300); h.end({ x: p.x - 130, y: p.y }, 150);
    h.settle(); assertCentered(h, 1); h.tap(h.zone('pack-option'));
    assert.equal(h.store.stage(), count > 1 ? 'quantity' : 'opening');
    if (count > 1) { assert.equal(h.store.state.drawCount, 3); h.tap(h.zone('draw-count-confirm')); }
    assert.equal(h.store.stage(), 'opening'); assert.equal(h.draws().length, 0);
    h.render(h.pack.OPEN_MS); assert.equal(h.store.stage(), 'tear');
    const packet = h.pack.tearRect(h.layout.contentTop(h.vp), h.vp);
    p = { x: packet.x + 10, y: packet.y + packet.h / 2 };
    const end = { x: p.x + packet.w * .78, y: p.y };
    h.start(p); h.move(end, 180); h.end(end, 0);
    assert.ok(h.store.state.anim.doneAt, '真实横划撕通'); assert.equal(h.draws().length, 0);
    const doneAt = h.store.state.anim.doneAt;
    h.render(14); assert.equal(h.store.stage(), 'tearFinish');
    assert.ok(h.flashPaint.some(p => p.alpha > .8), '曝光峰值短促而明确');
    assert.ok(h.packets.length > 0, '闪光期间包体继续绘制');
    assert.ok(h.flashPaint.filter(p => p.rect).every(p => p.rect[2] <= 2 && p.rect[3] <= 2), '局部渐变光晕不填充整屏');
    h.render(18);
    assert.equal(h.flashes.length, 1, '撕通后立即有一次白闪');
    near(h.flashes[0].p, 32 / 115, '主闪使用 115ms 真实时间');
    assert.ok(h.flashPaint.some(p => p.alpha > 0.6 && p.stops.some(s => s.at === 0 && s.color === 'rgba(255,255,255,1)')), '短曝光后快速收光');
    assert.deepEqual(h.faces, [], '白闪时尚未揭晓'); assert.equal(h.backs.length, 0, '白闪先于滑出');
    h.render(115 - 32); assert.equal(h.flashes.length, 0, '115ms内收光');
    assert.deepEqual(h.faces, [], '只滑出卡背，不提前揭晓角色');
    assert.equal(h.backs.length, 0);
    h.render(11); assert.ok(h.backs.length > 0, '125ms后立即从包口滑出，交接小于一帧');
    const first = h.backs.at(-1); h.render(400);
    assert.ok(h.backs.at(-1).y < first.y, '卡背持续向上滑出'); assert.equal(h.flashes.length, 0);
    assert.equal(h.draws().length, 0, '撕包完成段结束前不扣次');
    h.render(doneAt + h.store.state.anim.finishMs - h.time()); await h.flush();
    assert.equal(h.store.stage(), 'reveal'); assert.equal(h.draws().length, count);
    const results = h.store.state.revealDraws.slice(), quota = structuredClone(h.store.state.quota);
    assert.equal(results.length, count);
    for (let i = 0; i < count; i++) {
      h.render(count > 1 ? 5000 : 500);
      assert.equal(h.store.stage(), 'reveal'); assert.equal(h.store.state.revealIndex, i, '等待不能跳张');
      assert.equal(h.store.state.draw, results[i], '按抽取结果顺序揭晓');
      assert.deepEqual(h.faces, [results[i].role.id], '实际画面仅绘制当前一张角色卡');
      assert.equal(h.backs.length, 0); assert.equal(h.flashes.length, 0, '白闪不遮揭晓卡');
      if (i < count - 1) { h.at(() => h.store.finishReveal()); assert.equal(h.store.stage(), 'reveal', '未逐张确认不能提前结束'); }
      h.tap(h.zone('reveal-continue'));
      assert.equal(h.store.stage(), i < count - 1 ? 'reveal' : '', '下一张才推进，最后确认才结束');
      assert.deepEqual(h.store.state.quota, quota); assert.equal(h.draws().length, count, '逐张不重复抽取/扣次');
    }
    assert.deepEqual(h.store.state.revealDraws, []); assert.equal(h.store.state.draw, results.at(-1));
  }
});

test('v147: PAG完成段同样先短白闪再滑出，收光后揭晓卡不被白闪遮挡', async t => {
  const h = await harness(); h.enter(); h.tap(h.zone('pack-option')); h.render(h.pack.OPEN_MS);
  h.at(() => h.store.openPack());
  const anim = { ...h.store.state.anim, kind: 'tearFinish', finishMode: 'pag', finishMs: 2200 };
  const pagTear = require('../game/js/pag-tear.js'), original = pagTear.paint;
  // 只替换原生 PAG 像素输出，执行真实 PAG 分支的包口/卡片/闪白叠画。
  pagTear.paint = () => true; t.after(() => { pagTear.paint = original; });
  const paintPag = () => {
    for (const a of [h.flashes, h.flashPaint, h.faces, h.backs]) a.length = 0;
    h.at(() => h.packview.render(h.vp, { ...h.store.state, anim }));
  };
  h.render(14); paintPag();
  assert.ok(h.flashPaint.some(p => p.alpha > .8), 'PAG 使用相同曝光峰值');
  h.render(18); paintPag();
  assert.equal(h.flashes.length, 1);
  near(h.flashes[0].p, 32 / 115, 'PAG 与 Canvas 共享 115ms 主闪');
  assert.ok(h.flashPaint.some(p => p.alpha > 0.6 && p.stops.some(s => s.color === 'rgba(255,255,255,1)')));
  assert.equal(h.backs.length, 0); assert.deepEqual(h.faces, []);
  h.render(83); paintPag(); assert.equal(h.flashes.length, 0); assert.equal(h.backs.length, 0);
  h.render(11); paintPag(); assert.equal(h.flashes.length, 0); assert.ok(h.backs.length > 0);
  h.render(500); paintPag(); assert.equal(h.flashes.length, 0); assert.deepEqual(h.faces, []);
});

test('v149 slide starts at the mouth at 125ms and lasts 820ms regardless of completion duration', () => {
  const flow = require('../game/js/pack-flow.js'), packet = {x: 90, y: 220, w: 195, h: 390};
  for (const finishMs of [1500, 2200]) {
    const out = {};
    for (const ms of [0, 115, 125]) assert.equal(flow.sampleSlide(out, 0, 3, ms / finishMs, packet, finishMs).opacity, 0);
    flow.sampleSlide(out, 0, 3, 126 / finishMs, packet, finishMs);
    assert.equal(out.opacity, 1);
    assert.ok(Math.abs(out.y - (packet.y + packet.h * (46.5 / 278))) < 4, 'card appears at the physical mouth with no concealed travel delay');
    const firstY = out.y;
    for (let i = 0; i < 3; i++) {
      const start = 125 + i * 60;
      assert.equal(flow.sampleSlide(out, i, 3, (start - 1) / finishMs, packet, finishMs).opacity, 0);
      assert.equal(flow.sampleSlide(out, i, 3, (start + 1) / finishMs, packet, finishMs).opacity, 1);
      flow.sampleSlide(out, i, 3, (start + 819) / finishMs, packet, finishMs);
      const beforeEndY = out.y;
      flow.sampleSlide(out, i, 3, (start + 820) / finishMs, packet, finishMs);
      const endY = out.y;
      assert.ok(endY <= beforeEndY && endY < firstY);
      near(flow.sampleSlide(out, i, 3, (start + 900) / finishMs, packet, finishMs).y, endY, '滑出完成后停稳');
    }
  }
});


test('v147 vertical tear gesture stays sealed; a new horizontal swipe completes the same pouch', async () => {
  const h = await harness(); h.enter(); h.tap(h.zone('pack-option')); h.render(h.pack.OPEN_MS);
  const packet = h.pack.tearRect(h.layout.contentTop(h.vp), h.vp);
  const p = {x: packet.x + packet.w / 2, y: packet.y + packet.h / 2};
  h.start(p); h.move({x: p.x + 2, y: p.y - 170}, 100); h.end({x: p.x + 2, y: p.y - 170});
  assert.equal(h.store.stage(), 'tear'); assert.equal(h.store.state.anim.p, 0); assert.equal(h.draws().length, 0);
  h.start(p); h.move({x: p.x - 170, y: p.y}, 100); h.end({x: p.x - 170, y: p.y}); h.render(32);
  assert.equal(h.store.stage(), 'tearFinish'); assert.equal(h.store.state.anim.tearDirection, -1);
});
