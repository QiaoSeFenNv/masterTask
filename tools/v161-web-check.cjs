const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const {build} = require('./build-web.cjs');
const OUT = path.resolve(__dirname, '../docs/v161');
async function check() {
  if (!process.argv.includes('--no-build')) await build();
  await fs.mkdir(OUT, {recursive: true});
  const executablePath = process.env.PAG_BROWSER || '/opt/meta-chromium/chrome';
  const args = ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-crashpad-for-testing'];
  if (executablePath === '/opt/meta-chromium/chrome') {
    const policy = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file=' + policy, '--hatch-webgl-allowed-domains-sha256=' + crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  const browser = await chromium.launch({executablePath, headless: true, args}), server = createServer();
  const findings = [];
  try {
    for (const [width,height,mobile] of [[1280,900,false],[390,844,true],[320,568,true]]) {
      const context = await browser.newContext({viewport: {width,height}, isMobile: mobile, hasTouch: mobile});
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.clock.install({time: new Date('2027-01-01T04:00:00Z')});
      await page.route('http://v161-preview.test/**', async route => {
        const url = new URL(route.request().url()), response = await requestLocal(server, url.pathname + url.search);
        await route.fulfill({status: response.status, headers: Object.fromEntries([...response.headers].filter(([k]) => !['content-length', 'content-encoding'].includes(k))), body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      await page.goto('http://v161-preview.test/');
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      const point = (x, y) => page.evaluate(({x,y}) => { const b = document.querySelector('#game').getBoundingClientRect(); return {x: b.left + x*b.width/375, y: b.top + y*b.width/375}; }, {x,y});
      const tap = async p => mobile ? page.touchscreen.tap(p.x,p.y) : page.mouse.click(p.x,p.y);
      const zone = async id => {
        const rect = await page.evaluate(id => {
          const {game, requireGame:r} = rolesPreview, vp = r('js/env.js').viewport(), s = game.store.state;
          const zones = s.adMock ? r('js/render.js').renderAdMockOverlay(vp,s) : r('js/packview.js').render(vp,s).zones;
          return zones.find(z=>z.id===id)?.rect;
        }, id);
        assert.ok(rect,id); return point(rect.x+rect.w/2,rect.y+rect.h/2);
      };
      const initial = await page.evaluate(() => ({stage:rolesPreview.game.store.stage(),quota:rolesPreview.game.store.state.quota}));
      assert.equal(initial.quota.remaining,2);
      for(let attempt=0;attempt<2;attempt++) {
        await tap(await zone('watch-ad'));
        await page.waitForFunction(() => rolesPreview.game.store.state.adMock);
        if(!attempt) await page.screenshot({path:path.join(OUT,width+'-ad.png')});
        await tap(await zone('ad-mock-cancel'));
        await page.clock.runFor(3400);
      }
      const after = await page.evaluate(() => ({stage:rolesPreview.game.store.stage(),quota:rolesPreview.game.store.state.quota,ad:rolesPreview.game.store.state.adMock}));
      assert.deepEqual(after.quota,initial.quota);
      assert.equal(after.stage,initial.stage); assert.equal(after.ad,null);
      for(let count=1;count<=2;count++) {
        await tap(await zone('watch-ad'));
        await page.waitForFunction(() => rolesPreview.game.store.state.adMock);
        await page.clock.runFor(3400);
        await page.waitForFunction(() => !rolesPreview.game.store.state.adBusy);
        const rewarded = await page.evaluate(() => ({stage:rolesPreview.game.store.stage(),quota:rolesPreview.game.store.state.quota}));
        assert.equal(rewarded.stage,initial.stage);
        assert.equal(rewarded.quota.remaining,2+count);
        assert.equal(rewarded.quota.adGrants,count);
      }
      await page.screenshot({path:path.join(OUT,width+'-two-videos.png')});
      findings.push({width,height,mobile,initial,after,twoVideosAfterTwoCancellations:true});
      await page.evaluate(() => rolesPreview.game.store.setTab('fusion'));
      await page.waitForFunction(() => rolesPreview.game.store.state.collection.cards.length===18);
      await page.locator('#build-tag').focus();
      await tap(await point(12,90));
      const beforeKey = await page.evaluate(() => ({id:rolesPreview.requireGame('js/catalog.js').fusionSelection(rolesPreview.game.store.state).card.id,focus:document.activeElement.tagName}));
      await page.keyboard.press('ArrowRight');
      const afterKey = await page.evaluate(() => ({id:rolesPreview.requireGame('js/catalog.js').fusionSelection(rolesPreview.game.store.state).card.id,focus:document.activeElement.tagName}));
      assert.equal(beforeKey.focus,'CANVAS'); assert.notEqual(beforeKey.id,afterKey.id);
      await page.keyboard.press('ArrowLeft');
      assert.equal(await page.evaluate(() => rolesPreview.requireGame('js/catalog.js').fusionSelection(rolesPreview.game.store.state).card.id),beforeKey.id);
      await page.screenshot({path:path.join(OUT,width+'-fusion-keyboard.png')});
      for(const id of ['psycheeros','aphrodite']) for(const owned of [false,true]) {
        await page.evaluate(({id,owned}) => {
          const {game,requireGame:r}=rolesPreview, store=game.store;
          store.setTab('collection');
          store.selectCard({...r('data/roles.js').roles.find(role=>role.id===id),owned,times:owned?1:0});
          store.state.sheetIntroExpanded=true;
          const m=r('js/render.js').sheetMetricsFor(r('js/env.js').viewport(),store.state);
          store.state.sheetScroll=Math.max(0,m.infoTop-m.bodyTop-24);
          game.render();
        },{id,owned});
        if(owned) await page.evaluate(id=>rolesPreview.requireGame('js/assets.js').waitRole(id),id);
        await page.screenshot({path:path.join(OUT,width+'-'+id+'-'+(owned?'owned':'locked')+'-detail.png')});
        await page.evaluate(() => {
          const {game,requireGame:r}=rolesPreview, m=r('js/render.js').sheetMetricsFor(r('js/env.js').viewport(),game.store.state);
          game.store.state.sheetScroll=Math.max(0,m.mottoStart-m.bodyTop-24);game.render();
        });
        await page.screenshot({path:path.join(OUT,width+'-'+id+'-'+(owned?'owned':'locked')+'-motto.png')});
      }
      await page.locator('#restart').click();
      assert.match(await page.evaluate(()=>rolesPreview.game.store.state.confirmModal.message),/图鉴收集、卡牌库存/);
      await page.screenshot({path:path.join(OUT,width+'-reset.png')});
      await page.keyboard.press('Escape');
      assert.deepEqual(errors,[]);
      findings.push({width,mobile,beforeKey,afterKey,errors});
      await context.close();
    }
  } finally { await browser.close(); }
  const result={visualVerified:true,findings};
  await fs.writeFile(path.join(OUT,'browser-verification.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result,null,2));
}
check().catch(e=>{console.error(e);process.exitCode=1;});
