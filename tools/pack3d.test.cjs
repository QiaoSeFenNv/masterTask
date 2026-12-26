const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createPackScene} = require('../game/js/pack3d-scene.js');
const {createPack3DFlow} = require('../game/js/pack3d-flow.js');
const ROOT = path.resolve(__dirname, '..');

async function sceneHarness(options = {}) {
  const THREE = await import('../web/vendor/three/three.module.js');
  const frames = new Map(), selected = [], poses = [];
  let time = 0, next = 0, renders = 0, disposals = 0, broken = false, renderedScene = null;
  class Renderer {
    constructor() { this.capabilities = {getMaxAnisotropy: () => 1}; this.info = {memory: {textures: 0}, render: {calls: 6}}; }
    setPixelRatio(n) { this.ratio = n; } getPixelRatio() { return this.ratio; }
    setClearColor() {} setSize() {}
    render(scene, camera) { if (broken) throw new Error('GPU lost'); renders++; renderedScene = scene; scene.updateMatrixWorld(true); camera.updateMatrixWorld(true); }
    dispose() { disposals++; }
  }
  const context = new Proxy({createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}})}, {get: (o, k) => k in o ? o[k] : () => {}});
  const scene = createPackScene({...THREE, ...(options.three || {}), WebGLRenderer: Renderer}, {}, {
    width: 375, height: 440, createCanvas: () => ({getContext: () => context}), now: () => time,
    requestFrame(fn) { frames.set(++next, fn); return next; }, cancelFrame(id) { frames.delete(id); },
    onSelect: index => selected.push(index), onPose: p => poses.push(p), ...options,
  });
  return {scene, frames, selected, poses, renderedScene: () => renderedScene, broken: () => { broken = true; }, disposals: () => disposals, renders: () => renders,
    frame(ms = 16) { time += ms; const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn(time)); },
    settle() { for (let i = 0; i < 300 && frames.size; i++) this.frame(); },
  };
}

async function realStore() {
  for (const key of Object.keys(require.cache)) if (key.startsWith(path.join(ROOT, 'game/js/'))) delete require.cache[key];
  const env = require('../game/js/env.js');
  const {createPreviewAPI} = await import('../web/preview-api.js');
  const storage = new Map(), draws = [];
  const api = createPreviewAPI(require('../shared/roles.json').roles, {getToday: () => '2026-12-26',
    storage: {getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k)}});
  env.setWx({getStorageSync: k => storage.get(k) ?? '', setStorageSync: (k, v) => storage.set(k, v),
    login: o => o.success({code: '3d-test'}), request(o) {
      if (o.url.endsWith('/api/draw') && o.method === 'POST') draws.push(o);
      queueMicrotask(() => o.success(api.request(o.method || 'GET', o.url, o.data)));
    }});
  const store = require('../game/js/store.js'); await store.loadToday({nowDate: '2026-12-26'});
  return {store, draws};
}
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
function fakeHost(extra = {}) {
  const created = [], shown = [], errors = [];
  const host = {
    now: () => Date.now(), dimensions: () => ({width: 375, height: 440}), reduced: () => false,
    show: value => shown.push(value), onError: e => errors.push(e),
    load: () => options => {
      const state = {position: options.position, index: options.position % 6, auto: options.autoRotate, enabled: options.enabled};
      const scene = {
        options, state, disposed: 0, snapshot: () => state, resize() {},
        setEnabled(value) { state.enabled = value; }, setAuto(value) { state.auto = value; }, setSuspended(value) { state.suspended = value; },
        pointerDown() { state.auto = false; state.dragging = true; options.onPose(state); return true; },
        pointerMove() { state.position = 1; state.index = 1; options.onPose(state); return true; },
        pointerUp(x, y, id, cancelled) { state.dragging = false; options.onPose(state); if (!cancelled && x === 0) options.onSelect(state.index); },
        selectCurrent() { options.onSelect(state.index); }, step() {}, dispose() { this.disposed++; },
      }; created.push(scene); return scene;
    }, ...extra,
  };
  return {host, created, shown, errors};
}

test('v145 shared core has true pillow geometry: only front and half-neighbors remain, no back tops', async () => {
  const h = await sceneHarness({autoRotate: false});
  assert.deepEqual(h.scene.snapshot().packs.filter(p => p.visible).map(p => p.index), [0, 1, 5]);
  const p = h.scene.snapshot().packs; assert.ok(p[0].z > p[1].z && p[0].scale > p[1].scale);
  assert.equal(h.scene.pointerDown(187.5, 220, 1), true); h.scene.pointerUp(187.5, 220, 1);
  assert.deepEqual(h.selected, []); assert.equal(h.scene.snapshot().confirming, true); h.settle();
  assert.deepEqual(h.selected, [0]); h.scene.dispose();
});
test('v145 drag follows pointer and snaps; no click, including release without a move event and vertical cancel', async () => {
  for (const mode of ['move', 'release', 'vertical', 'cancel']) {
    const h = await sceneHarness({autoRotate: false});
    h.scene.pointerDown(187.5, 220, 1);
    if (mode === 'move') { h.scene.pointerMove(20, 220, 1); assert.ok(h.scene.snapshot().position > .8); }
    if (mode === 'vertical') h.scene.pointerMove(187.5, 100, 1);
    h.scene.pointerUp(mode === 'move' || mode === 'release' ? 20 : 187.5, mode === 'vertical' ? 100 : 220, 1, mode === 'cancel');
    h.settle(); assert.deepEqual(h.selected, []); assert.equal(h.scene.snapshot().settling, false);
    assert.equal(h.frames.size, 0); h.scene.dispose();
  }
});
test('v145 side click centers first, selecting while settling is ignored, second center click selects', async () => {
  const h = await sceneHarness({autoRotate: false});
  assert.equal(h.scene.pointerDown(292, 220, 1), true); h.scene.pointerUp(292, 220, 1);
  assert.equal(h.scene.snapshot().settling, true); assert.deepEqual(h.selected, []);
  h.scene.selectCurrent(); assert.deepEqual(h.selected, []); h.settle(); assert.equal(h.scene.snapshot().index, 1);
  h.scene.pointerDown(187.5, 220, 1); h.scene.pointerUp(187.5, 220, 1); h.settle(); assert.deepEqual(h.selected, [1]); h.scene.dispose();
});
test('v145 no auto/selection when disabled; hidden and disposed scenes cancel RAF and cannot reschedule', async () => {
  const h = await sceneHarness(); h.frame(); h.frame(500); assert.ok(h.scene.snapshot().position > 0);
  assert.equal(h.frames.size, 1); h.scene.setSuspended(true); assert.equal(h.frames.size, 0);
  h.scene.setSuspended(false); h.scene.setEnabled(false); h.settle();
  assert.equal(h.scene.snapshot().auto, false); assert.equal(h.scene.pointerDown(187.5, 220, 1), false);
  h.scene.selectCurrent(); assert.deepEqual(h.selected, []);
  h.scene.setEnabled(true); h.scene.step(1); const stale = [...h.frames.values()][0];
  h.scene.dispose(); h.scene.dispose(); assert.equal(h.frames.size, 0); stale(1000);
  h.scene.step(1); h.scene.selectCurrent(); h.scene.resize(300, 400); h.scene.setAuto(true); h.scene.setSuspended(false);
  assert.equal(h.frames.size, 0); assert.equal(h.disposals(), 1);
});
test('v145 render error disposes resources and reports fallback without leaking frames', async () => {
  const errors = [], h = await sceneHarness({onError: e => errors.push(e.message)});
  h.broken(); h.frame(); assert.deepEqual(errors, ['GPU lost']); assert.equal(h.frames.size, 0); assert.equal(h.disposals(), 1);
});
test('v145 real store: packPick enters 3D, center select enters opening and tears normally without spending at selection', async () => {
  const {store, draws} = await realStore(), f = fakeHost(), flow = createPack3DFlow(store, f.host);
  store.chooseSeries('joy'); await flush(); assert.equal(store.state.pack3dActive, true); assert.equal(flow.snapshot().active, true);
  const before = structuredClone(store.state.quota); flow.selectCurrent();
  assert.equal(store.stage(), 'opening'); assert.equal(store.state.pack3dActive, false); assert.equal(f.created[0].disposed, 1);
  assert.equal(draws.length, 0); assert.deepEqual(store.state.quota, before);
  store.enterTear(); assert.equal(store.stage(), 'tear'); flow.dispose();
});
test('v145 real store: 3D drag/cancel/return cannot choose a pack or spend quota', async () => {
  const {store, draws} = await realStore(), f = fakeHost(), flow = createPack3DFlow(store, f.host);
  store.chooseSeries('joy'); await flush(); const before = structuredClone(store.state.quota);
  flow.pointerDown(0, 0, 1); flow.pointerMove(1, 0, 1); flow.pointerUp(1, 0, 1, false);
  assert.equal(store.stage(), 'packPick'); assert.deepEqual(store.state.selectedPacks, []);
  flow.pointerDown(0, 0, 2); flow.pointerUp(0, 0, 2, true); store.backToPackPick();
  assert.equal(store.stage(), 'pack'); assert.equal(flow.snapshot().active, false);
  assert.deepEqual(store.state.quota, before); assert.equal(draws.length, 0); flow.dispose();
});
test('v145 zero chances/ad/motion controls stop auto and prevent selection; recovery does not restart auto', async () => {
  for (const blocked of ['quota', 'adBusy', 'adMock', 'confirmModal', 'reduced']) {
    const {store, draws} = await realStore(), f = fakeHost({reduced: () => blocked === 'reduced'}), flow = createPack3DFlow(store, f.host);
    store.chooseSeries('joy'); await flush();
    if (blocked === 'quota') store.state.quota.remaining = 0;
    else if (blocked !== 'reduced') store.state[blocked] = true;
    store.emit(); assert.equal(f.created[0].state.auto, false);
    if (blocked !== 'reduced') { flow.selectCurrent(); assert.equal(store.stage(), 'packPick'); }
    assert.equal(draws.length, 0); flow.dispose();
  }
});
test('v145 multi-open retains quantity/confirm/back; selecting another time creates a fresh 3D scene', async () => {
  const {store, draws} = await realStore(); store.state.quota.remaining = 3;
  const f = fakeHost(), flow = createPack3DFlow(store, f.host); store.chooseSeries('joy'); await flush(); flow.selectCurrent();
  assert.equal(store.stage(), 'quantity'); assert.equal(store.state.drawCount, 3); assert.equal(f.created[0].disposed, 1);
  store.backToPackPick(); await flush(); assert.equal(f.created.length, 2); assert.equal(store.state.pack3dActive, true);
  flow.selectCurrent(); store.setDrawCount(2); store.confirmDrawCount(); assert.equal(store.stage(), 'opening');
  assert.equal(store.state.drawCount, 2); assert.equal(draws.length, 0); flow.dispose();
});
test('v145 unavailable/import/render failures retain usable 2D fallback; retry only on re-entry', async () => {
  for (const load of [() => Promise.reject(new Error('import failed')), () => () => { throw new Error('WebGL unavailable'); }]) {
    const {store, draws} = await realStore(), f = fakeHost({load}), flow = createPack3DFlow(store, f.host);
    store.chooseSeries('joy'); await flush(); assert.equal(flow.snapshot().failed, true); assert.equal(store.state.pack3dActive, false);
    assert.equal(store.stage(), 'packPick'); store.choosePack(0); assert.equal(store.stage(), 'opening'); assert.equal(draws.length, 0); flow.dispose();
  }
  const {store} = await realStore(), f = fakeHost(), flow = createPack3DFlow(store, f.host);
  store.chooseSeries('joy'); await flush(); flow.fail(new Error('lost')); assert.equal(store.state.pack3dActive, false);
  store.backToPackPick(); store.chooseSeries('joy'); await flush(); assert.equal(f.created.length, 2); flow.dispose();
});
test('v145 late async load after cancel/dispose never creates a scene or hides 2D', async () => {
  let resolve; const {store} = await realStore(), f = fakeHost({load: () => new Promise(r => { resolve = r; })});
  const flow = createPack3DFlow(store, f.host); store.chooseSeries('joy'); await flush(); store.backToPackPick(); flow.dispose();
  resolve(() => { throw new Error('must not construct late scene'); }); await flush();
  assert.equal(store.state.pack3dActive, false); assert.equal(flow.snapshot().active, false); assert.equal(f.errors.length, 0);
});
test('v145 sandbox and sample use one core; native adapter is lazy and source stays platform-independent', () => {
  const core = fs.readFileSync(path.join(ROOT, 'game/js/pack3d-scene.js'), 'utf8');
  assert.doesNotMatch(core, /\b(document|window|wx|Image|fetch|requestAnimationFrame)\b|https?:\/\//);
  const html = fs.readFileSync(path.join(ROOT, 'web/pack3d.html'), 'utf8');
  assert.match(html, /import \{createPackScene\} from '\.\/pack3d-scene.js'/); assert.doesNotMatch(html, /function createPackScene/);
  assert.match(fs.readFileSync(path.join(ROOT, 'tools/build-web.cjs'), 'utf8'), /sceneSource\.replace/);
  assert.equal(require('../game/game.json').subpackages[0].name, 'pack3d');
});
