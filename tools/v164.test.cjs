const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

function harness(height, platform = 'web', cached = false) {
  const root = path.resolve(__dirname, '../game/js') + path.sep;
  for (const name of Object.keys(require.cache)) if (name.startsWith(root)) delete require.cache[name];
  let input = platform;
  function canvas() {
    const target = {width: 750, height: height * 2, texts: []}, stack = [];
    const ctx = new Proxy({
      globalAlpha: 1, font: '12px sans-serif', textAlign: 'left',
      save() { stack.push({globalAlpha: this.globalAlpha, font: this.font, textAlign: this.textAlign}); },
      restore() { Object.assign(this, stack.pop()); },
      measureText(s) { return {width: Array.from(String(s)).reduce((w, ch) => w + (/[^\x00-\x7f]/.test(ch) ? 1 : .55), 0) * (parseFloat(this.font.match(/[\d.]+px/)?.[0]) || 12)}; },
      createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}),
      fillText(s, x, y) {
        const width = this.measureText(s).width, left = x - (this.textAlign === 'center' ? width / 2 : this.textAlign === 'right' ? width : 0);
        target.texts.push({text: String(s), x: left, y, width, alpha: this.globalAlpha});
      },
      clearRect() { target.texts.length = 0; },
      drawImage(img) { if (img.texts) target.texts.push(...img.texts); },
    }, {get: (o, k) => k in o ? o[k] : () => {}});
    target.getContext = () => ctx;
    return target;
  }
  const main = canvas(), env = require('../game/js/env.js');
  const info = () => ({windowWidth: 375, windowHeight: height, pixelRatio: 2, platform: input,
    safeArea: {top: 20, bottom: height - 20}});
  env.setWx({getWindowInfo: info, getSystemInfoSync: info, ...(cached ? {createOffscreenCanvas: canvas} : {})});
  env.refreshMetrics();
  require('../game/js/draw.js').init(main);
  const store = require('../game/js/store.js'), render = require('../game/js/render.js');
  const role = {...require('../game/data/roles.js').roles.find(r => r.id === 'pothos'), owned: true, times: 1};
  Object.assign(store.state, {status: 'ready', tab: 'collection', collection: {cards: [role], loading: false}});
  store.selectCard(role);
  const paint = () => { main.texts.length = 0; return render.renderSheet(env.viewport(), store.state); };
  return {store, render, role, main, paint, env, input: value => { input = value; }};
}

function visibleCue(h, word) {
  const m = h.render.sheetMetricsFor(h.env.viewport(), h.store.state);
  const cues = h.main.texts.filter(p => p.text.includes(word) && /[↓↑]/.test(p.text));
  assert.equal(cues.length, 1, 'exactly one scrolling instruction must be painted inside the Canvas viewport');
  const cue = cues[0];
  assert.ok(cue.alpha > .9 && cue.y >= m.bodyTop + 14 && cue.y < m.close.y + m.close.h, 'cue remains fully inside the Canvas viewport');
  const rightEdge = cue.y > m.bodyBottom ? m.close.x - 8 : 355;
  assert.ok(cue.x >= 20 && cue.x + cue.width <= rightEdge + .1, 'cue fits within its visible row and clears the close control');
  assert.ok(!cue.text.includes(word === '滚轮' ? '往下划' : '滚轮'), 'copy matches the actual input mode');
  return cue;
}

for (const height of [568, 812]) for (const platform of ['web', 'ios']) {
  test('#174: Canvas detail shows scrolling before and after expansion at ' + height + '/' + platform, () => {
    const h = harness(height, platform), word = platform === 'web' ? '滚轮' : '往下划';
    const initial = h.paint();
    assert.ok(initial.some(z => z.id === 'sheet-intro-toggle'));
    assert.ok(initial.some(z => z.id === 'sheet-story-jump'));
    visibleCue(h, word);
    const cardBeforeExpand = {...h.render.sheetHolo.rect()};
    const scrollBeforeExpand = h.store.state.sheetScroll;
    h.store.toggleSheetIntro(); h.paint();
    visibleCue(h, word);
    const m = h.render.sheetMetricsFor(h.env.viewport(), h.store.state);
    assert.deepEqual(h.render.sheetHolo.rect(), cardBeforeExpand, '#229: expansion preserves the visible portrait');
    assert.equal(h.store.state.sheetScroll, scrollBeforeExpand);
    const mottoVisible = h.main.texts.some(p => p.text === h.role.motto && p.y >= m.bodyTop + 8 && p.y <= m.bodyBottom - 2);
    assert.ok(mottoVisible || h.main.texts.some(p => /寄语.*↓/.test(p.text) && p.y >= m.bodyBottom), 'expanded motto is visible or signposted below');
    h.store.state.sheetScroll = Math.min(m.maxScroll, Math.max(0, m.mottoStart + 24 - m.bodyBottom)); h.paint();
    assert.ok(h.main.texts.some(p => p.text === h.role.motto && p.y >= m.bodyTop + 8 && p.y <= m.bodyBottom - 2), 'scrolling reaches the complete motto');
    const card = require('../game/js/layout.js').sheetCardRect(h.env.viewport());
    const handoff = card.y + card.h + 16 - m.bodyTop - 14;
    for (const scroll of [handoff - 1, handoff, handoff + 1]) {
      h.store.state.sheetScroll = scroll; h.paint(); visibleCue(h, word);
    }
    h.store.state.sheetScroll = m.storyStartY - m.bodyTop - 4; h.paint();
    visibleCue(h, word);
    h.store.state.sheetScroll = h.store.state.sheetScrollMax; h.paint();
    assert.match(visibleCue(h, platform === 'web' ? '滚轮' : '往上划').text, /↑/, 'bottom cue points back up');
    h.store.selectCard({...h.role, owned: false, times: 0}); h.paint();
    visibleCue(h, word);
  });
}

test('#174: cached Canvas detail refreshes scrolling copy when input mode changes', () => {
  const h = harness(568, 'web', true);
  h.paint(); visibleCue(h, '滚轮');
  h.paint(); visibleCue(h, '滚轮');
  h.input('ios'); h.paint(); visibleCue(h, '往下划');
  h.input('web'); h.paint(); visibleCue(h, '滚轮');
  h.render.cardViewer.open(h.store.state); h.paint();
  assert.ok(!h.main.texts.some(p => /滚轮|往下划|往上划/.test(p.text)), 'full screen appreciation has its own gestures');
  h.render.cardViewer.close(); h.paint(); visibleCue(h, '滚轮');
});
