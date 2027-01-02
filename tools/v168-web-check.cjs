/** Real preview retest: mouse/touch, portrait loading, anchors, search, fusion, tasks and share. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs/v168');
async function main() {
  await fs.mkdir(OUT, {recursive:true});
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname,'../web/dist/manifest.json'),'utf8'));
  assert.equal(manifest.buildTag,'v168');
  const executablePath = process.env.PAG_BROWSER || '/opt/meta-chromium/chrome';
  const args = ['--enable-unsafe-swiftshader','--disable-crashpad-for-testing'];
  if (/meta-chromium|hatch-chromium/.test(executablePath)) {
    const policy = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file='+policy,
      '--hatch-webgl-allowed-domains-sha256='+crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  const browser = await chromium.launch({executablePath,headless:true,args,
    chromiumSandbox:executablePath.includes('hatch-chromium-sandbox')});
  const server = createServer(), results = [];
  try {
    for (const [label,width,height,touch] of [['wide',1280,1000,false],['desktop-small',420,668,false],['touch',390,844,true],['touch-small',320,568,true]]) {
      const context = await browser.newContext({viewport:{width,height},deviceScaleFactor:2,isMobile:touch,hasTouch:touch});
      const page = await context.newPage(), errors = [], stages = [];
      page.on('pageerror',error=>errors.push(error.message));
      await page.clock.install({time:new Date('2027-01-02T04:00:00Z')});
      let releasePortraits;
      const portraits = new Promise(resolve=>releasePortraits=resolve);
      if (!process.env.PREVIEW_URL) await page.route('http://v168-preview.test/**',async route=>{
        const url = new URL(route.request().url());
        if (url.pathname.includes('/cards/greek18-v156/')) await portraits;
        const response = await requestLocal(server,url.pathname+url.search);
        await route.fulfill({status:response.status,headers:Object.fromEntries([...response.headers].filter(([k])=>!['content-length','content-encoding'].includes(k))),body:Buffer.from(await response.arrayBuffer())});
      });
      await page.goto(process.env.PREVIEW_URL || 'http://v168-preview.test/',{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>globalThis.rolesPreview?.game.store.state.status==='ready');
      assert.equal(await page.locator('#build-tag').textContent(),'v168 · 18卡');
      await page.evaluate(async()=>{
        const {game,requireGame:r}=rolesPreview;
        game.store.setTab('collection'); await game.store.loadCollection();
        game.store.state.collection={loading:false,cards:r('js/catalog.js').roles().map((role,i)=>({...role,owned:i%3!==2,times:i%3!==2?1:0}))};
        game.store.emit(); game.render();
      });
      const capture = async stage=>{
        const state = await page.evaluate(()=>{
          const {game,requireGame:r}=rolesPreview; game.render();
          return {scroll:game.store.state.scroll,filter:game.store.state.collectionFilter,
            query:game.store.state.collectionQuery,columns:r('js/layout.js').collectionColumns(r('js/env.js').viewport()),viewer:r('js/render.js').cardViewer.snapshot()};
        });
        await page.screenshot({path:path.join(OUT,label+'-'+stage+'.png')}); stages.push({stage,...state});
      };
      const point = id=>page.evaluate(id=>{
        const {game,requireGame:r}=rolesPreview, s=game.store.state, vp=r('js/env.js').viewport(), view=r('js/render.js'); game.render();
        let zones=s.selected?view.renderSheet(vp,s):s.tab==='fusion'?view.renderFusion(vp,s).zones:s.tab==='collection'?view.renderCollection(vp,s).zones:r('js/today-card.js').render(vp,s).zones;
        zones=zones.concat(view.renderTaskUndo(vp,s));
        const z=zones.find(z=>z.id===id); if (!z) throw new Error('Missing zone '+id);
        const b=document.querySelector('#game').getBoundingClientRect(),k=b.width/375;
        return {x:b.x+(z.rect.x+z.rect.w/2)*k,y:b.y+(z.rect.y+z.rect.h/2)*k};
      },id);
      const tap = async id=>{const p=await point(id); if(touch) await page.touchscreen.tap(p.x,p.y); else await page.mouse.click(p.x,p.y); await page.clock.runFor(80);};
      await page.clock.runFor(250); await capture('195-cold-skeleton'); releasePortraits();
      await page.waitForFunction(()=>rolesPreview.requireGame('js/assets.js').peekRole('psycheeros'));
      await capture('198-206-208-collection');
      if (label==='wide') assert.equal(stages.at(-1).columns,3);
      await tap('collection-filter-owned'); await tap('collection-search');
      await page.locator('#note-input').fill('雅典娜'); await page.locator('#note-form button[type=submit]').click();
      await page.clock.runFor(100); await capture('198-search');
      await tap('card'); await tap('sheet-card'); await capture('202-filtered-viewer');
      assert.equal(await page.evaluate(()=>rolesPreview.requireGame('js/render.js').cardViewer.snapshot().count),1);
      await tap('viewer-close'); await tap('sheet-close'); await tap('collection-clear');
      const scroll = await page.evaluate(()=>{const {game}=rolesPreview; game.store.state.scroll=200;game.render();return game.store.state.scroll;});
      await tap('card'); await capture('207-detail'); await tap('sheet-close'); await capture('196-anchor');
      assert.equal(await page.evaluate(()=>rolesPreview.game.store.state.scroll),scroll);
      await page.evaluate(()=>{const {game}=rolesPreview;game.store.setTab('fusion');game.store.selectFusionRole('athena');game.render();});
      const start=await point('fusion-card');
      if (!touch) {await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(start.x-150,start.y,{steps:10});await page.mouse.up();}
      else await page.evaluate(()=>{const {game,requireGame:r}=rolesPreview, vp=r('js/env.js').viewport(),z=r('js/render.js').renderFusion(vp,game.store.state).zones.find(z=>z.id==='fusion-card'),k=r('js/env.js').size().width/375;
        const a={identifier:1,clientX:(z.rect.x+z.rect.w/2)*k,clientY:(z.rect.y+z.rect.h/2)*k},b={...a,clientX:a.clientX-100*k},app=r('js/app.js');app.onTouchStart({touches:[a]});app.onTouchMove({touches:[b]});app.onTouchEnd({changedTouches:[b]});});
      assert.equal(await page.evaluate(()=>rolesPreview.game.store.state.fusionRoleId),'chronos');
      await page.evaluate(()=>{const {game}=rolesPreview;game.store.state.scroll=game.store.state.scrollMax;game.render();});
      await capture('197-199-205-fusion');
      await page.evaluate(()=>{
        const {game,requireGame:r}=rolesPreview,s=game.store.state,role=r('js/catalog.js').roles()[1],d={role,date:'2027-01-02',seed:'v168-task'};
        Object.assign(s,{tab:'today',selected:null,draw:d,drawsToday:[d],anim:{kind:''},quota:{remaining:0,adGrants:2,adMax:2,exhausted:true},scroll:0});game.render();
      });
      await capture('200-countdown');
      await page.evaluate(()=>{const {game}=rolesPreview;game.store.state.scroll=game.store.state.scrollMax;game.render();});
      const before=await page.evaluate(()=>rolesPreview.game.store.state.scroll);
      await tap('today-task');await capture('201-task-undo');await tap('task-undo');
      assert.equal(await page.evaluate(()=>rolesPreview.game.store.state.scroll),before);
      await page.evaluate(()=>{const {game,requireGame:r}=rolesPreview;game.store.openSharePreview(r('js/catalog.js').roles()[0],'2027-01-02');game.render();});
      await capture('203-share-safe-area');
      for (const roleId of ['psycheeros','athena']) await page.evaluate(roleId=>{
        const {requireGame:r}=rolesPreview,role=r('js/catalog.js').roles().find(role=>role.id===roleId),share=r('js/share-card.js'),canvas=document.createElement('canvas');
        share.renderSharePoster(canvas,share.shareContentOf(role,'2027-01-02'),r('js/assets.js').peekRole(roleId));
        globalThis.posterData=canvas.toDataURL('image/png');
      },roleId).then(async()=>fs.writeFile(path.join(OUT,label+'-203-poster-'+roleId+'.png'),Buffer.from((await page.evaluate(()=>posterData)).split(',')[1],'base64')));
      assert.deepEqual(errors,[]); results.push({label,stages,errors});await context.close();
    }
    await fs.writeFile(path.join(OUT,'browser-verification.json'),JSON.stringify({buildVer:manifest.buildVer,results},null,2));
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
