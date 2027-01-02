const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

function harness(height = 812, platform = 'ios', cached = false) {
  const root = path.resolve(__dirname, '../game/js') + path.sep;
  for (const name of Object.keys(require.cache)) if (name.startsWith(root)) delete require.cache[name];
  function canvas() {
    const target = {width: 750, height: height * 2, texts: []}, stack = [];
    const ctx = new Proxy({
      globalAlpha: 1, font: '12px sans-serif', textAlign: 'left',
      save() { stack.push({globalAlpha: this.globalAlpha, font: this.font, textAlign: this.textAlign}); },
      restore() { Object.assign(this, stack.pop()); },
      measureText(s) { return {width: Array.from(String(s)).reduce((w, ch) => w + (/[^\x00-\x7f]/.test(ch) ? 1 : .55), 0) * (parseFloat(this.font.match(/[\d.]+px/)?.[0]) || 12)}; },
      createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}),
      fillText(s, x, y) { target.texts.push({text: String(s), x, y}); },
      clearRect() { target.texts.length = 0; },
      drawImage(img) { if (img.texts) target.texts.push(...img.texts); },
    }, {get: (o, k) => k in o ? o[k] : () => {}});
    target.getContext = () => ctx;
    return target;
  }
  const main = canvas(), env = require('../game/js/env.js');
  const info = () => ({windowWidth: 375, windowHeight: height, pixelRatio: 2, platform,
    safeArea: {top: 20, bottom: height - 20}});
  env.setWx({getWindowInfo: info, getSystemInfoSync: info, ...(cached ? {createOffscreenCanvas: canvas} : {})});
  env.refreshMetrics();
  const app = require('../game/js/app.js'), store = require('../game/js/store.js'), render = require('../game/js/render.js');
  const roles = require('../game/js/catalog.js').roles(), vp = env.viewport();
  app.setCanvas(main);
  Object.assign(store.state, {status: 'ready', tab: 'collection', date: '2027-01-02',
    collection: {cards: roles.map(r => ({...r, owned: true, times: 1})), loading: false}});
  const paint = () => { main.texts.length = 0; app.render(); return render.sheetMetricsFor(vp, store.state); };
  const tap = id => {
    paint();
    const zone = render.renderSheet(vp, store.state).find(z => z.id === id);
    assert.ok(zone, id + ' is available');
    app.dispatch(zone.rect.x + zone.rect.w / 2, zone.rect.y + zone.rect.h / 2);
    return paint();
  };
  const open = id => { store.selectCard(store.state.collection.cards.find(r => r.id === id)); paint(); return tap('sheet-story-jump'); };
  const footer = () => {
    const m = render.sheetMetricsFor(vp, store.state);
    return main.texts.filter(p => p.y === m.close.y + 19.5).map(p => p.text).join('');
  };
  const scrollBy = distance => {
    const start = {clientX: 25, clientY: vp.height / 2}, end = {...start, clientY: start.clientY - distance};
    app.onTouchStart({touches: [start], scrollOnly: platform === 'web'});
    app.onTouchMove({touches: [end], scrollOnly: platform === 'web'});
    app.onTouchEnd({touches: [], changedTouches: [end], scrollOnly: platform === 'web'});
    return paint();
  };
  return {app, store, render, roles, vp, main, paint, tap, open, footer, scrollBy};
}

for (const height of [568, 812]) for (const cached of [false, true]) {
  test('#193: Artemis story opens at 0%, advances only through story, and resumes on reopen (' + height + ', cache=' + cached + ')', () => {
    const h = harness(height, cached ? 'web' : 'ios', cached);
    const m = h.open('artemis'), initial = h.store.state.sheetScroll;
    assert.match(h.footer(), /阅读进度 0%/, JSON.stringify({footer: h.footer(), initial, maxScroll: m.maxScroll, storyHeight: m.storyLayout.totalH}));
    assert.ok(h.main.texts.some(p => p.text === '地图正面' && p.y > m.bodyTop && p.y < m.bodyBottom));
    for (let frame = 0; frame < 3; frame++) { h.paint(); assert.match(h.footer(), /阅读进度 0%/); }
    assert.ok(m.maxScroll > initial, 'story has remaining scroll after its opening');
    h.scrollBy((m.storyScrollEnd - initial) / 2);
    assert.match(h.footer(), /阅读进度 50%/, 'the midpoint of the story scroll range is 50%');
    h.scrollBy(m.maxScroll);
    assert.match(h.footer(), /故事已读完/);
    h.tap('sheet-top');
    assert.equal(h.store.state.sheetScroll, 0);
    h.tap('sheet-story-jump'); assert.match(h.footer(), /故事已读完/);
    h.tap('sheet-top'); h.store.toggleSheetIntro(true); h.paint();
    h.tap('sheet-story-jump'); assert.match(h.footer(), /故事已读完/, 'expanded intro preserves the completed bookmark');
    h.tap('sheet-close'); h.open('artemis'); assert.match(h.footer(), /故事已读完/);
    h.store.selectCard(h.store.state.collection.cards.find(r => r.id === 'psycheeros'));
    h.paint(); h.store.state.sheetScroll = h.store.state.sheetScrollMax; h.paint();
    h.open('artemis'); assert.match(h.footer(), /故事已读完/, 'a previous long story does not replace the Artemis bookmark');
  });
}

for (const height of [568, 812, 1000]) test('#193: every story starts at zero, including a story that fits the viewport (' + height + ')', () => {
  const h = harness(height);
  for (const role of h.roles) {
    h.open(role.id);
    assert.match(h.footer(), /阅读进度 0%/, role.id + ': ' + h.footer());
    assert.ok(!/故事已读完|NaN|Infinity/.test(h.footer()));
  }
});

test('Psyche and Eros catalog and detail render the canonical 正源之爱 name', () => {
  const h = harness(), canonical = require('../shared/roles.json').roles.find(r => r.id === 'psycheeros').name;
  assert.equal(canonical, '普绪克×厄洛斯·正源之爱');
  assert.equal(h.roles[0].id, 'psycheeros');
  assert.equal(h.roles[0].name, canonical);
  h.paint();
  assert.ok(h.main.texts.some(p => p.text === canonical), 'first collection slot paints the complete canonical name');
  for (const owned of [false, true]) {
    h.store.selectCard({...h.roles[0], owned, times: owned ? 1 : 0}); h.paint();
    assert.ok(h.main.texts.some(p => p.text === canonical), 'detail paints the canonical name, owned=' + owned);
    assert.ok(!h.main.texts.some(p => p.text.includes('止源之爱')));
  }
});
