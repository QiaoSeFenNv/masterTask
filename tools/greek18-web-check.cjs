/** Actual preview pixels and mobile pointer checks. Writes docs/v159/*.png. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {build} = require('./build-web.cjs');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const {browserExecutable} = require('./build-pag-template.cjs');
const OUT = path.resolve(__dirname, '../docs/v159');

async function run() {
  if (!process.argv.includes('--no-build')) await build();
  await fs.mkdir(OUT, {recursive: true});
  const executablePath = process.env.PAG_BROWSER || await browserExecutable();
  const args = ['--no-sandbox'];
  if (executablePath === '/opt/meta-chromium/chrome') {
    const policy = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file=' + policy,
      '--hatch-webgl-allowed-domains-sha256=' + crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  const browser = await chromium.launch({executablePath, headless: true, args});
  // The real static handler over in-memory HTTP also works where TCP listen is unavailable.
  const server = createServer();
  try {
    for (const [width, height] of [[390, 844], [320, 568]]) {
      const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
      const page = await context.newPage(), errors = [], failures = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', response => { if (response.url().includes('/greek18-v156/') && response.status() !== 200) failures.push(response.url()); });
      await page.route('http://greek18-preview.test/**', async route => {
        const url = new URL(route.request().url());
        const response = await requestLocal(server, url.pathname + url.search);
        const headers = Object.fromEntries([...response.headers].filter(([k]) => !['content-length', 'content-encoding'].includes(k)));
        await route.fulfill({status: response.status, headers, body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      await page.goto('http://greek18-preview.test/');
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      assert.equal(await page.evaluate(() => rolesPreview.buildTag), 'v159');
      assert.equal(await page.locator('#build-tag').textContent(), 'v159 · 18卡');
      const shot = async name => {
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        return page.screenshot({path: path.join(OUT, width + '-' + name + '.png')});
      };
      const point = rect => page.evaluate(rect => {
        const box = document.querySelector('#game').getBoundingClientRect();
        return {x: box.left + (rect.x + rect.w / 2) * box.width / 375, y: box.top + (rect.y + rect.h / 2) * box.width / 375};
      }, rect);
      const tapTab = async tab => {
        const rect = await page.evaluate(tab => rolesPreview.requireGame('js/render.js').tabbarRects(rolesPreview.requireGame('js/env.js').viewport()).find(r => r.id === tab), tab);
        const p = await point(rect); await page.touchscreen.tap(p.x, p.y);
        await page.waitForFunction(tab => rolesPreview.game.store.state.tab === tab, tab);
      };
      // Start with the genuine fresh/reset entry, before adding any artwork fixtures.
      await tapTab('collection');
      await page.waitForFunction(() => !rolesPreview.game.store.state.collection.loading);
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.collection.cards.length), 18);
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.collection.cards.filter(c => c.owned).length), 0);
      await shot('collection-locked');
      await tapTab('fusion'); await shot('fusion-locked');
      await page.locator('#copy-link').focus(); await page.keyboard.press('ArrowRight');
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.fusionRoleId), 'athena');
      const cardRect = await page.evaluate(() => {
        const {game, requireGame} = rolesPreview;
        return requireGame('js/render.js').renderFusion(requireGame('js/env.js').viewport(), game.store.state).zones.find(z => z.id === 'fusion-card').rect;
      });
      const from = await point(cardRect), cdp = await context.newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{...from, id: 1}]});
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: from.x - 90, y: from.y, id: 1}]});
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
      await page.waitForFunction(() => rolesPreview.game.store.state.fusionRoleId === 'chronos');
      await page.locator('#restart').click();
      const resetRect = await page.evaluate(() => {
        const {game, requireGame} = rolesPreview;
        return requireGame('js/render.js').renderConfirmModal(requireGame('js/env.js').viewport(), game.store.state).find(z => z.id === 'confirm-ok').rect;
      });
      const rp = await point(resetRect); await page.touchscreen.tap(rp.x, rp.y);
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready' && !rolesPreview.game.store.state.confirmModal && rolesPreview.game.store.state.tab === 'today');
      const packRect = await page.evaluate(() => {
        const {game, requireGame} = rolesPreview;
        return requireGame('js/packview.js').render(requireGame('js/env.js').viewport(), game.store.state).zones.find(z => z.id === 'series').rect;
      });
      const pp = await point(packRect); await page.touchscreen.tap(pp.x, pp.y);
      await page.waitForFunction(() => rolesPreview.pack3d.snapshot().active || rolesPreview.pack3d.snapshot().failed);
      await shot('pack-picker');
      const beforeQuota = await page.evaluate(() => JSON.stringify(rolesPreview.game.store.state.quota));
      if (await page.evaluate(() => rolesPreview.pack3d.snapshot().active)) {
        await page.locator('#copy-link').focus();
        const keys = async (key, count) => {
          for (let i = 0; i < count; i++) await page.keyboard.press(key);
          await page.waitForFunction(() => !rolesPreview.pack3d.snapshot().scene.settling);
        };
        await keys('ArrowRight', 2);
        assert.equal(await page.evaluate(() => rolesPreview.pack3d.snapshot().scene.index), 2);
        await keys('ArrowRight', 9);
        assert.equal(await page.evaluate(() => rolesPreview.pack3d.snapshot().scene.index), 11, '03 + 9 = 12');
        await keys('ArrowRight', 2); await keys('ArrowLeft', 6);
        assert.equal(await page.evaluate(() => rolesPreview.pack3d.snapshot().scene.index), 7, '14 - 6 = 08');
        await shot('pack-rapid-keys');
        await page.evaluate(() => document.activeElement.blur());
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => rolesPreview.game.store.stage() === 'tear');
        assert.equal(await page.evaluate(() => rolesPreview.game.store.state.drawCount), JSON.parse(beforeQuota).remaining);
        await shot('direct-tear');
      }
      assert.equal(await page.evaluate(() => JSON.stringify(rolesPreview.game.store.state.quota)), beforeQuota);
      await tapTab('collection');
      await page.waitForFunction(() => !rolesPreview.game.store.state.collection.loading);
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.collection.cards.length), 18);
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.collection.cards.filter(c => c.owned).length), 0);
      await shot('collection-reset');
      await page.evaluate(async () => {
        const {game, requireGame} = rolesPreview, roles = requireGame('js/catalog.js').roles();
        const inv = {version: 1, roles: Object.fromEntries(roles.map(r => [r.id, {plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1}]))};
        const draw = {date: '2027-03-01', seed: 'v156-pixels', role: roles[1], tasks: [], checkins: []};
        Object.assign(game.store.state, {status: 'ready', tab: 'collection', selected: null, scroll: 0, anim: {kind: ''},
          inPackFlow: false, fusion: inv, draw, drawsToday: [draw], activeDrawIndex: 0,
          collection: {cards: roles.map(r => ({...r, owned: true, times: 2, days: 1, tier: 1, level: 1})), loading: false}});
        await Promise.all(roles.map(role => requireGame('js/assets.js').waitRole(role.id, 5000)));
        game.store.emit(); game.render();
      });
      assert.equal(await page.evaluate(() => rolesPreview.requireGame('data/roles.js').roles.filter(r => rolesPreview.requireGame('js/assets.js').peekRole(r.id)).length), 18);
      await shot('collection-top');
      await page.evaluate(() => {
        const {game, requireGame} = rolesPreview, vp = requireGame('js/env.js').viewport();
        const result = requireGame('js/render.js').renderCollection(vp, game.store.state);
        game.store.state.scroll = Math.max(0, result.contentH - requireGame('js/layout.js').contentH(vp));
        game.store.emit(); game.render();
      });
      await shot('collection-bottom');
      await page.evaluate(() => {
        const {game} = rolesPreview;
        game.store.selectCard(game.store.state.collection.cards.find(r => r.id === 'psycheeros'));
        game.render();
      });
      await shot('detail-full-name');
      await page.evaluate(() => {
        const {game} = rolesPreview;
        game.store.closeSelected();
        Object.assign(game.store.state, {tab: 'fusion', scroll: 0, fusionRoleId: game.store.state.collection.cards[0].id});
        game.store.emit(); game.render();
      });
      await shot('fusion-first');
      // Traverse all 18 through the actual pointer hit zone; the last arrow is disabled.
      for (let i = 0; i < 17; i++) {
        const target = await page.evaluate(() => {
          const {game, requireGame} = rolesPreview;
          const vp = requireGame('js/env.js').viewport();
          const zones = requireGame('js/render.js').renderFusion(vp, game.store.state).zones.filter(z => z.id === 'fusion-select');
          const z = zones.find(z => z.rect.x > 187.5), box = document.querySelector('#game').getBoundingClientRect();
          return {id: z.roleId, x: box.left + (z.rect.x + z.rect.w / 2) * box.width / 375,
            y: box.top + (z.rect.y + z.rect.h / 2) * box.width / 375};
        });
        await page.touchscreen.tap(target.x, target.y);
        await page.waitForFunction(id => rolesPreview.game.store.state.fusionRoleId === id, target.id);
        if (target.id === 'psycheeros') await shot('fusion-long-name');
      }
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.fusionRoleId), 'pothos');
      await page.locator('#copy-link').focus(); await page.keyboard.press('ArrowRight');
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.fusionRoleId), 'pothos');
      await shot('fusion-last');
      await page.evaluate(() => {
        const {game} = rolesPreview;
        Object.assign(game.store.state, {tab: 'today', scroll: 0});
        game.store.emit(); game.render();
      });
      await shot('today');
      assert.deepEqual(errors, []); assert.deepEqual(failures, []);
      await context.close();
    }
    console.log('PASS: real fresh/reset 18-card entries; locked names; mobile card swipe and keyboard; 18 loaded faces; bounded fusion traversal; 390/320 screenshots in docs/v159.');
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
