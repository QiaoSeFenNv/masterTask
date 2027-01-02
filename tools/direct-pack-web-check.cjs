/** Real touch checks for selecting one pouch and revealing every available draw. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {build} = require('./build-web.cjs');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const {browserExecutable} = require('./build-pag-template.cjs');
const OUT = path.resolve(__dirname, '../docs/v162');
async function checkArtifact() {
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../web/dist/manifest.json'), 'utf8'));
  const source = await fs.readFile(path.resolve(__dirname, '../web/dist', manifest.bundleFile), 'utf8');
  assert.equal(manifest.buildTag, 'v162');
  assert.equal(crypto.createHash('sha256').update(source).digest('hex'), manifest.bundleSha256);
  const {createPreviewAPI} = await import(require('node:url').pathToFileURL(path.resolve(__dirname, '../web/dist', manifest.runtimeFiles['preview-api.js'])).href);
  const results = [];
  for (const count of [1, 2, 3, 4]) {
    const day = count === 4 ? '2026-12-25' : '2026-12-26', memory = new Map(), calls = [], stages = [];
    const api = createPreviewAPI(require('../shared/roles.json').roles, {getToday: () => day,
      storage: {getItem: k => memory.get(k) || null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k)}});
    const req = require('node:vm').runInNewContext(source.replace('export function requireGame', 'function requireGame') + '\nrequireGame;', {setTimeout, clearTimeout, console});
    req('js/env.js').setWx({getStorageSync: k => memory.get(k) || '', setStorageSync: (k, v) => memory.set(k, v),
      removeStorageSync: k => memory.delete(k), login: o => o.success({code: 'direct-pack-artifact'}),
      request(o) { calls.push({method: o.method, url: o.url}); queueMicrotask(() => o.success(api.request(o.method, o.url, o.data))); }});
    const store = req('js/store.js'); await store.loadToday({nowDate: day});
    store.subscribe(() => stages.push(store.stage()));
    for (let i = count === 4 ? 2 : 1; i < count; i++) await store.watchAdForQuota({mockDelayMs: 0});
    if (store.stage() === 'pack') store.chooseSeries('joy');
    store.centerPack(19); store.tickPackCarousel(req('js/animation.js').now() + 1000);
    const quota = JSON.stringify(store.state.quota);
    store.choosePack(19);
    assert.equal(store.stage(), 'opening'); assert.equal(store.state.drawCount, count);
    assert.equal(JSON.stringify(store.state.selectedPacks), '[19]');
    assert.equal(JSON.stringify(store.state.quota), quota);
    const drawCalls = () => calls.filter(c => c.method === 'POST' && c.url.endsWith('/api/draw')).length;
    assert.equal(drawCalls(), 0);
    store.enterTear();
    const vp = req('js/env.js').viewport(), packet = req('js/pack.js').tearRect(0, vp);
    store.swipeTear(packet.w * req('js/pack-flow.js').TEAR_RATIO);
    assert.ok(store.state.anim.doneAt); assert.equal(drawCalls(), 0);
    const pending = store.completeTear();
    assert.equal((await store.completeTear()).length, 0, 'repeat completion cannot draw twice');
    const revealed = await pending;
    assert.equal(revealed.length, count); assert.equal(store.state.quota.remaining, 0);
    for (let index = 0; index < count; index++) {
      assert.equal(store.stage(), 'reveal'); assert.equal(store.state.revealIndex, index);
      assert.equal(store.state.draw, revealed[index]); assert.equal(drawCalls(), count);
      if (index < count - 1) { store.finishReveal(); assert.equal(store.stage(), 'reveal'); }
      store.advanceReveal();
    }
    assert.equal(store.stage(), ''); assert.equal(drawCalls(), count);
    assert.equal(store.state.drawsToday.length, count); assert.ok(!stages.includes('quantity'));
    results.push({count, requests: drawCalls(), remaining: store.state.quota.remaining, selectedPack: 19, stages});
  }
  await fs.writeFile(path.join(OUT, 'direct-pack-artifact-check.json'), JSON.stringify({buildVer: manifest.buildVer, bundleSha256: manifest.bundleSha256, visualVerified: false, results}, null, 2) + '\n');
  console.log('Built artifact: all 1/2/3/4-draw direct-pick, horizontal-tear and sequential-reveal cases passed');
}
async function run() {
  if (!process.argv.includes('--no-build')) await build();
  await fs.mkdir(OUT, {recursive: true});
  await checkArtifact();
  if (process.argv.includes('--no-browser')) return;
  const executablePath = process.env.PAG_BROWSER || await browserExecutable();
  const args = ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-crashpad-for-testing'];
  if (executablePath === '/opt/meta-chromium/chrome') {
    const policy = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file=' + policy,
      '--hatch-webgl-allowed-domains-sha256=' + crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  const browser = await chromium.launch({executablePath, headless: true, args});
  const server = createServer(), results = [];
  const cases = [{width: 390, count: 1}, {width: 390, count: 2}, {width: 390, count: 3},
    {width: 320, count: 2}, {width: 320, count: 3, fallback: true},
    {width: 390, count: 4}, {width: 320, count: 4, fallback: true, reduced: true}];
  try {
    for (const spec of cases) {
      const height = spec.width === 320 ? 568 : 844;
      const name = spec.width + '-' + (spec.fallback ? 'fallback' : '3d') + '-' + spec.count;
      const context = await browser.newContext({viewport: {width: spec.width, height}, deviceScaleFactor: 2,
        isMobile: true, hasTouch: true, reducedMotion: spec.reduced ? 'reduce' : 'no-preference'});
      if (spec.fallback) await context.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(type, ...args) {
          return /webgl/.test(type) ? null : getContext.call(this, type, ...args);
        };
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const day = spec.count === 4 ? '2026-12-25' : '2026-12-26';
      await page.clock.install({time: new Date(day + 'T04:00:00Z')});
      await page.route('http://direct-pack-preview.test/**', async route => {
        const url = new URL(route.request().url()), response = await requestLocal(server, url.pathname + url.search);
        const headers = Object.fromEntries([...response.headers].filter(([k]) => !['content-length', 'content-encoding'].includes(k)));
        await route.fulfill({status: response.status, headers, body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      await page.goto('http://direct-pack-preview.test/');
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      assert.equal(await page.evaluate(() => rolesPreview.buildTag), 'v162');
      await page.evaluate(() => {
        const {game, requireGame} = rolesPreview, api = requireGame('js/api.js'), post = api.post;
        globalThis.directPackStages = []; globalThis.directPackRequests = 0;
        game.store.subscribe(() => directPackStages.push(game.store.stage()));
        api.post = function(url, ...args) {
          if (url === '/api/draw') directPackRequests++;
          return post.call(this, url, ...args);
        };
      });
      const point = (x, y) => page.evaluate(({x, y}) => {
        const box = document.querySelector('#game').getBoundingClientRect();
        return {x: box.left + x * box.width / 375, y: box.top + y * box.width / 375};
      }, {x, y});
      const tapZone = async (id, packIndex) => {
        const rect = await page.evaluate(({id, packIndex}) => {
          const {game, requireGame} = rolesPreview;
          return requireGame('js/packview.js').render(requireGame('js/env.js').viewport(), game.store.state).zones
            .find(z => z.id === id && (packIndex == null || z.packIndex === packIndex))?.rect;
        }, {id, packIndex});
        assert.ok(rect, id); const p = await point(rect.x + rect.w / 2, rect.y + rect.h / 2);
        await page.touchscreen.tap(p.x, p.y);
      };
      const base = spec.count === 4 ? 2 : 1;
      for (let i = base; i < spec.count; i++) await page.evaluate(() => rolesPreview.game.store.watchAdForQuota({mockDelayMs: 0}));
      if (await page.evaluate(() => rolesPreview.game.store.stage()) === 'pack') await tapZone('series');
      await page.waitForFunction(fallback => fallback ? rolesPreview.pack3d.snapshot().failed : rolesPreview.pack3d.snapshot().active, Boolean(spec.fallback));
      const quota = await page.evaluate(() => JSON.stringify(rolesPreview.game.store.state.quota));
      assert.equal(JSON.parse(quota).remaining, spec.count);
      if (spec.fallback) {
        await tapZone('pack-side', 19);
        await page.waitForFunction(() => !rolesPreview.game.store.state.packCarousel.snap);
        await page.screenshot({path: path.join(OUT, name + '-pick.png')});
        await tapZone('pack-option', 19);
      } else {
        const box = await page.locator('.pack3d-layer').boundingBox();
        const side = await page.evaluate(() => rolesPreview.pack3d.snapshot().scene.packs[19].rect);
        await page.touchscreen.tap(box.x + Math.max(10, side.x + side.w / 2), box.y + side.y + side.h / 2);
        await page.waitForFunction(() => rolesPreview.pack3d.snapshot().scene.index === 19 && !rolesPreview.pack3d.snapshot().scene.settling);
        await page.screenshot({path: path.join(OUT, name + '-pick.png')});
        const main = await page.evaluate(() => rolesPreview.pack3d.snapshot().scene.packs[19].rect);
        await page.touchscreen.tap(box.x + main.x + main.w / 2, box.y + main.y + main.h / 2);
      }
      await page.waitForFunction(() => rolesPreview.game.store.stage() === 'tear');
      const selected = await page.evaluate(() => ({count: rolesPreview.game.store.state.drawCount,
        packs: rolesPreview.game.store.state.selectedPacks, quota: JSON.stringify(rolesPreview.game.store.state.quota), requests: directPackRequests,
        stages: directPackStages, zones: rolesPreview.requireGame('js/packview.js').render(rolesPreview.requireGame('js/env.js').viewport(), rolesPreview.game.store.state).zones.map(z => z.id)}));
      assert.equal(selected.count, spec.count); assert.deepEqual(selected.packs, [19]);
      assert.equal(selected.quota, quota); assert.equal(selected.requests, 0);
      assert.ok(!selected.stages.includes('quantity')); assert.ok(selected.stages.includes('opening'));
      assert.ok(!selected.zones.some(id => id.startsWith('draw-count') || id === 'pack-option'));
      await page.screenshot({path: path.join(OUT, name + '-tear.png')});
      const packet = await page.evaluate(() => {
        const {requireGame} = rolesPreview, vp = requireGame('js/env.js').viewport();
        return requireGame('js/pack.js').tearRect(requireGame('js/layout.js').contentTop(vp), vp);
      });
      const start = await point(packet.x + 10, packet.y + packet.h / 2);
      const end = await point(packet.x + 10 + packet.w * .85, packet.y + packet.h / 2), cdp = await context.newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{...start, id: 1}]});
      for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: start.x + (end.x - start.x) * i / 6, y: start.y, id: 1}]});
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
      await page.waitForFunction(() => rolesPreview.game.store.stage() === 'reveal');
      for (let index = 0; index < spec.count; index++) {
        await page.waitForFunction(() => !rolesPreview.requireGame('js/packview.js').busy(rolesPreview.game.store.state));
        const revealed = await page.evaluate(() => ({index: rolesPreview.game.store.state.revealIndex,
          count: rolesPreview.game.store.state.revealDraws.length, requests: directPackRequests, quota: rolesPreview.game.store.state.quota.remaining,
          current: rolesPreview.game.store.state.draw.seed, expected: rolesPreview.game.store.state.revealDraws[rolesPreview.game.store.state.revealIndex].seed}));
        assert.equal(revealed.index, index); assert.equal(revealed.count, spec.count);
        assert.equal(revealed.requests, spec.count); assert.equal(revealed.quota, 0); assert.equal(revealed.current, revealed.expected);
        await page.screenshot({path: path.join(OUT, name + '-reveal-' + (index + 1) + '.png')});
        await tapZone('reveal-continue');
      }
      assert.equal(await page.evaluate(() => rolesPreview.game.store.stage()), '');
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.drawsToday.length), spec.count);
      assert.deepEqual(errors, []);
      results.push({...spec, height, selected, errors});
      console.log(name + ': direct selection, horizontal tear and ' + spec.count + ' sequential reveals passed');
      await context.close();
    }
    await fs.writeFile(path.join(OUT, 'direct-pack-verification.json'), JSON.stringify({buildTag: 'v162', verifiedAt: new Date().toISOString(), results}, null, 2) + '\n');
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
