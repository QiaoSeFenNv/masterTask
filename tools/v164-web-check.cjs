/** #174: visible Canvas scrolling cues, real wheel/touch input, and screenshots. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs/v164');

async function check() {
  await fs.mkdir(OUT, {recursive: true});
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../web/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v164');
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
    for (const [label, width, height, touch, reduced] of [
      ['desktop', 1280, 1000, false, false], ['desktop-small', 420, 668, false, false],
      ['touch', 390, 844, true, false], ['touch-small', 320, 568, true, true],
    ]) {
      const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 2,
        isMobile: touch, hasTouch: touch, reducedMotion: reduced ? 'reduce' : 'no-preference'});
      const page = await context.newPage(), errors = [], stages = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.install({time: new Date('2027-01-02T04:00:00Z')});
      await page.route('http://v164-preview.test/**', async route => {
        const url = new URL(route.request().url()), response = await requestLocal(server, url.pathname + url.search);
        await route.fulfill({status: response.status,
          headers: Object.fromEntries([...response.headers].filter(([k]) => !['content-length', 'content-encoding'].includes(k))),
          body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      await page.goto('http://v164-preview.test/');
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      assert.equal(await page.evaluate(() => rolesPreview.buildVer), manifest.buildVer);
      await page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview, draw = r('js/draw.js'), text = draw.text;
        globalThis.cuePaints164 = [];
        draw.text = function (s, x, y, opts) {
          if (/滚轮|往下划|往上划/.test(s)) {
            const ctx = draw.getCtx(); ctx.save(); ctx.font = draw.font(opts.size, opts.weight, opts.serif);
            const width = ctx.measureText(s).width; ctx.restore();
            const left = x - (opts.align === 'right' ? width : opts.align === 'center' ? width / 2 : 0);
            cuePaints164.push({text: s, x: left, y, width, size: opts.size, alpha: ctx.globalAlpha});
          }
          return text.apply(this, arguments);
        };
        const store = game.store, role = {...r('data/roles.js').roles.find(role => role.id === 'pothos'), owned: true, times: 1};
        store.setTab('collection'); store.state.collection = {cards: [role], loading: false, error: ''};
        store.selectCard(role); game.render();
      });
      await page.waitForFunction(() => rolesPreview.requireGame('js/assets.js').peekRole('pothos'));
      await page.clock.runFor(100);
      const capture = async stage => {
        const data = await page.evaluate(() => {
          const {game, requireGame: r} = rolesPreview, s = game.store.state;
          game.render();
          const m = r('js/render.js').sheetMetricsFor(r('js/env.js').viewport(), s);
          return {cue: cuePaints164.at(-1), input: r('js/env.js').inputMode(), scroll: s.sheetScroll,
            max: s.sheetScrollMax, bodyTop: m.bodyTop, bodyBottom: m.bodyBottom, close: m.close, expanded: s.sheetIntroExpanded,
            mottoVisible: m.mottoStart + 22 + (m.mottoLayout.lines.length - 1) * 19 - s.sheetScroll <= m.bodyBottom - 2};
        });
        assert.ok(data.cue, label + '/' + stage + ': Canvas painted the cue');
        assert.ok(data.cue.text.includes(touch ? (data.scroll >= data.max - 1 ? '往上划' : '往下划') : '滚轮'));
        assert.ok(data.cue.y >= data.bodyTop + 14 && data.cue.y < data.close.y + data.close.h);
        const rightEdge = data.cue.y > data.bodyBottom ? data.close.x - 8 : 355;
        assert.ok(data.cue.x >= 20 && data.cue.x + data.cue.width <= rightEdge + .1);
        assert.ok(data.cue.alpha > .9);
        assert.ok(data.cue.text.includes('看详情'));
        await page.screenshot({path: path.join(OUT, label + '-' + stage + '.png')});
        stages.push({stage, ...data});
        return data;
      };
      const point = (x, y) => page.evaluate(({x, y}) => {
        const rect = document.querySelector('#game').getBoundingClientRect();
        return {x: rect.left + x * rect.width / 375, y: rect.top + y * rect.width / 375};
      }, {x, y});
      const tapZone = async id => {
        const rect = await page.evaluate(id => {
          const {game, requireGame: r} = rolesPreview;
          return r('js/render.js').renderSheet(r('js/env.js').viewport(), game.store.state).find(z => z.id === id)?.rect;
        }, id);
        assert.ok(rect, id);
        const p = await point(rect.x + rect.w / 2, rect.y + rect.h / 2);
        if (touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y);
        await page.clock.runFor(100);
      };
      await capture('initial');
      await tapZone('sheet-intro-toggle');
      const expanded = await capture('expanded');
      assert.equal(expanded.expanded, true); assert.equal(expanded.mottoVisible, true);
      const p = await point(12, Math.min(expanded.bodyBottom - 10, 350));
      if (touch) {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{...p, id: 1}]});
        for (let i = 1; i <= 6; i++) {
          await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: p.x, y: p.y - i * 18, id: 1}]});
          await page.clock.runFor(16);
        }
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
      } else {
        await page.mouse.move(p.x, p.y); await page.mouse.wheel(0, 180);
      }
      await page.clock.runFor(100);
      const scrolled = await capture('scrolled');
      assert.ok(scrolled.scroll > expanded.scroll, 'real input scrolls the detail');
      await page.evaluate(() => {
        const {game} = rolesPreview; game.store.state.sheetScroll = game.store.state.sheetScrollMax; game.render();
      });
      assert.match((await capture('bottom')).cue.text, /↑/);
      await page.evaluate(() => {
        const {game, requireGame: r} = rolesPreview;
        game.store.state.sheetScroll = 0; game.render(); r('js/render.js').sheetHolo.flip();
      });
      await page.clock.runFor(500);
      await capture('card-back');
      await tapZone('sheet-close');
      assert.equal(await page.evaluate(() => rolesPreview.game.store.state.selected), null);
      assert.deepEqual(errors, []);
      results.push({label, width, height, touch, reduced, stages, errors});
      await context.close();
      console.log(label + ': visible scrolling cues, expansion/motto, real scrolling, bottom, card back and close passed');
    }
    await fs.writeFile(path.join(OUT, 'browser-verification.json'), JSON.stringify({buildVer: manifest.buildVer,
      sourceSnapshot: manifest.sourceSnapshot, verifiedAt: new Date().toISOString(), results}, null, 2) + '\n');
  } finally { await browser.close(); }
}
check().catch(error => {console.error(error); process.exitCode = 1;});
