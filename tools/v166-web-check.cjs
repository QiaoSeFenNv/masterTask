/** #193 and canonical card name: exercise the built Canvas preview and retain screenshots. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs/v166');

async function main() {
  await fs.mkdir(OUT, {recursive: true});
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../web/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v166');
  const executablePath = process.env.PAG_BROWSER || '/opt/meta-chromium/chrome';
  const sandbox = process.platform === 'linux' && executablePath === '/opt/meta-chromium/chrome' &&
    require('node:fs').existsSync('/opt/hatch/bin/hatch-chromium-sandbox');
  const args = ['--enable-unsafe-swiftshader', '--disable-crashpad-for-testing'];
  if (executablePath === '/opt/meta-chromium/chrome') {
    const policy = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file=' + policy,
      '--hatch-webgl-allowed-domains-sha256=' + crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  const browser = await chromium.launch({executablePath: sandbox ? '/opt/hatch/bin/hatch-chromium-sandbox' : executablePath,
    chromiumSandbox: sandbox, headless: true, args});
  const server = createServer(), results = [];
  try {
    for (const [label, width, height, touch] of [
      ['desktop', 1280, 1000, false], ['desktop-small', 420, 668, false],
      ['touch', 390, 844, true], ['touch-small', 320, 568, true],
    ]) {
      const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
      const page = await context.newPage(), errors = [], stages = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.install({time: new Date('2027-01-02T04:00:00Z')});
      // Follow actual text through the offscreen sheet cache onto the visible Canvas.
      await page.addInitScript(() => {
        const texts = new WeakMap(), proto = CanvasRenderingContext2D.prototype;
        const clear = proto.clearRect, fill = proto.fillText, image = proto.drawImage;
        proto.clearRect = function () { texts.set(this.canvas, []); return clear.apply(this, arguments); };
        proto.fillText = function (text, x, y) {
          if (!texts.has(this.canvas)) texts.set(this.canvas, []);
          texts.get(this.canvas).push({text: String(text), x, y});
          return fill.apply(this, arguments);
        };
        proto.drawImage = function (source) {
          if (!texts.has(this.canvas)) texts.set(this.canvas, []);
          if (texts.has(source)) texts.get(this.canvas).push(...texts.get(source));
          return image.apply(this, arguments);
        };
        globalThis.visibleCanvasTexts = canvas => texts.get(canvas) || [];
      });
      await page.route('http://v166-preview.test/**', async route => {
        const url = new URL(route.request().url()), response = await requestLocal(server, url.pathname + url.search);
        await route.fulfill({status: response.status,
          headers: Object.fromEntries([...response.headers].filter(([k]) => !['content-length', 'content-encoding'].includes(k))),
          body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      await page.goto('http://v166-preview.test/', {waitUntil: 'domcontentloaded'});
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      await page.evaluate(async () => {
        await document.fonts.ready;
        const {game, requireGame: r} = rolesPreview;
        game.store.setTab('collection'); await game.store.loadCollection();
        game.store.state.collection = {loading: false, cards: r('js/catalog.js').roles().map(role => ({...role, owned: true, times: 1}))};
        game.render();
      });
      await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').peekRole('psycheeros'));
      const capture = async stage => {
        const data = await page.evaluate(() => {
          const {game, requireGame: r} = rolesPreview; game.render();
          const m = r('js/render.js').sheetMetricsFor(r('js/env.js').viewport(), game.store.state);
          const texts = visibleCanvasTexts(document.querySelector('#game'));
          return {texts, footer: texts.filter(p => p.y === m.close.y + 19.5).map(p => p.text).join(''),
            scroll: game.store.state.sheetScroll, maxScroll: m.maxScroll, storyStart: m.storyScrollStart};
        });
        await page.screenshot({path: path.join(OUT, label + '-' + stage + '.png')});
        stages.push({stage, ...data}); return data;
      };
      const tap = async id => {
        const point = await page.evaluate(id => {
          const {game, requireGame: r} = rolesPreview; game.render();
          const zone = r('js/render.js').renderSheet(r('js/env.js').viewport(), game.store.state).find(z => z.id === id);
          if (!zone) throw new Error('Missing action: ' + id);
          const rect = document.querySelector('#game').getBoundingClientRect(), scale = rect.width / 375;
          return {x: rect.x + (zone.rect.x + zone.rect.w / 2) * scale, y: rect.y + (zone.rect.y + zone.rect.h / 2) * scale};
        }, id);
        if (touch) await page.touchscreen.tap(point.x, point.y);
        else await page.mouse.click(point.x, point.y);
        await page.clock.runFor(50);
      };
      const canonical = '普绪克×厄洛斯·正源之爱', collection = await capture('collection-name');
      assert.ok(collection.texts.some(p => p.text === canonical));
      await page.evaluate(() => { const {game} = rolesPreview; game.store.selectCard(game.store.state.collection.cards[0]); game.render(); });
      const detail = await capture('detail-name');
      assert.ok(detail.texts.some(p => p.text === canonical));
      assert.ok(!detail.texts.some(p => p.text.includes('止源之爱')));
      await page.evaluate(() => { const {game} = rolesPreview; game.store.selectCard(game.store.state.collection.cards.find(r => r.id === 'artemis')); game.render(); });
      await tap('sheet-story-jump');
      const initial = await capture('artemis-open');
      assert.match(initial.footer, /阅读进度 0%/);
      await page.clock.runFor(1000);
      assert.match((await capture('artemis-idle')).footer, /阅读进度 0%/);
      const moved = await page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview, s = game.store.state, app = r('js/app.js');
        const distance = (s.sheetScrollMax - s.sheetScroll) / 2;
        if (distance <= 0) return false;
        const start = {clientX: 25, clientY: r('js/env.js').viewport().height / 2}, end = {...start, clientY: start.clientY - distance};
        app.onTouchStart({touches: [start], scrollOnly: true});
        app.onTouchMove({touches: [end], scrollOnly: true});
        app.onTouchEnd({touches: [], changedTouches: [end], scrollOnly: true});
        game.render(); return true;
      });
      if (moved) {
        assert.match((await capture('artemis-middle')).footer, /阅读进度 50%/);
        await page.evaluate(() => { const {game} = rolesPreview; game.store.state.sheetScroll = game.store.state.sheetScrollMax; game.render(); });
        assert.match((await capture('artemis-end')).footer, /故事已读完/);
      }
      await tap('sheet-top'); await tap('sheet-story-jump');
      assert.match((await capture('artemis-reopen')).footer, /阅读进度 0%/);
      assert.deepEqual(errors, []);
      results.push({label, width, height, touch, stages, errors});
      await context.close();
      console.log(label + ': canonical name and story open/idle/scroll/reset passed');
    }
    await fs.writeFile(path.join(OUT, 'browser-verification.json'), JSON.stringify({buildVer: manifest.buildVer,
      verifiedAt: new Date().toISOString(), results}, null, 2) + '\n');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
