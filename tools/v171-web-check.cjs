/** #209/#210: measure real search height and repeat short mouse drags on the built preview. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs/v171');

async function main() {
  await fs.mkdir(OUT, {recursive: true});
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../web/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v171');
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
    for (const [label, width, height, touch] of [['desktop', 1280, 1000, false], ['desktop-short', 1280, 900, false],
      ['touch', 390, 844, true], ['touch-small', 320, 568, true]]) {
      const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.install({time: new Date('2027-01-02T04:00:00Z')});
      await page.route('http://v171-preview.test/**', async route => {
        const url = new URL(route.request().url()), response = await requestLocal(server, url.pathname + url.search);
        await route.fulfill({status: response.status, headers: Object.fromEntries([...response.headers]
          .filter(([key]) => !['content-length', 'content-encoding'].includes(key))), body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      await page.goto('http://v171-preview.test/', {waitUntil: 'domcontentloaded'});
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      assert.equal(await page.locator('#build-tag').textContent(), 'v171 · 18卡');
      await page.evaluate(async () => {
        const {game, requireGame: r} = rolesPreview;
        game.store.setTab('collection'); await game.store.loadCollection();
        game.store.state.collection = {loading: false, cards: r('js/catalog.js').roles().map(role => ({...role, owned: true, times: 1}))};
        game.store.emit(); game.render();
      });
      await page.clock.runFor(350);
      const point = id => page.evaluate(id => {
        const {game, requireGame: r} = rolesPreview; game.render();
        const vp = r('js/env.js').viewport(), view = r('js/render.js');
        const output = game.store.state.tab === 'fusion' ? view.renderFusion(vp, game.store.state) : view.renderCollection(vp, game.store.state);
        const z = output.zones.find(z => z.id === id); if (!z) throw new Error('Missing zone ' + id);
        const b = document.querySelector('#game').getBoundingClientRect(), k = r('js/env.js').scale();
        return {x: b.x + (z.rect.x + z.rect.w / 2) * k, y: b.y + (z.rect.y + z.rect.h / 2) * k};
      }, id);
      const tap = async id => { const p = await point(id); if (touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); };
      await tap('collection-search');
      const input = page.locator('#note-input');
      const search = await input.evaluate(el => ({height: el.getBoundingClientRect().height, rows: el.rows, resize: getComputedStyle(el).resize}));
      assert.equal(search.height, 44); assert.equal(search.rows, 1); assert.equal(search.resize, 'none');
      await input.fill('雅典娜');
      await page.screenshot({path: path.join(OUT, label + '-209-search.png')});
      await page.locator('#note-form button[type=submit]').click();
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.collectionQuery), '雅典娜');
      await page.evaluate(() => wx.showModal({title: '今日手记', editable: true, content: '第一行\n第二行'}));
      const journal = await input.evaluate(el => ({height: el.getBoundingClientRect().height, rows: el.rows, resize: getComputedStyle(el).resize}));
      assert.ok(journal.height >= 110); assert.equal(journal.rows, 5); assert.equal(journal.resize, 'vertical');
      await page.locator('#note-cancel').click();
      await page.evaluate(() => {
        const {game} = rolesPreview;
        game.store.setTab('fusion'); game.store.selectFusionRole('athena'); game.render();
      });
      await page.clock.runFor(350);
      const inventory = await page.evaluate(() => JSON.stringify(rolesPreview.game.store.state.fusion));
      await page.screenshot({path: path.join(OUT, label + '-210-before.png')});
      // Browser mouse events traverse pointer capture, coalesced RAF moves and the production wx bridge.
      const sequence = [];
      for (const [dx, expected] of [[-100, 'chronos'], [-100, 'hypnos'], [100, 'chronos']]) {
        const p = await point('fusion-card');
        await page.mouse.move(p.x, p.y); await page.mouse.down();
        await page.mouse.move(p.x + dx, p.y + 3, {steps: 10}); await page.mouse.up();
        await page.clock.runFor(100);
        const id = await page.evaluate(() => rolesPreview.game.store.state.fusionRoleId);
        assert.equal(id, expected); sequence.push(id);
        await page.screenshot({path: path.join(OUT, label + '-210-drag-' + sequence.length + '.png')});
      }
      if (touch) {
        const p = await point('fusion-card'), client = await context.newCDPSession(page);
        await client.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: p.x, y: p.y, id: 7}]});
        await client.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: p.x - 100, y: p.y, id: 7}]});
        await client.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
        assert.equal(await page.evaluate(() => rolesPreview.game.store.state.fusionRoleId), 'hypnos');
      }
      assert.equal(await page.evaluate(() => JSON.stringify(rolesPreview.game.store.state.fusion)), inventory);
      assert.deepEqual(errors, []); results.push({label, search, journal, sequence, errors});
      console.log(label + ': 44px search, journal restore and consecutive 100px drags passed');
      await context.close();
    }
    await fs.writeFile(path.join(OUT, 'browser-verification.json'), JSON.stringify({buildVer: manifest.buildVer, results}, null, 2) + '\n');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
