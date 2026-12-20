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
  const win = () => ({windowWidth: 375, windowHeight: 812, pixelRatio: 2});
  const wx = { getWindowInfo: win, getSystemInfoSync: win };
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
  for (const name of ['assets', 'role-art', 'render', 'cardface', 'cardback', 'holo-card']) delete require.cache[require.resolve('../game/js/' + name + '.js')];
  return { requests, ops, assets: require('../game/js/assets.js'), art: require('../game/js/role-art.js'),
    view: require('../game/js/render.js'), failDraw: () => { throwing = true; } };
}
const card = id => ({...roles.find(role => role.id === id), owned: true, times: 2, taskCount: 4});
const rect = {x: 20, y: 100, w: 162.5, h: 243.75, r: 14};
const cards = () => roles.map(role => ({...role, owned: false, times: 0, taskCount: role.tasks.length}));

const EXPECTED_CARD_FILES = {
  alice: 'alice.jpg',
  snowwhite: 'snowwhite.jpg',
  thumbelina: 'thumbelina.jpg',
  sleepingbeauty: 'sleepingbeauty.jpg',
  cinderella: 'cinderella.jpg',
  peaprincess: 'fairytale-peaprincess.jpg',
  redhood: 'fairytale-redhood.jpg',
  mermaid: 'fairytale-mermaid.jpg',
  swan: 'fairytale-swan.jpg',
  rosequeen: 'fairytale-rosequeen.jpg',
  wolf: 'fairytale-wolf.jpg',
  seawitch: 'fairytale-seawitch.jpg',
  evilqueen: 'fairytale-evilqueen.jpg',
  stepmother: 'fairytale-stepmother.jpg',
  darkfairy: 'fairytale-darkfairy.jpg',
  towerwitch: 'fairytale-towerwitch.jpg',
  bluebeard: 'fairytale-bluebeard.jpg',
  snowqueen: 'fairytale-snowqueen.jpg',
};

test('config.js exposes CARD_BASE_URL and formats cover, card-back, and all 18 fairytale card URLs', () => {
  const config = require('../game/js/config.js');
  assert.equal(config.CARD_BASE_URL, 'https://roles-api.keyseek.online/cards/');
  assert.equal(config.cardUrl('cover.jpg'), 'https://roles-api.keyseek.online/cards/cover.jpg');
  assert.equal(config.cardUrl('cover'), 'https://roles-api.keyseek.online/cards/cover.jpg');
  assert.equal(config.cardUrl('card-back.jpg'), 'https://roles-api.keyseek.online/cards/card-back.jpg');
  assert.equal(config.cardUrl('cardBack'), 'https://roles-api.keyseek.online/cards/card-back.jpg');
  assert.equal(config.cardUrl(''), '');
  assert.equal(config.cardUrl(null), '');
  assert.equal(config.cardUrl('cover.jpg', 'https://cdn.example.com/cards'), 'https://cdn.example.com/cards/cover.jpg');
  assert.equal(config.cardUrl('cardBack', 'https://cdn.example.com/cards'), 'https://cdn.example.com/cards/card-back.jpg');
  for (const [id, file] of Object.entries(EXPECTED_CARD_FILES)) {
    const expected = 'https://roles-api.keyseek.online/cards/' + file;
    assert.equal(config.cardUrl(file), expected, file);
    assert.equal(config.cardUrl(id), expected, id);
  }
  const prev = config.CARD_BASE_URL;
  config.CARD_BASE_URL = 'http://127.0.0.1:8080/cards';
  assert.equal(config.cardUrl('wolf'), 'http://127.0.0.1:8080/cards/fairytale-wolf.jpg');
  config.CARD_BASE_URL = prev;
});

test('Local manifest keeps only bg/foil/sfx, remote cover preloads first, and portraits are not eagerly preloaded', () => {
  const {assets, requests} = setup();
  const localFiles = Object.values(assets.FILES);
  assert.deepEqual(Object.keys(assets.FILES).sort(), ['bg:joy', 'bg:light', 'foil:shared']);
  assert.ok(localFiles.every(file => !file.includes('pack-joy') && !/^role-.*\.jpg$/i.test(file)));
  assert.equal(assets.REMOTE_FILES['pack:joy'], 'cover.jpg');
  assert.equal(assets.REMOTE_FILES['cardback:shared'], 'card-back.jpg');
  const assetsDir = path.join(__dirname, '../game/assets');
  if (fs.existsSync(assetsDir)) {
    for (const file of localFiles) assert.ok(fs.existsSync(path.join(assetsDir, file)), file);
  }
  // No game/js module references legacy local pack-joy.jpg or role-*.jpg paths.
  const jsDir = path.join(__dirname, '../game/js');
  for (const name of fs.readdirSync(jsDir).filter(f => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(jsDir, name), 'utf8');
    assert.doesNotMatch(src, /pack-joy\.jpg/, name);
    assert.doesNotMatch(src, /role-[a-z0-9_-]+\.jpg/i, name);
  }
  assets.preload(); assets.preload();
  assert.equal(requests.length, 2);
  assert.equal(requests[0].source, 'https://roles-api.keyseek.online/cards/cover.jpg');
  assert.equal(requests[1].source, 'assets/bg-light.jpg');
});
test('Portraits load once on demand via remote URL and notify the renderer when ready', () => {
  const {assets, requests} = setup(); let redraws = 0;
  assets.onLoad(() => redraws++);
  assert.equal(assets.role('alice'), null); assets.role('alice');
  assert.equal(requests.length, 2); assert.equal(assets.pending(), 2);
  assert.equal(requests[0].source, 'https://roles-api.keyseek.online/cards/alice.jpg');
  assert.equal(requests[1].source, 'assets/bg-joy.jpg');
  requests[0].onload();
  assert.equal(assets.role('alice'), requests[0]); assert.equal(redraws, 1); assert.equal(assets.pending(), 1);
});
test('All 18 fairytale portraits map to exact remote filenames and load on demand without requesting nonexistent files', () => {
  const {assets, requests} = setup(); assets.preload(); requests.forEach(image => image.onload());
  assert.equal(roles.length, 18);
  const before = requests.length;
  for (const role of roles) assets.role(role.id);
  const roleReqs = requests.slice(before).filter(image => image.source.startsWith('https://roles-api.keyseek.online/cards/'));
  assert.equal(roleReqs.length, roles.length);
  for (const role of roles) {
    const expected = 'https://roles-api.keyseek.online/cards/' + EXPECTED_CARD_FILES[role.id];
    assert.ok(roleReqs.some(image => image.source === expected), expected);
  }
  const countAfterValid = requests.length;
  assert.equal(assets.role('nonexistent'), null);
  assert.equal(requests.length, countAfterValid);
  requests.forEach(image => image.onload());
  for (const role of roles) assert.ok(assets.role(role.id), role.id);
});
test('Failed cover and portrait decoding retain gradient/scenery fallback without retry storms', () => {
  const {assets, requests} = setup(); assets.preload();
  assert.equal(requests[0].source, 'https://roles-api.keyseek.online/cards/cover.jpg');
  requests[0].onerror();
  assert.equal(assets.pack('joy'), null);
  assert.equal(assets.pack('joy'), null);
  requests[1].onload();
  const portraitIdx = requests.length;
  assets.role('alice');
  requests[portraitIdx].onerror();
  // The single-pool fallback is bg:joy;
  // either way it must be ready before the role can fall back to it.
  const fallback = requests.find(image => image.source === 'assets/bg-joy.jpg');
  if (fallback) fallback.onload();
  const count = requests.length;
  for (let i = 0; i < 3; i++) assert.equal(assets.role('alice'), assets.bg('joy'));
  assert.equal(requests.length, count, 'no retry storm');
  assert.equal(assets.pending(), 0);
});
test('Collection preloadRoles bounds concurrency, advances on settle/error, and cancels cleanly', () => {
  const {assets, requests} = setup();
  const ids = ['alice', 'snowwhite', 'peaprincess', 'wolf', 'snowqueen', 'unknown-role'];
  assets.preloadRoles(ids);
  assert.equal(requests.length, assets.PRELOAD_CONCURRENCY);
  assert.deepEqual(requests.map(r => r.source), [
    'https://roles-api.keyseek.online/cards/alice.jpg',
    'https://roles-api.keyseek.online/cards/snowwhite.jpg',
    'https://roles-api.keyseek.online/cards/fairytale-peaprincess.jpg',
  ]);
  // Settling one via onload starts the next queued card; settling via onerror also advances.
  requests[0].onload();
  assert.equal(requests.length, 4);
  assert.equal(requests[3].source, 'https://roles-api.keyseek.online/cards/fairytale-wolf.jpg');
  // Canceling stops remaining queued items (snowqueen) from starting when in-flight settles.
  assets.cancelPreloadRoles();
  requests[1].onerror();
  requests[2].onload();
  requests[3].onload();
  assert.equal(requests.length, 4);
  assert.equal(assets.peekRole('alice'), requests[0]);
  assert.equal(assets.peekRole('snowwhite'), null);
  assert.equal(assets.peekRole('peaprincess'), requests[2]);
  assert.equal(assets.peekRole('wolf'), requests[3]);
  assert.equal(assets.peekRole('snowqueen'), null);
  assert.equal(assets.pending(), 0);
});
test('First frame is a complete gradient card, without the old emoji artwork', () => {
  const {art, ops} = setup(false);
  assert.equal(art.paint(rect, card('alice')), false);
  assert.ok(ops.some(op => op[0] === 'fill'));
  const text = ops.filter(op => op[0] === 'text').map(op => op[1]);
  assert.deepEqual(text, ['爱丽丝', '当过 2 天']);
});
test('Loaded portraits render in both cards and caption-free detail thumbnails', () => {
  const {art, assets, requests, ops} = setup(); assets.role('alice'); requests[0].onload();
  assert.equal(art.paint(rect, card('alice')), true);
  ops.length = 0;
  assert.equal(art.paint(rect, card('alice'), {caption: false}), true);
  assert.equal(ops.filter(op => op[0] === 'image').length, 1);
  assert.equal(ops.filter(op => op[0] === 'text').length, 0);
});
test('Canvas image drawing errors retain a complete gradient fallback', () => {
  const {art, assets, requests, ops, failDraw} = setup(); assets.role('alice'); requests[0].onload(); failDraw();
  assert.equal(art.paint(rect, card('alice')), false);
  assert.ok(ops.some(op => op[0] === 'fill'));
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '爱丽丝'));
});
test('Locked and offscreen roles never request or reveal their portraits, and use shared remote card-back with clean fallback', () => {
  const {view, requests, ops} = setup(); const list = cards();
  const first = list.shift(); first.owned = true; list.push(first);
  // First paint before remote card-back loads: requests only shared card-back.jpg (never any role portrait), draws coordinated fallback ribbon.
  view.renderCollection(env.viewport(), {collection: {cards: list, loading: false}, scroll: 0});
  assert.equal(requests.length, 1);
  assert.equal(requests[0].source, 'https://roles-api.keyseek.online/cards/card-back.jpg');
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '童话弹'));
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '爱丽丝'));
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '?'));

  // Once remote card-back.jpg loads: renders remote artwork directly with zero double-layered text.
  ops.length = 0;
  requests[0].onload();
  view.renderCollection(env.viewport(), {collection: {cards: list, loading: false}, scroll: 0});
  assert.equal(requests.length, 1, 'card-back.jpg is cached and not re-requested');
  assert.ok(ops.some(op => op[0] === 'image' && op[1] === requests[0]));
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '童话弹'), 'no double-layered text over remote card-back');
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '?'));
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '还没抽到'));
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '爱丽丝'));
});
test('Failed remote card-back decoding retains gradient + cream ribbon fallback without retry storms', () => {
  const {view, assets, requests, ops} = setup(); const list = cards();
  view.renderCollection(env.viewport(), {collection: {cards: list, loading: false}, scroll: 0});
  assert.equal(requests.length, 1);
  assert.equal(requests[0].source, 'https://roles-api.keyseek.online/cards/card-back.jpg');
  requests[0].onerror();
  ops.length = 0;
  for (let i = 0; i < 3; i++) {
    assert.equal(assets.cardBack(), null);
    view.renderCollection(env.viewport(), {collection: {cards: list, loading: false}, scroll: 0});
  }
  assert.equal(requests.length, 1, 'no retry storm after card-back load error');
  assert.equal(assets.pending(), 0);
  assert.equal(ops.filter(op => op[0] === 'image').length, 0);
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '童话弹'));

  // Canvas drawImage decode error on loaded card-back also falls back cleanly.
  const thrown = setup();
  thrown.view.renderCollection(env.viewport(), {collection: {cards: cards(), loading: false}, scroll: 0});
  thrown.requests[0].onload();
  thrown.failDraw();
  thrown.ops.length = 0;
  thrown.view.renderCollection(env.viewport(), {collection: {cards: cards(), loading: false}, scroll: 0});
  assert.ok(thrown.ops.some(op => op[0] === 'text' && op[1] === '童话弹'));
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
  const {view, assets, requests, ops} = setup(); assets.role('alice'); requests[0].onload();
  const zones = view.renderSheet(env.viewport(), {selected: card('alice')});
  assert.equal(ops.filter(op => op[0] === 'image').length, 1);
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '当过 2 天'));
  assert.ok(zones.some(z => z.id === 'sheet-card'), 'large holo card zone');
  const close = zones.find(z => z.id === 'sheet-close');
  assert.ok(close);
  assert.ok(ops.filter(op => op[0] === 'text' && op[1] !== '收起来').every(op => op[3] < close.rect.y));
});

test('Sheet holo card tilts with a drag and returns to rest on release', () => {
  const {view, assets, requests} = setup(); assets.role('alice'); requests[0].onload();
  const vp = env.viewport();
  const cardRect = layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2, cy = cardRect.y + cardRect.h / 2;
  animation.withTime(1000, () => view.renderSheet(vp, {selected: card('alice')}));
  assert.equal(view.sheetHolo.snapshot().dragging, false);
  assert.equal(view.sheetHolo.begin(cx, cy), true);
  view.sheetHolo.move(cardRect.x + cardRect.w * 0.9, cardRect.y + cardRect.h * 0.9);
  animation.withTime(1016, () => view.renderSheet(vp, {selected: card('alice')}));
  const tilted = view.sheetHolo.snapshot();
  assert.ok(tilted.nx > 0 && tilted.ny > 0, 'drag tilts the card');
  assert.ok(tilted.holoOpacity > 0, 'tilt shows the holo film');
  animation.withTime(1016, () => view.sheetHolo.end());
  animation.withTime(2000, () => view.renderSheet(vp, {selected: card('alice')}));
  const rested = view.sheetHolo.snapshot();
  assert.ok(Math.abs(rested.nx) < 0.01 && Math.abs(rested.ny) < 0.01, 'release returns to rest');
  assert.equal(rested.dragging, false);
});

test('Sheet holo begin outside the card does not capture the gesture', () => {
  const {view, assets, requests} = setup(); assets.role('alice'); requests[0].onload();
  const vp = env.viewport();
  animation.withTime(1000, () => view.renderSheet(vp, {selected: card('alice')}));
  assert.equal(view.sheetHolo.begin(10, 10), false);
  assert.equal(view.sheetHolo.snapshot().dragging, false);
});

test('Sheet holo card flips to the back on tap and back to the front', () => {
  const {view, assets, requests} = setup(); assets.role('alice'); requests[0].onload();
  const vp = env.viewport();
  const cardRect = layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2, cy = cardRect.y + cardRect.h / 2;
  const sel = card('alice');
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
  const {view, assets, requests} = setup(); assets.role('alice'); requests[0].onload();
  const vp = env.viewport();
  const cardRect = layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2, cy = cardRect.y + cardRect.h / 2;
  animation.withTime(1000, () => view.renderSheet(vp, {selected: card('alice')}));
  animation.withTime(1000, () => { view.sheetHolo.begin(cx, cy); view.sheetHolo.end(false, true); });
  animation.withTime(1420, () => view.renderSheet(vp, {selected: card('alice')}));
  assert.equal(view.sheetHolo.snapshot().back, true);
  animation.withTime(1500, () => view.renderSheet(vp, {selected: card('snowwhite')}));
  assert.equal(view.sheetHolo.snapshot().back, false, 'new role starts on the front');
});

test('app.js preloads only owned collection cards on collection tab and cancels on tab switch', async () => {
  const imageRequests = [];
  const win = () => ({windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: {top: 44, bottom: 778}});
  const ctx = new Proxy({
    measureText: text => ({width: String(text).length * 6}),
    createLinearGradient: () => ({addColorStop() {}}),
    createRadialGradient: () => ({addColorStop() {}}),
  }, {get(target, key) { return key in target ? target[key] : () => {}; }});
  const canvas = {width: 750, height: 1624, getContext: () => ctx};
  const collected = [
    {roleId: 'alice', times: 2},
    {roleId: 'peaprincess', times: 1},
    {roleId: 'wolf', times: 1},
    {roleId: 'snowqueen', times: 1},
  ];
  const wx = {
    getWindowInfo: win,
    getSystemInfoSync: win,
    getStorageSync: () => 'tok',
    setStorageSync() {},
    removeStorageSync() {},
    createCanvas: () => canvas,
    createImage: () => {
      const img = {width: 512, height: 768};
      Object.defineProperty(img, 'src', {set(src) { img.source = src; imageRequests.push(img); }});
      return img;
    },
    request(opts) {
      queueMicrotask(() => {
        if (opts.url.includes('/api/draw/today')) {
          opts.success({statusCode: 200, data: {ok: true, data: {date: '2026-12-20', drawn: false, offer: roles.slice(0, 9)}}});
        } else if (opts.url.includes('/api/stats')) {
          opts.success({statusCode: 200, data: {ok: true, data: {streak: 1, totalDays: 4, totalTasks: 16, doneTasks: 8, completionRate: 0.5, collected}}});
        } else {
          opts.success({statusCode: 200, data: {ok: true, data: {}}});
        }
      });
    },
    onTouchStart() {}, onTouchMove() {}, onTouchEnd() {}, onTouchCancel() {},
    onHide() {}, onShow() {},
  };
  env.setWx(wx);
  const mods = ['config', 'assets', 'api', 'store', 'role-art', 'cardface', 'cardback', 'today-card', 'calendar-card', 'render', 'packview', 'app'];
  for (const name of mods) delete require.cache[require.resolve('../game/js/' + name + '.js')];
  const app = require('../game/js/app.js');
  const assets = require('../game/js/assets.js');
  const session = app.start();
  await new Promise(resolve => setTimeout(resolve, 20));
  // Boot preloads cover first and bg-light, zero role portraits (foil may load lazily on pack paint).
  assert.equal(imageRequests[0].source, 'https://roles-api.keyseek.online/cards/cover.jpg');
  assert.equal(imageRequests[1].source, 'assets/bg-light.jpg');
  assert.ok(imageRequests.slice(1).every(r => r.source.startsWith('assets/')));

  // Entering collection tab preloads owned cards with bounded concurrency and shared card-back, never locked portraits.
  const beforeCollection = imageRequests.length;
  session.store.setTab('collection');
  await new Promise(resolve => setTimeout(resolve, 20));
  const remoteReqs = imageRequests.slice(beforeCollection).filter(r => r.source.startsWith('https://roles-api.keyseek.online/cards/'));
  const roleReqs = remoteReqs.filter(r => r.source !== 'https://roles-api.keyseek.online/cards/card-back.jpg');
  assert.equal(roleReqs.length, assets.PRELOAD_CONCURRENCY);
  assert.deepEqual(roleReqs.map(r => r.source), [
    'https://roles-api.keyseek.online/cards/alice.jpg',
    'https://roles-api.keyseek.online/cards/fairytale-peaprincess.jpg',
    'https://roles-api.keyseek.online/cards/fairytale-wolf.jpg',
  ]);
  // Leaving collection cancels snowqueen before in-flight images settle.
  session.store.setTab('today');
  const beforeSettle = imageRequests.length;
  roleReqs.forEach(img => img.onload());
  assert.equal(imageRequests.length, beforeSettle);
  assert.equal(assets.peekRole('snowqueen'), null);
  assert.equal(assets.peekRole('cinderella'), null);
});

test('serve-web CSP allows remote card images from https://roles-api.keyseek.online', async () => {
  const {createServer} = require('./serve-web.cjs');
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/health`);
    const csp = res.headers.get('content-security-policy') || '';
    assert.match(csp, /img-src[^;]*'self'[^;]*data:[^;]*https:\/\/roles-api\.keyseek\.online/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

