const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

function harness(width = 375, height = 812, offscreen = true) {
  const root = path.resolve(__dirname, '../game/js') + path.sep;
  for (const key of Object.keys(require.cache)) if (key.startsWith(root)) delete require.cache[key];
  function canvas() {
    const texts = [], images = [], paths = [], stack = [];
    const ctx = new Proxy({globalAlpha: 1, font: '12px sans-serif', textAlign: 'left',
      save() { stack.push({globalAlpha: this.globalAlpha, font: this.font, textAlign: this.textAlign}); },
      restore() { Object.assign(this, stack.pop()); },
      measureText(s) { return {width: Array.from(String(s)).reduce((n, ch) => n + (/[^\x00-\x7f]/.test(ch) ? 1 : .55), 0) * (parseFloat(this.font.match(/[\d.]+px/)?.[0]) || 12)}; },
      createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}),
      fillText(text, x, y) { texts.push({text: String(text), x, y, size: parseFloat(this.font.match(/[\d.]+px/)?.[0]) || 12}); },
      drawImage(img, ...args) { images.push({img, args}); if (img.texts) texts.push(...img.texts); },
      moveTo(x, y) { paths.push(['move', x, y]); }, lineTo(x, y) { paths.push(['line', x, y]); },
      clearRect() { texts.length = 0; images.length = 0; paths.length = 0; },
    }, {get: (o, k) => k in o ? o[k] : () => {}});
    return {width: 1, height: 1, texts, images, paths, getContext: () => ctx};
  }
  const screen = canvas(), env = require('../game/js/env.js');
  const info = () => ({windowWidth: width, windowHeight: height, pixelRatio: 2, platform: 'ios',
    safeArea: {top: 20, bottom: height - 20}});
  env.setWx({getWindowInfo: info, getSystemInfoSync: info,
    ...(offscreen ? {createOffscreenCanvas: canvas} : {}),
    createImage() { return {width: 750, height: 1125, set src(value) {this.onload();}}; }});
  env.refreshMetrics();
  const app = require('../game/js/app.js'), store = require('../game/js/store.js');
  const layout = require('../game/js/layout.js'), view = require('../game/js/render.js'), packview = require('../game/js/packview.js');
  const roles = require('../game/js/catalog.js').roles();
  app.setCanvas(screen);
  Object.assign(store.state, {status: 'ready', date: '2027-01-02', tab: 'collection', anim: {kind: ''},
    collection: {loading: false, cards: roles.map(r => ({...r, owned: true, times: 1}))}});
  let time = 20000;
  const paint = () => {app.render(time); return env.viewport();};
  const tap = zone => {
    const k = env.scale(), t = {identifier: 1, clientX: (zone.rect.x + zone.rect.w / 2) * k, clientY: (zone.rect.y + zone.rect.h / 2) * k};
    app.onTouchStart({touches: [t]}); app.onTouchEnd({changedTouches: [t]}); paint();
  };
  const sheetTap = id => {paint(); const z = view.renderSheet(env.viewport(), store.state).find(z => z.id === id); assert.ok(z, id); tap(z);};
  const settle = () => {time += 350; return paint();};
  return {screen, env, app, store, layout, view, packview, roles, canvas, paint, tap, sheetTap, settle};
}

for (const [width, height] of [[375, 440], [375, 568], [320, 568], [390, 844], [640, 900], [640, 800]]) {
  test('#211: single reveal subtitle clears actions at ' + width + 'x' + height, () => {
    const h = harness(width, height), animation = require('../game/js/animation.js');
    for (const role of h.roles) {
      const draw = {role, date: '2027-01-02'};
      Object.assign(h.store.state, {tab: 'today', draw, drawsToday: [draw], revealDraws: [draw],
        inPackFlow: true, anim: {kind: 'reveal', at: 19000}, quota: {base: 1, cap: 3, used: 3, remaining: 0, adGrants: 2, adMax: 2}});
      const vp = h.paint(); h.screen.texts.length = 0;
      const output = animation.withTime(20000, () => h.packview.render(vp, h.store.state));
      const button = output.zones.find(z => z.id === 'reveal-continue').rect;
      const nameIndex = h.screen.texts.findIndex(t => t.text === '今天你是' + role.name);
      assert.ok(nameIndex >= 0);
      const shareIndex = h.screen.texts.findIndex((t, i) => i > nameIndex && t.text === '分享');
      const subtitle = h.screen.texts.slice(nameIndex + 1, shareIndex);
      assert.ok(subtitle.length, role.id + ' has its subtitle');
      assert.equal(subtitle.map(t => t.text).join(''), '「' + role.tagline + '」', 'every subtitle line stays present');
      assert.ok(subtitle.every(t => t.y + 5 <= button.y - 8), role.id + ' subtitle has an eight-unit gap above the button');
      assert.ok(button.y + button.h <= h.layout.contentBottom(vp));
    }
  });
  test('#221: fusion first-screen name and hint clear navigation at ' + width + 'x' + height, () => {
    const h = harness(width, height); h.store.state.tab = 'fusion';
    for (const role of h.roles) {
      h.store.state.fusionRoleId = role.id; const vp = h.paint(); h.screen.texts.length = 0;
      h.view.renderFusion(vp, h.store.state);
      const name = h.screen.texts.find(t => t.text === role.name), hint = h.screen.texts.find(t => t.text === '已拥有 · 左右滑动切卡');
      assert.ok(name && hint);
      assert.ok(hint.y + 5 <= h.layout.contentBottom(vp) - 8, role.id + ' caption fully clears navigation');
      assert.ok(name.y + 5 < hint.y - hint.size);
    }
  });
}

for (const height of [568, 812, 1000]) for (const count of [2, 3, 4]) {
  test('#212: summary begins below its heading; every draw opens detail and returns to the batch (' + height + ', ' + count + ')', () => {
    const h = harness(375, height);
    const batch = Array.from({length: count}, (_, i) => ({role: h.roles[i % 2], date: '2027-01-02', id: 'draw-' + i}));
    Object.assign(h.store.state, {tab: 'today', draw: batch.at(-1), drawsToday: batch, inPackFlow: true,
      revealSummaryDraws: batch, anim: {kind: 'summary'}, quota: {remaining: 0, used: count}});
    const vp = h.settle(), before = JSON.stringify({quota: h.store.state.quota, fusion: h.store.state.fusion, batch});
    const output = h.packview.render(vp, h.store.state), cards = output.zones.filter(z => z.id === 'summary-card');
    assert.equal(cards.length, count, 'duplicates retain individual actionable slots');
    assert.ok(cards[0].rect.y - h.layout.contentTop(vp) <= 108, 'no oversized empty cell above cards');
    for (let i = 0; i < cards.length; i++) {
      h.tap(cards[i]); assert.equal(h.store.state.selected?.id, batch[i].role.id);
      h.sheetTap('sheet-intro-toggle'); assert.equal(h.store.state.sheetIntroExpanded, true, 'detail owns input over summary');
      h.sheetTap('sheet-close'); assert.equal(h.store.state.selected, null);
      assert.equal(h.store.stage(), 'summary'); assert.deepEqual(h.store.state.revealSummaryDraws, batch);
    }
    assert.equal(JSON.stringify({quota: h.store.state.quota, fusion: h.store.state.fusion, batch}), before);
  });
}

for (const cached of [false, true]) test('#214: closing chapters restores the same expanded detail, then closing detail restores collection, cache=' + cached, () => {
  const h = harness(375, 812, cached); h.store.state.scroll = 200;
  h.store.selectCard(h.store.state.collection.cards.find(r => r.id === 'artemis')); h.paint();
  h.store.toggleSheetIntro(true); h.paint();
  const scroll = h.store.state.sheetScroll; h.sheetTap('sheet-story-jump');
  assert.ok(h.store.state.sheetScroll > scroll); h.sheetTap('sheet-close');
  assert.equal(h.store.state.selected?.id, 'artemis', 'chapter close returns to the role detail');
  assert.equal(h.store.state.sheetIntroExpanded, true); assert.equal(h.store.state.sheetScroll, scroll);
  h.sheetTap('sheet-close'); assert.equal(h.store.state.selected, null); assert.equal(h.store.state.scroll, 200);
});

test('#214: manually scrolling into chapters also returns to detail; switching cards clears the return route', () => {
  const h = harness(); h.store.selectCard(h.store.state.collection.cards[1]); const vp = h.paint();
  h.store.state.sheetScroll = h.view.sheetMetricsFor(vp, h.store.state).storyScrollStart; h.paint();
  h.sheetTap('sheet-close'); assert.ok(h.store.state.selected); assert.equal(h.store.state.sheetScroll, 0);
  h.sheetTap('sheet-story-jump'); h.store.selectCard(h.store.state.collection.cards[2]); h.paint();
  h.sheetTap('sheet-close'); assert.equal(h.store.state.selected, null);
});

test('#215: Canvas neighbors expose at least half a recognizable face without covering the hero', () => {
  const flow = require('../game/js/pack-flow.js');
  for (const height of [300, 440, 650]) {
    const hero = flow.carouselRect(112, 112 + height, 0, {});
    for (const offset of [-1, 1]) {
      const r = flow.carouselRect(112, 112 + height, offset, {});
      const visible = Math.max(0, Math.min(375, r.x + r.w) - Math.max(0, r.x));
      assert.ok(r.w >= hero.w * .7, 'yaw preserves the sleeve face');
      assert.ok(visible >= r.w * .48 && visible >= hero.w * .40, 'half of the face is on screen');
      assert.ok(offset < 0 ? r.x + r.w <= hero.x - 8 : r.x >= hero.x + hero.w + 8, 'distinct center pouch');
    }
  }
});

test('#216: front prints one portrait crop below the duplicate inset, with uniform scaling', () => {
  const {createPackArtwork} = require('../game/js/pack3d-scene.js');
  for (const scale of [1, 2]) {
    const h = harness(), art = {width: 1024 * scale, height: 2048 * scale};
    const result = createPackArtwork({art, createCanvas: h.canvas});
    const images = result.front.images.filter(p => p.img === art);
    assert.equal(images.length, 1, 'front never layers a second face');
    const [sx, sy, sw, sh, dx, dy, dw, dh] = images[0].args;
    assert.ok(sy >= art.height * .30, 'background face in original sheet stays outside the crop');
    assert.ok(sx >= 0 && sy + sh <= art.height && sx + sw <= art.width);
    assert.ok(Math.abs(sw / sh - dw / dh) < 1e-9, 'portrait proportions survive print scaling');
  }
});

test('#219: each non-Psyche motto is drawn from its own story; Psyche stays verbatim', () => {
  const shared = require('../shared/roles.json').roles, game = require('../game/data/roles.js').roles;
  const stories = require('../game/data/role-stories.js');
  for (const role of shared) {
    assert.equal(game.find(r => r.id === role.id).motto, role.motto);
    if (role.id === 'psycheeros') {assert.equal(role.motto, "For the one who doesn't know. 心有所向，行有所往。"); continue;}
    const body = stories[role.id].chapters.flatMap(ch => ch.paragraphs).join('');
    assert.ok(body.includes(role.motto), role.id + ' motto quotes its own story');
  }
  assert.equal(new Set(shared.map(r => r.motto)).size, 18);
});

for (const height of [440, 812]) test('#220: disclosure controls draw indicators as Canvas paths, with no font-dependent triangles at ' + height, () => {
  const h = harness(375, height); h.store.selectCard(h.store.state.collection.cards[1]); h.paint();
  assert.ok(h.screen.texts.some(t => t.text === '展开全文'));
  assert.ok(!h.screen.texts.some(t => /[▴▾]/.test(t.text)), 'no missing-glyph arrow text');
  h.sheetTap('sheet-intro-toggle'); assert.ok(h.screen.texts.some(t => t.text === '收起'));
  assert.ok(h.screen.paths.some(p => p[0] === 'line'), 'vector disclosure is painted');
});
