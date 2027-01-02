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
  const renderCameras = [];
  class Renderer {
    constructor({canvas}) { this.canvas = canvas; this.capabilities = {getMaxAnisotropy: () => 1, maxTextureSize: options.maxTextureSize ?? 8192}; this.info = {memory: {textures: 0}, render: {calls: 6}}; }
    setPixelRatio(n) { this.ratio = n; } getPixelRatio() { return this.ratio; }
    setClearColor() {} setSize(w, h) { this.canvas.width = w * this.ratio; this.canvas.height = h * this.ratio; }
    render(scene, camera) { if (broken) throw new Error('GPU lost'); renders++; renderCameras.push(camera); renderedScene = scene; scene.updateMatrixWorld(true); camera.updateMatrixWorld(true); }
    dispose() { disposals++; }
  }
  const context = new Proxy({createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}})}, {get: (o, k) => k in o ? o[k] : () => {}});
  const scene = createPackScene({...THREE, ...(options.three || {}), WebGLRenderer: Renderer}, {}, {
    width: 375, height: 440, createCanvas: () => ({getContext: () => context}), now: () => time,
    requestFrame(fn) { frames.set(++next, fn); return next; }, cancelFrame(id) { frames.delete(id); },
    onSelect: index => selected.push(index), onPose: p => poses.push(p), ...options,
  });
  return {scene, frames, selected, poses, renderCameras, renderedScene: () => renderedScene, broken: () => { broken = true; }, disposals: () => disposals, renders: () => renders,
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

test('v180 #246 WebGL binds twenty separate bounded sleeve textures, including slots five apart', async () => {
  const h=await sceneHarness({autoRotate:false});
  const meshes=h.renderedScene().children.filter(o=>Number.isInteger(o.userData.index));
  assert.equal(meshes.length,20);
  const images=meshes.map(o=>o.material[4].map.image);
  assert.equal(new Set(images).size,20);
  assert.ok(images.every(i=>i.width===256 && i.height===512));
  h.scene.dispose();
});

test('v180 #248 wide 3D picker fills the stage vertically and preserves three separate fronts', async () => {
  for(const [width,height] of [[900,344],[1280,676],[1920,856]]) {
    const h=await sceneHarness({width,height,focusHeight:.96,autoRotate:false});
    const ps=h.scene.snapshot().packs.filter(p=>p.visible), hero=ps.find(p=>p.index===0).rect;
    assert.equal(ps.length,3);
    assert.ok(hero.y<=height*.12 && hero.y+hero.h>=height*.88);
    assert.ok(hero.x>=0 && hero.x+hero.w<=width);
    for(const side of ps.filter(p=>p.index!==0)) assert.ok(side.rect.x+side.rect.w<=hero.x || side.rect.x>=hero.x+hero.w);
    h.scene.dispose();
  }
});
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
function fakeHost(extra = {}) {
  const created = [], shown = [], errors = [];
  const host = {
    now: () => Date.now(), dimensions: () => ({width: 375, height: 440}), reduced: () => false,
    show: value => shown.push(value), onError: e => errors.push(e),
    load: () => options => {
      const state = {position: options.position, index: options.position % 20, auto: options.autoRotate, enabled: options.enabled};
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

test('v172 the static 20-slot carousel isolates the hero with two readable neighbors and keeps confirmation on the front pouch', async () => {
  const h = await sceneHarness({autoRotate: false});
  assert.deepEqual(h.scene.snapshot().packs.filter(p => p.visible).map(p => p.index), [0, 1, 19]);
  const p = h.scene.snapshot().packs; assert.ok(p[0].z > p[1].z && p[0].scale > p[1].scale);
  assert.equal(h.scene.pointerDown(187.5, 220, 1), true); h.scene.pointerUp(187.5, 220, 1);
  assert.deepEqual(h.selected, []); assert.equal(h.scene.snapshot().confirming, true); h.settle();
  assert.deepEqual(h.selected, [0]); h.scene.dispose();
});
test('v157 / 156: neighbors retain a readable colored face around an isolated hero', async () => {
  for (const [width, height] of [[375, 440], [320, 600], [375, 280]]) {
    const h = await sceneHarness({width, height, autoRotate: false});
    const p = h.scene.snapshot().packs, hero = p[0];
    assert.equal(p.length, 20); assert.equal(p.filter(p => p.visible).length, 3);
    for (const side of [p[1], p[19]]) {
      assert.ok(side.rect.w >= hero.rect.w * .78 && side.rect.w <= hero.rect.w * .96, 'neighbor retains a broad printed face');
      const visibleWidth = Math.min(width, side.rect.x + side.rect.w) - Math.max(0, side.rect.x);
      assert.ok(visibleWidth >= side.rect.w * .48 && visibleWidth >= hero.rect.w * .40, 'at least half of each sleeve remains recognizable on screen');
      assert.ok(side.brightness >= hero.brightness * .6, 'neighbor retains the printed colors');
      assert.ok(side.rect.y >= 0 && side.rect.y + side.rect.h <= height);
      assert.ok(Math.min(Math.abs(side.rect.x + side.rect.w - hero.rect.x), Math.abs(side.rect.x - hero.rect.x - hero.rect.w)) >= 8, 'hero stays isolated');
    }
    assert.ok(p.filter(p => ![0, 1, 19].includes(p.index)).every(p => !p.visible));
    assert.ok(p.filter(p => p.visible).every(p => p.reflection), 'floor reflection accompanies every visible pouch');
    assert.equal(h.scene.snapshot().index, 0); h.scene.dispose();
  }
});
test('v173 / #215: actual front-print vertices expose two broad neighbors at rest and after wraparound', async () => {
  const modern = await import('../web/vendor/three/three.module.js');
  const native = require('../game/subpackages/pack3d/index.js').createScopedThreejs({}); native.MathUtils = native.Math;
  for (const THREE of [modern, native]) for (const [width, height] of [[375, 440], [320, 600], [375, 280], [640, 740]]) {
    const h = await sceneHarness({three: THREE, width, height, autoRotate: false});
    function printBounds() {
      const camera = h.renderCameras.at(-1), vertex = new THREE.Vector3();
      return h.renderedScene().children.filter(o => o.visible && o.userData.index !== undefined).map(mesh => {
        const g = mesh.geometry, group = g.groups[4], p = g.attributes.position;
        let left = Infinity, right = -Infinity;
        for (let i = group.start; i < group.start + group.count; i++) {
          vertex.fromBufferAttribute(p, g.index.getX(i)).applyMatrix4(mesh.matrixWorld).project(camera);
          const x = (vertex.x + 1) * width / 2; left = Math.min(left, x); right = Math.max(right, x);
        }
        return {index: mesh.userData.index, left, right, width: right - left};
      });
    }
    for (const position of [0, 3, 19, 20]) {
      if (position) {
        const delta = position - h.scene.snapshot().position;
        for (let i = 0; i < delta; i++) h.scene.step(1);
        h.settle();
      }
      const prints = printBounds(), hero = prints.find(p => p.index === position % 20);
      assert.equal(prints.length, 3);
      for (const side of prints.filter(p => p !== hero)) {
        const visible = Math.min(width, side.right) - Math.max(0, side.left);
        assert.ok(side.width >= hero.width * .78, 'project the printed front, excluding the foil side wall');
        assert.ok(visible >= side.width * .60 && visible >= hero.width * .54, `print ${side.index} at ${width}x${height}: ${visible} / ${side.width}`);
        assert.ok(side.right <= hero.left - 8 * width / 375 || side.left >= hero.right + 8 * width / 375, 'no hero overlap');
      }
    }
    h.scene.dispose();
  }
});

test('v158 / 156: portrait stages enlarge the hero while leaving its entire pouch and a short reflection visible', async () => {
  for (const [width, height] of [[375, 440], [320, 600], [375, 280]]) {
    const h = await sceneHarness({width, height, autoRotate: false});
    const r = h.scene.snapshot().packs[0].rect;
    assert.ok(r.h >= Math.min(height * .74, width * .80), 'hero fills the stage with space for both broad side prints');
    assert.ok(r.y >= 0 && r.y + r.h <= height - 8, 'full hero fits, with floor space below');
    h.scene.dispose();
  }
});
test('v157 / 157: rapid key presses count against the pending destination at any frame rate, including wrap and reversal', async () => {
  for (const interval of [0, 16, 50, 100]) {
    const h = await sceneHarness({position: 2, autoRotate: false});
    for (let i = 0; i < 9; i++) { h.scene.step(1); if (interval) h.frame(interval); }
    h.settle();
    assert.equal(h.scene.snapshot().position, 11, '03 + nine keys = 12');
    h.scene.step(1); h.settle(); h.scene.step(1); h.settle();
    assert.equal(h.scene.snapshot().index, 13);
    for (let i = 0; i < 6; i++) { h.scene.step(-1); if (interval) h.frame(interval); }
    h.settle(); assert.equal(h.scene.snapshot().index, 7, '14 - six keys = 08');
    for (let i = 0; i < 23; i++) h.scene.step(1);
    for (let i = 0; i < 4; i++) h.scene.step(-1);
    h.settle(); assert.equal(h.scene.snapshot().position, 26, 'continuous slots count across 20/01');
    assert.equal(h.scene.snapshot().index, 6);
    assert.deepEqual(h.selected, []); h.scene.dispose();
  }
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
  assert.equal(h.scene.pointerDown(350, 190, 1), true); h.scene.pointerUp(350, 190, 1);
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

test('v180 #248 3D selection keeps real wide coordinates through the opening handoff', async () => {
  for(const [width,designWidth] of [[1280,1280],[1920,1920],[750,375]]) {
    const {store,draws}=await realStore(),f=fakeHost({dimensions:()=>({width,designWidth,height:600,top:70})});
    const flow=createPack3DFlow(store,f.host);store.chooseSeries('joy');await flush();
    const before=structuredClone(store.state.quota), rect={x:width*.4,y:24,w:width*.2,h:460};
    f.created[0].options.onSelect(6,{rect});
    assert.deepEqual(store.state.anim.from3dRect,{x:rect.x*designWidth/width,y:70+24*designWidth/width,w:rect.w*designWidth/width,h:460*designWidth/width});
    assert.equal(store.state.anim.packIndex,6);assert.equal(store.stage(),'opening');
    assert.deepEqual(store.state.quota,before);assert.equal(draws.length,0);flow.dispose();
  }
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
test('v159 3D选中一个包直接进入撕包，多张自动使用全部机会且过场不扣次', async () => {
  for (const count of [1, 2, 3, 4]) {
    const {store, draws} = await realStore(); store.state.quota.remaining = count;
    const f = fakeHost(), flow = createPack3DFlow(store, f.host);
    store.chooseSeries('joy'); await flush();
    store.backToPackPick(); store.chooseSeries('joy'); await flush();
    assert.equal(f.created.length, 2, '返回后重进创建新的3D场景');
    f.created[1].state.index = 19;
    flow.selectCurrent();
    assert.equal(store.stage(), 'opening'); assert.equal(store.state.drawCount, count);
    assert.deepEqual(store.state.selectedPacks, [19]);
    assert.equal(f.created[1].disposed, 1); assert.equal(store.state.pack3dActive, false);
    assert.equal(store.state.quota.remaining, count); assert.equal(draws.length, 0);
    flow.selectCurrent(); assert.equal(store.stage(), 'opening', '移除场景后重复选择无效');
    store.enterTear(); assert.equal(store.stage(), 'tear');
    assert.equal(draws.length, 0); flow.dispose();
  }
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

test('v147 pillow has depth and continuous normals across the printed skin and foil side wall', async () => {
  const h = await sceneHarness({autoRotate: false});
  const mesh = h.renderedScene().children.find(o => o.userData.index === 0);
  const p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal, seams = new Map();
  let maxZ = 0, matched = 0;
  for (let i = 0; i < p.count; i++) {
    maxZ = Math.max(maxZ, Math.abs(p.getZ(i)));
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e5)).join('/');
    const normal = [n.getX(i), n.getY(i), n.getZ(i)];
    if (seams.has(key)) {
      matched++;
      normal.forEach((v, j) => assert.ok(Math.abs(v - seams.get(key)[j]) < 1e-6, 'UV boundaries cannot split the surface lighting'));
    } else seams.set(key, normal);
  }
  assert.ok(maxZ > .11 && maxZ < .14, 'the body has a filled, low-profile crown');
  const sealZ = Array.from({length: p.count}, (_, i) => Math.abs(p.getY(i)) > 1.66 ? Math.abs(p.getZ(i)) : 0);
  assert.ok(Math.max(...sealZ) < .012, 'heat seals pinch almost flat');
  assert.ok(matched > 100, 'checks the physical skin/side-wall joins');
  const neighbors = h.renderedScene().children.filter(o => o.visible && [1, 19].includes(o.userData.index));
  assert.ok(neighbors.every(o => o.material[4].color.r >= .6 && o.material[4].color.r < .8), 'side prints retain their color below hero brightness');
  h.settle(); assert.equal(h.frames.size, 0); h.scene.dispose();
});

test('v152 card stack supports both shoulders, with rolled sides and a pinched seal', async () => {
  const h = await sceneHarness({autoRotate: false});
  const mesh = h.renderedScene().children.find(o => o.userData.index === 0);
  const p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal;
  const {width, height} = h.scene.snapshot().parameters;
  const middle = [], ends = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (Math.abs(y) < .001) middle.push({x, z, nx: n.getX(i)});
    if (Math.abs(y) >= height * .49) ends.push({x, z});
  }
  const crown = Math.max(...middle.map(v => v.z));
  assert.ok(2 * crown / width > .13 && 2 * crown / width < .16);
  assert.ok(ends.length > 50 && ends.every(v => Math.abs(v.z) < crown * .07));
  for (const sign of [-1, 1]) {
    const side = middle.filter(v => v.x * sign > 0);
    const rim = Math.max(...side.map(v => v.x * sign));
    for (const skin of [-1, 1]) {
      assert.ok(side.some(v => Math.abs(v.x) > width * .32 && skin * v.z > crown * .8), 'the card stack supports a broad platform');
      assert.ok(side.some(v => Math.abs(v.x) < rim - .005 && sign * v.nx > .25 && skin * v.z > .025), 'studio light catches the roll inside the outline');
      assert.ok(side.some(v => Math.abs(v.x) === rim && skin * v.z > .025), 'the foil side wall has thickness');
    }
  }
  const frontYaw = () => h.scene.snapshot().packs[0].yaw;
  assert.ok(frontYaw() > .12 && frontYaw() < .25, 'the resting front pouch shows a shoulder');
  h.scene.selectCurrent(); h.frame(220);
  assert.ok(frontYaw() > 0 && frontYaw() < .12, 'the pouch turns square as it comes forward');
  h.settle(); assert.ok(Math.abs(frontYaw()) < 1e-6);
  h.scene.dispose();
});

test('v147 neighboring pouch skins stay separated through rest, half-slot and wraparound poses', async () => {
  const THREE = await import('../web/vendor/three/three.module.js');
  // Any separating axis proves clearance. Center-line projections alone can
  // overlap even when the rotated, curved skins have a physical gap.
  function footprint(mesh) {
    const p = mesh.geometry.attributes.position, point = new THREE.Vector3(), points = [];
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      points.push({x: point.x, z: point.z});
    }
    points.sort((a, b) => a.x - b.x || a.z - b.z);
    const cross = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
    function chain(ordered) {
      const hull = [];
      for (const p of ordered) {
        while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
        hull.push(p);
      }
      return hull.slice(0, -1);
    }
    return chain(points).concat(chain(points.reverse()));
  }
  function clearance(a, b) {
    let gap = -Infinity;
    for (const hull of [a, b]) for (let i = 0; i < hull.length; i++) {
      const p = hull[i], q = hull[(i + 1) % hull.length];
      const length = Math.hypot(q.z - p.z, p.x - q.x), x = (q.z - p.z) / length, z = (p.x - q.x) / length;
      const project = points => points.map(p => p.x * x + p.z * z);
      const aa = project(a), bb = project(b);
      gap = Math.max(gap, Math.min(...bb) - Math.max(...aa), Math.min(...aa) - Math.max(...bb));
    }
    return gap;
  }
  const positions = [0, .125, .25, .375, .45, .5, .55, .625, .75, .875, 1, 19.25, 19.5, 19.75, 20];
  for (const position of positions) {
    const h = await sceneHarness({position, autoRotate: false});
    const meshes = h.renderedScene().children.filter(o => o.visible && o.userData.index !== undefined);
    const hulls = new Map(meshes.map(mesh => [mesh, footprint(mesh)]));
    for (let i = 0; i < meshes.length; i++) for (let j = i + 1; j < meshes.length; j++) {
      const a = meshes[i], b = meshes[j], distance = Math.abs(a.userData.index - b.userData.index);
      if (distance !== 1 && distance !== 19) continue;
      const gap = clearance(hulls.get(a), hulls.get(b));
      assert.ok(gap >= -1e-5, `pouch ${a.userData.index}/${b.userData.index} must not cut into its neighbor at ${position} (gap ${gap})`);
    }
    h.scene.dispose();
  }
});

test('v154 the pouch rounds across the print and gathers gradually into both flared seals', async () => {
  const h = await sceneHarness({autoRotate: false});
  const mesh = h.renderedScene().children.find(o => o.userData.index === 0);
  const p = mesh.geometry.attributes.position;
  const {width, height} = h.scene.snapshot().parameters;
  const row = y => {
    const points = [];
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) > 0 && Math.abs(p.getY(i) / height - y) < .005) points.push({x: p.getX(i), z: p.getZ(i)});
    }
    return points;
  };
  const middle = row(0), rim = Math.max(...middle.map(v => Math.abs(v.x)));
  const crown = Math.max(...middle.map(v => v.z));
  const cheek = middle.find(v => Math.abs(v.x / width - .25) < .01);
  assert.ok(cheek.z < crown * .925 && cheek.z > crown * .85, 'print bends before it reaches the shoulder');
  for (const sign of [-1, 1]) {
    const seal = row(sign * .49), gather = row(sign * .4375);
    assert.ok(Math.max(...seal.map(v => Math.abs(v.x))) > rim + width * .015, 'flat seals flare out');
    const depths = gather.filter(v => Math.abs(v.x) < width * .2).map(v => v.z);
    assert.ok(depths.every(z => z > crown * .2 && z < crown * .65));
    assert.ok(Math.max(...depths) - Math.min(...depths) > crown * .05, 'folds break up the straight specular stripe');
  }
  h.scene.dispose();
});

test('v147 handoff bakes front/back from the same geometry once, restores DPR cap and stops at idle', async () => {
  const copies = [], surfaces = [];
  const c = new Proxy({drawImage: (...args) => copies.push(args), createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}})}, {get: (o, k) => k in o ? o[k] : () => {}});
  const h = await sceneHarness({autoRotate: false, pixelRatio: 4, onSurface: s => surfaces.push(s), createCanvas: () => ({getContext: () => c})});
  assert.equal(surfaces.length, 1); const {front, back} = surfaces[0];
  assert.notEqual(front, back); assert.deepEqual([front.width, front.height, back.width, back.height], [512, 1024, 512, 1024]);
  const mesh = h.renderedScene().children.find(o => o.userData.index === 0);
  assert.notEqual(front, mesh.material[4].map.image, 'handoff contains physical lighting rather than the flat print');
  assert.equal(copies.length, 3 + 2 * require('../game/js/pack-print.js').count); assert.equal(copies.at(-2)[0], copies.at(-1)[0]);
  const copiesAtRest = copies.length;
  assert.equal(h.renderCameras.filter(c => c.isOrthographicCamera).length, 2);
  assert.equal(h.scene.snapshot().pixelRatio, 2);
  h.settle(); const rendered = h.renders(); h.frame(1000);
  assert.equal(h.frames.size, 0); assert.equal(h.renders(), rendered); assert.equal(copies.length, copiesAtRest);
  h.scene.dispose();
});

test('v147 a fresh 3D surface invalidates the cached back used by opening and tear crops', () => {
  const vm = require('node:vm'), painted = [];
  const c = new Proxy({drawImage: image => painted.push(image), globalAlpha: 1}, {get: (o, k) => k in o ? o[k] : () => {}});
  const wx = {createOffscreenCanvas: () => ({getContext: () => c})};
  const scope = {module: {exports: {}}, require: name => {
    if (name === './env.js') return {getWx: () => wx};
    if (name === './assets.js') return {foil: () => null};
    throw new Error(name);
  }};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'game/js/packet-surface.js'), 'utf8'), scope);
  const backA = {}, backB = {}, rect = {x: 0, y: 0, w: 139, h: 278};
  for (const back of [backA, backB]) {
    const image = {_pack3dFace: true, _pack3dBack: back};
    scope.module.exports.draw(c, image, rect, {id: 'joy'}, {shadow: false, back: true});
  }
  assert.ok(painted.includes(backA)); assert.ok(painted.includes(backB), 're-entry cannot reuse the previous unlit or stale back');
});


test('v147 a deliberate short drag reaches the next pack at both fast and slow speeds', async () => {
  for (const [duration, expected] of [[40, 1], [400, 1]]) {
    const h = await sceneHarness({autoRotate: false});
    h.scene.pointerDown(187.5, 220, 1); h.frame(duration);
    h.scene.pointerMove(137.5, 220, 1);
    assert.ok(h.scene.snapshot().position > .25 && h.scene.snapshot().position < .4, 'short drag follows the hand');
    h.scene.pointerUp(137.5, 220, 1); h.frame(80);
    assert.equal(h.scene.snapshot().settling, true); h.settle();
    assert.equal(h.scene.snapshot().index, expected); assert.equal(h.frames.size, 0);
    assert.deepEqual(h.selected, []); h.scene.dispose();
  }
});

test('v147 side pouches have readable perspectives, soft depth and a shared printable fallback', async () => {
  const h = await sceneHarness({autoRotate: false});
  const packs = h.scene.snapshot().packs.filter(p => p.visible);
  const main = packs.find(p => p.index === 0), sides = packs.filter(p => p.index === 1 || p.index === 19);
  assert.ok(sides.every(p => Math.abs(p.yaw) > .18 && Math.abs(p.yaw) < .25));
  assert.ok(sides.every(p => p.rect.h / main.rect.h > .85 && p.rect.h / main.rect.h < .95));
  h.scene.dispose();
  const {createPackArtwork} = require('../game/js/pack3d-scene.js');
  const canvases = [], art = {width: 1024, height: 2048};
  const artwork = createPackArtwork({art, createCanvas() {
    const texts = [], images = [];
    const ctx = new Proxy({fillText: text => texts.push(text), drawImage: (...args) => images.push(args), createLinearGradient: () => ({addColorStop() {}})}, {get: (o, k) => k in o ? o[k] : () => {}});
    const canvas = {texts, images, getContext: () => ctx}; canvases.push(canvas); return canvas;
  }});
  assert.equal(canvases.length, 2); assert.equal(artwork.front.width / artwork.front.height, .5);
  assert.deepEqual(artwork.front.texts, ['DAILY ROLE', 'GREEK MYTHOLOGY · VOL. 1']);
  assert.equal(artwork.front.images.length, 1); assert.ok(artwork.front.images.every(draw => draw[0] === art));
  assert.notEqual(artwork.front, artwork.back);
});

function artworkHarness(deviceCapabilities, art = {width: 1024, height: 2048}) {
  return require('../game/js/pack3d-scene.js').createPackArtwork({art, deviceCapabilities, createCanvas() {
    const fills = [], images = [], texts = [], scales = [];
    const c = new Proxy({
      createLinearGradient: (...points) => ({points, addColorStop() {}}),
      fillRect(...rect) { fills.push({rect, style: this.fillStyle}); },
      drawImage: (...args) => images.push(args),
      fillText(text, x, y) { texts.push({text, x, y, font: this.font}); },
      scale: (...args) => scales.push(args),
    }, {get: (o, k) => k in o ? o[k] : () => {}});
    return {fills, images, texts, scales, getContext: () => c};
  }});
}

test('v149 print tiers require device capacity and GPU support; DPR and unknown devices stay conservative', () => {
  const cases = [
    [{deviceMemory: 8, hardwareConcurrency: 8, maxTextureSize: 8192}, 1024],
    [{hardwareConcurrency: 6, maxTextureSize: 2048}, 1024],
    [{benchmarkLevel: 20, maxTextureSize: 4096}, 1024],
    [{deviceMemory: 2, hardwareConcurrency: 8, maxTextureSize: 8192}, 512],
    [{deviceMemory: 8, hardwareConcurrency: 4, maxTextureSize: 8192}, 512],
    [{benchmarkLevel: 10, maxTextureSize: 8192}, 512],
    [{deviceMemory: 8, maxTextureSize: 1024}, 512],
    [{maxTextureSize: 8192}, 512],
    [{deviceMemory: 8}, 512],
    [undefined, 512],
  ];
  for (const [caps, width] of cases) {
    const {front, back} = artworkHarness(caps);
    assert.deepEqual([front.width, front.height, back.width, back.height], [width, width * 2, width, width * 2], JSON.stringify(caps));
    assert.deepEqual(front.scales, [[width / 512, width / 512]], 'all drawing, type and seams scale with the backing canvas');
  }
});

test('v172 one undistorted portrait clears the crimp and 10.5% brand band at both resolutions', () => {
  for (const caps of [undefined, {deviceMemory: 8, maxTextureSize: 8192}]) {
    const {front, back} = artworkHarness(caps);
    const band = front.fills.find(({style}) => style?.points?.[2] === 512 && style.points[3] === 1004);
    assert.ok(band);
    const [, top, , height] = band.rect;
    assert.ok(Math.abs(height / 1024 - .105) < 1e-10);
    assert.equal(top + height, 1004);
    assert.equal(front.images.length, 1);
    const [portrait] = front.images;
    for (const [, sx, sy, sw, sh, dx, dy, dw, dh] of front.images) {
      assert.ok(sx >= 0 && sx + sw <= 1024 && sy >= 0 && sy + sh <= 2048);
      assert.ok(Math.abs(sw / sh - dw / dh) < 1e-10, 'preserve illustration proportions');
      assert.ok(dx === 0 && dw === 512 && dy >= 20 && dy + dh <= top);
    }
    const projectY = (draw, y) => draw[6] + (y - draw[2]) * draw[8] / draw[4];
    assert.ok(portrait[2] >= 2048 * .3, 'the enlarged second face is excluded from the source crop');
    assert.ok(projectY(portrait, 850) > 95 && projectY(portrait, 1120) < top - 80, 'single face clears the trim and brand band');
    assert.equal(portrait[6] + portrait[8], top);
    const shade = front.fills.find(({style}) => style?.points?.[1] === 830);
    assert.ok(shade.rect[3] / 1024 < .18 && projectY(portrait, 1120) < shade.rect[1]);
    assert.deepEqual(front.texts.map(t => t.text), ['DAILY ROLE', 'GREEK MYTHOLOGY · VOL. 1']);
    assert.ok(front.texts.every(t => t.x === 256 && t.y > top && t.y < 1004));
    assert.equal(back.images.length, 0);
    assert.equal(back.texts[0].text, '每日角色');
  }
});

test('v154 preview mirrors the server JPEG for the game and standalone pack sample', async t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pack-cover-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const cover = require('../game/js/config.js').CARD_FILES.cover;
  await require('./build-web.cjs').copyAthenaSample(dir);
  const src = fs.readFileSync(path.join(ROOT, 'static/cards', cover));
  assert.deepEqual(fs.readFileSync(path.join(dir, 'cards', cover)), src);
  const sample = fs.readFileSync(path.join(dir, 'pack3d.html'), 'utf8');
  assert.ok(sample.includes("art.src = './cards/" + cover + "'"));
  assert.ok(sample.includes("version: '" + require('../game/js/config.js').BUILD_TAG + "'"));
  const main = fs.readFileSync(path.join(ROOT, 'web/main.js'), 'utf8');
  assert.ok(main.split('app.start()')[0].includes("config.COVER_BASE_URL = './cards/'"));
  assert.ok(!fs.existsSync(path.join(ROOT, 'game/assets', cover)));
});

test('v149 lit front/back handoff keeps the chosen texture tier, independent of render DPR', async () => {
  for (const [deviceCapabilities, maxTextureSize, width] of [
    [{deviceMemory: 8, hardwareConcurrency: 8}, 8192, 1024],
    [{deviceMemory: 2, hardwareConcurrency: 8}, 8192, 512],
    [{deviceMemory: 8, hardwareConcurrency: 8}, 1024, 512],
  ]) {
    const surfaces = [], h = await sceneHarness({deviceCapabilities, maxTextureSize, pixelRatio: 4, autoRotate: false, onSurface: s => surfaces.push(s)});
    const print = h.renderedScene().children.find(o => o.userData.index === 0).material[4].map.image;
    assert.deepEqual([print.width, print.height], [256, 512], 'sleeves share a bounded texture size; the tear handoff below retains the device tier');
    assert.equal(surfaces.length, 1);
    for (const side of ['front', 'back']) assert.deepEqual([surfaces[0][side].width, surfaces[0][side].height], [width, width * 2]);
    assert.equal(h.scene.snapshot().pixelRatio, 2);
    h.scene.dispose();
  }
});

test('v149 browser host passes real device/GPU capacity and publishes a print even without WebGL', async () => {
  const vm = require('node:vm'), core = require('../game/js/pack3d-scene.js');
  for (const [memory, gpu, expected] of [[8, true, 1024], [2, true, 512], [8, false, 512]]) {
    let bridge, published, sceneOptions;
    const noop = () => {}, c = new Proxy({}, {get: (o, k) => k in o ? o[k] : () => ({addColorStop() {}})});
    const context = gpu ? {MAX_TEXTURE_SIZE: 3379, getParameter: () => 8192} : null;
    const canvas = () => ({getContext: type => type === '2d' ? c : context, style: {}, setAttribute: noop, addEventListener: noop});
    const requireGame = name => ({
      'js/env.js': {viewport: () => ({}), size: () => ({width: 375})},
      'js/layout.js': {contentTop: () => 0, contentBottom: () => 700},
      'js/pack3d-flow.js': {createPack3DFlow: (store, host) => {bridge = host; return {}; }},
      'js/assets.js': {waitPackArt: async () => ({width: 1024, height: 2048}), setPackSurface: (series, front, back) => {published = {front, back}; }},
      'js/pack3d-scene.js': {...core, createPackScene: (three, canvas, opts) => {sceneOptions = opts; return {}; }},
    })[name];
    const scope = {module: {exports: {}}, navigator: {deviceMemory: memory, hardwareConcurrency: 8},
      document: {createElement: canvas, addEventListener: noop}, window: {addEventListener: noop},
      matchMedia: () => ({matches: false, addEventListener: noop}),
      ResizeObserver: class {observe() {}},
      setTimeout: noop, devicePixelRatio: 3, performance: {now: () => 0},
      fakeThree: {}, FakeRoomEnvironment: class {dispose() {}},
    };
    const source = fs.readFileSync(path.join(ROOT, 'web/pack3d-host.js'), 'utf8')
      .replace('export function', 'function')
      .replace("import('./vendor/three/three.module.js')", 'Promise.resolve(fakeThree)')
      .replace("import('./vendor/three/examples/jsm/environments/RoomEnvironment.js')", 'Promise.resolve({RoomEnvironment: FakeRoomEnvironment})');
    vm.runInNewContext(source + ';module.exports = {installPack3DHost};', scope);
    scope.module.exports.installPack3DHost({game: {store: {state: {anim: {series: 'joy'}}}, render: noop}, requireGame, surface: {append: noop}});
    await flush();
    assert.equal(published.front.width, 512, "home print is available before starting WebGL");
    const factory = await bridge.load();
    assert.equal(published.front.width, expected); assert.equal(published.back.height, expected * 2);
    if (gpu) {factory({}); assert.equal(sceneOptions.artwork.front, published.front); assert.equal(sceneOptions.context, context);}
    else assert.throws(() => factory({}), /WebGL context unavailable/);
  }
});

test('v149 native host selects the same print tiers from benchmark/GPU capacity with legacy and missing APIs', async () => {
  const vm = require('node:vm'), core = require('../game/js/pack3d-scene.js');
  for (const [benchmark, legacy, gpu, expected] of [[30, false, true, 1024], [10, false, true, 512], [30, true, true, 1024], [null, false, true, 512], [30, false, false, 512]]) {
    let bridge, published, sceneOptions;
    const noop = () => {}, c = new Proxy({}, {get: (o, k) => k in o ? o[k] : () => ({addColorStop() {}})});
    const context = gpu ? {MAX_TEXTURE_SIZE: 3379, getParameter: () => 4096} : null;
    const device = () => benchmark == null ? null : {benchmarkLevel: benchmark};
    const w = {loadSubpackage: o => o.success(), createCanvas: () => ({getContext: () => context}),
      createOffscreenCanvas: () => ({getContext: () => c}),
      ...(legacy ? {getSystemInfoSync: device} : {getDeviceInfo: device}),
    };
    const scope = {module: {exports: {}}, setTimeout: noop, clearTimeout: noop, require: name => ({
      './env.js': {size: () => ({width: 375, pixelRatio: 3})}, './layout.js': {},
      './assets.js': {waitPackArt: async () => ({width: 1024, height: 2048}), setPackSurface: (series, front, back) => {published = {front, back}; }},
      './pack3d-flow.js': {createPack3DFlow: (store, host) => {bridge = host; return {snapshot: noop}; }},
      './pack3d-scene.js': {...core, createPackScene: (three, canvas, opts) => {sceneOptions = opts; return {}; }},
    })[name]};
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'game/js/pack3d-host-wx.js'), 'utf8'), scope);
    scope.module.exports.installWxPack3D({wx: w, game: {store: {state: {anim: {series: 'joy'}}}, render: noop},
      app: {setPack3DHost: noop}, adapter: {createScopedThreejs: () => ({Math: {}})}});
    const factory = await bridge.load();
    assert.equal(published.front.width, expected); assert.equal(published.back.height, expected * 2);
    if (gpu) {factory({}); assert.equal(sceneOptions.artwork.front, published.front); assert.equal(sceneOptions.context, context);}
    else assert.throws(() => factory({}), /WebGL context unavailable/);
  }
});

test('v155 rear arc stays hidden through wraparound; only near slots get reflections', async () => {
  for (const position of [0, .25, .5, .75, 19.99, 20]) {
    const h = await sceneHarness({position, autoRotate: false});
    const {packs} = h.scene.snapshot();
    assert.ok(packs.filter(p => p.z < 0).every(p => !p.visible && !p.reflection));
    assert.ok(packs.filter(p => p.visible).length <= 3);
    h.scene.dispose();
  }
});

test('v154 focus follows continuous slot depth in WebGL and Canvas including the half-slot', async () => {
  const flow = require('../game/js/pack-flow.js');
  let previous;
  for (const position of [0, .25, .49, .5, .51, .75, 1]) {
    const h = await sceneHarness({position, autoRotate: false});
    const [a, b] = h.scene.snapshot().packs;
    const pair = [a.brightness, b.brightness, flow.carouselPose(position).light, flow.carouselPose(1 - position).light];
    for (const i of [0, 2]) {
      if (!position) assert.ok(pair[i] > pair[i+1] * 1.45);
      if (position === .5) assert.ok(Math.abs(pair[i] - pair[i+1]) < 1e-6);
      if (previous) assert.ok(pair[i] <= previous[i] && pair[i+1] >= previous[i+1]);
      if (position === .51) assert.ok(Math.abs(pair[i] - previous[i]) < .05);
    }
    previous = pair;
    h.scene.dispose();
  }
});


test('v155 native r108 adapter keeps twenty-slot pose, reflections, side tap and confirmation compatible', async () => {
  const native = require('../game/subpackages/pack3d/index.js').createScopedThreejs({});
  native.MathUtils = native.Math;
  const h = await sceneHarness({three: native, autoRotate: false});
  const start = h.scene.snapshot();
  assert.equal(start.parameters.count, 20);
  assert.deepEqual(start.packs.filter(p => p.visible).map(p => p.index), [0, 1, 19]);
  const side = start.packs[19].rect;
  const x = side.x + side.w / 2, y = side.y + side.h / 2;
  assert.equal(h.scene.pointerDown(x, y, 1), true); h.scene.pointerUp(x, y, 1); h.settle();
  assert.equal(h.scene.snapshot().index, 19); assert.deepEqual(h.selected, []);
  h.scene.selectCurrent(); h.settle(); assert.deepEqual(h.selected, [19]);
  h.scene.dispose(); assert.equal(h.frames.size, 0);
});

test('v180 #246: all twenty WebGL sleeves have distinct maps and matching reflected prints on both Three builds', async () => {
  const modern = await import('../web/vendor/three/three.module.js');
  const native = require('../game/subpackages/pack3d/index.js').createScopedThreejs({}); native.MathUtils = native.Math;
  for (const three of [modern, native]) {
    const h = await sceneHarness({three, autoRotate: false});
    const packs = h.renderedScene().children.filter(o => typeof o.userData.index === 'number');
    assert.equal(packs.length, 20);
    const reflected = h.renderedScene().children.filter(o => Array.isArray(o.material) && o.material[4]?.isMeshBasicMaterial);
    assert.equal(reflected.length, 20);
    assert.equal(new Set(reflected.map(p => p.material[4].map)).size, 20);
    const maps = packs.map(p => p.material[4].map);
    assert.equal(new Set(maps).size, 20);
    for (let i = 0; i < 20; i++) {
      assert.notEqual(maps[i], maps[(i + 5) % 20]);
      assert.notEqual(maps[i], maps[(i + 1) % 20]);
    }
    h.scene.dispose();
  }
});

test('v175 #232 blank carousel space accepts left drags while blank taps and vertical drags never select', async () => {
  const h = await sceneHarness({autoRotate: false});
  assert.equal(h.scene.pointerDown(5, 5, 1), true, 'the entire carousel surface accepts a gesture');
  h.frame(200); h.scene.pointerMove(-55, 5, 1); h.scene.pointerUp(-55, 5, 1); h.settle();
  assert.equal(h.scene.snapshot().index, 1); assert.deepEqual(h.selected, []);
  h.scene.pointerDown(5, 5, 2); h.scene.pointerUp(5, 5, 2); h.settle();
  assert.equal(h.scene.snapshot().index, 1); assert.deepEqual(h.selected, []);
  h.scene.pointerDown(5, 5, 3); h.scene.pointerMove(9, 90, 3); h.scene.pointerUp(9, 90, 3); h.settle();
  assert.equal(h.scene.snapshot().index, 1); assert.deepEqual(h.selected, []); h.scene.dispose();
});

test('v180 #246: all twenty identities use one tiny atlas on curved patches and twenty bounded sleeve maps', async () => {
  const modern = await import('../web/vendor/three/three.module.js');
  const native = require('../game/subpackages/pack3d/index.js').createScopedThreejs({});native.MathUtils=native.Math;
  for(const three of [modern,native]) {
    const h=await sceneHarness({three,autoRotate:false});
    const packs=h.renderedScene().children.filter(o=>typeof o.userData.index==='number');
    const patches=packs.map(p=>p.children.find(c=>c.userData.packIdentity===p.userData.index));
    assert.equal(new Set(packs.map(p=>p.material[4].map)).size,20);
    assert.ok(patches.every(Boolean));assert.equal(new Set(patches.map(p=>p.material.map)).size,1);
    const atlas=patches[0].material.map.image;assert.equal(atlas.width,256);assert.equal(atlas.height,128);
    const cells=new Set();
    for(let i=0;i<patches.length;i++) {
      const g=patches[i].geometry;assert.ok(g.attributes.position.count>0);
      const uv=g.attributes.uv,p=g.attributes.position;cells.add(Array.from(uv.array).join(','));
      for(let j=0;j<uv.count;j++) {
        assert.ok(uv.getX(j)>=i%5/5 && uv.getX(j)<=(i%5+1)/5+.00001);
        assert.ok(uv.getY(j)>=(3-Math.floor(i/5))/4 && uv.getY(j)<=(4-Math.floor(i/5))/4+.00001);
        assert.ok(p.getZ(j)>0,'identity follows the front surface');
      }
    }
    assert.equal(cells.size,20);h.scene.dispose();assert.equal(h.frames.size,0);
  }
});
