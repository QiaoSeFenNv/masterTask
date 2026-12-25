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
    createRadialGradient: () => ({addColorStop() {}}),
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
  athena: 'greek-athena.jpg',
  psycheeros: 'greek-psyche-eros.jpg',
};

test('config.js exposes CARD_BASE_URL and formats cover, card-back-greek, exclusive psyche back, and Greek 2-card URLs', () => {
  const config = require('../game/js/config.js');
  assert.equal(config.CARD_BASE_URL, 'https://roles-api.keyseek.online/cards/');
  assert.equal(config.CARD_FILES.cardBack, 'card-back-greek.jpg');
  assert.equal(config.CARD_FILES.backPsycheeros, 'back-psyche-eros.jpg');
  assert.equal(config.cardUrl('greek-psyche-eros.jpg'), 'https://roles-api.keyseek.online/cards/greek-psyche-eros.jpg');
  assert.equal(config.cardUrl('cover'), 'https://roles-api.keyseek.online/cards/greek-psyche-eros.jpg');
  assert.equal(config.cardUrl('card-back-greek.jpg'), 'https://roles-api.keyseek.online/cards/card-back-greek.jpg');
  assert.equal(config.cardUrl('cardBack'), 'https://roles-api.keyseek.online/cards/card-back-greek.jpg');
  assert.equal(config.cardUrl('back-psyche-eros.jpg'), 'https://roles-api.keyseek.online/cards/back-psyche-eros.jpg');
  assert.equal(config.cardUrl('backPsycheeros'), 'https://roles-api.keyseek.online/cards/back-psyche-eros.jpg');
  assert.equal(config.cardUrl(''), '');
  assert.equal(config.cardUrl(null), '');
  assert.equal(config.cardUrl('cover', 'https://cdn.example.com/cards'), 'https://cdn.example.com/cards/greek-psyche-eros.jpg');
  assert.equal(config.cardUrl('cardBack', 'https://cdn.example.com/cards'), 'https://cdn.example.com/cards/card-back-greek.jpg');
  assert.equal(config.cardUrl('backPsycheeros', 'https://cdn.example.com/cards'), 'https://cdn.example.com/cards/back-psyche-eros.jpg');
  for (const [id, file] of Object.entries(EXPECTED_CARD_FILES)) {
    const expected = 'https://roles-api.keyseek.online/cards/' + file;
    assert.equal(config.cardUrl(file), expected, file);
    assert.equal(config.cardUrl(id), expected, id);
  }
  const prev = config.CARD_BASE_URL;
  config.CARD_BASE_URL = 'http://127.0.0.1:8080/cards';
  assert.equal(config.cardUrl('athena'), 'http://127.0.0.1:8080/cards/greek-athena.jpg');
  config.CARD_BASE_URL = prev;
});

test('Local manifest keeps only bg/foil/sfx, remote cover preloads first, and portraits are not eagerly preloaded', () => {
  const {assets, requests} = setup();
  const localFiles = Object.values(assets.FILES);
  assert.deepEqual(Object.keys(assets.FILES).sort(), ['bg:joy', 'bg:light', 'foil:shared']);
  assert.ok(localFiles.every(file => !file.includes('pack-joy') && !/^role-.*\.jpg$/i.test(file)));
  assert.equal(assets.REMOTE_FILES['pack:joy'], 'greek-psyche-eros.jpg');
  assert.equal(assets.REMOTE_FILES['cardback:shared'], 'card-back-greek.jpg');
  assert.equal(assets.REMOTE_FILES['cardback:psycheeros'], 'back-psyche-eros.jpg');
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
  assert.equal(requests[0].source, 'https://roles-api.keyseek.online/cards/greek-psyche-eros.jpg');
  assert.equal(requests[1].source, 'assets/bg-light.jpg');
});
test('Portraits load once on demand via remote URL and notify the renderer when ready', () => {
  const {assets, requests} = setup(); let redraws = 0;
  assets.onLoad(() => redraws++);
  assert.equal(assets.role('athena'), null); assets.role('athena');
  assert.equal(requests.length, 2); assert.equal(assets.pending(), 2);
  assert.equal(requests[0].source, 'https://roles-api.keyseek.online/cards/greek-athena.jpg');
  assert.equal(requests[1].source, 'assets/bg-joy.jpg');
  requests[0].onload();
  assert.equal(assets.role('athena'), requests[0]); assert.equal(redraws, 1); assert.equal(assets.pending(), 1);
});
test('Both Greek portraits map to exact remote filenames and load on demand without requesting nonexistent files', () => {
  const {assets, requests} = setup(); assets.preload(); requests.forEach(image => image.onload());
  assert.equal(roles.length, 2);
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
  assert.equal(assets.role('alice'), null);
  assert.equal(requests.length, countAfterValid);
  requests.forEach(image => image.onload());
  for (const role of roles) assert.ok(assets.role(role.id), role.id);
});
test('Failed cover and portrait decoding retain gradient/scenery fallback without retry storms', () => {
  const {assets, requests} = setup(); assets.preload();
  assert.equal(requests[0].source, 'https://roles-api.keyseek.online/cards/greek-psyche-eros.jpg');
  requests[0].onerror();
  assert.equal(assets.pack('joy'), null);
  assert.equal(assets.pack('joy'), null);
  requests[1].onload();
  const portraitIdx = requests.length;
  assets.role('athena');
  requests[portraitIdx].onerror();
  // The single-pool fallback is bg:joy;
  // either way it must be ready before the role can fall back to it.
  const fallback = requests.find(image => image.source === 'assets/bg-joy.jpg');
  if (fallback) fallback.onload();
  const count = requests.length;
  for (let i = 0; i < 3; i++) assert.equal(assets.role('athena'), assets.bg('joy'));
  assert.equal(requests.length, count, 'no retry storm');
  assert.equal(assets.pending(), 0);
});
test('Collection preloadRoles bounds concurrency, skips unknown roles, and settles cleanly', () => {
  const {assets, requests} = setup();
  const ids = ['athena', 'psycheeros', 'alice', 'unknown-role'];
  assets.preloadRoles(ids);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests.map(r => r.source), [
    'https://roles-api.keyseek.online/cards/greek-athena.jpg',
    'https://roles-api.keyseek.online/cards/greek-psyche-eros.jpg',
  ]);
  requests[0].onload();
  requests[1].onerror();
  assert.equal(assets.peekRole('athena'), requests[0]);
  assert.equal(assets.peekRole('psycheeros'), null);
  assert.equal(assets.peekRole('alice'), null);
  assert.equal(assets.pending(), 0);
});
test('First frame is a complete gradient card, without the old emoji artwork', () => {
  const {art, ops} = setup(false);
  assert.equal(art.paint(rect, card('athena')), false);
  assert.ok(ops.some(op => op[0] === 'fill'));
  const text = ops.filter(op => op[0] === 'text').map(op => op[1]);
  assert.deepEqual(text, ['雅典娜·清醒', '当过 1 天 · 抽到 2 次']);
});
test('Loaded portraits render in both cards and caption-free detail thumbnails', () => {
  const {art, assets, requests, ops} = setup(); assets.role('athena'); requests[0].onload();
  assert.equal(art.paint(rect, card('athena')), true);
  ops.length = 0;
  assert.equal(art.paint(rect, card('athena'), {caption: false}), true);
  assert.equal(ops.filter(op => op[0] === 'image').length, 1);
  assert.equal(ops.filter(op => op[0] === 'text').length, 0);
});
test('Canvas image drawing errors retain a complete gradient fallback', () => {
  const {art, assets, requests, ops, failDraw} = setup(); assets.role('athena'); requests[0].onload(); failDraw();
  assert.equal(art.paint(rect, card('athena')), false);
  assert.ok(ops.some(op => op[0] === 'fill'));
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '雅典娜·清醒'));
});
test('Locked and offscreen roles never request or reveal their portraits, and use shared remote card-back-greek with text-free fallback', () => {
  const {view, requests, ops} = setup(); const list = cards();
  // Keep both cards locked first to ensure zero role portraits are requested on locked collection grid.
  // First paint before remote card-back loads: requests only shared card-back-greek.jpg (never any role portrait), draws text-free gradient fallback.
  view.renderCollection(env.viewport(), {collection: {cards: list, loading: false}, scroll: 0});
  assert.equal(requests.length, 1);
  assert.equal(requests[0].source, 'https://roles-api.keyseek.online/cards/card-back-greek.jpg');
  assert.ok(ops.some(op => op[0] === 'fill'));
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '希腊弹'), 'no 希腊弹 text overlay on card-back fallback');
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '雅典娜·清醒'));
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '?'));
  assert.ok(!ops.some(op => op[0] === 'text' && String(op[1]).includes('For the one who doesn')), 'motto never appears on locked card-back');

  // Once remote card-back-greek.jpg loads: renders remote artwork directly with zero text overlay.
  ops.length = 0;
  requests[0].onload();
  view.renderCollection(env.viewport(), {collection: {cards: list, loading: false}, scroll: 0});
  assert.equal(requests.length, 1, 'card-back-greek.jpg is cached and not re-requested');
  assert.ok(ops.some(op => op[0] === 'image' && op[1] === requests[0]));
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '希腊弹'), 'no double-layered text over remote card-back');
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '童话弹'), 'no double-layered text over remote card-back');
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '?'));
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '还没抽到'));
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '雅典娜·清醒'));
});
test('Failed remote card-back decoding retains text-free gradient fallback without retry storms', () => {
  const {view, assets, requests, ops} = setup(); const list = cards();
  view.renderCollection(env.viewport(), {collection: {cards: list, loading: false}, scroll: 0});
  assert.equal(requests.length, 1);
  assert.equal(requests[0].source, 'https://roles-api.keyseek.online/cards/card-back-greek.jpg');
  requests[0].onerror();
  ops.length = 0;
  for (let i = 0; i < 3; i++) {
    assert.equal(assets.cardBack(), null);
    view.renderCollection(env.viewport(), {collection: {cards: list, loading: false}, scroll: 0});
  }
  assert.equal(requests.length, 1, 'no retry storm after card-back load error');
  assert.equal(assets.pending(), 0);
  assert.equal(ops.filter(op => op[0] === 'image').length, 0);
  assert.ok(ops.some(op => op[0] === 'fill'));
  assert.ok(!ops.some(op => op[0] === 'text' && op[1] === '希腊弹'));

  // Canvas drawImage decode error on loaded card-back also falls back cleanly without overlaying text.
  const thrown = setup();
  thrown.view.renderCollection(env.viewport(), {collection: {cards: cards(), loading: false}, scroll: 0});
  thrown.requests[0].onload();
  thrown.failDraw();
  thrown.ops.length = 0;
  thrown.view.renderCollection(env.viewport(), {collection: {cards: cards(), loading: false}, scroll: 0});
  assert.ok(thrown.ops.some(op => op[0] === 'fill'));
  assert.ok(!thrown.ops.some(op => op[0] === 'text' && op[1] === '希腊弹'));
});
test('2:3 grid renders all roles with hit zones clipped to content', () => {
  const {view} = setup(false), vp = env.viewport();
  for (let i = 0; i < roles.length; i++) assert.equal(layout.collectionCardRect(i).h / layout.collectionCardRect(i).w, 1.5);
  const state = {collection: {cards: cards(), loading: false}, scroll: 0};
  const result = view.renderCollection(vp, state);
  state.scroll = Math.max(0, result.contentH - layout.contentH(vp));
  const scrolled = view.renderCollection(vp, state);
  assert.ok(scrolled.zones.some(zone => zone.card.id === roles[roles.length - 1].id));
  for (const zone of scrolled.zones) {
    assert.ok(zone.rect.y >= layout.contentTop(vp) + 42);
    assert.ok(zone.rect.y + zone.rect.h <= layout.contentTop(vp) + layout.contentH(vp));
  }
});
test('Detail shows the artwork, role info and close control without overlapping text', () => {
  const {view, assets, requests, ops} = setup(); assets.role('athena'); requests[0].onload();
  const zones = view.renderSheet(env.viewport(), {selected: card('athena')});
  assert.equal(ops.filter(op => op[0] === 'image').length, 1);
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '当过 1 天 · 抽到 2 次'));
  assert.ok(zones.some(z => z.id === 'sheet-card'), 'large holo card zone');
  const close = zones.find(z => z.id === 'sheet-close');
  assert.ok(close);
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '往下划可以合成 ↓' && op[2] < close.rect.x), 'first screen shows left-aligned fusion scroll cue without overlapping close button');
  assert.ok(ops.filter(op => op[0] === 'text' && op[1] !== '关闭' && op[1] !== '往下划可以合成 ↓').every(op => op[3] < close.rect.y));

  // Owned psycheeros detail sheet does not display motto (exclusive to today card back) and keeps text above close button.
  ops.length = 0;
  const peZones = view.renderSheet(env.viewport(), {selected: card('psycheeros')});
  const peClose = peZones.find(z => z.id === 'sheet-close');
  assert.ok(peClose);
  assert.ok(!ops.some(op => op[0] === 'text' && (String(op[1]).includes("For the one who doesn") || String(op[1]).includes('心有所向'))),
    'collection detail sheet must not display motto');
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '往下划可以合成 ↓' && op[2] < peClose.rect.x), 'psycheeros first screen shows left-aligned fusion scroll cue');
  assert.ok(ops.filter(op => op[0] === 'text' && op[1] !== '关闭' && op[1] !== '往下划可以合成 ↓').every(op => op[3] < peClose.rect.y));
});

test('Sheet holo card tilts with a drag and returns to rest on release', () => {
  const {view, assets, requests} = setup(); assets.role('athena'); requests[0].onload();
  const vp = env.viewport();
  const cardRect = layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2, cy = cardRect.y + cardRect.h / 2;
  animation.withTime(1000, () => view.renderSheet(vp, {selected: card('athena')}));
  assert.equal(view.sheetHolo.snapshot().dragging, false);
  assert.equal(view.sheetHolo.begin(cx, cy), true);
  view.sheetHolo.move(cardRect.x + cardRect.w * 0.9, cardRect.y + cardRect.h * 0.9);
  animation.withTime(1016, () => view.renderSheet(vp, {selected: card('athena')}));
  const tilted = view.sheetHolo.snapshot();
  assert.ok(tilted.nx > 0 && tilted.ny > 0, 'drag tilts the card');
  assert.ok(tilted.holoOpacity > 0, 'tilt shows the holo film');
  animation.withTime(1016, () => view.sheetHolo.end());
  animation.withTime(2000, () => view.renderSheet(vp, {selected: card('athena')}));
  const rested = view.sheetHolo.snapshot();
  assert.ok(Math.abs(rested.nx) < 0.01 && Math.abs(rested.ny) < 0.01, 'release returns to rest');
  assert.equal(rested.dragging, false);
});

test('Sheet holo begin outside the card does not capture the gesture', () => {
  const {view, assets, requests} = setup(); assets.role('athena'); requests[0].onload();
  const vp = env.viewport();
  animation.withTime(1000, () => view.renderSheet(vp, {selected: card('athena')}));
  assert.equal(view.sheetHolo.begin(10, 10), false);
  assert.equal(view.sheetHolo.snapshot().dragging, false);
});

test('Sheet tap opens fullscreen card viewer without flipping; tapping card face shows exclusive/unified back and returns to front', () => {
  const {view, assets, requests, ops} = setup(); assets.role('athena'); requests[0].onload();
  const vp = env.viewport();
  const cardRect = layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2, cy = cardRect.y + cardRect.h / 2;
  const sel = card('athena');
  animation.withTime(1000, () => view.renderSheet(vp, {selected: sel}));
  assert.equal(view.sheetHolo.snapshot().back, false);
  assert.equal(view.cardViewer.isOpen(), false);
  assert.ok(!ops.some(op => op[0] === 'text' && String(op[1]).includes('放大欣赏')), 'detail sheet hint never says 放大欣赏');

  // Tap on sheet card opens fullscreen viewer and stays on front (no flip).
  animation.withTime(1000, () => { view.sheetHolo.begin(cx, cy); view.sheetHolo.end(false, true); });
  ops.length = 0;
  const viewerZones = animation.withTime(1016, () => view.renderSheet(vp, {selected: sel}));
  assert.equal(view.cardViewer.isOpen(), true, 'tap opens card viewer');
  assert.equal(view.cardViewer.snapshot().open, true);
  assert.equal(view.cardViewer.snapshot().count, 1);
  assert.equal(view.cardViewer.snapshot().activeIndex, 0);
  assert.equal('scale' in view.cardViewer.snapshot(), false, 'no zoom scale field in viewer snapshot');
  assert.equal('panX' in view.cardViewer.snapshot(), false, 'no panX field in viewer snapshot');
  assert.equal('pinching' in view.cardViewer.snapshot(), false, 'no pinching field in viewer snapshot');
  assert.equal(view.sheetHolo.snapshot().back, false, 'tap on sheet card does not flip');
  assert.equal(view.sheetHolo.snapshot().flipping, false);
  assert.deepEqual(viewerZones.map(z => z.id), [
    'viewer-backdrop', 'viewer-card', 'viewer-tier', 'viewer-tier', 'viewer-tier', 'viewer-close',
  ], 'single owned card exposes backdrop, card, 3 tier selector buttons, and close zones only (no zoom/arrows)');
  assert.ok(!viewerZones.some(z => z.id === 'sheet-close' || z.id === 'sheet-card'), 'viewer owns hit zones exclusively');
  assert.ok(ops.some(op => op[0] === 'text' && String(op[1]).includes('第 1 / 1 张')), 'viewer shows header with N/M count');
  assert.ok(ops.some(op => op[0] === 'text' && String(op[1]).includes('点一下翻面')), 'viewer shows tap-to-flip hint');

  // Flip inside viewer animates to athena unified back (420ms).
  animation.withTime(1050, () => view.cardViewer.flip());
  animation.withTime(1260, () => view.renderSheet(vp, {selected: sel}));
  assert.equal(view.sheetHolo.snapshot().flipping, true, 'viewer flip animates');
  assert.equal(view.cardViewer.snapshot().busy, true, 'viewer reports busy while flipping');
  ops.length = 0;
  animation.withTime(1470, () => view.renderSheet(vp, {selected: sel}));
  const back = view.cardViewer.snapshot();
  assert.equal(back.back, true, 'viewer flip turns to the back');
  assert.equal(back.flipping, false);
  assert.ok(ops.some(op => op[0] === 'text' && String(op[1]).includes('点一下翻回正面')), 'back state shows flip-back hint');
  const sharedReq = requests.find(r => r.source === 'https://roles-api.keyseek.online/cards/card-back-greek.jpg');
  assert.ok(sharedReq, 'athena viewer back requests unified card-back-greek.jpg');
  assert.ok(!requests.some(r => r.source === 'https://roles-api.keyseek.online/cards/back-psyche-eros.jpg'), 'athena viewer back never requests psycheeros exclusive back');
  assert.ok(!ops.some(op => op[0] === 'text' && (op[1] === '人物小记' || op[1] === '每日角色')), 'viewer back removes legacy cream copy');
  sharedReq.onload();
  ops.length = 0;
  animation.withTime(1490, () => view.renderSheet(vp, {selected: sel}));
  assert.ok(ops.some(op => op[0] === 'image' && op[1] === sharedReq), 'athena viewer back paints unified card-back-greek.jpg');
  assert.equal(assets.cardBackFor('athena'), sharedReq);
  assert.equal(assets.cardBackFor('unknown-role'), sharedReq);

  // Flip again inside viewer returns to front.
  animation.withTime(1550, () => view.cardViewer.flip());
  ops.length = 0;
  animation.withTime(1970, () => view.renderSheet(vp, {selected: sel}));
  const front = view.cardViewer.snapshot();
  assert.equal(front.back, false, 'second viewer flip returns to the front');
  assert.equal(front.flipping, false);
  assert.ok(ops.some(op => op[0] === 'text' && String(op[1]).includes('点一下翻面')), 'front state shows flip hint');

  // Owned psycheeros viewer flip requests exclusive back-psyche-eros.jpg and paints full artwork with zero code-drawn motto/legacy copy.
  const peSel = card('psycheeros');
  animation.withTime(2000, () => view.renderSheet(vp, {selected: peSel}));
  assert.equal(view.cardViewer.isOpen(), false, 'switching role externally closes viewer');
  animation.withTime(2000, () => { view.sheetHolo.begin(cx, cy); view.sheetHolo.end(false, true); });
  assert.equal(view.cardViewer.isOpen(), true);
  animation.withTime(2000, () => view.cardViewer.flip());
  ops.length = 0;
  animation.withTime(2420, () => view.renderSheet(vp, {selected: peSel}));
  assert.equal(view.cardViewer.snapshot().back, true);
  const psycheBackReq = requests.find(r => r.source === 'https://roles-api.keyseek.online/cards/back-psyche-eros.jpg');
  assert.ok(psycheBackReq, 'psycheeros viewer back requests exclusive back-psyche-eros.jpg');
  assert.equal(assets.cardBackFor('psycheeros'), null, 'exclusive back returns null while still loading');
  // While exclusive back is still loading, cardback falls back cleanly to already-loaded shared back.
  assert.ok(ops.some(op => op[0] === 'image' && op[1] === sharedReq), 'falls back to shared back while exclusive back is pending');
  psycheBackReq.onload();
  assert.equal(assets.cardBackFor('psycheeros'), psycheBackReq, 'exclusive back resolves once loaded');
  ops.length = 0;
  animation.withTime(2440, () => view.renderSheet(vp, {selected: peSel}));
  assert.ok(ops.some(op => op[0] === 'image' && op[1] === psycheBackReq), 'psycheeros viewer back paints exclusive back-psyche-eros.jpg');
  assert.ok(!ops.some(op => op[0] === 'text' && (op[1] === '人物小记' || op[1] === '每日角色' || String(op[1]).includes("For the one who doesn") || String(op[1]).includes('心有所向'))),
    'psycheeros viewer back draws zero overlay motto or legacy cream text');

  // Closing viewer while on back resets to front and restores sheet zones.
  view.cardViewer.close();
  const sheetZonesAfterClose = animation.withTime(2500, () => view.renderSheet(vp, {selected: peSel}));
  assert.equal(view.cardViewer.isOpen(), false);
  assert.equal(view.sheetHolo.snapshot().back, false, 'closing viewer restores front on detail sheet');
  assert.ok(sheetZonesAfterClose.some(z => z.id === 'sheet-card') && sheetZonesAfterClose.some(z => z.id === 'sheet-close'));

  // Exclusive back failure returns null cleanly without retry storm and falls back to shared back.
  const failed = setup();
  assert.equal(failed.assets.cardBackFor('psycheeros'), null);
  const failReq = failed.requests.find(r => r.source === 'https://roles-api.keyseek.online/cards/back-psyche-eros.jpg');
  assert.ok(failReq);
  failReq.onerror();
  const reqCountAfterFail = failed.requests.length;
  assert.equal(failed.assets.cardBackFor('psycheeros'), null);
  assert.equal(failed.assets.cardBackFor('psycheeros'), null);
  assert.equal(failed.requests.length, reqCountAfterFail, 'no retry storm on exclusive back error');
});

test('Changing the selected role externally or closing detail resets viewer and card back to the front', () => {
  const {view, assets, requests} = setup(); assets.role('athena'); requests[0].onload();
  const vp = env.viewport();
  const cardRect = layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2, cy = cardRect.y + cardRect.h / 2;
  animation.withTime(1000, () => view.renderSheet(vp, {selected: card('athena')}));
  animation.withTime(1000, () => { view.sheetHolo.begin(cx, cy); view.sheetHolo.end(false, true); view.cardViewer.flip(); });
  animation.withTime(1420, () => view.renderSheet(vp, {selected: card('athena')}));
  assert.equal(view.cardViewer.isOpen(), true);
  assert.equal(view.sheetHolo.snapshot().back, true);
  animation.withTime(1500, () => view.renderSheet(vp, {selected: card('psycheeros')}));
  assert.equal(view.cardViewer.isOpen(), false, 'new external role closes viewer');
  assert.equal(view.sheetHolo.snapshot().back, false, 'new role starts on the front');
});

test('Locked role taps never open card viewer', () => {
  const {view} = setup();
  const vp = env.viewport();
  const cardRect = layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2, cy = cardRect.y + cardRect.h / 2;

  const lockedRole = {...roles.find(r => r.id === 'athena'), owned: false, times: 0};
  const zones = animation.withTime(1000, () => view.renderSheet(vp, {selected: lockedRole}));
  assert.ok(zones.some(z => z.id === 'sheet-card'));
  assert.ok(!zones.some(z => z.id === 'sheet-tier'), 'locked role exposes no tier selector');
  assert.equal(view.sheetHolo.begin(cx, cy), false, 'locked role rejects holo capture');
  assert.equal(view.cardViewer.open(), false, 'locked role cannot open card viewer');
  assert.equal(view.cardViewer.isOpen(), false);
});

test('Fullscreen card viewer supports calendar-style layout, swipe & arrow switching across owned cards only, tap-to-flip, small-drag holo/parallax without swipe conflict, and state preservation on close', async () => {
  const win = () => ({windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: {top: 44, bottom: 778}});
  const ctx = new Proxy({
    measureText: text => ({width: String(text).length * 6}),
    createLinearGradient: () => ({addColorStop() {}}),
    createRadialGradient: () => ({addColorStop() {}}),
  }, {get(target, key) { return key in target ? target[key] : () => {}; }});
  const canvas = {width: 750, height: 1624, getContext: () => ctx};
  let onHideCb = null;
  const offer9 = Array.from({length: 9}, (_, i) => roles[i % roles.length]);
  const wx = {
    getWindowInfo: win,
    getSystemInfoSync: win,
    getStorageSync: () => 'tok',
    setStorageSync() {},
    removeStorageSync() {},
    createCanvas: () => canvas,
    createImage: () => {
      const img = {width: 512, height: 768};
      Object.defineProperty(img, 'src', {set(src) { img.source = src; }});
      return img;
    },
    request(opts) {
      queueMicrotask(() => {
        if (opts.url.includes('/api/draw/today')) {
          opts.success({statusCode: 200, data: {ok: true, data: {date: '2026-12-23', drawn: false, offer: offer9}}});
        } else {
          opts.success({statusCode: 200, data: {ok: true, data: {collected: [{roleId: 'psycheeros', times: 2}, {roleId: 'athena', times: 1}]}}});
        }
      });
    },
    onTouchStart() {}, onTouchMove() {}, onTouchEnd() {}, onTouchCancel() {},
    onHide(cb) { onHideCb = cb; }, onShow() {},
  };
  env.setWx(wx);
  const mods = ['config', 'assets', 'api', 'store', 'role-art', 'cardface', 'cardback', 'today-card', 'render', 'packview', 'app'];
  for (const name of mods) delete require.cache[require.resolve('../game/js/' + name + '.js')];
  const app = require('../game/js/app.js');
  const view = require('../game/js/render.js');
  const session = app.start();
  await new Promise(resolve => setTimeout(resolve, 20));

  // Verify short/tall viewport layout preserves 2:3 ratio without overlapping close button, arrows, tier selector, or hint.
  for (const h of [540, 667, 812]) {
    const vl = view.cardViewer.layout({width: 375, height: h, safeTop: h === 812 ? 44 : 0, safeBottom: h === 812 ? 34 : 0});
    assert.ok(Math.abs(vl.card.w / vl.card.h - 2 / 3) < 1e-6, `2:3 ratio at height ${h}`);
    assert.ok(vl.card.y > vl.close.y + vl.close.h, `card below close button at height ${h}`);
    assert.ok(Array.isArray(vl.tierSelector) && vl.tierSelector.length === 3, `3 tier selector slots at height ${h}`);
    assert.ok(vl.card.y + vl.card.h < vl.tierSelector[0].y, `card above tier selector at height ${h}`);
    assert.ok(vl.tierSelector[0].y + vl.tierSelector[0].h < vl.hintY, `tier selector above bottom hint at height ${h}`);
    assert.ok(vl.prev.x + vl.prev.w <= vl.card.x, `left arrow does not overlap card at height ${h}`);
    assert.ok(vl.next.x >= vl.card.x + vl.card.w, `right arrow does not overlap card at height ${h}`);
  }

  // Load collection (both psycheeros + athena owned = 2 owned items).
  session.store.setTab('collection');
  await new Promise(resolve => setTimeout(resolve, 20));
  const psycheCard = session.store.state.collection.cards.find(c => c.id === 'psycheeros');
  const athenaCard = session.store.state.collection.cards.find(c => c.id === 'athena');
  assert.ok(psycheCard && psycheCard.owned && athenaCard && athenaCard.owned);
  // Set distinct fusion tiers: psycheeros effect (tier 3), athena plain (tier 1).
  session.store.state.fusion = {
    version: 1,
    roles: {
      psycheeros: {plain: 0, holo: 0, effect: 1, seenTimes: 5},
      athena: {plain: 1, holo: 0, effect: 0, seenTimes: 1},
    },
  };
  session.store.selectCard(psycheCard);
  session.store.state.sheetScroll = 36;
  animation.withTime(1000, () => app.render(1000));
  const vp = env.viewport();
  const sheetCardRect = view.sheetHolo.rect();
  const sx = sheetCardRect.x + sheetCardRect.w / 2;
  const sy = sheetCardRect.y + sheetCardRect.h / 2;

  const tStart = (id, x, y, extra) => ({touches: [{identifier: id, clientX: x, clientY: y}], changedTouches: [{identifier: id, clientX: x, clientY: y}], ...(extra || {})});
  const tEnd = (id, x, y, extra) => ({touches: [], changedTouches: [{identifier: id, clientX: x, clientY: y}], ...(extra || {})});

  // 1. Tap detail card -> opens fullscreen viewer on psycheeros, stays front, sees all owned roles.
  animation.withTime(1010, () => {
    app.onTouchStart(tStart(1, sx, sy));
    app.onTouchEnd(tEnd(1, sx, sy));
  });
  animation.withTime(1020, () => app.render(1020));
  assert.equal(view.cardViewer.isOpen(), true);
  assert.equal(view.cardViewer.snapshot().back, false);
  assert.equal(view.cardViewer.snapshot().roleId, 'psycheeros');
  assert.equal(view.cardViewer.snapshot().count, 2, 'only owned roles enter viewer (no legacy bonus slot)');
  assert.equal(view.cardViewer.snapshot().tier, 3, 'psycheeros keeps effect tier in viewer');
  assert.equal(view.cardViewer.snapshot().holoMaterial, true);
  assert.ok(view.cardViewer.snapshot().parallax, 'psycheeros effect tier enables 2.5D parallax in viewer');

  const vl = view.cardViewer.layout(vp);
  const vcx = vl.card.x + vl.card.w / 2;
  const vcy = vl.card.y + vl.card.h / 2;

  // 2. Small drag on card tilts/tracks holo & parallax WITHOUT switching cards and WITHOUT flipping on release.
  animation.withTime(1050, () => {
    app.onTouchStart(tStart(2, vcx, vcy));
    app.onTouchMove(tStart(2, vcx + 30, vcy - 20));
  });
  animation.withTime(1100, () => app.render(1100));
  const tilted = view.cardViewer.snapshot();
  assert.ok(tilted.nx > 0 && tilted.ny < 0, 'small drag tilts card for glare/parallax');
  assert.equal(tilted.roleId, 'psycheeros', 'small drag does not switch cards');
  assert.equal(session.store.state.sheetScroll, 36, 'dragging inside viewer never scrolls underlying sheet');
  animation.withTime(1120, () => app.onTouchEnd(tEnd(2, vcx + 30, vcy - 20)));
  animation.withTime(1140, () => app.render(1140));
  assert.equal(view.cardViewer.snapshot().back, false, 'releasing after small drag does not flip');
  assert.equal(view.cardViewer.snapshot().flipping, false);

  // 3. Tap card face inside viewer -> flips to exclusive back, tap again -> flips back to front.
  animation.withTime(1600, () => {
    app.onTouchStart(tStart(3, vcx, vcy));
    app.onTouchEnd(tEnd(3, vcx, vcy));
  });
  animation.withTime(2030, () => app.render(2030));
  assert.equal(view.cardViewer.snapshot().back, true, 'tapping card face flips to back');
  animation.withTime(2060, () => {
    app.onTouchStart(tStart(4, vcx, vcy));
    app.onTouchEnd(tEnd(4, vcx, vcy));
  });
  animation.withTime(2490, () => app.render(2490));
  assert.equal(view.cardViewer.snapshot().back, false, 'second tap flips back to front');

  // 4. Flip to back, then swipe left (dx < -56) -> switches to next owned card and resets to front!
  animation.withTime(2520, () => {
    app.onTouchStart(tStart(5, vcx, vcy));
    app.onTouchEnd(tEnd(5, vcx, vcy));
  });
  animation.withTime(2950, () => app.render(2950));
  assert.equal(view.cardViewer.snapshot().back, true);

  const firstIdx = view.cardViewer.snapshot().activeIndex;
  animation.withTime(3000, () => {
    app.onTouchStart(tStart(6, vcx + 40, vcy));
    app.onTouchMove(tStart(6, vcx - 50, vcy + 4));
  });
  assert.ok(view.cardViewer.snapshot().swipeOffsetX < 0, 'large horizontal swipe applies visual follow offset');
  animation.withTime(3020, () => app.onTouchEnd(tEnd(6, vcx - 50, vcy + 4)));
  animation.withTime(3040, () => app.render(3040));
  const afterLeftSwipe = view.cardViewer.snapshot();
  assert.equal(afterLeftSwipe.activeIndex, (firstIdx + 1) % 2, 'left swipe moves to next owned card');
  assert.equal(afterLeftSwipe.back, false, 'switching card resets to front');
  assert.equal(afterLeftSwipe.swipeOffsetX, 0);
  assert.equal(session.store.state.selected.id, afterLeftSwipe.roleId, 'store.state.selected tracks switched card');

  // 5. Right arrow and left arrow switch cards (looping), and plain card (athena) has zero holo material in viewer.
  const nextX = vl.next.x + vl.next.w / 2, nextY = vl.next.y + vl.next.h / 2;
  const prevX = vl.prev.x + vl.prev.w / 2, prevY = vl.prev.y + vl.prev.h / 2;
  // Advance until we land on athena (tier 1 plain) and verify zero holo material.
  for (let step = 0; step < 3 && view.cardViewer.snapshot().roleId !== 'athena'; step++) {
    animation.withTime(3100 + step * 30, () => {
      app.onTouchStart(tStart(10 + step, nextX, nextY));
      app.onTouchEnd(tEnd(10 + step, nextX, nextY));
    });
    animation.withTime(3110 + step * 30, () => app.render(3110 + step * 30));
  }
  assert.equal(view.cardViewer.snapshot().roleId, 'athena');
  assert.equal(view.cardViewer.snapshot().tier, 1, 'athena renders as plain tier 1 in viewer');
  assert.equal(view.cardViewer.snapshot().holoMaterial, false, 'plain card has zero holo material in viewer');

  // Wheel (scrollOnly) inside viewer does nothing (no zoom, no underlying sheet scroll).
  const scrollBeforeWheel = session.store.state.sheetScroll;
  app.onTouchStart(tStart(50, vcx, vcy, {scrollOnly: true}));
  app.onTouchMove(tStart(50, vcx, vcy + 80, {scrollOnly: true}));
  app.onTouchEnd(tEnd(50, vcx, vcy + 80, {scrollOnly: true}));
  assert.equal(session.store.state.sheetScroll, scrollBeforeWheel, 'wheel in viewer does not scroll sheet');

  // onHide while dragging cancels gesture cleanly without getting stuck.
  app.onTouchStart(tStart(61, vcx, vcy));
  assert.equal(view.cardViewer.snapshot().dragging, true);
  if (onHideCb) onHideCb();
  assert.equal(view.cardViewer.snapshot().dragging, false, 'onHide cancels active viewer gesture');

  // 6. Close button dismisses viewer and keeps detail sheet on the switched card (athena), never jumping back to collection list.
  const closeX = vl.close.x + vl.close.w / 2, closeY = vl.close.y + vl.close.h / 2;
  animation.withTime(3500, () => {
    app.onTouchStart(tStart(70, closeX, closeY));
    app.onTouchEnd(tEnd(70, closeX, closeY));
  });
  animation.withTime(3520, () => app.render(3520));
  assert.equal(view.cardViewer.isOpen(), false, 'viewer-close button closes viewer');
  assert.equal(session.store.state.selected.id, 'athena', 'closing keeps detail sheet on switched card');
  assert.equal(view.sheetHolo.snapshot().back, false, 'close restores card front');

  // 7. Open viewer on psycheeros with sheetScroll=36, swipe right and back, then tap empty backdrop -> closes and preserves sheetScroll=36!
  session.store.selectCard(psycheCard);
  session.store.state.sheetScroll = 36;
  animation.withTime(3600, () => app.render(3600));
  const psRect = view.sheetHolo.rect();
  animation.withTime(3610, () => {
    app.onTouchStart(tStart(80, psRect.x + psRect.w / 2, psRect.y + psRect.h / 2));
    app.onTouchEnd(tEnd(80, psRect.x + psRect.w / 2, psRect.y + psRect.h / 2));
  });
  animation.withTime(3620, () => app.render(3620));
  assert.equal(view.cardViewer.isOpen(), true);
  // Tap left arrow then right arrow (prev -> next) returns to psycheeros.
  animation.withTime(3640, () => {
    app.onTouchStart(tStart(81, prevX, prevY));
    app.onTouchEnd(tEnd(81, prevX, prevY));
  });
  animation.withTime(3660, () => {
    app.onTouchStart(tStart(82, nextX, nextY));
    app.onTouchEnd(tEnd(82, nextX, nextY));
  });
  assert.equal(view.cardViewer.snapshot().roleId, 'psycheeros');
  // Tap top-left empty backdrop area (outside card and outside top-right close button).
  animation.withTime(3680, () => {
    app.onTouchStart(tStart(83, 10, 10));
    app.onTouchEnd(tEnd(83, 10, 10));
  });
  animation.withTime(3700, () => app.render(3700));
  assert.equal(view.cardViewer.isOpen(), false, 'tapping backdrop closes viewer');
  assert.equal(session.store.state.selected.id, 'psycheeros', 'backdrop close stays on psycheeros detail sheet');
  assert.equal(session.store.state.sheetScroll, 36, 'backdrop close preserves detail sheet scroll position');

  // 8. When only 1 card is owned (the other is locked), locked card never enters viewer list and arrows do not appear.
  session.store.state.fusion = {
    version: 1,
    roles: {
      athena: {plain: 1, holo: 0, effect: 0, seenTimes: 1},
    },
  };
  session.store.state.collection.cards = [
    {...athenaCard, owned: true, times: 1},
    {...psycheCard, owned: false, times: 0},
  ];
  // Tapping a locked card in detail sheet never opens viewer.
  session.store.selectCard(session.store.state.collection.cards[1]);
  animation.withTime(3750, () => app.render(3750));
  const lockedRect = view.sheetHolo.rect();
  animation.withTime(3760, () => {
    app.onTouchStart(tStart(89, lockedRect.x + lockedRect.w / 2, lockedRect.y + lockedRect.h / 2));
    app.onTouchEnd(tEnd(89, lockedRect.x + lockedRect.w / 2, lockedRect.y + lockedRect.h / 2));
  });
  assert.equal(view.cardViewer.isOpen(), false, 'tapping locked card on detail sheet never opens viewer');

  session.store.selectCard(session.store.state.collection.cards[0]);
  animation.withTime(3800, () => app.render(3800));
  const atRect = view.sheetHolo.rect();
  animation.withTime(3810, () => {
    app.onTouchStart(tStart(90, atRect.x + atRect.w / 2, atRect.y + atRect.h / 2));
    app.onTouchEnd(tEnd(90, atRect.x + atRect.w / 2, atRect.y + atRect.h / 2));
  });
  animation.withTime(3820, () => app.render(3820));
  assert.equal(view.cardViewer.isOpen(), true);
  assert.equal(view.cardViewer.snapshot().count, 1, 'locked card excluded from viewer list');
  assert.equal(view.cardViewer.next(), false, 'single owned card cannot switch');
  assert.equal(view.cardViewer.prev(), false);
  view.cardViewer.close();

  // 9. Static check: zero zoom/pinch/viewer-zoom remnants in render.js and app.js.
  const fs = require('node:fs');
  const renderSrc = fs.readFileSync(require.resolve('../game/js/render.js'), 'utf8');
  const appSrc = fs.readFileSync(require.resolve('../game/js/app.js'), 'utf8');
  for (const forbidden of ['viewer-zoom', 'zoomIn', 'zoomOut', 'zoomBy', 'beginPinch', 'movePinch', 'endPinch', 'viewerWheel', '放大欣赏']) {
    assert.ok(!renderSrc.includes(forbidden), `render.js has no ${forbidden} remnant`);
    assert.ok(!appSrc.includes(forbidden), `app.js has no ${forbidden} remnant`);
  }
});

test('app.js preloads only owned collection cards on collection tab and handles legacy stats safely', async () => {
  const imageRequests = [];
  const win = () => ({windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: {top: 44, bottom: 778}});
  const ctx = new Proxy({
    measureText: text => ({width: String(text).length * 6}),
    createLinearGradient: () => ({addColorStop() {}}),
    createRadialGradient: () => ({addColorStop() {}}),
  }, {get(target, key) { return key in target ? target[key] : () => {}; }});
  const canvas = {width: 750, height: 1624, getContext: () => ctx};
  const collected = [
    {roleId: 'athena', times: 2},
    {roleId: 'alice', times: 3},
  ];
  const offer9 = Array.from({length: 9}, (_, i) => roles[i % roles.length]);
  const wx = {
    getWindowInfo: win,
    getSystemInfoSync: win,
    getStorageSync: () => 'tok',
    setStorageSync() {},
    removeStorageSync() {},
    createCanvas: () => canvas,
    createImage: () => {
      const img = {width: 1152, height: 2048};
      Object.defineProperty(img, 'src', {set(src) { img.source = src; imageRequests.push(img); }});
      return img;
    },
    request(opts) {
      queueMicrotask(() => {
        if (opts.url.includes('/api/draw/today')) {
          opts.success({statusCode: 200, data: {ok: true, data: {date: '2026-12-21', drawn: false, offer: offer9}}});
        } else if (opts.url.includes('/api/stats')) {
          opts.success({statusCode: 200, data: {ok: true, data: {streak: 1, totalDays: 5, totalTasks: 16, doneTasks: 8, completionRate: 0.5, collected}}});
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
  assert.equal(imageRequests[0].source, 'https://roles-api.keyseek.online/cards/greek-psyche-eros.jpg');
  assert.equal(imageRequests[1].source, 'assets/bg-light.jpg');
  assert.ok(imageRequests.slice(1).every(r => r.source.startsWith('assets/')));

  // Entering collection tab preloads owned card (athena) and shared card-back, ignores legacy alice and locked psycheeros.
  const beforeCollection = imageRequests.length;
  session.store.setTab('collection');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(session.store.state.collection.cards.length, 2);
  assert.equal(session.store.state.collection.cards.find(c => c.id === 'athena').owned, true);
  assert.equal(session.store.state.collection.cards.find(c => c.id === 'psycheeros').owned, false);
  const remoteReqs = imageRequests.slice(beforeCollection).filter(r => r.source.startsWith('https://roles-api.keyseek.online/cards/'));
  const roleReqs = remoteReqs.filter(r => r.source !== 'https://roles-api.keyseek.online/cards/card-back-greek.jpg');
  assert.deepEqual(roleReqs.map(r => r.source), [
    'https://roles-api.keyseek.online/cards/greek-athena.jpg',
  ]);
  session.store.setTab('today');
  roleReqs.forEach(img => img.onload());
  assert.equal(assets.peekRole('psycheeros'), null);
  assert.equal(assets.peekRole('alice'), null);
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

test('Shared pack drag-flip state machine and axis classifier handle over-half flip, under-half spring-back, cancel, and x/y direction lock', () => {
  const pack = require('../game/js/pack.js');

  // Direction classification: deadzone <= 6px -> '', horizontal dominant -> 'x', vertical dominant -> 'y'
  assert.equal(pack.classifyDragAxis(0, 0), '');
  assert.equal(pack.classifyDragAxis(5, 4), '');
  assert.equal(pack.classifyDragAxis(6, -6), '');
  assert.equal(pack.classifyDragAxis(7, 0), 'x');
  assert.equal(pack.classifyDragAxis(-12, 10), 'x');
  assert.equal(pack.classifyDragAxis(10, 10), 'x');
  assert.equal(pack.classifyDragAxis(10, -18), 'y');
  assert.equal(pack.classifyDragAxis(0, 24), 'y');

  // Front -> drag right > 50% -> completes flip to back (1)
  const f = pack.createFlipState();
  assert.equal(pack.beginDragFlip(f, 1000, pack.PACK_FLIP_MS, false), true);
  assert.equal(pack.updateDragFlip(f, 120, 200), true);
  assert.ok(Math.abs(f.flipP - 0.6) < 1e-6);
  assert.ok(Math.cos(pack.flipYawOf(f, f.flipP)) < 0, 'past 50% already faces back');
  const overRes = pack.endDragFlip(f, 1050, {durationMs: pack.PACK_FLIP_MS});
  assert.equal(overRes.flipped, true);
  assert.equal(overRes.to, 1);
  assert.equal(pack.isFlipAnimating(f, 1050 + 100, pack.PACK_FLIP_MS, false), true);
  assert.ok(pack.sampleFlip(f, 1050 + pack.PACK_FLIP_MS, pack.PACK_FLIP_MS, false) >= 0.999);

  // Back -> drag left < 50% -> springs back to back (1)
  assert.equal(pack.beginDragFlip(f, 2000, pack.PACK_FLIP_MS, false), true);
  assert.equal(f.flipDragFrom, 1);
  assert.equal(pack.updateDragFlip(f, -60, 200), true);
  assert.ok(Math.abs(f.flipP - 0.7) < 1e-6);
  assert.equal(f.flipDir, -1);
  const backSpring = pack.endDragFlip(f, 2050, {durationMs: pack.PACK_FLIP_MS});
  assert.equal(backSpring.flipped, false);
  assert.equal(backSpring.to, 1);

  // Back -> drag left > 50% -> flips back to front (0)
  assert.equal(pack.beginDragFlip(f, 3000, pack.PACK_FLIP_MS, false), true);
  assert.equal(pack.updateDragFlip(f, -130, 200), true);
  assert.ok(Math.abs(f.flipP - 0.35) < 1e-6);
  assert.ok(Math.cos(pack.flipYawOf(f, f.flipP)) > 0, 'back dragged past halfway faces front');
  const backToFront = pack.endDragFlip(f, 3050, {durationMs: pack.PACK_FLIP_MS});
  assert.equal(backToFront.flipped, true);
  assert.equal(backToFront.to, 0);
  assert.ok(pack.sampleFlip(f, 3050 + pack.PACK_FLIP_MS, pack.PACK_FLIP_MS, false) <= 0.001);

  // Cancel mid-drag past halfway springs back to starting face without flipping
  assert.equal(pack.beginDragFlip(f, 4000, pack.PACK_FLIP_MS, false), true);
  assert.equal(pack.updateDragFlip(f, 150, 200), true);
  const cancelRes = pack.endDragFlip(f, 4050, {cancel: true, durationMs: pack.PACK_FLIP_MS});
  assert.equal(cancelRes.flipped, false);
  assert.equal(cancelRes.to, 0);
});

test('Collection detail sheet card supports free omnidirectional 3D drag (rx/ry tilt, 340ms return, over-half flip, back free-drag, outside scroll & wheel, tap viewer, tier selector parity)', () => {
  const holoCard = require('../game/js/holo-card.js');
  const athenaFx = require('../game/js/athena-fx.js');
  const pack = require('../game/js/pack.js');
  const surfaceCalls = [];
  const athenaFxCalls = [];
  const origCreateRenderer = holoCard.createRenderer;
  const origAthenaPaint = athenaFx.paint;
  holoCard.createRenderer = function (opts) {
    const inst = origCreateRenderer.call(this, opts);
    return {
      release: inst.release,
      surface(img, s, lv) {
        surfaceCalls.push({lv, nx: s.nx, ny: s.ny, holoOpacity: s.holoOpacity});
        return inst.surface(img, s, lv);
      },
    };
  };
  athenaFx.paint = function (ctx, rectArg, timeMs, opts) {
    athenaFxCalls.push({nx: opts && opts.nx, ny: opts && opts.ny});
    return origAthenaPaint.call(this, ctx, rectArg, timeMs, opts);
  };

  try {
    const requests = [];
    const win = () => ({windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: {top: 44, bottom: 778}});
    function makeCtx() {
      const stack = [];
      return new Proxy({
        globalAlpha: 1,
        globalCompositeOperation: 'source-over',
        save() { stack.push(this.globalAlpha); },
        restore() { this.globalAlpha = stack.pop() ?? 1; },
        measureText: text => ({width: String(text).length * 6}),
        createLinearGradient: () => ({addColorStop() {}}),
        createRadialGradient: () => ({addColorStop() {}}),
      }, {get(target, key) { return key in target ? target[key] : () => {}; }});
    }
    const mainCanvas = {width: 750, height: 1624, getContext: () => makeCtx()};
    const wx = {
      getWindowInfo: win,
      getSystemInfoSync: win,
      getStorageSync: () => 'tok',
      setStorageSync() {},
      removeStorageSync() {},
      createCanvas: () => mainCanvas,
      createOffscreenCanvas: ({width, height}) => ({width: width || 1, height: height || 1, getContext: () => makeCtx()}),
      createImage: () => {
        const img = {width: 720, height: 1280};
        Object.defineProperty(img, 'src', {
          get() { return img.source || ''; },
          set(src) { img.source = src; requests.push(img); },
        });
        return img;
      },
      onTouchStart() {}, onTouchMove() {}, onTouchEnd() {}, onTouchCancel() {},
      onHide() {}, onShow() {},
    };
    env.setWx(wx);
    env.refreshMetrics();
    draw.init(mainCanvas);
    const mods = ['config', 'assets', 'parallax-card', 'role-art', 'cardface', 'cardback', 'today-card', 'render', 'packview', 'store', 'app'];
    for (const name of mods) delete require.cache[require.resolve('../game/js/' + name + '.js')];

    const app = require('../game/js/app.js');
    const store = require('../game/js/store.js');
    const view = require('../game/js/render.js');
    const assets = require('../game/js/assets.js');
    app.setCanvas(mainCanvas);

    const psyche = {...roles.find(r => r.id === 'psycheeros'), owned: true, times: 4, tier: 3, level: 3, taskCount: 4};
    const athena = {...roles.find(r => r.id === 'athena'), owned: true, times: 4, tier: 3, level: 3, taskCount: 4};
    Object.assign(store.state, {
      tab: 'collection',
      status: 'ready',
      date: '2026-12-25',
      fusion: {
        version: 1,
        roles: {
          psycheeros: {plain: 0, holo: 0, effect: 1, seenTimes: 4, displayTier: 3},
          athena: {plain: 0, holo: 0, effect: 1, seenTimes: 4, displayTier: 3},
        },
      },
      collection: {cards: [athena, psyche], loading: false, error: ''},
      selected: psyche,
      scroll: 0,
      sheetScroll: 0,
      sheetScrollMax: 0,
      anim: {kind: ''},
    });

    // Load Psyche 3-layer parallax assets & initial render
    animation.withTime(1000, () => app.render(1000));
    for (const req of requests) if (typeof req.onload === 'function') req.onload();
    animation.withTime(1020, () => app.render(1020));
    assert.ok(store.state.sheetScrollMax > 0, 'psyche detail sheet is vertically scrollable (fusion + story)');
    assert.equal(view.sheetHolo.snapshot().parallax.ready, true);

    const tStart = (id, x, y, extra) => ({touches: [{identifier: id, clientX: x, clientY: y}], changedTouches: [{identifier: id, clientX: x, clientY: y}], ...(extra || {})});
    const tEnd = (id, x, y, extra) => ({touches: [], changedTouches: [{identifier: id, clientX: x, clientY: y}], ...(extra || {})});
    const r = view.sheetHolo.rect();
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;

    // 1. Pure vertical drag starting ON the detail card tilts rx (pitch) without scrolling sheet, capped within ±22°, and springs back over 340ms
    surfaceCalls.length = 0;
    animation.withTime(1050, () => {
      app.onTouchStart(tStart(1, cx, cy));
      app.onTouchMove(tStart(1, cx, cy - 110));
    });
    for (let i = 1; i <= 10; i++) animation.withTime(1050 + i * 16, () => app.render(1050 + i * 16));
    const vertUp = view.sheetHolo.snapshot();
    assert.equal(store.state.sheetScroll, 0, 'vertical drag starting on detail card belongs to card, never scrolls sheet');
    assert.equal(vertUp.back, false);
    assert.equal(vertUp.yaw, 0, 'pure vertical drag keeps yaw at 0');
    assert.ok(vertUp.pitch > 0.15 && vertUp.rx > 10 && vertUp.rx <= 22.01, 'upward drag produces positive rx tilt within ±22°');
    assert.ok(vertUp.ny < 0 && vertUp.holoOpacity > 0, 'holo tracks vertical drag direction');
    assert.ok(vertUp.parallax.active && vertUp.parallax.fgY < 0 && vertUp.parallax.bgY > 0, 'Psyche 2.5D parallax tracks vertical drag');
    assert.ok(surfaceCalls.some(c => c.lv === 3 && c.ny < 0), 'holo material rendered with vertical ny');

    // Extreme downward vertical drag stays cleanly capped within -22°
    animation.withTime(1230, () => app.onTouchMove(tStart(1, cx, cy + 500)));
    animation.withTime(1246, () => app.render(1246));
    const vertDown = view.sheetHolo.snapshot();
    assert.ok(vertDown.rx < -18 && vertDown.rx >= -22.01, 'extreme downward drag caps rx cleanly at -22°');

    // Release -> rx springs back smoothly to 0 over PACK_FLIP_MS (340ms), never opens viewer
    const relVertAt = 1260;
    animation.withTime(relVertAt, () => app.onTouchEnd(tEnd(1, cx, cy + 500)));
    animation.withTime(relVertAt + 120, () => app.render(relVertAt + 120));
    const vertReturning = view.sheetHolo.snapshot();
    assert.equal(vertReturning.returning, true, 'vertical release animates rx spring-back');
    assert.equal(vertReturning.busy, true, 'busy stays true during rx spring-back');
    assert.ok(vertReturning.rx < 0 && vertReturning.rx > vertDown.rx, 'rx moves smoothly back toward 0');
    animation.withTime(relVertAt + pack.PACK_FLIP_MS + 100, () => app.render(relVertAt + pack.PACK_FLIP_MS + 100));
    const vertSettled = view.sheetHolo.snapshot();
    assert.equal(vertSettled.returning, false);
    assert.equal(vertSettled.pitch, 0);
    assert.equal(vertSettled.yaw, 0);
    assert.equal(view.cardViewer.isOpen(), false, 'vertical drag release never opens fullscreen viewer');

    // 2. Diagonal drag (< 50% horizontal): drives rx AND ry simultaneously + holo & 2.5D parallax in both axes, then springs BOTH back together over 340ms
    surfaceCalls.length = 0;
    animation.withTime(1800, () => {
      app.onTouchStart(tStart(3, cx, cy));
      app.onTouchMove(tStart(3, cx + 70, cy - 90));
    });
    for (let i = 1; i <= 10; i++) animation.withTime(1800 + i * 16, () => app.render(1800 + i * 16));
    const midDiag = view.sheetHolo.snapshot();
    assert.equal(store.state.sheetScroll, 0, 'diagonal drag on card never scrolls sheet');
    assert.equal(midDiag.dragFlipping, true);
    assert.ok(midDiag.flipP > 0.3 && midDiag.flipP < 0.4, 'flipP tracks dx/cardW (70/200=0.35)');
    assert.ok(midDiag.yaw > 0.3 * Math.PI && midDiag.yaw < 0.5 * Math.PI, '3D yaw follows horizontal displacement');
    assert.ok(midDiag.pitch > 0.15 && midDiag.rx > 10 && midDiag.rx <= 22.01, '3D pitch (rx) simultaneously follows vertical displacement');
    assert.equal(midDiag.back, false);
    assert.ok(midDiag.holoOpacity > 0 && midDiag.nx > 0 && midDiag.ny < 0, 'holo follows diagonal tilt in both X and Y');
    assert.equal(midDiag.holoMaterial, true);
    assert.ok(midDiag.parallax.active && midDiag.parallax.fgX > 0 && midDiag.parallax.bgX < 0 && midDiag.parallax.fgY < 0 && midDiag.parallax.bgY > 0, 'effect-tier Psyche 2.5D parallax follows diagonal tilt in both axes');
    assert.ok(surfaceCalls.some(c => c.lv === 3 && c.nx > 0 && c.ny < 0), 'holo material rendered with live diagonal nx/ny');

    // Release under 50% -> rx and ry spring back together over PACK_FLIP_MS (340ms)
    const relDiagAt = 1980;
    animation.withTime(relDiagAt, () => app.onTouchEnd(tEnd(3, cx + 70, cy - 90)));
    animation.withTime(relDiagAt + 120, () => app.render(relDiagAt + 120));
    const springing = view.sheetHolo.snapshot();
    assert.equal(springing.flipping, true, 'under-half release animates ry spring-back');
    assert.equal(springing.returning, true, 'rx/ry spring-back active together');
    assert.equal(springing.back, false);
    assert.ok(springing.flipP > 0 && springing.flipP < 0.35, 'ry moves smoothly back toward 0');
    assert.ok(springing.rx > 0 && springing.rx < midDiag.rx, 'rx moves smoothly back toward 0 in sync');
    animation.withTime(relDiagAt + pack.PACK_FLIP_MS + 100, () => app.render(relDiagAt + pack.PACK_FLIP_MS + 100));
    const settledFront = view.sheetHolo.snapshot();
    assert.equal(settledFront.flipping, false);
    assert.equal(settledFront.returning, false);
    assert.equal(settledFront.back, false);
    assert.equal(settledFront.flipP, 0);
    assert.equal(settledFront.yaw, 0);
    assert.equal(settledFront.pitch, 0);
    assert.equal(view.cardViewer.isOpen(), false, 'diagonal drag release never opens fullscreen viewer');

    // 3. Horizontal/diagonal drag > 50% (|ry| > 90°) -> completes flip to exclusive back and levels rx to 0
    animation.withTime(2500, () => {
      app.onTouchStart(tStart(4, cx, cy));
      app.onTouchMove(tStart(4, cx + 125, cy - 75));
    });
    animation.withTime(2516, () => app.render(2516));
    const midOver = view.sheetHolo.snapshot();
    assert.equal(midOver.dragFlipping, true);
    assert.ok(midOver.flipP > 0.5, 'past halfway flipP > 0.5');
    assert.ok(Math.abs(midOver.ry) > 90, 'past halfway |ry| > 90°');
    assert.ok(midOver.rx > 8, 'rx tilt stays active while crossing past 90°');
    assert.equal(midOver.back, true, 'past halfway renders card back immediately');
    assert.equal(midOver.parallax.active, false, 'parallax turns off on card back');
    assert.equal(midOver.holoMaterial, false, 'holo foil turns off on card back');
    animation.withTime(2530, () => app.onTouchEnd(tEnd(4, cx + 125, cy - 75)));
    animation.withTime(2530 + pack.PACK_FLIP_MS, () => app.render(2530 + pack.PACK_FLIP_MS));
    const settledBack = view.sheetHolo.snapshot();
    assert.equal(settledBack.back, true, 'release past halfway completes flip to back');
    assert.equal(settledBack.flipP, 1);
    assert.equal(settledBack.pitch, 0, 'rx levels back to 0 on flip completion');
    assert.equal(settledBack.flipping, false);

    // 4. Already on card back: free vertical/diagonal drag tilts back and springs back to back; horizontal > 50% flips back to front
    animation.withTime(3000, () => {
      app.onTouchStart(tStart(5, cx, cy));
      app.onTouchMove(tStart(5, cx - 50, cy + 90));
    });
    animation.withTime(3016, () => app.render(3016));
    const backDrag = view.sheetHolo.snapshot();
    assert.equal(backDrag.back, true, 'under-half drag on back stays on back');
    assert.ok(backDrag.rx < -10 && backDrag.rx >= -22.01, 'card back tilts freely in rx');
    assert.ok(Math.abs(backDrag.yaw - Math.PI) > 0.5, 'card back tilts freely in ry');
    assert.equal(store.state.sheetScroll, 0, 'free drag on back never scrolls sheet');
    animation.withTime(3030, () => app.onTouchEnd(tEnd(5, cx - 50, cy + 90)));
    animation.withTime(3030 + pack.PACK_FLIP_MS, () => app.render(3030 + pack.PACK_FLIP_MS));
    assert.equal(view.sheetHolo.snapshot().back, true, 'under-half release on back springs back to back');
    assert.equal(view.sheetHolo.snapshot().pitch, 0);
    assert.equal(view.sheetHolo.snapshot().flipP, 1);

    // Drag left > 50% from back -> completes flip back to front
    animation.withTime(3500, () => {
      app.onTouchStart(tStart(6, cx, cy));
      app.onTouchMove(tStart(6, cx - 130, cy + 40));
      app.onTouchEnd(tEnd(6, cx - 130, cy + 40));
    });
    animation.withTime(3500 + pack.PACK_FLIP_MS, () => app.render(3500 + pack.PACK_FLIP_MS));
    assert.equal(view.sheetHolo.snapshot().back, false, 'dragging past halfway from back returns to front');
    assert.equal(view.sheetHolo.snapshot().flipP, 0);
    assert.equal(view.sheetHolo.snapshot().pitch, 0);

    // 5. Vertical drag OUTSIDE card (below card in story/fusion area & side margin) still scrolls sheet cleanly, and wheel scrollOver card still works
    const belowY = r.y + r.h + 90;
    animation.withTime(4000, () => {
      app.onTouchStart(tStart(7, cx, belowY));
      app.onTouchMove(tStart(7, cx, belowY - 110));
      app.onTouchEnd(tEnd(7, cx, belowY - 110));
    });
    animation.withTime(4020, () => app.render(4020));
    assert.ok(store.state.sheetScroll > 90, 'vertical drag below card scrolls story/fusion area');
    assert.equal(view.sheetHolo.snapshot().back, false, 'outside scroll never flips card');
    assert.equal(view.sheetHolo.snapshot().pitch, 0, 'outside scroll never tilts card');

    // Drag downward in left margin beside card scrolls back toward top
    animation.withTime(4060, () => {
      app.onTouchStart(tStart(8, 16, r.y + 80));
      app.onTouchMove(tStart(8, 16, r.y + 200));
      app.onTouchEnd(tEnd(8, 16, r.y + 200));
    });
    animation.withTime(4080, () => app.render(4080));
    assert.equal(store.state.sheetScroll, 0, 'vertical drag on margin outside card scrolls sheet back to top');

    // Wheel scroll (scrollOnly: true) directly over the card still scrolls sheet without tilting card
    animation.withTime(4120, () => {
      app.onTouchStart(tStart(9, cx, cy, {scrollOnly: true}));
      app.onTouchMove(tStart(9, cx, cy - 80, {scrollOnly: true}));
      app.onTouchEnd(tEnd(9, cx, cy - 80, {scrollOnly: true}));
    });
    animation.withTime(4140, () => app.render(4140));
    assert.ok(store.state.sheetScroll >= 70, 'mouse wheel over card still scrolls detail sheet');
    assert.equal(view.sheetHolo.snapshot().pitch, 0);
    store.state.sheetScroll = 0;
    animation.withTime(4160, () => app.render(4160));

    // 6. 3-tier selector taps are NEVER swallowed by card drag, and plain tier keeps zero holo & zero parallax during free drag
    const tierZones = view.renderSheet(env.viewport(), store.state).filter(z => z.id === 'sheet-tier');
    const plainBtn = tierZones.find(z => z.tier === 1);
    assert.ok(plainBtn, 'tier 1 selector button exists');
    const pbx = plainBtn.rect.x + plainBtn.rect.w / 2;
    const pby = plainBtn.rect.y + plainBtn.rect.h / 2;
    animation.withTime(4200, () => {
      app.onTouchStart(tStart(10, pbx, pby));
      app.onTouchEnd(tEnd(10, pbx, pby));
    });
    surfaceCalls.length = 0;
    animation.withTime(4220, () => app.render(4220));
    assert.equal(view.sheetHolo.snapshot().tier, 1, 'tapping 3-tier selector switches to plain tier cleanly');
    assert.equal(view.sheetHolo.snapshot().back, false, 'tapping tier selector does not flip card');
    assert.equal(view.cardViewer.isOpen(), false, 'tapping tier selector does not open viewer');
    assert.equal(view.sheetHolo.snapshot().holoMaterial, false);
    assert.equal(view.sheetHolo.snapshot().parallax, null);

    // Drag plain card diagonally: free 3D tilt/flip works, ZERO holo material
    animation.withTime(4260, () => {
      app.onTouchStart(tStart(11, cx, cy));
      app.onTouchMove(tStart(11, cx + 70, cy - 80));
    });
    for (let i = 1; i <= 5; i++) animation.withTime(4260 + i * 16, () => app.render(4260 + i * 16));
    assert.ok(view.sheetHolo.snapshot().yaw > 0 && view.sheetHolo.snapshot().rx > 8, 'plain card still freely 3D tilts in rx+ry');
    assert.equal(view.sheetHolo.snapshot().holoMaterial, false, 'plain card has zero holo during free drag');
    assert.equal(surfaceCalls.length, 0, 'plain card NEVER invokes holo material.surface during drag');
    animation.withTime(4360, () => {
      app.onTouchMove(tStart(11, cx + 130, cy - 80));
      app.onTouchEnd(tEnd(11, cx + 130, cy - 80));
    });
    animation.withTime(4360 + pack.PACK_FLIP_MS, () => app.render(4360 + pack.PACK_FLIP_MS));
    assert.equal(view.sheetHolo.snapshot().back, true, 'plain card completes flip to back past halfway');
    assert.equal(view.sheetHolo.snapshot().tier, 1, 'card drag never accidentally changes selected tier');
    assert.equal(surfaceCalls.length, 0, 'plain card never invokes holo material.surface across full flip');

    // 7. Effect-tier Athena (tier 3): AthenaFX follows diagonal drag angle (nx & ny); plain tier disables AthenaFX & holo
    store.selectCard(athena);
    animation.withTime(4900, () => app.render(4900));
    for (const req of requests) if (typeof req.onload === 'function') req.onload();
    athenaFxCalls.length = 0;
    surfaceCalls.length = 0;
    animation.withTime(4920, () => {
      app.onTouchStart(tStart(12, cx, cy));
      app.onTouchMove(tStart(12, cx + 80, cy - 90));
    });
    for (let i = 1; i <= 8; i++) animation.withTime(4920 + i * 16, () => app.render(4920 + i * 16));
    assert.equal(view.sheetHolo.snapshot().tier, 3);
    assert.equal(view.sheetHolo.snapshot().athenaFx, true);
    assert.ok(athenaFxCalls.some(c => typeof c.nx === 'number' && c.nx > 0 && typeof c.ny === 'number' && c.ny < 0), 'AthenaFX follows diagonal drag in both X and Y');
    animation.withTime(5100, () => app.onTouchEnd(tEnd(12, cx + 80, cy - 90)));
    animation.withTime(5100 + pack.PACK_FLIP_MS, () => app.render(5100 + pack.PACK_FLIP_MS));
    assert.equal(view.sheetHolo.snapshot().back, false);
    assert.equal(view.sheetHolo.snapshot().pitch, 0);

    // Switch Athena to tier 1 (plain) via 3-tier selector -> zero holo, zero AthenaFX
    store.setCardDisplayTier('athena', 1);
    athenaFxCalls.length = 0;
    surfaceCalls.length = 0;
    animation.withTime(5500, () => app.render(5500));
    assert.equal(view.sheetHolo.snapshot().tier, 1);
    assert.equal(view.sheetHolo.snapshot().holoMaterial, false);
    assert.equal(view.sheetHolo.snapshot().athenaFx, false);
    assert.equal(athenaFxCalls.length, 0);
    assert.equal(surfaceCalls.length, 0);

    // 8. Tap (small jitter <= 5px) on detail card opens fullscreen viewer cleanly, where swipe switches card and tap flips without gesture conflict
    animation.withTime(5600, () => {
      app.onTouchStart(tStart(13, cx, cy));
      app.onTouchMove(tStart(13, cx + 2, cy - 2));
      app.onTouchEnd(tEnd(13, cx + 2, cy - 2));
    });
    animation.withTime(5620, () => app.render(5620));
    assert.equal(view.cardViewer.isOpen(), true, 'tap on detail card opens fullscreen viewer');
    assert.equal(view.cardViewer.snapshot().back, false, 'tap on detail card does not flip');
    const vl = view.cardViewer.layout(env.viewport());
    const vcx = vl.card.x + vl.card.w / 2;
    const vcy = vl.card.y + vl.card.h / 2;
    // Tap inside viewer flips
    animation.withTime(5700, () => {
      app.onTouchStart(tStart(14, vcx, vcy));
      app.onTouchEnd(tEnd(14, vcx, vcy));
    });
    animation.withTime(5700 + 420, () => app.render(5700 + 420));
    assert.equal(view.cardViewer.snapshot().back, true, 'viewer tap still flips');
    // Horizontal swipe inside viewer switches card instead of triggering detail drag-flip
    animation.withTime(6200, () => {
      app.onTouchStart(tStart(15, vcx + 40, vcy));
      app.onTouchMove(tStart(15, vcx - 50, vcy));
      app.onTouchEnd(tEnd(15, vcx - 50, vcy));
    });
    animation.withTime(6220, () => app.render(6220));
    assert.equal(view.cardViewer.snapshot().roleId, 'psycheeros', 'viewer horizontal swipe still switches owned card');
    assert.equal(view.cardViewer.snapshot().back, false, 'switched viewer card resets to front');
    assert.equal(view.sheetHolo.snapshot().dragFlipping, false, 'viewer gesture stays isolated from detail drag-flip');
    view.cardViewer.close();
    assert.ok(assets.peekParallax('psycheeros'), 'assets remain healthy');
  } finally {
    holoCard.createRenderer = origCreateRenderer;
    athenaFx.paint = origAthenaPaint;
  }
});

test('Feedback #2: Athena 9:16 portrait top-aligns (sy=0) to avoid helmet crop while Psycheeros keeps centered cover for 2.5D parallax', () => {
  const {art, assets, requests, ops} = setup();
  const cardface = require('../game/js/cardface.js');
  const todayCard = require('../game/js/today-card.js');
  assets.role('athena');
  assets.role('psycheeros');
  // Mock 9:16 portrait dimensions (720x1280)
  for (const r of requests) {
    r.width = 720;
    r.height = 1280;
    r.onload();
  }
  const athenaImg = assets.peekRole('athena');
  const psycheImg = assets.peekRole('psycheeros');
  assert.ok(athenaImg && psycheImg);

  // 1. cardface.paint (used by Today card, Detail sheet, Fullscreen viewer)
  ops.length = 0;
  cardface.paint(0, 0, 280, 420, 18, roles.find(r => r.id === 'athena'));
  const atFaceDraw = ops.find(op => op[0] === 'image' && op[1] === athenaImg);
  assert.ok(atFaceDraw && atFaceDraw.length === 10, 'athena cardface uses 9-arg cover drawImage');
  assert.equal(atFaceDraw[3], 0, 'athena cardface aligns crop to top (sy=0) so helmet is never clipped');

  ops.length = 0;
  cardface.paint(0, 0, 280, 420, 18, roles.find(r => r.id === 'psycheeros'));
  const peFaceDraw = ops.find(op => op[0] === 'image' && op[1] === psycheImg);
  assert.ok(peFaceDraw && peFaceDraw.length === 10, 'psycheeros cardface uses 9-arg cover drawImage');
  assert.equal(peFaceDraw[3], 100, 'psycheeros keeps centered cover (sy=100) aligned with 2.5D parallax layers');

  // 2. roleArt.paint (collection grid) matches top alignment for Athena
  ops.length = 0;
  art.paint(rect, card('athena'));
  const atGridDraw = ops.find(op => op[0] === 'image' && op[1] === athenaImg);
  assert.ok(atGridDraw && atGridDraw[3] === 0, 'athena collection thumbnail also top-aligns (sy=0)');

  // 3. Today card keeps safe top margin >= 10px below contentTop so clipRect never slices top edge
  const vp = env.viewport();
  const r = todayCard.rect(vp);
  assert.ok(r.y >= layout.contentTop(vp) + 10, 'today card sits at least 10px below contentTop');
});

test('Feedback #3: Collection summary renders once (no header duplication) and Athena fusion footer omits scroll percentage', () => {
  const {view, ops} = setup();
  const store = require('../game/js/store.js');
  const app = require('../game/js/app.js');
  const vp = env.viewport();
  app.setCanvas(draw.getCanvas());

  const allOwned = roles.map(r => ({...r, owned: true, days: 1, times: 1, tier: 1, level: 1}));
  Object.assign(store.state, {
    tab: 'collection',
    status: 'ready',
    collection: {cards: allOwned, loading: false, error: ''},
    selected: null,
    scroll: 0,
    sheetScroll: 0,
    sheetScrollMax: 0,
    anim: {kind: ''},
  });

  ops.length = 0;
  animation.withTime(1000, () => app.render(1000));
  const texts = ops.filter(op => op[0] === 'text').map(op => String(op[1]));
  const fullMatches = texts.filter(t => t === '已收集 2/2');
  assert.equal(fullMatches.length, 1, 'collection full summary shows 2/2 exactly once (not duplicated in header + body)');

  // Partial collection also renders summary only once in X/Y format
  const partialOwned = roles.map((r, i) => ({...r, owned: i === 0, days: i === 0 ? 1 : 0, times: i === 0 ? 1 : 0, tier: i === 0 ? 1 : 0, level: i === 0 ? 1 : 0}));
  store.state.collection.cards = partialOwned;
  ops.length = 0;
  animation.withTime(1050, () => app.render(1050));
  const partialTexts = ops.filter(op => op[0] === 'text').map(op => String(op[1]));
  assert.equal(partialTexts.filter(t => t === '已收集 1/2').length, 1, 'partial collection progress shows 1/2 exactly once');

  // Athena scrolled detail sheet footer displays "卡牌合成" without any scroll percentage (no 100% / 98%)
  const athenaOwned = allOwned.find(c => c.id === 'athena');
  const sheetState = {selected: athenaOwned, sheetScroll: 0, sheetScrollMax: 0};
  view.renderSheet(vp, sheetState);
  assert.ok(sheetState.sheetScrollMax > 0);
  // Test both 98% scroll and 100% scroll
  for (const scrollY of [Math.max(1, Math.floor(sheetState.sheetScrollMax * 0.98)), sheetState.sheetScrollMax]) {
    ops.length = 0;
    sheetState.sheetScroll = scrollY;
    view.renderSheet(vp, sheetState);
    const footerTexts = ops.filter(op => op[0] === 'text').map(op => String(op[1]));
    assert.ok(footerTexts.includes('卡牌合成'), 'fusion-only footer renders clean "卡牌合成"');
    assert.ok(!footerTexts.some(t => t.includes('卡牌合成') && t.includes('%')), 'fusion footer never displays scroll percentage like 100% or 98%');
  }
});

test('Feedback #8: Distinct days vs draw times (same-day 2x = 1天2次, cross-day = 2天2次, legacy times-only never inflates days)', async () => {
  const {art, view, ops} = setup(false);
  const store = require('../game/js/store.js');
  const preview = await import('../web/preview-api.js');

  // 1. Pure role-art formatting & legacy backward compatibility
  assert.equal(art.encounterText({times: 2, days: 1}), '当过 1 天 · 抽到 2 次');
  assert.equal(art.encounterText({times: 2, days: 2}), '当过 2 天 · 抽到 2 次');
  assert.equal(art.encounterText({times: 3, dates: ['2026-12-24', '2026-12-24', '2026-12-25']}), '当过 2 天 · 抽到 3 次');
  // Legacy object with ONLY times: 2 (no days/dates) -> never inflates days to 2!
  assert.equal(art.daysOf({times: 2}), 1);
  assert.equal(art.encounterText({times: 2}), '当过 1 天 · 抽到 2 次');
  assert.equal(art.encounterText({times: 0}), '当过 0 天');

  // 2. Web preview API: same-day 2 draws of Athena -> days=1, times=2; cross-day -> days=2, times=3
  const mem = new Map();
  const storage = {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
  };
  let curDate = '2026-12-24';
  const api = preview.createPreviewAPI(roles, {storage, getToday: () => curDate});
  assert.equal(api.request('POST', '/api/draw', {roleId: 'athena'}).statusCode, 200);
  assert.equal(api.request('POST', '/api/draw/ad-grant').statusCode, 200);
  const d2 = api.request('POST', '/api/draw', {roleId: 'athena'});
  assert.equal(d2.statusCode, 200);
  assert.equal(d2.data.data.days, 1, 'same-day 2nd draw still counts as 1 day');
  assert.equal(d2.data.data.times, 2, 'same-day 2nd draw counts as 2 times');
  const stDay1 = api.request('GET', '/api/stats').data.data;
  const at1 = stDay1.collected.find(c => c.roleId === 'athena');
  assert.equal(at1.days, 1);
  assert.equal(at1.times, 2);

  // Next day: draw Athena once more -> days=2, times=3
  curDate = '2026-12-25';
  const d3 = api.request('POST', '/api/draw', {roleId: 'athena'});
  assert.equal(d3.statusCode, 200);
  assert.equal(d3.data.data.days, 2, 'cross-day draw increments distinct days to 2');
  assert.equal(d3.data.data.times, 3);
  const stDay2 = api.request('GET', '/api/stats').data.data;
  const at2 = stDay2.collected.find(c => c.roleId === 'athena');
  assert.equal(at2.days, 2);
  assert.equal(at2.times, 3);

  // 3. Client store local date tracking (for legacy servers without days field)
  store.clearRoleDates();
  store.recordRoleDate('athena', '2026-12-24');
  store.recordRoleDate('athena', '2026-12-24');
  assert.equal(store.resolveRoleDays('athena', 2), 1, 'store dedupes same-day local dates');
  store.recordRoleDate('athena', '2026-12-25');
  assert.equal(store.resolveRoleDays('athena', 2), 2, 'store counts distinct cross-day local dates');
  // Legacy role with no local dates and no explicit days -> never inflates days to times
  assert.equal(store.resolveRoleDays('psycheeros', 5), 1, 'legacy times-only never inflates days');
  store.clearRoleDates();

  // 4. Both collection grid and detail sheet render unified "当过 X 天 · 抽到 Y 次"
  const vp = env.viewport();
  const sameDayCard = {...roles.find(r => r.id === 'athena'), owned: true, days: 1, times: 2, tier: 1, level: 1};
  ops.length = 0;
  art.paint(rect, sameDayCard);
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '当过 1 天 · 抽到 2 次'));
  ops.length = 0;
  view.renderSheet(vp, {selected: sameDayCard});
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '当过 1 天 · 抽到 2 次'));

  const crossDayCard = {...roles.find(r => r.id === 'athena'), owned: true, days: 2, times: 2, tier: 1, level: 1};
  ops.length = 0;
  view.renderSheet(vp, {selected: crossDayCard});
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '当过 2 天 · 抽到 2 次'));
});

test('Fix #4, #5, #6: Detail sheet fusion scroll cue & jump, collection scrollability hint & 2-vs-18 layout, and in-frame status hint placement', () => {
  const {view, ops} = setup(false);
  const store = require('../game/js/store.js');
  const app = require('../game/js/app.js');
  const vp = env.viewport();
  app.setCanvas(draw.getCanvas());

  // 1. Fix #4: Detail sheet first screen shows "往下划可以合成 ↓" and tapping jumps straight to fusion panel
  const athenaOwned = {...roles.find(r => r.id === 'athena'), owned: true, days: 1, times: 2, tier: 1, level: 1};
  Object.assign(store.state, {
    tab: 'collection',
    status: 'ready',
    collection: {cards: [athenaOwned], loading: false, error: ''},
    selected: athenaOwned,
    scroll: 0,
    sheetScroll: 0,
    sheetScrollMax: 0,
    sheetIntroExpanded: false,
    anim: {kind: ''},
  });
  ops.length = 0;
  animation.withTime(1000, () => app.render(1000));
  const firstScreenTexts = ops.filter(op => op[0] === 'text').map(op => String(op[1]));
  assert.ok(firstScreenTexts.includes('往下划可以合成 ↓'), 'detail sheet first screen shows human-friendly fusion scroll cue');
  const sheetZones0 = view.renderSheet(vp, store.state);
  const fusionJump = sheetZones0.find(z => z.id === 'sheet-fusion-jump');
  assert.ok(fusionJump && fusionJump.targetScroll > 0, 'detail sheet exposes clickable sheet-fusion-jump zone');

  app.dispatch(fusionJump.rect.x + fusionJump.rect.w / 2, fusionJump.rect.y + fusionJump.rect.h / 2);
  assert.ok(store.state.sheetScroll > 0, 'tapping fusion cue scrolls down to fusion panel');
  ops.length = 0;
  animation.withTime(1040, () => app.render(1040));
  const scrolledZones = view.renderSheet(vp, store.state);
  assert.ok(scrolledZones.some(z => z.id === 'fuse-holo'), 'fusion buttons become visible and clickable after jump');
  assert.ok(!scrolledZones.some(z => z.id === 'sheet-fusion-jump'), 'fusion cue hides once scrolled');

  // 2. Fix #5: 2-card collection is not scrollable -> hides "向上滑" hint and renders compact guide panel with zero extra hit zones;
  //            18-card collection IS scrollable -> shows "向上滑" hint and scrolls cleanly to the 18th card.
  store.closeSelected();
  const twoCards = roles.map(r => ({...r, owned: true, days: 1, times: 1, tier: 1, level: 1}));
  assert.equal(layout.isCollectionScrollable(twoCards.length, vp), false, '2 cards fit in viewport without scrolling');
  assert.ok(!view.collectionHintText(false).includes('往下划'), 'non-scrollable collection hides scroll hint copy');
  assert.ok(view.collectionHintText(true).includes('往下划'), 'scrollable collection shows unified 往下划 copy');

  ops.length = 0;
  const twoRes = view.renderCollection(vp, {collection: {cards: twoCards, loading: false}, scroll: 0});
  assert.equal(twoRes.zones.filter(z => z.id === 'card').length, 2, '2-card collection keeps strictly 2 card hit zones');
  assert.ok(twoRes.zones.some(z => z.id.startsWith('collection-next-')), '2-card collection renders real clickable next-step button zone');
  assert.ok(twoRes.contentH <= layout.contentH(vp), '2-card contentH does not artificially trigger scrolling');
  const twoTexts = ops.filter(op => op[0] === 'text').map(op => String(op[1]));
  assert.ok(!twoTexts.some(t => t.includes('当前收录')), '#49 no duplicate pool count');
  assert.ok(twoTexts.some(t => t.includes('明天再来遇见新的自己')), '#52/#96 warm tomorrow copy in panel');
  assert.equal(twoTexts.filter(t => t.includes('2/2')).length, 1, '#49 2/2 exactly once');

  const eighteenCards = Array.from({length: 18}, (_, i) => ({
    ...roles[i % roles.length],
    id: i < 2 ? roles[i].id : 'role-' + (i + 1),
    name: '角色' + (i + 1),
    owned: true,
    days: 1,
    times: 1,
    tier: 1,
    level: 1,
  }));
  assert.equal(layout.isCollectionScrollable(eighteenCards.length, vp), true, '18 cards require scrolling');
  const col18Top = view.renderCollection(vp, {collection: {cards: eighteenCards, loading: false}, scroll: 0});
  const max18 = Math.max(0, col18Top.contentH - layout.contentH(vp));
  assert.ok(max18 > 500, '18-card collection has full scroll range');
  const col18End = view.renderCollection(vp, {collection: {cards: eighteenCards, loading: false}, scroll: max18});
  assert.ok(col18End.zones.some(z => z.card.id === 'role-18'), 'scrolling to bottom reaches the 18th card');

  // 3. Fix #6: Operation hint (#status) lives inside .phone-frame (.hint-bar) above #screen, not in outer .caption footer
  const rootDir = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(rootDir, 'web/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(rootDir, 'web/style.css'), 'utf8');
  assert.match(html, /class="phone-frame"[\s\S]*class="hint-bar"[\s\S]*id="status"[\s\S]*id="screen"[\s\S]*<\/div>\s*<\/main>/, 'web/index.html places #status inside .phone-frame above #screen');
  assert.doesNotMatch(html, /<footer class="caption">[\s\S]*id="status"/, '#status is no longer placed outside the phone frame in footer.caption');
  assert.match(css, /\.phone-frame\s*\{[^}]*flex-direction:\s*column/, 'web/style.css stacks .hint-bar and #screen inside .phone-frame without overlapping canvas or tabbar');
});

test('Feedback #21 & #26: opaque detail sheet leaves zero ghosting on switch/scroll, and 2/2 & 18/18 collected states show next-step guidance', () => {
  const {view, ops} = setup(false);
  const vp = env.viewport();
  const glass = require('../game/js/glass.js');
  const theme = require('../game/js/theme.js');
  const fusion = require('../game/js/fusion.js');

  // #21: Detail sheet never calls glass.paint and renders opaque sheetFill cleanly across card switch and scroll
  let glassPaintCalls = 0;
  const origGlassPaint = glass.paint;
  glass.paint = function () { glassPaintCalls++; return true; };
  const sheetFills = [];
  const c0 = draw.getCtx();
  const origFillRect = c0.fillRect;
  c0.fillRect = function (x, y, w, h) {
    sheetFills.push({x, y, w, h, fillStyle: c0.fillStyle, alpha: c0.globalAlpha, comp: c0.globalCompositeOperation});
    return typeof origFillRect === 'function' ? origFillRect.call(this, x, y, w, h) : undefined;
  };
  try {
    const at = {...roles[0], owned: true, days: 1, times: 2, tier: 1, level: 1};
    const pe = {...roles[1], owned: true, days: 1, times: 1, tier: 1, level: 1};
    ops.length = 0;
    sheetFills.length = 0;
    view.renderSheet(vp, {selected: at, sheetScroll: 0});
    assert.equal(glassPaintCalls, 0, 'detail sheet must not invoke translucent glass.paint()');
    const sheetR = layout.sheetRect(vp);
    assert.ok(
      sheetFills.some(f => f.x === 0 && f.y === sheetR.y && f.w === layout.W && f.h >= vp.height - sheetR.y && f.fillStyle === theme.sheetFill && f.alpha === 1 && f.comp === 'source-over'),
      'detail sheet fills its surface with 100% opaque light sheetFill base (SE128/#125, zero glass bleed or gray scrim seam)'
    );

    // Switch role and scroll: still zero glass bleed and clean redraw of new role copy
    ops.length = 0;
    sheetFills.length = 0;
    const peState = {selected: pe, sheetScroll: 0};
    view.renderSheet(vp, peState);
    assert.equal(glassPaintCalls, 0, 'switching role in detail sheet never invokes glass.paint()');
    const peTexts0 = ops.filter(op => op[0] === 'text').map(op => String(op[1]));
    assert.ok(!peTexts0.some(t => t.includes(at.tagline)), 'switching role leaves zero text ghosting from previous role');
    assert.ok(peState.sheetScrollMax > 0, 'psycheeros detail sheet is scrollable');

    ops.length = 0;
    sheetFills.length = 0;
    peState.sheetScroll = Math.min(80, peState.sheetScrollMax);
    view.renderSheet(vp, peState);
    assert.equal(glassPaintCalls, 0, 'scrolling detail sheet never invokes glass.paint()');
    assert.ok(
      sheetFills.some(f => f.x === 0 && f.y === sheetR.y && f.fillStyle === theme.sheetFill && f.alpha === 1),
      'scrolled detail sheet stays opaque without ghosting (SE128/#125)'
    );
    view.renderSheet(vp, {selected: null});
  } finally {
    glass.paint = origGlassPaint;
    c0.fillRect = origFillRect;
  }

  // #26 & #31 & #34: 2/2 collected shows goal panel + real clickable next-step button(s)
  const twoCards = roles.map(r => ({...r, owned: true, days: 1, times: 2, tier: 1, level: 1}));
  const invCanFuse = {
    version: 1,
    roles: {
      athena: {plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1},
      psycheeros: {plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1},
    },
  };
  ops.length = 0;
  const twoRes = view.renderCollection(vp, {collection: {cards: twoCards, loading: false}, fusion: invCanFuse, scroll: 0});
  const twoTexts = ops.filter(op => op[0] === 'text').map(op => String(op[1]));
  assert.equal(twoRes.zones.filter(z => z.id === 'card').length, 2, '2/2 completed collection preserves 2 card zones');
  assert.ok(twoTexts.some(t => t.includes('集齐目标')), '2/2 collection renders 集齐目标 panel');
  assert.equal(twoTexts.filter(t => t.includes('2/2')).length, 1, '#40: 2/2 ratio appears strictly ONCE across collection page');
  assert.ok(twoTexts.some(t => t.includes('本批角色全部集齐')), '#43: 2/2 completed state shows ceremonial gold completion title');
  assert.ok(!twoTexts.some(t => t.includes('18')), '2-card test pool never hardcodes 18');
  assert.ok(twoRes.zones.some(z => z.id === 'collection-next-fuse' && z.roleId === 'athena'), '2/2 fuseable state exposes real clickable collection-next-fuse button');
  assert.ok(twoRes.zones.some(z => z.id === 'collection-next-today'), '2/2 completed state exposes real clickable collection-next-today button');
  assert.ok(twoTexts.some(t => t.includes('下一步：去合成')), '2/2 fuseable state shows 下一步：去合成 real button label');

  // #26 & #31 & #34: 18/18 collected (future full set) ALSO renders goal panel + real next-step buttons at bottom without blank dead-end
  const eighteenCards = Array.from({length: 18}, (_, i) => ({
    ...roles[i % roles.length],
    id: i < 2 ? roles[i].id : 'role-' + (i + 1),
    name: '角色' + (i + 1),
    owned: true,
    days: 1,
    times: 1,
    tier: 1,
    level: 1,
  }));
  const col18Top = view.renderCollection(vp, {collection: {cards: eighteenCards, loading: false}, scroll: 0});
  const max18 = Math.max(0, col18Top.contentH - layout.contentH(vp));
  ops.length = 0;
  const col18End = view.renderCollection(vp, {collection: {cards: eighteenCards, loading: false}, scroll: max18});
  const end18Texts = ops.filter(op => op[0] === 'text').map(op => String(op[1]));
  assert.ok(col18End.zones.some(z => z.id === 'card' && z.card.id === 'role-18'), '18/18 bottom still exposes 18th card');
  assert.equal(end18Texts.filter(t => t.includes('18/18')).length, 1, '#40: 18/18 completed state renders 18/18 ratio strictly once');
  assert.ok(!end18Texts.some(t => t.includes('当前收录')) && end18Texts.some(t => t.includes('本批角色全部集齐')) && end18Texts.some(t => t.includes('明天再来遇见新的自己')), '#49/#52/#96 18/18 panel dedup + warm tomorrow copy');
  assert.ok(col18End.zones.some(z => z.id === 'collection-next-inspect' || z.id === 'collection-next-today'),
    '18/18 completed state renders real clickable next-step button instead of blank bottom');

  // Verify fusion x2 red line untouched
  assert.equal(fusion.COST_HOLO, 2);
  assert.equal(fusion.COST_EFFECT, 2);
});

test('Feedback #31, #34, #35: Collection goal panel (2-card vs 18-card), real next-step buttons with press feedback & navigation, and single-line non-duplicated detail counts', () => {
  const {view, ops} = setup(false);
  const vp = env.viewport();
  const app = require('../game/js/app.js');
  const store = require('../game/js/store.js');
  const animation = require('../game/js/animation.js');
  const theme = require('../game/js/theme.js');

  app.setCanvas(draw.getCanvas());

  // 1. #34: 2-card test pool partial collection (1/2) shows 集齐目标, 已集齐 1/2, 距离集齐还差 1 张, and NEVER mentions 18
  const partialTwo = [
    {...roles[0], owned: true, days: 1, times: 1, tier: 1, level: 1},
    {...roles[1], owned: false, days: 0, times: 0, tier: 0, level: 0},
  ];
  Object.assign(store.state, {
    tab: 'collection',
    status: 'ready',
    collection: {cards: partialTwo, loading: false, error: ''},
    fusion: {version: 1, roles: {athena: {plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1}}},
    quota: {base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 0, remaining: 1},
    selected: null,
    scroll: 0,
    pressedZoneId: '',
    anim: {kind: ''},
  });
  ops.length = 0;
  animation.withTime(1000, () => app.render(1000));
  const partTexts = ops.filter(op => op[0] === 'text').map(op => String(op[1]));
  assert.ok(partTexts.includes('集齐目标'), 'goal panel renders 集齐目标 title');
  assert.equal(partTexts.filter(t => t.includes('1/2')).length, 1, '#40: 1/2 ratio appears strictly once on collection page');
  assert.ok(partTexts.some(t => t.includes('距离集齐还差 1 张')), 'goal panel shows exact missing count 1');
  assert.ok(!partTexts.some(t => t.includes('18')), '2-card pool goal panel never hardcodes 18');

  // 2. #31: Next-step button is a real button with pill visual fill, hitbox, tactile press feedback, and click navigation
  const colRes0 = view.renderCollection(vp, store.state);
  const nextDrawZone = colRes0.zones.find(z => z.id === 'collection-next-draw');
  assert.ok(nextDrawZone && nextDrawZone.rect.h >= 34 && nextDrawZone.rect.w >= 120, 'collection-next-draw has real button dimensions');

  // Press feedback: touchstart sets pressedZoneId and renders pressed fill, touchend clears it and navigates to today tab
  const bx = nextDrawZone.rect.x + nextDrawZone.rect.w / 2;
  const by = nextDrawZone.rect.y + nextDrawZone.rect.h / 2;
  app.onTouchStart({touches: [{clientX: bx, clientY: by, identifier: 1}]});
  assert.equal(store.state.pressedZoneId, 'collection-next-draw', 'touchstart activates tactile pressed state on next-step button');
  const pressedFills = [];
  const origFill = draw.getCtx().fill;
  draw.getCtx().fill = function () {
    pressedFills.push(this.fillStyle);
    return typeof origFill === 'function' ? origFill.call(this) : undefined;
  };
  try {
    view.renderCollection(vp, store.state);
  } finally {
    draw.getCtx().fill = origFill;
  }
  assert.ok(pressedFills.includes(theme.primaryPressed), 'pressed next-step button paints distinct pressed fill color');
  app.onTouchEnd({changedTouches: [{clientX: bx, clientY: by, identifier: 1}]});
  assert.equal(store.state.pressedZoneId, '', 'touchend clears pressed state');
  assert.equal(store.state.tab, 'today', 'tapping 下一步：去抽卡 navigates to today tab');

  // Also test 下一步：去合成 button navigation directly to fusion detail sheet
  Object.assign(store.state, {
    tab: 'collection',
    collection: {cards: roles.map(r => ({...r, owned: true, days: 1, times: 2, tier: 1, level: 1})), loading: false, error: ''},
    fusion: {version: 1, roles: {athena: {plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1}, psycheeros: {plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1}}},
    selected: null,
    scroll: 0,
  });
  animation.withTime(1100, () => app.render(1100));
  const colFuseRes = view.renderCollection(vp, store.state);
  const fuseBtn = colFuseRes.zones.find(z => z.id === 'collection-next-fuse');
  assert.ok(fuseBtn && fuseBtn.roleId === 'athena', 'fuseable collection exposes collection-next-fuse button');
  app.dispatch(fuseBtn.rect.x + fuseBtn.rect.w / 2, fuseBtn.rect.y + fuseBtn.rect.h / 2);
  assert.equal(store.state.selected && store.state.selected.id, 'athena', 'clicking 下一步：去合成 opens target role detail sheet');

  // 3. #35: Detail sheet (normal & fusion focus) and card viewer keep counts strictly single-place and single-line (zero duplication)
  store.state.sheetFocus = '';
  store.state.sheetAutoScrollTo = '';
  store.state.sheetScroll = 0;
  ops.length = 0;
  animation.withTime(1200, () => view.renderSheet(vp, store.state));
  const detailTexts = ops.filter(op => op[0] === 'text').map(op => String(op[1]));
  assert.equal(detailTexts.filter(t => t.includes('抽到') && t.includes('次')).length, 1, 'detail sheet encounter count appears strictly once');
  assert.equal(detailTexts.filter(t => /第\s*\d+\s*\/\s*\d+\s*张/.test(t)).length, 0, 'scrollable detail sheet does not duplicate N/M count alongside scroll cue');

  // Full-screen card viewer short-circuits sheet backdrop and shows 第 N / M 张 strictly once on a single line
  view.cardViewer.open(store.state);
  ops.length = 0;
  animation.withTime(1250, () => view.renderSheet(vp, store.state));
  const viewerTexts = ops.filter(op => op[0] === 'text').map(op => String(op[1]));
  const nmMatches = viewerTexts.filter(t => /第\s*\d+\s*\/\s*\d+\s*张/.test(t));
  assert.equal(nmMatches.length, 1, 'card viewer renders 第 N / M 张 count strictly ONCE (no duplication)');
  assert.equal(viewerTexts.filter(t => t.includes('抽到') && t.includes('次')).length, 0, 'card viewer does not leak sheet encounter count underneath');
  view.cardViewer.close();
  view.renderSheet(vp, {selected: null});
});



