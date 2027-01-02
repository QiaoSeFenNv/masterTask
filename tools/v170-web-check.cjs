/** #200/#208: inspect the built preview at real desktop and touch sizes. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs/v170');

async function main() {
  await fs.mkdir(OUT, {recursive: true});
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../web/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v170');
  const executablePath = process.env.PAG_BROWSER || '/opt/meta-chromium/chrome';
  const args = ['--enable-unsafe-swiftshader', '--disable-crashpad-for-testing'];
  if (/meta-chromium|hatch-chromium/.test(executablePath)) {
    const policy = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file=' + policy,
      '--hatch-webgl-allowed-domains-sha256=' + crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  const browser = await chromium.launch({executablePath, headless: true, args,
    chromiumSandbox: executablePath.includes('hatch-chromium-sandbox')});
  const server = createServer(), results = [];
  try {
    for (const [label, width, height, touch] of [['desktop-1920', 1920, 1080, false], ['desktop-1280', 1280, 900, false],
      ['touch-390', 390, 844, true], ['touch-375-short', 375, 568, true], ['touch-320', 320, 568, true]]) {
      const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.install({time: new Date('2027-01-02T04:00:00Z')});
      await page.route('http://v170-preview.test/**', async route => {
        const url = new URL(route.request().url()), response = await requestLocal(server, url.pathname + url.search);
        await route.fulfill({status: response.status, headers: Object.fromEntries([...response.headers]
          .filter(([key]) => !['content-length', 'content-encoding'].includes(key))), body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      await page.goto('http://v170-preview.test/', {waitUntil: 'domcontentloaded'});
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      assert.equal(await page.locator('#build-tag').textContent(), 'v170 · 18卡');
      await page.evaluate(async () => {
        const {game, requireGame: r} = rolesPreview;
        game.store.setTab('collection'); await game.store.loadCollection();
        game.store.state.collection = {loading: false, cards: r('js/catalog.js').roles().map(role => ({...role, owned: true, times: 1}))};
        game.store.emit(); game.render();
      });
      await page.clock.runFor(350);
      await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').peekRole('athena'));
      const collectionMetrics = () => page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview; game.render();
        const vp = r('js/env.js').viewport(), layout = r('js/layout.js'), bounds = document.querySelector('#game').getBoundingClientRect();
        const cards = r('js/render.js').renderCollection(vp, game.store.state).zones.filter(z => z.id === 'card');
        return {vp, bounds: {x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height},
          columns: layout.collectionColumns(vp), cards, scroll: game.store.state.scroll, maxScroll: game.store.state.scrollMax,
          scale: r('js/env.js').scale()};
      });
      const collection = await collectionMetrics();
      await page.screenshot({path: path.join(OUT, label + '-208-collection.png')});
      if (!touch) {
        assert.ok(collection.bounds.width > 900, 'desktop collection expands beyond the old 640px frame');
        assert.ok(collection.columns >= 5, 'desktop collection gains columns');
        assert.ok(collection.cards.some(z => z.rect.x > collection.vp.width * .8), 'new columns occupy the extra width');
      } else assert.equal(collection.columns, 2);
      const target = collection.cards.filter(z => z.rect.y === collection.cards[0].rect.y).at(-1);
      const x = collection.bounds.x + (target.rect.x + target.rect.w / 2) * collection.scale;
      const y = collection.bounds.y + (target.rect.y + 20) * collection.scale;
      if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.selected?.id), target.card.id, 'new column has matching pointer coordinates');
      await page.evaluate(() => rolesPreview.game.store.selectCard(null));
      await page.clock.runFor(350);
      if (!touch) {
        await page.setViewportSize({width: 390, height: 844}); await page.clock.runFor(350);
        assert.equal((await collectionMetrics()).columns, 2, 'live resize returns to the phone grid');
        await page.setViewportSize({width, height}); await page.clock.runFor(350);
        assert.ok((await collectionMetrics()).columns >= 5, 'live resize restores the desktop columns');
      }
      await page.evaluate(() => {const {game} = rolesPreview; game.store.state.scroll = game.store.state.scrollMax; game.render();});
      const end = await collectionMetrics();
      assert.ok(end.cards.some(z => z.card.id === 'pothos'), 'last catalog card remains reachable');
      await page.screenshot({path: path.join(OUT, label + '-208-last-row.png')});
      const clocks = [];
      for (const count of [1, 3]) {
        await page.evaluate(count => {
          const {game, requireGame: r} = rolesPreview;
          const draws = r('js/catalog.js').roles().slice(0, count).map(role => ({role, date: '2027-01-02'}));
          Object.assign(game.store.state, {tab: 'today', selected: null, draw: draws[0], drawsToday: draws, inPackFlow: false,
            scroll: 0, anim: {kind: ''}, quota: {base: 1, cap: 3, used: 3, remaining: 0, adGrants: 2, adMax: 2}});
          game.store.emit(); game.render();
        }, count);
        await page.clock.runFor(350);
        const metrics = await page.evaluate(() => {
          const {game, requireGame: r} = rolesPreview, draw = r('js/draw.js'), lines = [], original = draw.text;
          draw.text = function(text, x, y, options) {lines.push({text, x, y, size: options?.size}); return original.apply(this, arguments);};
          try {game.render();} finally {draw.text = original;}
          const vp = r('js/env.js').viewport(), bottom = r('js/layout.js').contentBottom(vp);
          const zones = r('js/today-card.js').render(vp, game.store.state).zones;
          return {lines: lines.filter(t => /用完|距刷新|看今日任务/.test(t.text)), bottom, vp, zones: zones.map(z => z.id)};
        });
        const clock = metrics.lines.find(t => /^距刷新/.test(t.text)), exhausted = metrics.lines.find(t => t.text === '今日次数已用完');
        const cue = metrics.lines.find(t => /看今日任务/.test(t.text));
        assert.ok(clock && exhausted && cue); assert.ok(clock.y - exhausted.y >= 24); assert.ok(cue.y - clock.y >= 18);
        assert.ok(cue.y + 4 <= metrics.bottom);
        assert.ok(!metrics.zones.some(id => ['resume-draw', 'watch-ad'].includes(id)));
        clocks.push({count, ...metrics});
        await page.screenshot({path: path.join(OUT, label + '-200-draws-' + count + '.png')});
      }
      assert.deepEqual(errors, []); results.push({label, collection, end, clocks, errors});
      console.log(label + ': collection geometry, added-column input, resize, final row and separate exhausted countdown rows passed');
      await context.close();
    }
    await fs.writeFile(path.join(OUT, 'browser-verification.json'), JSON.stringify({buildVer: manifest.buildVer, results}, null, 2) + '\n');
  } finally { await browser.close(); }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
