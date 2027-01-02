/** #175–178: real preview, cold cover gate, WebGL/Canvas and small touch viewports. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs/v165');

async function main() {
  await fs.mkdir(OUT, {recursive: true});
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../web/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v165');
  const executablePath = process.env.PAG_BROWSER || '/opt/meta-chromium/chrome';
  const args = ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-crashpad-for-testing'];
  if (executablePath === '/opt/meta-chromium/chrome') {
    const policy = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file=' + policy,
      '--hatch-webgl-allowed-domains-sha256=' + crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  const browser = await chromium.launch({executablePath, headless: true, args});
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
      let releaseCover;
      const coverGate = new Promise(resolve => { releaseCover = resolve; });
      await page.route('http://v165-preview.test/**', async route => {
        const url = new URL(route.request().url());
        if (url.pathname.includes('pack-front-')) await coverGate;
        const response = await requestLocal(server, url.pathname + url.search);
        await route.fulfill({status: response.status,
          headers: Object.fromEntries([...response.headers].filter(([k]) => !['content-length', 'content-encoding'].includes(k))),
          body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      await page.goto('http://v165-preview.test/', {waitUntil: 'domcontentloaded'});
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      await page.evaluate(() => {
        const {requireGame: r} = rolesPreview, draw = r('js/draw.js'), surface = r('js/packet-surface.js');
        const text = draw.text, packet = surface.draw;
        globalThis.probe165 = {texts: [], packets: []};
        draw.text = function (s, x, y, opts) { probe165.texts.push({text: s, x, y, opts}); return text.apply(this, arguments); };
        surface.draw = function (c, image) { probe165.packets.push(Boolean(image)); return packet.apply(this, arguments); };
      });
      const capture = async stage => {
        const data = await page.evaluate(() => {
          probe165.texts = []; probe165.packets = []; rolesPreview.game.render();
          return {...probe165, stage: rolesPreview.game.store.stage()};
        });
        await page.screenshot({path: path.join(OUT, label + '-' + stage + '.png')});
        stages.push({stage, ...data}); return data;
      };
      const cold = await capture('cold-cover');
      assert.ok(cold.texts.some(p => p.text === '封面加载中…'));
      assert.equal(cold.packets.length, 0);
      releaseCover();
      await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').hasPackSurface('joy'));
      await page.clock.runFor(100);
      const home = await capture('home-ready');
      assert.ok(home.packets.length && home.packets.every(Boolean));
      await page.evaluate(() => rolesPreview.game.store.chooseSeries('joy'));
      await page.waitForFunction(() => rolesPreview.pack3d.snapshot().active || rolesPreview.pack3d.snapshot().failed);
      assert.equal(await page.evaluate(() => rolesPreview.pack3d.snapshot().active), true, 'real WebGL picker must work');
      await page.clock.runFor(100);
      const picker = await capture('picker-webgl');
      assert.ok(picker.texts.some(p => /同系列.*统一封面.*01 \/ 20/.test(p.text)));
      await page.evaluate(() => { rolesPreview.pack3d.fail(new Error('verification fallback')); rolesPreview.game.render(); });
      const fallback = await capture('picker-canvas');
      assert.ok(fallback.packets.length === 3 && fallback.packets.every(Boolean));
      assert.ok(fallback.texts.some(p => p.text.includes('同系列统一封面')));
      await page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview, role = r('data/roles.js').roles.find(r => r.id === 'pothos');
        game.store.setTab('collection');
        game.store.state.collection = {cards: [{...role, owned: false, times: 0}], loading: false};
        game.store.selectCard({...role, owned: false, times: 0}); game.render();
      });
      await capture('unowned');
      const locked = await page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview, render = r('js/render.js'), s = game.store.state;
        const expanded = game.store.toggleSheetIntro(true);
        const m = render.sheetMetricsFor(r('js/env.js').viewport(), s), texts = [], actions = [];
        for (let scroll = 0; scroll <= m.maxScroll + 40; scroll += 40) {
          s.sheetScroll = scroll; probe165.texts = [];
          actions.push(...render.renderSheet(r('js/env.js').viewport(), s).map(z => z.id));
          texts.push(...probe165.texts.map(p => p.text));
        }
        return {expanded, hasMotto: Boolean(m.mottoLayout), actions, texts, motto: s.selected.motto,
          unlocked: m.unlock.allUnlocked, hint: render.stageHintText(s)};
      });
      assert.equal(locked.expanded, false); assert.equal(locked.hasMotto, false); assert.equal(locked.unlocked, false);
      assert.ok(!locked.actions.some(id => /sheet-intro-toggle|sheet-story-jump/.test(id)));
      assert.ok(!locked.texts.includes(locked.motto)); assert.match(locked.hint, /抽到后解锁.*全文.*寄语/);
      await capture('locked-chapters');
      await page.evaluate(() => {
        const {game} = rolesPreview, role = {...game.store.state.selected, owned: true, times: 1};
        game.store.state.collection.cards = [role]; game.store.selectCard(role); game.store.toggleSheetIntro(true); game.render();
      });
      const owned = await capture('owned-expanded');
      assert.ok(owned.texts.some(p => p.text === '寄语') || await page.evaluate(() => Boolean(rolesPreview.requireGame('js/render.js').sheetMetricsFor(rolesPreview.requireGame('js/env.js').viewport(), rolesPreview.game.store.state).mottoLayout)));
      await page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview, s = game.store.state, role = r('data/roles.js').roles.find(r => r.id === 'athena');
        game.store.closeSelected(); game.store.setTab('today');
        const card = {date: s.date, role, seed: 123, id: 'v165-today', tasks: role.tasks, times: 1};
        Object.assign(s, {draw: card, drawsToday: [card], activeDrawIndex: 0, inPackFlow: false, anim: {kind: ''},
          quota: {remaining: 0, adGrants: 2, adMax: 2, exhausted: true, canWatchAd: false}, scroll: 0});
        r('js/today-card.js').reset(); game.render();
      });
      await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').peekRole('athena'));
      await page.clock.runFor(500);
      const exhausted = await capture('today-disabled');
      assert.ok(exhausted.texts.some(p => p.text === '今日次数已用完' && p.opts.color === '#2e3e44'));
      const zones = await page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview;
        return r('js/today-card.js').render(r('js/env.js').viewport(), game.store.state).zones.map(z => z.id);
      });
      assert.ok(!zones.includes('resume-draw') && !zones.includes('watch-ad'));
      assert.deepEqual(errors, []);
      results.push({label, width, height, touch, stages, errors});
      await context.close();
      console.log(label + ': cold cover, WebGL/Canvas series, locked/owned story and exhausted button passed');
    }
    await fs.writeFile(path.join(OUT, 'browser-verification.json'), JSON.stringify({buildVer: manifest.buildVer,
      verifiedAt: new Date().toISOString(), results}, null, 2) + '\n');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
