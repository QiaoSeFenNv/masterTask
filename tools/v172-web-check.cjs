/** v172: real preview input, measured layout, WebGL/Canvas sleeves and screenshots. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs/v172');

async function main() {
  await fs.mkdir(OUT, {recursive: true});
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../web/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v172');
  const executablePath = process.env.PAG_BROWSER || (require('node:fs').existsSync('/opt/hatch/bin/hatch-chromium-sandbox')
    ? '/opt/hatch/bin/hatch-chromium-sandbox' : '/opt/meta-chromium/chrome');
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
      const page = await context.newPage(), errors = [], captures = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.clock.install({time: new Date('2027-01-02T04:00:00Z')});
      await page.route('http://v172-preview.test/**', async route => {
        const url = new URL(route.request().url()), response = await requestLocal(server, url.pathname + url.search);
        await route.fulfill({status: response.status, headers: Object.fromEntries([...response.headers]
          .filter(([key]) => !['content-length', 'content-encoding'].includes(key))), body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      await page.goto('http://v172-preview.test/', {waitUntil: 'domcontentloaded'});
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      assert.equal(await page.locator('#build-tag').textContent(), 'v172 · 18卡');
      await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').packState('joy') === 'ready');
      const capture = async name => {
        await page.screenshot({path: path.join(OUT, label + '-' + name + '.png')});
        captures.push(name);
      };
      const tap = async (id, index) => {
        const p = await page.evaluate(({id, index}) => {
          const {game, requireGame: r} = rolesPreview; game.render();
          const state = game.store.state, vp = r('js/env.js').viewport();
          const zones = state.selected ? r('js/render.js').renderSheet(vp, state) :
            state.tab === 'fusion' ? r('js/render.js').renderFusion(vp, state).zones : r('js/packview.js').render(vp, state).zones;
          const z = zones.find(z => z.id === id && (index == null || z.drawIndex === index));
          if (!z) throw new Error('Missing zone: ' + id);
          const box = document.querySelector('#game').getBoundingClientRect(), k = r('js/env.js').scale();
          return {x: box.x + (z.rect.x + z.rect.w / 2) * k, y: box.y + (z.rect.y + z.rect.h / 2) * k};
        }, {id, index});
        if (touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y);
        await page.clock.runFor(32);
      };

      await tap('series');
      await page.waitForFunction(() => rolesPreview.pack3d.snapshot().active);
      await page.clock.runFor(350);
      const webgl = await page.evaluate(() => {
        const scene = rolesPreview.pack3d.snapshot().scene;
        const width = document.querySelector('.pack3d-layer').getBoundingClientRect().width;
        return {width, packs: scene.packs.filter(p => p.visible)};
      });
      const hero = webgl.packs.find(p => p.index === 0);
      for (const side of webgl.packs.filter(p => p.index !== 0)) {
        const visible = Math.min(webgl.width, side.rect.x + side.rect.w) - Math.max(0, side.rect.x);
        assert.ok(side.rect.w >= hero.rect.w * .65);
        assert.ok(visible >= side.rect.w * .48 && visible >= hero.rect.w * .4);
      }
      await capture('215-216-webgl-half-sleeves');
      // Real side click centers a sleeve without opening it or consuming a chance.
      const layer = await page.locator('.pack3d-layer').boundingBox();
      const right = webgl.packs.find(p => p.index === 1).rect;
      const sidePoint = {x: layer.x + (Math.max(0, right.x) + Math.min(layer.width, right.x + right.w)) / 2, y: layer.y + right.y + right.h / 2};
      if (touch) await page.touchscreen.tap(sidePoint.x, sidePoint.y); else await page.mouse.click(sidePoint.x, sidePoint.y);
      await page.clock.runFor(600);
      assert.equal(await page.evaluate(() => rolesPreview.pack3d.snapshot().scene.index), 1);
      assert.equal(await page.evaluate(() => rolesPreview.game.store.stage()), 'packPick');
      await page.evaluate(() => {rolesPreview.pack3d.step(1); rolesPreview.pack3d.step(1);});
      await page.clock.runFor(650);
      assert.equal(await page.evaluate(() => rolesPreview.pack3d.snapshot().scene.index), 3);
      await capture('176-purple-webgl');
      await page.evaluate(() => rolesPreview.pack3d.selectCurrent());
      await page.clock.runFor(470);
      assert.equal(await page.evaluate(() => rolesPreview.game.store.stage()), 'opening');
      await page.clock.runFor(900);
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.anim.packIndex), 3);
      await capture('216-purple-tear-single-portrait');

      await page.evaluate(async () => {await rolesPreview.game.store.resumeDraw({pickPack: true});});
      await page.waitForFunction(() => rolesPreview.pack3d.snapshot().active);
      await page.evaluate(() => {
        const {game, pack3d} = rolesPreview; pack3d.fail(new Error('v172 Canvas fallback verification'));
        Object.assign(game.store.state.packCarousel, {index: 3, position: 3, snap: null}); game.render();
      });
      await page.clock.runFor(350);
      await capture('215-216-canvas-half-sleeves');

      // Single reveal: inspect the same draw calls that paint the production canvas.
      await page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview, role = r('js/catalog.js').roles().find(r => r.id === 'psycheeros');
        const draw = {role, date: '2027-01-02'};
        Object.assign(game.store.state, {tab: 'today', selected: null, draw, drawsToday: [draw], revealDraws: [draw],
          revealIndex: 0, inPackFlow: true, anim: {kind: 'reveal', at: performance.now()},
          quota: {base: 1, cap: 3, used: 3, remaining: 0, adGrants: 2, adMax: 2}}); game.store.emit(); game.render();
      });
      await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').peekRole('psycheeros'));
      await page.clock.runFor(650);
      const reveal = await page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview, draw = r('js/draw.js'), text = draw.text, lines = [];
        draw.text = function(text, x, y, options) {lines.push({text, x, y, size: options?.size}); return textFn.apply(this, arguments);};
        const textFn = text;
        let output; try {output = r('js/packview.js').render(r('js/env.js').viewport(), game.store.state);} finally {draw.text = text;}
        const i = lines.findIndex(t => t.text.startsWith('今天你是'));
        return {name: lines[i], subtitle: lines.slice(i + 1, lines.findIndex((t, j) => j > i && t.text === '分享')),
          button: output.zones.find(z => z.id === 'reveal-continue').rect};
      });
      assert.ok(reveal.subtitle.length);
      assert.ok(reveal.subtitle.every(t => t.y + 5 <= reveal.button.y - 8), 'single subtitle stays above action');
      await capture('211-single-reveal');

      // Complete a real sequence of reveal confirmations, including a repeated role.
      await page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview, roles = r('js/catalog.js').roles();
        const batch = [roles[1], roles[2], roles[1]].map((role, i) => ({id: 'v172-' + i, role, date: '2027-01-02'}));
        Object.assign(game.store.state, {draw: batch[0], drawsToday: batch, revealDraws: batch, revealIndex: 0,
          anim: {kind: 'reveal', at: performance.now()}, collection: {loading: false, cards: roles.map(r => ({...r, owned: true, times: 1}))}});
        game.store.emit(); game.render();
      });
      for (let i = 0; i < 3; i++) {
        await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').peekRole(rolesPreview.game.store.state.draw.role.id));
        await page.clock.runFor(500); await tap('reveal-continue');
      }
      assert.equal(await page.evaluate(() => rolesPreview.game.store.stage()), 'summary');
      await page.clock.runFor(350);
      const batchState = await page.evaluate(() => JSON.stringify([rolesPreview.game.store.state.revealSummaryDraws, rolesPreview.game.store.state.quota, rolesPreview.game.store.state.fusion]));
      await capture('212-summary');
      for (const i of [0, 1, 2]) {
        await tap('summary-card', i);
        assert.equal(await page.evaluate(() => rolesPreview.game.store.state.selected?.id), i === 1 ? 'chronos' : 'athena');
        await tap('sheet-intro-toggle');
        assert.equal(await page.evaluate(() => rolesPreview.game.store.state.sheetIntroExpanded), true);
        if (i === 1) await capture('212-summary-card-detail');
        await tap('sheet-close'); assert.equal(await page.evaluate(() => rolesPreview.game.store.state.selected), null);
        assert.equal(await page.evaluate(() => rolesPreview.game.store.stage()), 'summary');
      }
      assert.equal(await page.evaluate(() => JSON.stringify([rolesPreview.game.store.state.revealSummaryDraws, rolesPreview.game.store.state.quota, rolesPreview.game.store.state.fusion])), batchState);
      await tap('finish-draw');

      // Chapters close to the same detail, including the expansion state and scroll.
      const stories = [];
      for (const id of ['artemis', 'chronos', 'hebe', 'psycheeros']) {
        await page.evaluate(id => {
          const {game, requireGame: r} = rolesPreview;
          Object.assign(game.store.state, {tab: 'collection', scroll: 0});
          game.store.selectCard({...r('js/catalog.js').roles().find(r => r.id === id), owned: true, times: 1}); game.render();
        }, id);
        await page.clock.runFor(350); await tap('sheet-intro-toggle');
        const detail = await page.evaluate(() => {
          const {game, requireGame: r} = rolesPreview, state = game.store.state;
          const metrics = r('js/render.js').sheetMetricsFor(r('js/env.js').viewport(), state);
          return {scroll: state.sheetScroll, expanded: state.sheetIntroExpanded, motto: state.selected.motto, lines: metrics.mottoLayout.lines};
        });
        assert.ok(detail.motto); await capture('219-220-' + id + '-expanded');
        await tap('sheet-story-jump'); await capture('214-' + id + '-chapters');
        await tap('sheet-close');
        const back = await page.evaluate(() => {const s = rolesPreview.game.store.state; return {id: s.selected?.id, scroll: s.sheetScroll, expanded: s.sheetIntroExpanded};});
        assert.equal(back.id, id); assert.equal(back.scroll, detail.scroll); assert.equal(back.expanded, detail.expanded);
        await capture('214-' + id + '-returned-detail');
        await tap('sheet-close'); assert.equal(await page.evaluate(() => rolesPreview.game.store.state.selected), null);
        stories.push({id, detail, back});
      }

      await page.evaluate(() => {
        const {game} = rolesPreview; Object.assign(game.store.state, {tab: 'fusion', selected: null, scroll: 0});
        game.store.selectFusionRole('psycheeros'); game.render();
      });
      await page.clock.runFor(350);
      const fusion = await page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview, vp = r('js/env.js').viewport(), draw = r('js/draw.js'), old = draw.text, texts = [];
        draw.text = function(text, x, y, options) {texts.push({text, x, y, size: options?.size}); return old.apply(this, arguments);};
        try {r('js/render.js').renderFusion(vp, game.store.state);} finally {draw.text = old;}
        return {name: texts.find(t => t.text === game.store.state.collection.cards[0].name),
          hint: texts.find(t => t.text === '已拥有 · 左右滑动切卡'), bottom: r('js/layout.js').contentBottom(vp)};
      });
      assert.ok(fusion.name && fusion.hint); assert.ok(fusion.hint.y + 5 <= fusion.bottom - 8);
      await capture('221-fusion-first-screen');
      assert.deepEqual(errors, []); results.push({label, webgl, reveal, stories, fusion, captures, errors});
      console.log(label + ': v172 geometry, real clicks, summary/detail return, story return and screenshots passed');
      await context.close();
    }
    await fs.writeFile(path.join(OUT, 'browser-verification.json'), JSON.stringify({buildVer: manifest.buildVer, results}, null, 2) + '\n');
  } finally {await browser.close();}
}
main().catch(error => {console.error(error); process.exitCode = 1;});
