/** #161: inspect the actual badge/disclosure across tabs and after refresh. */
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {browserExecutable} = require('./build-pag-template.cjs');
const {build, OUTPUT} = require('./build-web.cjs');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs', require('../game/js/config.js').BUILD_TAG);

async function check() {
  if (!process.argv.includes('--no-build')) await build();
  await fs.mkdir(OUT, {recursive: true});
  const manifest = JSON.parse(await fs.readFile(path.join(OUTPUT, 'manifest.json'), 'utf8'));
  const executablePath = process.env.PAG_BROWSER || await browserExecutable();
  const args = ['--no-sandbox'];
  if (executablePath === '/opt/meta-chromium/chrome') {
    const policy = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file=' + policy,
      '--hatch-webgl-allowed-domains-sha256=' + crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  const browser = await chromium.launch({executablePath, headless: true, args});
  const server = createServer(), results = [];
  try {
    for (const [width, height, mobile] of [[1280, 900, false], [390, 844, true], [320, 568, true]]) {
      const context = await browser.newContext({viewport: {width, height}, isMobile: mobile, hasTouch: mobile});
      try {
        const page = await context.newPage(), errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('http://build-identity-preview.test/**', async route => {
          const url = new URL(route.request().url());
          const response = await requestLocal(server, url.pathname + url.search);
          const headers = Object.fromEntries([...response.headers].filter(([name]) => !['content-length', 'content-encoding'].includes(name)));
          await route.fulfill({status: response.status, headers, body: Buffer.from(await response.arrayBuffer())});
        });
        await page.route('https://roles-api.keyseek.online/**', route => route.abort());
        const badge = page.locator('#build-tag'), details = page.locator('.build-info');
        const toggle = () => mobile ? badge.tap() : badge.click();
        const verify = async () => {
          await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
          assert.equal(await badge.textContent(), manifest.buildTag + ' · 18卡');
          assert.equal(await badge.getAttribute('title'), manifest.buildExplanation);
          assert.equal(await page.locator('#build-info').textContent(), manifest.buildExplanation);
          assert.equal(await page.evaluate(() => rolesPreview.buildVer), manifest.buildVer);
          assert.deepEqual(await page.evaluate(() => rolesPreview.sourceRevision), manifest.sourceRevision);
          assert.deepEqual(await page.evaluate(() => rolesPreview.sourceSnapshot), manifest.sourceSnapshot);
          assert.equal(await page.locator('#build-source').getAttribute('href'), './' + manifest.sourceSnapshot.bundleFile);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'toolbar fits viewport');
        };
        await page.goto('http://build-identity-preview.test/');
        await verify();
        for (const tab of ['today', 'calendar', 'collection', 'fusion']) {
          const point = await page.evaluate(tab => {
            const {game, requireGame} = rolesPreview;
            const rect = requireGame('js/render.js').tabbarRects(requireGame('js/env.js').viewport()).find(r => r.id === tab);
            const box = document.querySelector('#game').getBoundingClientRect();
            return {x: box.left + (rect.x + rect.w / 2) * box.width / 375, y: box.top + (rect.y + rect.h / 2) * box.width / 375};
          }, tab);
          if (mobile) await page.touchscreen.tap(point.x, point.y);
          else await page.mouse.click(point.x, point.y);
          await page.waitForFunction(tab => rolesPreview.game.store.state.tab === tab, tab);
          await verify();
          await toggle();
          assert.equal(await details.getAttribute('open'), '');
          const box = await page.locator('#build-info').boundingBox();
          assert.ok(box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height, 'explanation fits viewport');
          await page.screenshot({path: path.join(OUT, width + '-identity-' + tab + '.png')});
          await toggle();
        }
        // Native disclosure keyboard controls must not switch the selected game card.
        const selected = await page.evaluate(() => rolesPreview.game.store.state.fusionRoleId);
        await badge.focus();
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        assert.equal(await details.getAttribute('open'), '');
        assert.equal(await page.evaluate(() => rolesPreview.game.store.state.fusionRoleId), selected);
        await page.keyboard.press('Enter');
        await page.reload();
        await verify();
        await page.screenshot({path: path.join(OUT, width + '-identity-refreshed.png')});
        assert.deepEqual(errors, []);
        results.push({width, height, tabs: ['today', 'calendar', 'collection', 'fusion'], refreshed: true, errors});
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
  const result = {buildVer: manifest.buildVer, sourceRevision: manifest.sourceRevision, visualVerified: true, results};
  await fs.writeFile(path.join(OUT, 'identity-visual-check.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}
check().catch(error => {console.error(error); process.exitCode = 1;});
