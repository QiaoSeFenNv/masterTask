const test = require('node:test');
const assert = require('node:assert/strict');
const animation = require('../game/js/animation.js');
const assets = require('../game/js/assets.js');
const draw = require('../game/js/draw.js');
const env = require('../game/js/env.js');
const motion = require('../game/js/pack-motion.js');
const view = require('../game/js/packview.js');
const pagTear = require('../game/js/pag-tear.js');
const role = require('../game/data/roles.js').roles.find(r => r.id === 'athena');

// Record the screen-space result of the actual Canvas renderer, including
// parent transforms and opacity. Do not infer the result from the easing math.
function capture(t, { count = 1, collected = count, reduced = false, height = 812, fullPage = false, artAt = 0 } = {}) {
  const info = () => ({ windowWidth: 375, windowHeight: height, pixelRatio: 1, safeArea: { top: 20, bottom: height } });
  env.setWx({ getWindowInfo: info, getSystemInfoSync: info });
  env.refreshMetrics();
  const back = { width: 600, height: 900 }, face = { width: 617, height: 1080 };
  t.mock.method(assets, 'cardBack', () => back);
  t.mock.method(assets, 'role', id => id === role.id && animation.now() >= 3200 + artAt ? face : null);
  t.mock.method(assets, 'preloadRole', id => id === role.id && animation.now() >= 3200 + artAt ? face : null);
  t.mock.method(assets, 'peekRole', id => id === role.id && animation.now() >= 3200 + artAt ? face : null);
  t.mock.method(motion, 'reduced', () => reduced);
  let frame, path, matrix = [1, 1, 0, 0];
  const stack = [];
  const gradient = () => ({ stops: [], addColorStop(...stop) { this.stops.push(stop); } });
  const point = (x, y) => [x * matrix[0] + matrix[2], y * matrix[1] + matrix[3]];
  const ctx = new Proxy({
    globalAlpha: 1, createLinearGradient: gradient, createRadialGradient: gradient,
    measureText: s => ({ width: String(s).length * 6 }),
    save() { stack.push([matrix.slice(), this.globalAlpha, this.fillStyle]); },
    restore() { [matrix, this.globalAlpha, this.fillStyle] = stack.pop(); },
    setTransform(a,b,c,d,e,f) { matrix = [a,d,e,f]; },
    scale(x,y) { matrix[0] *= x; matrix[1] *= y; },
    translate(x,y) { [matrix[2],matrix[3]] = point(x,y); },
    beginPath() { path = []; },
    moveTo(x,y) { path.push(point(x,y)); }, lineTo(x,y) { path.push(point(x,y)); },
    fill() {
      if (this.fillStyle === '#8d805e') frame.edge = this.globalAlpha;
      if (path.length > 90) frame.profiles.push(path);
    },
    fillRect(x,y,w,h) {
      if (w === 375 && h > 250) frame.background.push([this.fillStyle.stops, this.globalAlpha, y, h]);
    },
    fillText(s) { frame.labels[s] = this.globalAlpha; },
    drawImage(img, ...args) {
      if (img !== back && img !== face) return;
      const [x,y,w,h] = args.slice(-4);
      frame.cards.push({ side: img === back ? 'back' : 'face', center: point(x+w/2, y+h/2),
        w: w * matrix[0], h: h * matrix[1], alpha: this.globalAlpha });
    },
  }, { get: (obj, k) => k in obj ? obj[k] : () => {} });
  const canvas = { width: 375, height, getContext: () => ctx };
  draw.init(canvas);
  const state = { status: 'ready', tab: 'today', drawCount: count, draw: { role, date: '2026-12-30' },
    revealDraws: Array(collected).fill({ role }), offer: [role], scroll: 0 };
  const tear = { kind: 'tearFinish', series: 'joy', doneAt: 1000, finishMs: 2200, p: 1, finishMode: 'pag' };
  const reveal = { kind: 'reveal', series: 'joy', at: 3200, count: collected, extracted: true };
  t.mock.method(pagTear, 'paint', c => { frame.fibres = c.globalAlpha; });
  return function sample(ms, anim = ms < 0 ? tear : reveal) {
    frame = { cards: [], labels: {}, edge: 0, profiles: [], fibres: 0, background: [] };
    state.anim = anim;
    if (fullPage) {
      Object.assign(require('../game/js/store.js').state, state);
      require('../game/js/app.js').render(reveal.at + ms);
    } else {
      animation.withTime(reveal.at + ms, () => view.render(env.viewport(), state));
    }
    assert.equal(stack.length, 0);
    assert.equal(ctx.globalAlpha, 1);
    return frame;
  };
}

test('151 揭晓页头和日期随翻面渐入', t => {
  const sample = capture(t, { fullPage: true });
  for (const [ms, opacity] of [[0, 0], [120, .5], [240, 1]]) {
    const { labels } = sample(ms);
    assert.equal(labels['今日角色'], opacity);
    assert.equal(labels['日期 12 / 30'], opacity);
  }
});

for (const options of [{count: 1}, {count: 3}, {count: 3, collected: 1, height: 568}]) {
  test('151 撕包末帧与揭晓首帧同位置、同尺寸、同底色 ' + JSON.stringify(options), t => {
    const sample = capture(t, options);
    assert.equal(sample(-120).fibres, 1);
    assert.equal(sample(-60).fibres, .5);
    const last = sample(-1), start = sample(0);
    assert.ok(last.fibres < .001);
    assert.equal(last.cards.length, options.count);
    assert.equal(start.cards.length, last.cards.length);
    assert.equal(last.background[0][0][0][1], '#fffdf9');
    assert.deepEqual(start.background, last.background);
    last.cards.forEach((card, i) => {
      const next = start.cards[i];
      assert.equal(next.side, 'back');
      assert.equal(next.alpha, 1);
      for (const key of ['w', 'h']) assert.ok(Math.abs(next[key] - card[key]) < .001);
      card.center.forEach((v,j) => assert.ok(Math.abs(next.center[j] - v) < .001));
    });
    for (const card of sample(60).cards.slice(0, -1)) assert.equal(card.alpha, .5);
    assert.equal(sample(120).cards.length, 0);
  });
}

test('151 逐帧检查卡背收窄、纸边、正面展开及眉标避让', t => {
  const sample = capture(t);
  const first = sample(0);
  let previous = first.cards[0].w, ratio = previous / first.cards[0].h;
  for (let ms = 0; ms <= 260; ms++) {
    const frame = sample(ms), card = frame.cards[0];
    assert.deepEqual(frame.background, first.background);
    if (ms <= 120) assert.equal(frame.labels['今天你是' + role.name], 0);
    if (ms < 240) assert.equal(frame.labels['今日揭晓'], 0);
    if (ms === 120) {
      assert.equal(frame.cards.length, 0);
      assert.equal(frame.edge, 1);
      previous = ratio = 0;
      continue;
    }
    assert.equal(card.side, ms < 120 ? 'back' : 'face');
    assert.ok(card.alpha + frame.edge >= .99);
    assert.ok(Math.abs(card.center[0] - 187.5) < .001);
    if (Math.abs(ms - 120) === 1) assert.ok(card.w < 5 && frame.edge > .9);
    assert.ok(Math.abs(card.w - previous) < 5, '相邻毫秒卡宽突变 ' + ms);
    // The card grows as it settles. Its aspect ratio isolates the turn.
    const projected = card.w / card.h;
    assert.ok(ms < 120 ? projected <= ratio + 1e-9 : projected >= ratio - 1e-9);
    ratio = projected;
    previous = card.w;
  }
  assert.ok(sample(440).labels['今日揭晓'] > .9);
});

test('151 减少动态时卡背原位过渡到正面，不转成窄边', t => {
  const sample = capture(t, { reduced: true });
  assert.deepEqual(sample(0).cards.map(c => c.side), ['back']);
  let alpha = 0;
  for (let ms = 16; ms < 240; ms += 16) {
    const { cards, edge } = sample(ms);
    assert.equal(edge, 0);
    assert.deepEqual(cards.map(c => c.side), ['back', 'face']);
    assert.equal(cards[0].w, cards[1].w);
    assert.ok(cards[1].alpha > alpha && cards[1].alpha < 1);
    alpha = cards[1].alpha;
  }
  assert.deepEqual(sample(240).cards.map(c => c.side), ['face']);
});

test('171 迟到的角色图就绪前保留卡背，就绪后走完整翻面', t => {
  const sample = capture(t, { artAt: 160 });
  const waiting = sample(144);
  assert.deepEqual(waiting.cards.map(c => c.side), ['back']);
  assert.equal(waiting.labels['卡面加载中…'], 1);
  assert.equal(waiting.labels['今天你是' + role.name], undefined);
  assert.deepEqual(sample(160).cards.map(c => c.side), ['back']);
  const ready = sample(240);
  assert.deepEqual(ready.cards.map(c => c.side), ['face']);
  assert.equal(ready.cards[0].alpha, 1);
});

test('151 未撕卡包经过 90° 时侧壁连续', t => {
  const sample = capture(t);
  const profile = flipP => sample(0, { kind: 'tear', series: 'joy', p: 0, flipP }).profiles[0];
  const mid = profile(.5);
  assert.ok(mid && mid.length > 90);
  for (const p of [.499, .501]) {
    const adjacent = profile(p);
    assert.equal(adjacent.length, mid.length);
    mid.forEach(([x,y], i) => assert.ok(Math.hypot(adjacent[i][0]-x, adjacent[i][1]-y) < .05));
  }
});
