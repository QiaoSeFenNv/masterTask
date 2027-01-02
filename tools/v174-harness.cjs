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


module.exports = {harness};
