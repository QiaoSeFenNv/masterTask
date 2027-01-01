/** Real mobile pointer input through the main flow, with screenshots and a forced WebGL fallback. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {build} = require('./build-web.cjs');
const {createServer} = require('./serve-web.cjs');
const {browserExecutable} = require('./build-pag-template.cjs');
const OUT = path.resolve(__dirname, '../docs/v155');
async function run() {
  await build(); await fs.mkdir(OUT, {recursive: true});
  const server = createServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const executablePath = process.env.PAG_BROWSER || await browserExecutable();
  const args = ['--no-sandbox', '--enable-unsafe-swiftshader'];
  if (executablePath === '/opt/meta-chromium/chrome') {
    const policy = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file=' + policy, '--hatch-webgl-allowed-domains-sha256=' + crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  let browser;
  try {
    browser = await chromium.launch({executablePath, headless: true, args});
    for (const mode of (process.argv.length > 2 ? process.argv.slice(2) : ['touch', 'small', 'fallback', 'reduced', 'multi'])) {
      const width = mode === 'small' ? 320 : 390, height = mode === 'small' ? 568 : 844;
      const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: mode === 'reduced' ? 'reduce' : 'no-preference'});
      if (mode === 'fallback') await context.addInitScript(() => {
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) { return /webgl/.test(type) ? null : get.call(this, type, ...args); };
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      // Fulfil the synthetic preview origin from the local static server. This
      // also works in browsers that restrict direct loopback navigation.
      await page.route('http://pack3d-preview.test/**', async route => {
        const u = new URL(route.request().url()), response = await fetch(origin + u.pathname + u.search);
        const headers = Object.fromEntries([...response.headers].filter(([k]) => !['content-encoding', 'content-length'].includes(k)));
        await route.fulfill({status: response.status, headers, body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      await page.goto('http://pack3d-preview.test/');
      await page.waitForFunction(() => rolesPreview.game.store.state.status === 'ready');
      const designPoint = (x, y) => page.evaluate(({x, y}) => {
        const r = document.querySelector('#game').getBoundingClientRect(); return {x: r.left + x * r.width / 375, y: r.top + y * r.width / 375};
      }, {x, y});
      const tapZone = async (id, index) => {
        const z = await page.evaluate(({id, index}) => {
          const {game, requireGame} = rolesPreview;
          const zones = requireGame('js/packview.js').render(requireGame('js/env.js').viewport(), game.store.state).zones;
          return zones.find(z => z.id === id && (index == null || z.packIndex === index));
        }, {id, index});
        assert.ok(z, 'zone ' + id); const p = await designPoint(z.rect.x + z.rect.w / 2, z.rect.y + z.rect.h / 2); await page.touchscreen.tap(p.x, p.y);
      };
      const stage = () => page.evaluate(() => rolesPreview.game.store.stage());
      if (mode === 'multi') await page.evaluate(async () => {
        await rolesPreview.game.store.watchAdForQuota({mockDelayMs: 0}); await rolesPreview.game.store.watchAdForQuota({mockDelayMs: 0});
      });
      if (await stage() === 'pack') await tapZone('series');
      if (mode === 'fallback') await page.waitForFunction(() => rolesPreview.pack3d.snapshot().failed);
      else await page.waitForFunction(() => rolesPreview.pack3d.snapshot().active);
      assert.equal(await stage(), 'packPick');
      const before = await page.evaluate(() => JSON.stringify(rolesPreview.game.store.state.quota));
      if (mode !== 'fallback') {
        const automatic = await page.evaluate(() => rolesPreview.pack3d.snapshot().scene.auto);
        assert.equal(automatic, false, 'entry waits for an intentional swipe');
        await page.evaluate(() => rolesPreview.pack3d.step(0));
        await page.waitForFunction(() => !rolesPreview.pack3d.snapshot().scene.settling);
        const s = await page.evaluate(() => rolesPreview.pack3d.snapshot().scene);
        assert.equal(s.packs.filter(p => p.visible).length, 3);
        const right = s.packs.find(p => p.visible && p.index !== s.index && p.x > 0);
        const layer = await page.locator('.pack3d-layer').boundingBox();
        await page.touchscreen.tap(layer.x + Math.min(layer.width - 12, right.rect.x + right.rect.w * .5), layer.y + right.rect.y + right.rect.h * .5);
        await page.waitForFunction(index => rolesPreview.pack3d.snapshot().scene.index === index && !rolesPreview.pack3d.snapshot().scene.settling, right.index);
        assert.equal(await stage(), 'packPick', 'side tap only centers');
        assert.equal(await page.evaluate(() => rolesPreview.game.store.state.selectedPacks.length), 0);
        await page.screenshot({path: path.join(OUT, 'v155-' + mode + '-pick.png')});
        // A real captured horizontal drag follows the finger and settles without selecting.
        const cdp = await context.newCDPSession(page), x = layer.x + layer.width / 2, y = layer.y + layer.height / 2;
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y, id: 1}]});
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: x - 55, y, id: 1}]});
        assert.ok(await page.evaluate(() => rolesPreview.pack3d.snapshot().scene.dragging));
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
        await page.waitForFunction(() => !rolesPreview.pack3d.snapshot().scene.settling);
        assert.equal(await stage(), 'packPick');
        assert.equal(await page.evaluate(() => JSON.stringify(rolesPreview.game.store.state.quota)), before);
        // Return and re-enter exercises actual resource teardown without consuming a chance.
        await tapZone('pack-pick-back'); assert.equal(await stage(), 'pack');
        assert.equal(await page.evaluate(() => rolesPreview.pack3d.snapshot().active), false);
        await tapZone('series'); await page.waitForFunction(() => rolesPreview.pack3d.snapshot().active);
        await page.evaluate(() => rolesPreview.pack3d.step(0)); await page.waitForFunction(() => !rolesPreview.pack3d.snapshot().scene.settling);
        const box = await page.locator('.pack3d-layer').boundingBox();
        const main = await page.evaluate(() => {const s = rolesPreview.pack3d.snapshot().scene; return s.packs.find(p => p.index === s.index).rect;});
        await page.touchscreen.tap(box.x + main.x + main.w / 2, box.y + main.y + main.h / 2);
      } else {
        assert.ok(await page.evaluate(() => rolesPreview.requireGame('js/assets.js').pack(rolesPreview.game.store.state.anim.series)._pack3dFace));
        await page.screenshot({path: path.join(OUT, 'v155-fallback-pick.png')}); await tapZone('pack-option');
      }
      if (mode === 'multi') {
        await page.waitForFunction(() => rolesPreview.game.store.stage() === 'quantity');
        assert.equal(await page.evaluate(() => rolesPreview.game.store.state.drawCount), 3); await tapZone('draw-count-confirm');
      }
      try { await page.waitForFunction(() => rolesPreview.game.store.stage() === 'tear'); }
      catch (error) { console.error(mode, await page.evaluate(() => ({stage: rolesPreview.game.store.stage(), flow: rolesPreview.pack3d.snapshot()}))); throw error; }
      assert.equal(await page.evaluate(() => JSON.stringify(rolesPreview.game.store.state.quota)), before, 'selection spends no chances');
      const packet = await page.evaluate(() => {
        const {requireGame} = rolesPreview, vp = requireGame('js/env.js').viewport(); return requireGame('js/pack.js').tearRect(requireGame('js/layout.js').contentTop(vp), vp);
      });
      if (mode === 'touch') {
        await page.screenshot({path: path.join(OUT, 'v155-tear.png')});
        const stamp = Date.now(); await page.clock.install({time: stamp}); await page.clock.pauseAt(stamp + 100);
      }
      const start = await designPoint(packet.x + 10, packet.y + packet.h / 2), end = await designPoint(packet.x + 180, packet.y + packet.h / 2);
      const cdp = await context.newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{...start, id: 1}]});
      for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: start.x + (end.x - start.x) * i / 6, y: start.y, id: 1}]});
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
      if (mode === 'touch') { await page.clock.runFor(32); await page.evaluate(() => rolesPreview.game.render(rolesPreview.game.store.state.anim.doneAt + 32)); }
      await page.waitForFunction(() => rolesPreview.game.store.stage() === 'tearFinish');
      if (mode === 'touch') {
        await page.screenshot({path: path.join(OUT, 'v155-flash.png')}); await page.clock.runFor(368); await page.evaluate(() => rolesPreview.game.render(rolesPreview.game.store.state.anim.doneAt + 400));
        await page.screenshot({path: path.join(OUT, 'v155-slide.png')}); await page.clock.runFor(2100);
      }
      await page.waitForFunction(() => rolesPreview.game.store.stage() === 'reveal');
      const after = await page.evaluate(() => ({count: rolesPreview.game.store.state.revealDraws.length, draws: rolesPreview.game.store.state.drawsToday.length, quota: rolesPreview.game.store.state.quota.remaining}));
      assert.equal(after.count, mode === 'multi' ? 3 : 1); assert.equal(after.draws, after.count);
      if (mode === 'touch' || mode === 'multi') await page.screenshot({path: path.join(OUT, 'v155-' + mode + '-reveal.png')});
      if (mode === 'multi') {
        for (const index of [1, 2]) { await page.evaluate(() => rolesPreview.game.store.advanceReveal()); assert.equal(await page.evaluate(() => rolesPreview.game.store.state.revealIndex), index); }
      }
      assert.deepEqual(errors, []); console.log(mode + ': main flow, pointers, return, extraction and quota passed');
      await context.close();
    }
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
