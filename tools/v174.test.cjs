const test = require('node:test');
const assert = require('node:assert/strict');
const {harness} = require('./v174-harness.cjs');

function swipe(h, x, y, dx, dy = 0) {
  const k = h.env.scale(), a = {identifier: 1, clientX: x*k, clientY: y*k};
  const b = {identifier: 1, clientX: (x+dx)*k, clientY: (y+dy)*k};
  h.app.onTouchStart({touches: [a]}); h.app.onTouchMove({touches: [b]});
  h.app.onTouchEnd({changedTouches: [b]}); h.paint();
}

for (const height of [440, 568, 812, 1000]) test('#222: all stories have a real reading interval and finish at the bottom, ' + height, () => {
  const h = harness(375, height);
  for (const card of h.store.state.collection.cards) {
    h.store.selectCard(card); const vp = h.paint(), m = h.view.sheetMetricsFor(vp, h.store.state);
    assert.ok(m.maxScroll > m.storyScrollStart, card.id + ' has a nonzero reading interval');
    h.store.openSheetStory(m.storyScrollStart); h.paint();
    assert.ok(h.screen.texts.some(t => /阅读进度 0%/.test(t.text)));
    h.store.state.sheetScroll = (m.storyScrollStart + m.storyScrollEnd) / 2; h.paint();
    assert.ok(h.screen.texts.some(t => /阅读进度 50%/.test(t.text)));
    h.store.state.sheetScroll = m.maxScroll; h.paint();
    assert.ok(h.screen.texts.some(t => /故事已读完/.test(t.text)), card.id);
  }
});

for (const height of [440, 568, 812]) test('#223: the full fusion stage accepts consecutive drags outside the small portrait, ' + height, () => {
  const h = harness(375, height); h.store.state.tab = 'fusion'; h.store.selectFusionRole(h.roles[1].id); h.settle();
  const before = JSON.stringify(h.store.state.fusion);
  for (const index of [2, 3]) {
    swipe(h, 310, h.layout.contentTop(h.env.viewport()) + 85, -100);
    assert.equal(h.store.state.fusionRoleId, h.roles[index].id);
  }
  assert.equal(JSON.stringify(h.store.state.fusion), before);
});

for (const height of [440, 568, 812]) test('#226: first fusion screen contains the complete material panel and draw action, ' + height, () => {
  const h = harness(375, height); h.store.state.tab = 'fusion'; const vp = h.settle();
  const output = h.view.renderFusion(vp, h.store.state);
  for (const id of ['fuse-holo', 'fuse-effect', 'fusion-get-cards']) {
    const z = output.zones.find(z => z.id === id); assert.ok(z, id);
    assert.ok(z.rect.y >= h.layout.contentTop(vp));
    assert.ok(z.rect.y + z.rect.h <= h.layout.contentBottom(vp) - 8);
    assert.ok(z.rect.h >= 32, id + ' is fully exposed');
  }
});

test('#228: sparse filtered cards form a compact centered group and clamp stale scroll before painting', () => {
  const h = harness(1280, 900); h.store.state.collection.cards.forEach((c, i) => c.owned = i === 1);
  h.store.state.collectionFilter = 'owned'; h.store.state.scroll = 3000; const vp = h.settle();
  const out = h.view.renderCollection(vp, h.store.state), card = out.zones.find(z => z.id === 'card');
  assert.ok(card, 'the single result is visible on the first frame');
  assert.ok(Math.abs(card.rect.x + card.rect.w/2 - vp.width/2) < 1);
  assert.ok(card.rect.w <= 232, 'one result never expands to the entire desktop width');
  assert.equal(h.store.state.scroll, 0);
  assert.ok(out.contentH <= h.layout.contentH(vp));
});

test('#229: expanding the introduction keeps the entire card at its original size and position', () => {
  const h = harness(375, 568); h.store.selectCard(h.store.state.collection.cards[0]); h.settle();
  const before = {...h.view.sheetHolo.rect()}; h.sheetTap('sheet-intro-toggle');
  assert.deepEqual(h.view.sheetHolo.rect(), before, 'expansion must not auto-scroll and clip the card');
  const m = h.view.sheetMetricsFor(h.env.viewport(), h.store.state);
  assert.ok(m.maxScroll > 0, 'the expanded text remains scrollable');
});

for (const height of [440, 568, 812]) test('#225: sharing keeps a readable portrait, clear name gap and a reachable content end, ' + height, () => {
  const h = harness(375, height), face = require('../game/js/cardface.js'), calls = [];
  const draw = require('../game/js/draw.js'), clips = [], clipRect = draw.clipRect;
  draw.clipRect = (x,y,w,h) => {clips.push({x,y,w,h}); return clipRect(x,y,w,h);};
  const original = face.paint; face.paint = (x,y,w,h) => { calls.push({x,y,w,h}); return true; };
  try {
    for (const role of h.roles) {
      h.store.openSharePreview(role, '2027-01-02'); h.screen.texts.length = 0;
      const vp = h.env.viewport(), zones = h.view.renderSharePreview(vp, h.store.state), card = calls.at(-1);
      assert.ok(card.h >= 156, 'short screens scroll content instead of crushing the portrait');
      const name = h.screen.texts.find(t => t.text === role.name);
      assert.ok(name.y - name.size >= card.y + card.h + 4, 'name clears portrait');
      assert.ok(Number.isFinite(h.store.state.sharePreview.scrollMax));
      const body = clips.at(-1), hint = h.screen.texts.find(t => /查看.*[↑↓]/.test(t.text));
      if (hint) assert.ok(hint.y - hint.size >= body.y + body.h + 4, 'scroll hint clears the clipped body');
      const footerIndex = h.screen.texts.findIndex(t => /^每日角色/.test(t.text));
      const lastBodyLine = h.screen.texts[footerIndex - 1];
      assert.ok(lastBodyLine.y + 4 - h.store.state.sharePreview.scrollMax <= body.y + body.h, 'scrolling to the end exposes the final task line');
      for (const z of zones.filter(z => /^share-(save|send|close)$/.test(z.id))) assert.ok(z.rect.y+z.rect.h <= vp.height);
    }
  } finally {face.paint = original; draw.clipRect = clipRect;}
});

test('#224: persisted portraits survive a fresh asset module and corrupt files recover once', () => {
  const files = new Set(), downloads = [], imageSources = [];
  let corrupt = false;
  const wx = {
    env: {USER_DATA_PATH: '/user'},
    getFileSystemManager: () => ({accessSync(path) {if (!files.has(path)) throw Error('missing');}, unlinkSync(path) {files.delete(path);}}),
    downloadFile(o) {downloads.push(o.url); files.add(o.filePath); o.success({statusCode: 200, filePath: o.filePath});},
    createImage: () => ({width: 750, height: 1125, set src(value) {
      imageSources.push(value);
      if (corrupt && value.startsWith('/user/')) {corrupt = false; this.onerror();} else this.onload();
    }}),
  };
  const reload = () => {
    delete require.cache[require.resolve('../game/js/assets.js')];
    require('../game/js/env.js').setWx(wx);
    return require('../game/js/assets.js');
  };
  let assets = reload();
  for (let i = 0; i < 20; i++) assets.preloadRole('muse');
  assert.equal(assets.roleState('muse'), 'ready'); assert.equal(downloads.length, 1);
  assets = reload(); assets.preloadRole('muse');
  assert.equal(downloads.length, 1, 'a relaunch decodes the saved local file');
  assert.ok(imageSources.at(-1).startsWith('/user/'));
  corrupt = true; assets = reload(); assets.preloadRole('muse');
  assert.equal(downloads.length, 2, 'a corrupt local image is replaced once');
  assert.equal(assets.roleState('muse'), 'ready');
  for (let i = 0; i < 20; i++) assets.preloadRole('muse');
  assert.equal(downloads.length, 2);
  const config = require('../game/js/config.js'), previous = config.ROLE_BASE_URL;
  try {
    config.ROLE_BASE_URL = 'https://updated.example/cards/';
    assets = reload(); assets.preloadRole('muse');
    assert.equal(downloads.length, 3, 'changed artwork URL cannot reuse the old file');
    assert.ok(downloads.at(-1).startsWith(config.ROLE_BASE_URL));
  } finally {config.ROLE_BASE_URL = previous;}
});

test('#224: unavailable persistent storage falls back to one remote request without retry storms', () => {
  const h = harness(), sources = [];
  h.env.setWx({env: {USER_DATA_PATH: '/full'},
    getFileSystemManager: () => ({accessSync() {throw Error('missing');}}),
    downloadFile(o) {o.fail({errMsg: 'storage full'});},
    createImage: () => ({set src(value) {sources.push(value); this.onerror();}}),
  });
  const assets = require('../game/js/assets.js');
  for (let i = 0; i < 20; i++) assets.preloadRole('muse');
  assert.equal(sources.length, 1); assert.ok(sources[0].startsWith('https://'));
  assert.equal(assets.roleState('muse'), 'failed'); assert.equal(assets.pending(), 0);
});

test('#227: carousel copy is painted on an opaque footer after the native WebGL reflection', () => {
  const h = harness(); Object.assign(h.store.state, {tab: 'today', inPackFlow: true,
    pack3dActive: true, anim: {kind: 'packPick', series: 'joy', at: 20000}});
  h.app.setPack3DHost({paint(c) {c.fillText('webgl-frame', 0, 0);}}); h.paint();
  const frameIndex = h.screen.texts.findIndex(t => t.text === 'webgl-frame');
  const copyIndex = h.screen.texts.findLastIndex(t => t.text.startsWith('同系列'));
  assert.ok(frameIndex >= 0 && copyIndex > frameIndex, 'the reflection cannot cover copy or its surface');
});

test('#224: web portrait caching survives reload while the application shell stays fresh', async () => {
  const {previewRequest} = require('./test-http.cjs');
  const portrait = await previewRequest('/cards/greek18-v156/09-muse.jpg');
  assert.equal(portrait.status, 200);
  assert.match(portrait.headers.get('cache-control'), /max-age=31536000.*immutable/);
  const shell = await previewRequest('/index.html');
  assert.match(shell.headers.get('cache-control'), /no-store/);
});
