/** Actual preview pixels and mobile pointer checks. Writes docs/v156/*.png. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {build} = require('./build-web.cjs');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const {browserExecutable} = require('./build-pag-template.cjs');
const OUT = path.resolve(__dirname, '../docs/v156');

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
      assert.equal(await page.evaluate(() => rolesPreview.buildTag), 'v156');
      await page.evaluate(async () => {
        const {game, requireGame} = rolesPreview, roles = requireGame('data/roles.js').roles;
        const inv = {version: 1, roles: Object.fromEntries(roles.map(r => [r.id, {plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1}]))};
        const draw = {date: '2027-03-01', seed: 'v156-pixels', role: roles[1], tasks: [], checkins: []};
        Object.assign(game.store.state, {status: 'ready', tab: 'collection', selected: null, scroll: 0, anim: {kind: ''},
          inPackFlow: false, fusion: inv, draw, drawsToday: [draw], activeDrawIndex: 0,
          collection: {cards: roles.map(r => ({...r, owned: true, times: 2, days: 1, tier: 1, level: 1})), loading: false}});
        await Promise.all(roles.map(role => requireGame('js/assets.js').waitRole(role.id, 5000)));
        game.store.emit(); game.render();
      });
      assert.equal(await page.evaluate(() => rolesPreview.requireGame('data/roles.js').roles.filter(r => rolesPreview.requireGame('js/assets.js').peekRole(r.id)).length), 18);
      const shot = name => page.screenshot({path: path.join(OUT, width + '-' + name + '.png')});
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
      // Traverse all 18 through the actual pointer hit zone, including 18 -> 1.
      for (let i = 0; i < 18; i++) {
        const target = await page.evaluate(() => {
          const {game, requireGame} = rolesPreview;
          const vp = requireGame('js/env.js').viewport();
          const zones = requireGame('js/render.js').renderFusion(vp, game.store.state).zones.filter(z => z.id === 'fusion-select');
          const z = zones[1], box = document.querySelector('#game').getBoundingClientRect();
          return {id: z.roleId, x: box.left + (z.rect.x + z.rect.w / 2) * box.width / 375,
            y: box.top + (z.rect.y + z.rect.h / 2) * box.width / 375};
        });
        await page.touchscreen.tap(target.x, target.y);
        await page.waitForFunction(id => rolesPreview.game.store.state.fusionRoleId === id, target.id);
        if (target.id === 'psycheeros') await shot('fusion-long-name');
      }
      await page.evaluate(() => {
        const {game} = rolesPreview;
        Object.assign(game.store.state, {tab: 'today', scroll: 0});
        game.store.emit(); game.render();
      });
      await shot('today');
      assert.deepEqual(errors, []); assert.deepEqual(failures, []);
      await context.close();
    }
    console.log('PASS: 18 loaded faces; 18 mobile fusion switches with wraparound; 390/320 preview screenshots in docs/v156.');
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
