const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '..');

function harness(width = 640, height = 900) {
  const root = path.join(ROOT, 'game') + path.sep;
  for (const key of Object.keys(require.cache)) if (key.startsWith(root)) delete require.cache[key];
  const listeners = {}, frames = new Map();
  let nextFrame = 0;
  function canvas() {
    const ctx = new Proxy({globalAlpha: 1, font: '12px sans-serif',
      measureText: s => ({width: String(s).length * 12}),
      createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}),
    }, {get: (o, k) => k in o ? o[k] : () => {}});
    return {width: 1, height: 1, getContext: () => ctx};
  }
  const screen = Object.assign(canvas(), {focus() {}, setPointerCapture() {}, releasePointerCapture() {},
    getBoundingClientRect: () => ({left: 100, top: 50, width, height}),
    addEventListener(name, fn) { (listeners[name] ||= []).push(fn); },
  });
  const bridge = vm.createContext({URL, devicePixelRatio: 2, navigator: {platform: 'Web'},
    location: {href: 'http://preview.test/'}, document: {addEventListener() {}},
    window: {addEventListener() {}},
    requestAnimationFrame(fn) { const id = ++nextFrame; frames.set(id, fn); return id; },
    cancelAnimationFrame(id) { frames.delete(id); },
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'web/wx-bridge.js'), 'utf8').replace('export function', 'function'), bridge);
  bridge.installWechatBridge({canvas: screen, surface: {clientWidth: width, clientHeight: height}, api: {}, persistStorage: false});
  // Keep the real browser input bridge and use the existing native canvas adapter for rendering.
  const wx = bridge.wx;
  wx.createOffscreenCanvas = canvas;
  wx.createImage = () => ({width: 750, height: 1125, set src(value) { this.onload(); }});
  const env = require('../game/js/env.js');
  env.setWx(wx); env.refreshMetrics();
  const app = require('../game/js/app.js'), store = require('../game/js/store.js');
  const view = require('../game/js/render.js'), roles = require('../game/js/catalog.js').roles();
  wx.onTouchStart(app.onTouchStart); wx.onTouchMove(app.onTouchMove); wx.onTouchEnd(app.onTouchEnd);
  app.setCanvas(screen);
  Object.assign(store.state, {status: 'ready', date: '2027-01-02', tab: 'fusion', anim: {kind: ''},
    fusionRoleId: roles[1].id, collection: {loading: false, cards: roles.map(r => ({...r, owned: true, times: 1}))}});
  function paint() { app.render(); }
  const card = () => { paint(); return view.renderFusion(env.viewport(), store.state).zones.find(z => z.id === 'fusion-card'); };
  const event = (name, x, y, id = 1) => {
    for (const fn of listeners[name] || []) fn({clientX: x + 100, clientY: y + 50, pointerId: id,
      pointerType: 'mouse', button: 0, preventDefault() {}});
  };
  function gesture(dx, dy = 0, options = {}) {
    const z = card(), k = env.scale(), x = (z.rect.x + z.rect.w / 2) * k, y = (z.rect.y + z.rect.h / 2) * k;
    const mouse = options.mouse, start = mouse ? 'mousedown' : 'pointerdown';
    event(start, x, y);
    if (!options.releaseOnly) event(mouse ? 'mousemove' : 'pointermove', x + dx, y + dy);
    event(options.cancel ? 'pointercancel' : mouse ? 'mouseup' : 'pointerup', x + dx, y + dy, options.secondary ? 2 : 1);
    paint();
  }
  paint();
  return {app, store, env, roles, view, card, gesture, paint, event};
}

test('#209: preview search uses a compact single row; the journal returns to five editable rows', () => {
  const elements = new Map();
  const element = selector => {
    if (!elements.has(selector)) elements.set(selector, {addEventListener() {}, querySelector: element, showModal() {}, close() {}});
    return elements.get(selector);
  };
  const source = fs.readFileSync(path.join(ROOT, 'web/main.js'), 'utf8');
  const context = vm.createContext({document: {querySelector: element}, requestAnimationFrame() {}});
  vm.runInContext(source.slice(source.indexOf('const canvas'), source.indexOf('// 构建单独')) + '\nthis.openPreviewModal = openModal;', context);
  context.openPreviewModal({title: '搜索图鉴', content: '雅典娜'});
  const input = element('#note-input');
  assert.equal(input.rows, 1); assert.equal(input.maxLength, 40); assert.equal(input.value, '雅典娜');
  const css = fs.readFileSync(path.join(ROOT, 'web/style.css'), 'utf8');
  const single = css.match(/textarea\[rows=["']1["']\]\s*\{([^}]+)\}/)?.[1];
  assert.ok(single, 'single-row textarea overrides the journal minimum height');
  for (const property of ['height', 'min-height', 'max-height']) {
    const value = single.match(new RegExp('(?:^|;)\\s*' + property + ':\\s*(\\d+)px'))?.[1];
    assert.ok(Number(value) >= 40 && Number(value) <= 48, property + ' keeps the search field at one touch-friendly row');
  }
  assert.match(single, /resize:\s*none/);
  context.openPreviewModal({title: '今日手记', content: '第一行\n第二行'});
  assert.equal(input.rows, 5); assert.equal(input.maxLength, 200);
  assert.match(css, /textarea\s*\{[^}]*min-height:\s*110px/);
});

for (const [width, height] of [[320, 568], [375, 812], [390, 844], [640, 900], [640, 960]]) {
  for (const mouse of [false, true]) test('#210/#197: two 100px ' + (mouse ? 'legacy mouse' : 'pointer') + ' drags switch consecutive cards at ' + width + 'x' + height, () => {
    const h = harness(width, height), inventory = JSON.stringify(h.store.state.fusion);
    h.gesture(-100, 3, {mouse});
    assert.equal(h.store.state.fusionRoleId, h.roles[2].id, 'first drag advances one card');
    h.gesture(-100, -3, {mouse});
    assert.equal(h.store.state.fusionRoleId, h.roles[3].id, 'second drag advances one more card');
    h.gesture(100, 0, {mouse});
    assert.equal(h.store.state.fusionRoleId, h.roles[2].id, 'reverse drag returns one card');
    assert.equal(h.store.state.fusionSwipeOffset, 0);
    assert.equal(JSON.stringify(h.store.state.fusion), inventory, 'selection never changes materials or effects');
  });
}

test('#210: release coordinates commit a desktop drag even without a delivered move frame', () => {
  const h = harness();
  h.gesture(-100, 0, {releaseOnly: true});
  assert.equal(h.store.state.fusionRoleId, h.roles[2].id);
});

for (const kind of ['jitter', 'short', 'vertical', 'cancelled', 'secondary']) test('#210: ' + kind + ' gesture cannot switch or consume materials', () => {
  const h = harness(), inventory = JSON.stringify(h.store.state.fusion);
  h.gesture(kind === 'jitter' ? -8 : kind === 'short' ? -30 : -100, kind === 'vertical' ? 160 : 0,
    {cancel: kind === 'cancelled', secondary: kind === 'secondary'});
  assert.equal(h.store.state.fusionRoleId, h.roles[1].id);
  assert.equal(JSON.stringify(h.store.state.fusion), inventory);
});

test('#210: first/last card stay bounded and the Today swipe thresholds remain unchanged', () => {
  const h = harness();
  h.store.selectFusionRole(h.roles[0].id); h.gesture(100);
  assert.equal(h.store.state.fusionRoleId, h.roles[0].id);
  h.store.selectFusionRole(h.roles.at(-1).id); h.gesture(-100);
  assert.equal(h.store.state.fusionRoleId, h.roles.at(-1).id);
  assert.equal(h.app.shouldCommitSwipe(75, 0), false);
  assert.equal(h.app.shouldCommitSwipe(76, 0), true);
  assert.equal(h.app.shouldEngageSwipe(13, 0, true), false);
  assert.equal(h.app.shouldEngageSwipe(14, 0, true), true);
});
