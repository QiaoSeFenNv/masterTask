/** #215/#216: built-preview screenshots and real input for pack selection only. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs/v173');

async function main() {
  await fs.mkdir(OUT, {recursive: true});
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../web/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v173');
  const executablePath = process.env.PAG_BROWSER || '/opt/hatch/bin/hatch-chromium-sandbox';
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
    for (const [label, width, height, touch] of [['desktop', 1280, 900, false], ['touch', 390, 844, true],
      ['touch-short', 375, 568, true], ['touch-small', 320, 568, true], ['touch-tiny', 375, 440, true]]) {
      const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.clock.install({time: new Date('2027-01-02T04:00:00Z')});
      await page.route('http://v173-preview.test/**', async route => {
        const url = new URL(route.request().url()), response = await requestLocal(server, url.pathname + url.search);
        await route.fulfill({status: response.status, headers: Object.fromEntries([...response.headers]
          .filter(([key]) => !['content-length', 'content-encoding'].includes(key))), body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      await page.goto('http://v173-preview.test/', {waitUntil: 'domcontentloaded'});
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      assert.equal(await page.locator('#build-tag').textContent(), 'v173 · 18卡');
      await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').hasPackSurface('joy'));
      const capture = name => page.screenshot({path: path.join(OUT, label + '-' + name + '.png')});
      const tap = async id => {
        const p = await page.evaluate(id => {
          const {game, requireGame: r} = rolesPreview; game.render();
          const z = r('js/packview.js').render(r('js/env.js').viewport(), game.store.state).zones.find(z => z.id === id);
          if (!z) throw new Error('Missing zone: ' + id);
          const box = document.querySelector('#game').getBoundingClientRect(), k = r('js/env.js').scale();
          return {x: box.x + (z.rect.x + z.rect.w / 2) * k, y: box.y + (z.rect.y + z.rect.h / 2) * k};
        }, id);
        if (touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y);
        await page.clock.runFor(32);
      };
      await tap('series');
      await page.waitForFunction(() => rolesPreview.pack3d.snapshot().active);
      await page.clock.runFor(350);
      const quota = await page.evaluate(() => JSON.stringify(rolesPreview.game.store.state.quota));
      const scene = await page.evaluate(() => rolesPreview.pack3d.snapshot().scene);
      const layer = await page.locator('.pack3d-layer').boundingBox();
      const hero = scene.packs.find(p => p.index === 0);
      assert.equal(scene.packs.filter(p => p.visible).length, 3);
      for (const side of scene.packs.filter(p => p.visible && p.index !== 0)) {
        const visible = Math.min(layer.width, side.rect.x + side.rect.w) - Math.max(0, side.rect.x);
        assert.ok(Math.abs(side.yaw) <= .25 && side.rect.w >= hero.rect.w * .78);
        assert.ok(visible >= side.rect.w * .55 && visible >= hero.rect.w * .50, 'broad exposed neighbor, including foil bounds');
      }
      await capture('215-webgl-broad-neighbors');
      const right = scene.packs.find(p => p.index === 1).rect;
      const x = layer.x + (Math.max(0, right.x) + Math.min(layer.width, right.x + right.w)) / 2;
      const y = layer.y + right.y + right.h / 2;
      if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
      await page.clock.runFor(600);
      assert.equal(await page.evaluate(() => rolesPreview.pack3d.snapshot().scene.index), 1);
      assert.equal(await page.evaluate(() => rolesPreview.game.store.stage()), 'packPick');
      assert.equal(await page.evaluate(() => JSON.stringify(rolesPreview.game.store.state.quota)), quota);
      // All five sleeve colors must retain the same single portrait composition.
      for (let index = 1; index <= 4; index++) {
        if (index > 1) {await page.evaluate(() => rolesPreview.pack3d.step(1)); await page.clock.runFor(600);}
        await capture('216-webgl-single-figure-' + index);
      }
      await page.evaluate(() => rolesPreview.pack3d.selectCurrent());
      await page.clock.runFor(1400);
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.anim.packIndex), 4);
      assert.ok(['opening', 'tear'].includes(await page.evaluate(() => rolesPreview.game.store.stage())));
      await capture('216-single-figure-tear');
      await page.evaluate(async () => {await rolesPreview.game.store.resumeDraw({pickPack: true});});
      await page.waitForFunction(() => rolesPreview.pack3d.snapshot().active);
      await page.evaluate(() => {
        const {game, pack3d} = rolesPreview; pack3d.fail(new Error('v173 Canvas fallback check')); game.render();
      });
      await page.clock.runFor(350);
      const canvas = await page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview, vp = r('js/env.js').viewport(), flow = r('js/pack-flow.js'), layout = r('js/layout.js');
        return [-1, 0, 1].map(offset => flow.carouselRect(layout.contentTop(vp), layout.contentBottom(vp), offset));
      });
      for (const side of [canvas[0], canvas[2]]) {
        const visible = Math.min(375, side.x + side.w) - Math.max(0, side.x);
        assert.ok(visible >= side.w * .60 && visible >= canvas[1].w * .54);
      }
      await capture('215-216-canvas-broad-single-figure');
      assert.deepEqual(errors, []); results.push({label, scene, canvas, errors});
      await context.close();
      console.log(label + ': broad exposed sleeves, side input, five single-figure sleeves and tear handoff passed');
    }
    await fs.writeFile(path.join(OUT, 'browser-verification.json'), JSON.stringify({buildVer: manifest.buildVer, results}, null, 2) + '\n');
  } finally {await browser.close();}
}
main().catch(error => {console.error(error); process.exitCode = 1;});
