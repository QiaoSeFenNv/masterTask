const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function harness(offscreen = true) {
  const root = path.resolve(__dirname, '../game/js') + path.sep;
  for (const key of Object.keys(require.cache)) if (key.startsWith(root)) delete require.cache[key];
  const canvases = [];
  function canvas(width = 375, height = 812) {
    const images = [], texts = [], stack = [];
    const ctx = new Proxy({globalAlpha: 1, font: '12px sans-serif',
      save() { stack.push({globalAlpha: this.globalAlpha, font: this.font}); },
      restore() { Object.assign(this, stack.pop()); },
      measureText: s => ({width: String(s).length * 7}),
      createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}),
      drawImage(image) { images.push(image); }, fillText(text) { texts.push(String(text)); },
    }, {get: (o, k) => k in o ? o[k] : () => {}});
    const result = {width, height, images, texts, getContext: () => ctx};
    canvases.push(result); return result;
  }
  const env = require('../game/js/env.js');
  const info = () => ({windowWidth: 375, windowHeight: 812, pixelRatio: 1, safeArea: {top: 20, bottom: 792}});
  env.setWx({getWindowInfo: info, getSystemInfoSync: info,
    createImage() { return {width: 750, height: 1125, set src(value) {this.source = value; this.onload();}}; },
    ...(offscreen ? {createOffscreenCanvas: o => canvas(o.width, o.height)} : {createCanvas: () => canvas()})});
  env.refreshMetrics();
  const screen = canvas(); require('../game/js/draw.js').init(screen);
  const store = require('../game/js/store.js'), assets = require('../game/js/assets.js');
  const packet = require('../game/js/packet-surface.js'), consumed = [], paintPacket = packet.draw;
  packet.draw = (c, image, ...args) => { consumed.push(image); return paintPacket(c, image, ...args); };
  const base = {width: 512, height: 1024}, back = {width: 512, height: 1024};
  assets.setPackSurface('joy', base, back);
  return {store, assets, base, back, screen, canvases, consumed, env,
    view: require('../game/js/packview.js'), animation: require('../game/js/animation.js'),
    print: require('../game/js/pack-print.js'), flow: require('../game/js/pack-flow.js')};
}

for (const offscreen of [true, false]) test('#176: all selected sleeves survive opening, tearing and both completion modes, offscreen=' + offscreen, () => {
  const h = harness(offscreen);
  for (let index = 0; index < 20; index++) {
    Object.assign(h.store.state, {status: 'ready', tab: 'today', anim: {kind: 'packPick', series: 'joy'},
      quota: {remaining: 1}, packCarousel: h.flow.createCarousel(index)});
    h.animation.withTime(1000, () => h.store.choosePack(index));
    assert.equal(h.store.state.anim.packIndex, index);
    const selected = h.assets.pack('joy', index);
    assert.notEqual(selected, h.base, 'opening receives the selected print rather than the default blue face');
    assert.ok(selected.texts.includes(h.print.variantOf(index).name + ' · 每日角色'));
    assert.equal(selected._pack3dBack, h.back);
    assert.equal(h.assets.pack('joy'), h.base, 'picker base is never overwritten by a previous selection');
    const before = h.canvases.length;
    assert.equal(h.assets.pack('joy', index), selected);
    assert.equal(h.canvases.length, before, 'no per-frame surface allocation');
    function paint(time) {
      h.consumed.length = 0;
      h.animation.withTime(time, () => h.view.render(h.env.viewport(), h.store.state));
      assert.ok(h.consumed.includes(selected), 'real packet painter consumes the selected print in every stage');
    }
    paint(1100);
    h.store.enterTear();
    assert.equal(h.store.state.anim.packIndex, index, 'enterTear keeps the physical slot');
    paint(1700); h.store.state.anim.p = .45; paint(1750);
    h.animation.withTime(1800, () => h.store.openPack());
    h.store.enterTearFinish(index % 2 ? 'pag' : 'fallback', 2200);
    assert.equal(h.store.state.anim.packIndex, index); paint(2000);
    assert.equal(h.assets.pack('joy', index), selected);
  }
});

test('#176: a newly baked shared face invalidates the selected print without losing its sleeve', () => {
  const h = harness(), first = h.assets.pack('joy', 9);
  const replacement = {width: 512, height: 1024};
  h.assets.setPackSurface('joy', replacement, h.back);
  const second = h.assets.pack('joy', 9);
  assert.notEqual(second, first);
  assert.ok(second.texts.includes(h.print.variantOf(9).name + ' · 每日角色'));
  assert.ok(second.images.includes(replacement));
});

function preview(h, enabled) {
  const elements = new Map(), subscribers = [], apiOptions = [], bridgeOptions = [];
  const element = id => {
    if (!elements.has(id)) elements.set(id, {textContent: '', setAttribute() {}, close() {}, addEventListener() {}});
    return elements.get(id);
  };
  h.store.state.status = 'loading';
  h.store.subscribe = fn => { subscribers.push(fn); return () => {}; };
  const source = fs.readFileSync(path.resolve(__dirname, '../web/main.js'), 'utf8').replace(/^import .*;$/gm, '');
  vm.runInNewContext(source, {
    URL, location: {href: 'http://preview.test/' + (enabled ? '?test=athena3d' : '')},
    document: {querySelector: element}, window: {addEventListener() {}},
    ResizeObserver: class {observe() {}}, previewCatalog: require('../shared/roles.json'),
    createPreviewAPI(roles, options) { apiOptions.push(options); return {reset() {}}; },
    installWechatBridge(options) { bridgeOptions.push(options); }, installPack3DHost: () => ({}),
    requireGame(name) {
      if (name === 'js/app.js') return {start: () => ({store: h.store, render() {
        h.view.render(h.env.viewport(), h.store.state);
        require('../game/js/render.js').renderSheet(h.env.viewport(), h.store.state);
      }})};
      return require('../game/' + name);
    },
  });
  const ready = () => { h.store.state.status = 'ready'; for (const fn of subscribers) fn(h.store.state); };
  return {apiOptions, bridgeOptions, ready};
}

test('#141: preview test URL opens the production Athena effect viewer from empty inventory without a draw', () => {
  const h = harness(), render = require('../game/js/render.js');
  const beforeQuota = JSON.stringify(h.store.state.quota), beforeDraws = JSON.stringify(h.store.state.drawsToday);
  const p = preview(h, true); p.ready();
  assert.equal(h.store.state.selected?.id, 'athena');
  assert.equal(h.store.state.selected.owned, true);
  assert.equal(h.store.state.fusion.roles.athena.effect, 1);
  assert.equal(render.cardViewer.snapshot().open, true);
  assert.equal(render.cardViewer.snapshot().roleId, 'athena');
  assert.equal(render.cardViewer.snapshot().athenaFx, true, 'the real effect renderer is active, not a locked back');
  assert.equal(render.cardViewer.snapshot().tier, 3);
  assert.equal(p.apiOptions[0].storage, null, 'fixture API cannot persist progress');
  assert.equal(p.bridgeOptions[0].persistStorage, false, 'fixture inventory cannot touch normal preview storage');
  assert.equal(JSON.stringify(h.store.state.quota), beforeQuota);
  assert.equal(JSON.stringify(h.store.state.drawsToday), beforeDraws);
  assert.ok(fs.readFileSync(path.resolve(__dirname, '../web/index.html'), 'utf8').includes('href="./?test=athena3d"'));
});

test('#141: normal preview keeps empty Athena inventory and the locked-card rule', () => {
  const h = harness(), p = preview(h, false); p.ready();
  assert.equal(h.store.state.selected, null);
  assert.equal(h.store.state.fusion.roles.athena, undefined);
  assert.notEqual(p.bridgeOptions[0].persistStorage, false);
  assert.notEqual(p.apiOptions[0]?.storage, null);
  const render = require('../game/js/render.js');
  h.store.state.selected = {...require('../shared/roles.json').roles.find(r => r.id === 'athena'), owned: false};
  assert.equal(render.cardViewer.open(h.store.state), false);
});

test('#141: isolated wx bridge neither reads nor changes ordinary preview storage', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../web/wx-bridge.js'), 'utf8').replace('export function', 'function');
  const calls = [], saved = new Map([['roles.web.wx.roles.fusion.v1', 'ordinary inventory']]);
  const element = () => ({style: {}, addEventListener() {}, getBoundingClientRect: () => ({left: 0, top: 0, width: 375, height: 812})});
  const context = vm.createContext({URL, location: {href: 'http://preview.test/?test=athena3d'},
    document: {addEventListener() {}, createElement: element}, window: {addEventListener() {}},
    localStorage: {getItem(k) { calls.push('get'); return saved.get(k); }, setItem(k, v) {calls.push('set'); saved.set(k, v);},
      removeItem(k) {calls.push('remove'); saved.delete(k);}},
  });
  vm.runInContext(source, context);
  context.installWechatBridge({canvas: element(), surface: element(), api: {}, persistStorage: false});
  assert.equal(context.wx.getStorageSync('roles.fusion.v1'), '', 'ordinary inventory is not visible in the test session');
  context.wx.setStorageSync('roles.fusion.v1', 'test inventory');
  assert.equal(context.wx.getStorageSync('roles.fusion.v1'), 'test inventory');
  context.wx.removeStorageSync('roles.fusion.v1');
  assert.equal(context.wx.getStorageSync('roles.fusion.v1'), '');
  assert.deepEqual(calls, []);
  assert.equal(saved.get('roles.web.wx.roles.fusion.v1'), 'ordinary inventory');
  context.installWechatBridge({canvas: element(), surface: element(), api: {}});
  assert.equal(context.wx.getStorageSync('roles.fusion.v1'), 'ordinary inventory', 'normal preview retains persistent storage');
});
