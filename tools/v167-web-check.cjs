/** Preview retest for #139/#140/#141/#176, including small touch screens.
 * PREVIEW_URL may point at the published build; otherwise serve artifacts through Playwright routes.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs/v167');
async function main() {
  await fs.mkdir(OUT, {recursive: true});
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../web/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v167');
  const executablePath = process.env.PAG_BROWSER || '/opt/meta-chromium/chrome';
  const args = ['--enable-unsafe-swiftshader', '--disable-crashpad-for-testing'];
  if (executablePath.includes('meta-chromium') || executablePath.includes('hatch-chromium')) {
    const policy = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file=' + policy,
      '--hatch-webgl-allowed-domains-sha256=' + crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  const browser = await chromium.launch({executablePath, headless: true, args,
    chromiumSandbox: executablePath.includes('hatch-chromium-sandbox')});
  const server = createServer(), results = [];
  const address = process.env.PREVIEW_URL || 'http://v167-preview.test/';
  try {
    for (const [label, width, height, touch] of [
      ['desktop', 1280, 1000, false], ['desktop-short', 420, 668, false],
      ['touch', 390, 844, true], ['touch-small', 320, 568, true],
    ]) {
      const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch});
      const page = await context.newPage(), errors = [], stages = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.clock.install({time: new Date('2027-01-02T04:00:00Z')});
      if (!process.env.PREVIEW_URL) await page.route('http://v167-preview.test/**', async route => {
        const url = new URL(route.request().url()), response = await requestLocal(server, url.pathname + url.search);
        await route.fulfill({status: response.status,
          headers: Object.fromEntries([...response.headers].filter(([k]) => !['content-length', 'content-encoding'].includes(k))),
          body: Buffer.from(await response.arrayBuffer())});
      });
      await page.goto(address, {waitUntil: 'domcontentloaded'});
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      assert.equal(await page.locator('#build-tag').textContent(), 'v167 · 18卡');
      assert.equal(await page.locator('#build-tag').getAttribute('title'), manifest.buildExplanation);
      const capture = async stage => {
        const snapshot = await page.evaluate(() => {
          const {game, requireGame: r, pack3d} = rolesPreview; game.render();
          return {stage: game.store.stage(), quota: game.store.state.quota,
            badge: document.querySelector('#build-tag').title,
            sheet: r('js/render.js').sheetHolo.snapshot(), webgl: pack3d.snapshot().active};
        });
        await page.screenshot({path: path.join(OUT, label + '-' + stage + '.png')});
        stages.push({label: stage, ...snapshot});
      };
      const tapZone = async (id, sheet = false) => {
        const p = await page.evaluate(({id, sheet}) => {
          const {game, requireGame: r} = rolesPreview; game.render();
          const vp = r('js/env.js').viewport();
          const zones = sheet ? r('js/render.js').renderSheet(vp, game.store.state) : r('js/packview.js').render(vp, game.store.state).zones;
          const z = zones.find(z => z.id === id); if (!z) throw new Error('Missing zone: ' + id);
          const rect = document.querySelector('#game').getBoundingClientRect(), scale = rect.width / 375;
          return {x: rect.x + (z.rect.x + z.rect.w / 2) * scale, y: rect.y + (z.rect.y + z.rect.h / 2) * scale};
        }, {id, sheet});
        if (touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y);
        await page.clock.runFor(50);
      };
      await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').packState('joy') === 'ready');
      await page.evaluate(async () => {
        const {game} = rolesPreview;
        await game.store.watchAdForQuota({mockDelayMs: 0}); await game.store.watchAdForQuota({mockDelayMs: 0});
        game.store.chooseSeries('joy');
      });
      await page.waitForFunction(() => rolesPreview.pack3d.snapshot().active || rolesPreview.pack3d.snapshot().failed);
      assert.equal(await page.evaluate(() => rolesPreview.pack3d.snapshot().active), true);
      await page.clock.runFor(700); await capture('176-webgl-sleeves');
      await page.evaluate(() => { rolesPreview.pack3d.fail(new Error('retest Canvas fallback')); rolesPreview.game.render(); });
      await capture('176-canvas-sleeves');
      // Actual local preview API: one granted batch, never repeat draw requests during confirmation.
      await page.evaluate(async () => {
        const {game} = rolesPreview;
        game.store.choosePack(0); game.store.enterTear(); game.store.openPack(); await game.store.completeTear();
      });
      for (let i = 0; i < 3; i++) {
        await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').peekRole(rolesPreview.game.store.state.draw.role.id));
        await page.clock.runFor(1600);
        assert.equal(await page.evaluate(() => rolesPreview.game.store.state.revealIndex), i);
        await capture('140-reveal-' + (i + 1)); await tapZone('reveal-continue');
      }
      assert.equal(await page.evaluate(() => rolesPreview.game.store.stage()), 'summary');
      await capture('140-summary'); await page.clock.runFor(5000);
      assert.equal(await page.evaluate(() => rolesPreview.game.store.stage()), 'summary');
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.revealSummaryDraws.length), 3);
      await tapZone('finish-draw');
      assert.equal(await page.evaluate(() => rolesPreview.game.store.stage()), '');
      // Review fixtures are local inventory only. All shipping tier gates still apply.
      for (const tier of [1, 2, 3]) {
        await page.evaluate(tier => {
          const {game, requireGame: r} = rolesPreview, role = r('js/catalog.js').roles().find(r => r.id === 'athena');
          game.store.setTab('collection');
          game.store.state.fusion = {version: 1, roles: {athena: {plain: 1, holo: tier === 2 ? 1 : 0, effect: tier === 3 ? 1 : 0, seenTimes: 4, displayTier: tier}}};
          const selected = {...role, owned: true, times: 4, tier, level: tier};
          game.store.state.collection = {cards: [selected], loading: false};
          game.store.selectCard(selected); game.render();
        }, tier);
        await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').peekRole('athena'));
        await page.clock.runFor(700); await capture('139-141-tier-' + tier);
        assert.equal(await page.evaluate(() => rolesPreview.requireGame('js/render.js').sheetHolo.snapshot().athenaFx), tier === 3);
        if (tier === 3) {
          await page.clock.runFor(900); await capture('141-effect-later');
          await tapZone('sheet-card', true); await page.clock.runFor(500); await capture('141-viewer');
          await page.evaluate(() => rolesPreview.requireGame('js/render.js').cardViewer.flip());
          await page.clock.runFor(800); await capture('141-viewer-back');
          assert.equal(await page.evaluate(() => rolesPreview.requireGame('js/render.js').cardViewer.snapshot().athenaFx), false);
        }
      }
      assert.deepEqual(errors, []); results.push({label, width, height, touch, stages, errors});
      await context.close();
    }
    await fs.writeFile(path.join(OUT, 'browser-verification.json'), JSON.stringify({buildVer: manifest.buildVer,
      address, verifiedAt: new Date().toISOString(), results}, null, 2) + '\n');
  } finally { await browser.close(); }
}
main().catch(e => {console.error(e); process.exitCode = 1;});
