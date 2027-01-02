/** #176/#141: real selected-sleeve handoff and the isolated Athena test entry. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs/v169');

async function main() {
  await fs.mkdir(OUT, {recursive: true});
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../web/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v169');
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
    for (const [label, width, height, touch] of [['desktop', 1280, 1000, false], ['touch-small', 320, 568, true]]) {
      const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch});
      const page = await context.newPage(), errors = [], captures = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.install({time: new Date('2027-01-02T04:00:00Z')});
      await page.route('http://v169-preview.test/**', async route => {
        const url = new URL(route.request().url()), response = await requestLocal(server, url.pathname + url.search);
        await route.fulfill({status: response.status, headers: Object.fromEntries([...response.headers]
          .filter(([k]) => !['content-length', 'content-encoding'].includes(k))), body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      const capture = async name => {
        const state = await page.evaluate(() => {
          const {game, requireGame: r, pack3d} = rolesPreview; game.render();
          return {stage: game.store.stage(), packIndex: game.store.state.anim.packIndex,
            selected: game.store.state.selected?.id, viewer: r('js/render.js').cardViewer.snapshot(), webgl: pack3d.snapshot().active};
        });
        await page.screenshot({path: path.join(OUT, label + '-' + name + '.png')});
        captures.push({name, ...state});
      };
      const click = async selector => { if (touch) await page.locator(selector).tap(); else await page.locator(selector).click(); };
      await page.goto('http://v169-preview.test/', {waitUntil: 'domcontentloaded'});
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      assert.equal(await page.locator('#build-tag').textContent(), 'v169 · 18卡');
      await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').packState('joy') === 'ready');
      let source;
      for (const mode of ['webgl', 'canvas']) for (const index of [2, 9, 19]) {
        await page.evaluate(async () => { await rolesPreview.game.store.resumeDraw({pickPack: true}); });
        await page.waitForFunction(() => rolesPreview.pack3d.snapshot().active || rolesPreview.pack3d.snapshot().failed);
        if (mode === 'webgl') {
          assert.equal(await page.evaluate(() => rolesPreview.pack3d.snapshot().active), true);
          await page.evaluate(index => {
            const {pack3d} = rolesPreview;
            for (let i = 0; i < (index === 19 ? 1 : index); i++) pack3d.step(index === 19 ? -1 : 1);
          }, index);
          await page.clock.runFor(650);
          assert.equal(await page.evaluate(() => rolesPreview.pack3d.snapshot().scene.index), index);
        } else {
          await page.evaluate(index => {
            const {game, pack3d} = rolesPreview; pack3d.fail(new Error('v169 Canvas fallback check'));
            Object.assign(game.store.state.packCarousel, {index, position: index, snap: null}); game.render();
          }, index);
        }
        const prefix = '176-' + mode + '-' + String(index + 1).padStart(2, '0');
        await capture(prefix + '-picker');
        if (mode === 'webgl') await page.evaluate(() => rolesPreview.pack3d.selectCurrent());
        else await page.evaluate(index => {
          const {game, requireGame: r} = rolesPreview;
          const z = r('js/packview.js').render(r('js/env.js').viewport(), game.store.state).zones.find(z => z.id === 'pack-option' && z.packIndex === index);
          if (!z) throw new Error('Selected Canvas slot is not actionable');
          game.dispatch(z.rect.x + z.rect.w / 2, z.rect.y + z.rect.h / 2);
        }, index);
        if (mode === 'webgl') await page.clock.runFor(470);
        assert.equal(await page.evaluate(() => rolesPreview.game.store.stage()), 'opening');
        await capture(prefix + '-opening');
        await page.clock.runFor(900);
        assert.equal(await page.evaluate(() => rolesPreview.game.store.stage()), 'tear');
        assert.equal(await page.evaluate(() => rolesPreview.game.store.state.anim.packIndex), index);
        source = await page.evaluate(index => {
          const {requireGame: r} = rolesPreview, image = r('js/assets.js').pack('joy', index);
          const pixel = [...image.getContext('2d').getImageData(Math.round(image.width * 10 / 139), Math.round(image.height * 60 / 278), 1, 1).data];
          const color = r('js/pack-print.js').variantOf(index).color;
          return {pixel, expected: color.match(/[a-f0-9]{2}/g).map(v => parseInt(v, 16))};
        }, index);
        assert.deepEqual(source.pixel.slice(0, 3), source.expected, prefix + ' keeps the selected sleeve pixels');
        await capture(prefix + '-tear');
        await page.evaluate(() => {rolesPreview.game.store.state.anim.p = .45; rolesPreview.game.render();});
        await capture(prefix + '-partial');
        await page.evaluate(() => rolesPreview.game.store.openPack());
        await page.clock.runFor(450); await capture(prefix + '-finish');
        assert.equal(await page.evaluate(() => rolesPreview.game.store.state.anim.packIndex), index);
      }
      // The ordinary preview remains unowned. Follow the visible test link; no console fixture injection.
      await page.goto('http://v169-preview.test/', {waitUntil: 'domcontentloaded'});
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      const storage = await page.evaluate(() => ({...localStorage}));
      await click('#build-tag'); await capture('141-entry'); await click('#athena-test');
      await page.waitForFunction(() => globalThis.rolesPreview?.requireGame('js/render.js').cardViewer.snapshot().open);
      await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').peekRole('athena'));
      await page.clock.runFor(650); await capture('141-athena-front');
      assert.equal(await page.evaluate(() => rolesPreview.requireGame('js/render.js').cardViewer.snapshot().athenaFx), true);
      const first = await page.locator('#game').screenshot();
      await page.clock.runFor(900); await capture('141-athena-later');
      assert.notDeepEqual(await page.locator('#game').screenshot(), first, 'Athena effect animates without dragging');
      await page.evaluate(() => rolesPreview.requireGame('js/render.js').cardViewer.flip());
      await page.clock.runFor(650); await capture('141-athena-back');
      const back = await page.evaluate(() => rolesPreview.requireGame('js/render.js').cardViewer.snapshot());
      assert.equal(back.back, true); assert.equal(back.athenaFx, false);
      assert.deepEqual(await page.evaluate(() => ({...localStorage})), storage, 'test visit never writes ordinary progress');
      await page.goto('http://v169-preview.test/', {waitUntil: 'domcontentloaded'});
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.fusion.roles.athena?.effect || 0), 0);
      assert.equal(await page.evaluate(() => rolesPreview.requireGame('js/render.js').cardViewer.snapshot().open), false);
      assert.deepEqual(errors, []); results.push({label, captures, errors});
      console.log(label + ': WebGL/Canvas 03/10/20 handoffs and isolated Athena viewer passed');
      await context.close();
    }
    await fs.writeFile(path.join(OUT, 'browser-verification.json'), JSON.stringify({buildVer: manifest.buildVer, results}, null, 2) + '\n');
  } finally { await browser.close(); }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
