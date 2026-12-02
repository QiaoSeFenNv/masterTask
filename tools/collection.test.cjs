const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const env = require('../game/js/env.js');
const draw = require('../game/js/draw.js');
const layout = require('../game/js/layout.js');
const animation = require('../game/js/animation.js');
const roles = require('../game/data/roles.js').roles;

function setup(images = true) {
  const requests = [], ops = [];
  const wx = { getSystemInfoSync: () => ({windowWidth: 375, windowHeight: 812, pixelRatio: 2}) };
  if (images) wx.createImage = () => {
    const image = {width: 512, height: 768};
    Object.defineProperty(image, 'src', {set(src) { image.source = src; requests.push(image); }});
    return image;
  };
  env.setWx(wx);
  let throwing = false;
  const ctx = new Proxy({
    measureText: text => ({width: String(text).length * 6}),
    createLinearGradient: () => ({addColorStop() {}}),
    drawImage: (...args) => { if (throwing) throw Error('decode failed'); ops.push(['image', ...args]); },
    fillText: (...args) => ops.push(['text', ...args]),
    fill: () => ops.push(['fill']),
  }, {get(target, key) { return key in target ? target[key] : () => {}; }});
  draw.init({width: 750, height: 1624, getContext: () => ctx});
  for (const name of ['assets', 'role-art', 'render', 'cardface', 'holo-card']) delete require.cache[require.resolve('../game/js/' + name + '.js')];
  return { requests, ops, assets: require('../game/js/assets.js'), art: require('../game/js/role-art.js'),
    view: require('../game/js/render.js'), failDraw: () => { throwing = true; } };
}
const card = id => ({...roles.find(role => role.id === id), owned: true, times: 2, taskCount: 4});
const rect = {x: 20, y: 100, w: 162.5, h: 243.75, r: 14};
const cards = () => roles.map(role => ({...role, owned: false, times: 0, taskCount: role.tasks.length}));

test('Every registered image ships, and portraits are not eagerly preloaded', () => {
  const {assets, requests} = setup();
  for (const file of Object.values(assets.FILES)) assert.ok(fs.existsSync(path.join(__dirname, '../game/assets', file)), file);
  assets.preload(); assets.preload();
  assert.equal(requests.length, 2);
  assert.ok(requests.every(image => !image.source.includes('role-')));
});
test('Portraits load once on demand and notify the renderer when ready', () => {
  const {assets, requests} = setup(); let redraws = 0;
  assets.onLoad(() => redraws++);
  assert.equal(assets.role('anya'), null); assets.role('anya');
  assert.equal(requests.length, 2); assert.equal(assets.pending(), 2);
  requests[0].onload();
  assert.equal(assets.role('anya'), requests[0]); assert.equal(redraws, 1); assert.equal(assets.pending(), 1);
});
test('All portraits are registered and load on demand without requesting nonexistent files', () => {
  const {assets, requests} = setup(); assets.preload(); requests.forEach(image => image.onload());
  for (const role of roles) assets.role(role.id);
  assert.equal(requests.filter(image => image.source.includes('role-')).length, roles.length);
  requests.forEach(image => image.onload());
  for (const role of roles) assert.ok(assets.role(role.id), role.id);
});
test('Failed portrait decoding retains scenery without retry storms', () => {
  const {assets, requests} = setup(); assets.preload(); requests.forEach(image => image.onload());
  const portraitIdx = requests.length;
  assets.role('anya');
  requests[portraitIdx].onerror();
  // The single-pool fallback is bg:joy;
  // either way it must be ready before the role can fall back to it.
  const fallback = requests.find(image => image.source.includes('bg-joy.jpg'));
  if (fallback) fallback.onload();
  const count = requests.length;
  for (let i = 0; i < 3; i++) assert.equal(assets.role('anya'), assets.bg('joy'));
  assert.equal(requests.length, count, 'no retry storm');
  assert.equal(assets.pending(), 0);
});
test('First frame is a complete gradient card, without the old emoji artwork', () => {
  const {art, ops} = setup(false);
  assert.equal(art.paint(rect, card('anya')), false);
  assert.ok(ops.some(op => op[0] === 'fill'));
  const text = ops.filter(op => op[0] === 'text').map(op => op[1]);
  assert.deepEqual(text, ['阿尼亚·福杰', '抽到 2 次']);
});
test('Loaded portraits render in both cards and caption-free detail thumbnails', () => {
  const {art, assets, requests, ops} = setup(); assets.role('anya'); requests[0].onload();
  assert.equal(art.paint(rect, card('anya')), true);
  ops.length = 0;
  assert.equal(art.paint(rect, card('anya'), {caption: false}), true);
  assert.equal(ops.filter(op => op[0] === 'image').length, 1);
  assert.equal(ops.filter(op => op[0] === 'text').length, 0);
});
test('Canvas image drawing errors retain a complete gradient fallback', () => {
  const {art, assets, requests, ops, failDraw} = setup(); assets.role('anya'); requests[0].onload(); failDraw();
  assert.equal(art.paint(rect, card('anya')), false);
  assert.ok(ops.some(op => op[0] === 'fill'));
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '阿尼亚·福杰'));
});
test('Locked roles show their portraits in full color, while offscreen roles are never requested', () => {
  const {view, requests, ops} = setup(); const list = cards();
  const first = list.shift(); first.owned = true; list.push(first);
  view.renderCollection(env.viewport(), {collection: {cards: list, loading: false}, scroll: 0});
  assert.ok(requests.length > 0);
  assert.ok(!requests.some(request => request.source.includes('role-anya.jpg')));
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '未解锁'));
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '阿尼亚·福杰'));
  requests.forEach(image => image.onload());
  ops.length = 0;
  view.renderCollection(env.viewport(), {collection: {cards: list, loading: false}, scroll: 0});
  assert.ok(ops.some(op => op[0] === 'image'));
});
test('2:3 grid scrolls through the last row with hit zones clipped to content', () => {
  const {view} = setup(false), vp = env.viewport();
  for (let i = 0; i < roles.length; i++) assert.equal(layout.collectionCardRect(i).h / layout.collectionCardRect(i).w, 1.5);
  const state = {collection: {cards: cards(), loading: false}, scroll: 0};
  const result = view.renderCollection(vp, state);
  state.scroll = result.contentH - layout.contentH(vp);
  const scrolled = view.renderCollection(vp, state);
  assert.ok(scrolled.zones.some(zone => zone.card.id === roles[roles.length - 1].id));
  for (const zone of scrolled.zones) {
    assert.ok(zone.rect.y >= layout.contentTop(vp) + 42);
    assert.ok(zone.rect.y + zone.rect.h <= layout.contentTop(vp) + layout.contentH(vp));
  }
});
test('Detail shows the artwork, role info and close control without overlapping text', () => {
  const {view, assets, requests, ops} = setup(); assets.role('anya'); requests[0].onload();
  const zones = view.renderSheet(env.viewport(), {selected: card('anya')});
  assert.equal(ops.filter(op => op[0] === 'image').length, 1);
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '累计抽到 2 次'));
  assert.ok(zones.some(z => z.id === 'sheet-card'), 'large holo card zone');
  const close = zones.find(z => z.id === 'sheet-close');
  assert.ok(close);
  assert.ok(ops.filter(op => op[0] === 'text' && op[1] !== '关闭').every(op => op[3] < close.rect.y));
});

test('Sheet holo card tilts with a drag and returns to rest on release', () => {
  const {view, assets, requests} = setup(); assets.role('anya'); requests[0].onload();
  const vp = env.viewport();
  const cardRect = layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2, cy = cardRect.y + cardRect.h / 2;
  animation.withTime(1000, () => view.renderSheet(vp, {selected: card('anya')}));
  assert.equal(view.sheetHolo.snapshot().dragging, false);
  assert.equal(view.sheetHolo.begin(cx, cy), true);
  view.sheetHolo.move(cardRect.x + cardRect.w * 0.9, cardRect.y + cardRect.h * 0.9);
  animation.withTime(1016, () => view.renderSheet(vp, {selected: card('anya')}));
  const tilted = view.sheetHolo.snapshot();
  assert.ok(tilted.nx > 0 && tilted.ny > 0, 'drag tilts the card');
  assert.ok(tilted.holoOpacity > 0, 'tilt shows the holo film');
  animation.withTime(1016, () => view.sheetHolo.end());
  animation.withTime(2000, () => view.renderSheet(vp, {selected: card('anya')}));
  const rested = view.sheetHolo.snapshot();
  assert.ok(Math.abs(rested.nx) < 0.01 && Math.abs(rested.ny) < 0.01, 'release returns to rest');
  assert.equal(rested.dragging, false);
});

test('Sheet holo begin outside the card does not capture the gesture', () => {
  const {view, assets, requests} = setup(); assets.role('anya'); requests[0].onload();
  const vp = env.viewport();
  animation.withTime(1000, () => view.renderSheet(vp, {selected: card('anya')}));
  assert.equal(view.sheetHolo.begin(10, 10), false);
  assert.equal(view.sheetHolo.snapshot().dragging, false);
});

test('Sheet holo card flips to the back on tap and back to the front', () => {
  const {view, assets, requests} = setup(); assets.role('anya'); requests[0].onload();
  const vp = env.viewport();
  const cardRect = layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2, cy = cardRect.y + cardRect.h / 2;
  const sel = card('anya');
  animation.withTime(1000, () => view.renderSheet(vp, {selected: sel}));
  assert.equal(view.sheetHolo.snapshot().back, false);
  animation.withTime(1000, () => { view.sheetHolo.begin(cx, cy); view.sheetHolo.end(false, true); });
  animation.withTime(1210, () => view.renderSheet(vp, {selected: sel}));
  assert.equal(view.sheetHolo.snapshot().flipping, true, 'flip animates');
  animation.withTime(1420, () => view.renderSheet(vp, {selected: sel}));
  const back = view.sheetHolo.snapshot();
  assert.equal(back.back, true, 'tap flips to the back');
  assert.equal(back.flipping, false);
  animation.withTime(1500, () => { view.sheetHolo.begin(cx, cy); view.sheetHolo.end(false, true); });
  animation.withTime(1920, () => view.renderSheet(vp, {selected: sel}));
  const front = view.sheetHolo.snapshot();
  assert.equal(front.back, false, 'tap flips back to the front');
  assert.equal(front.flipping, false);
});

test('Changing the selected role resets the sheet card to the front', () => {
  const {view, assets, requests} = setup(); assets.role('anya'); requests[0].onload();
  const vp = env.viewport();
  const cardRect = layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2, cy = cardRect.y + cardRect.h / 2;
  animation.withTime(1000, () => view.renderSheet(vp, {selected: card('anya')}));
  animation.withTime(1000, () => { view.sheetHolo.begin(cx, cy); view.sheetHolo.end(false, true); });
  animation.withTime(1420, () => view.renderSheet(vp, {selected: card('anya')}));
  assert.equal(view.sheetHolo.snapshot().back, true);
  animation.withTime(1500, () => view.renderSheet(vp, {selected: card('loid')}));
  assert.equal(view.sheetHolo.snapshot().back, false, 'new role starts on the front');
});

