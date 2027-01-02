/** #222–229: production preview, real mouse/touch, scroll, screenshots and reload. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs/v175');
async function main() {
  await fs.mkdir(OUT, {recursive: true});
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../web/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v175');
  const executablePath = process.env.PAG_BROWSER || '/opt/hatch/bin/hatch-chromium-sandbox';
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
    for (const [label, width, height, touch] of [['desktop',1280,900,false], ['touch',390,844,true],
      ['short',375,568,true], ['small',320,568,true], ['tiny',375,440,true]]) {
      const context = await browser.newContext({viewport: {width,height}, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch});
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.clock.install({time: new Date('2027-01-02T04:00:00Z')});
      await page.route('http://v175-preview.test/**', async route => {
        const url = new URL(route.request().url()), response = await requestLocal(server, url.pathname + url.search);
        await route.fulfill({status: response.status, headers: Object.fromEntries([...response.headers]
          .filter(([key]) => !['content-length','content-encoding'].includes(key))), body: Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**', route => route.abort());
      await page.goto('http://v175-preview.test/', {waitUntil:'domcontentloaded'});
      await page.waitForFunction(() => globalThis.rolesPreview?.game.store.state.status === 'ready');
      assert.equal(await page.locator('#build-tag').textContent(), 'v175 · 18卡');
      const capture = name => page.screenshot({path:path.join(OUT,label+'-'+name+'.png')});
      const fixture = async tab => {
        await page.evaluate(async tab => {
          const {game, requireGame:r} = rolesPreview;
          await game.store.loadCollection();
          Object.assign(game.store.state, {tab, scroll:0, selected:null, sharePreview:null,
            anim:{kind:''}, inPackFlow:false, revealSummaryDraws:[], collectionFilter:'all', collectionQuery:'',
            collection:{loading:false,cards:r('js/catalog.js').roles().map(role=>({...role,owned:true,times:1}))},
            fusion:{version:1,roles:{}}});
          game.store.emit(); game.render();
        }, tab);
        await page.clock.runFor(350);
      };
      const point = (id,kind='fusion') => page.evaluate(({id,kind}) => {
        const {game,requireGame:r} = rolesPreview; game.render();
        const vp=r('js/env.js').viewport(), v=r('js/render.js'), s=game.store.state;
        const output=kind==='sheet'?v.renderSheet(vp,s):kind==='share'?v.renderSharePreview(vp,s):
          kind==='pack'?r('js/packview.js').render(vp,s).zones:kind==='tab'?v.renderTabbar(vp,s.tab):v.renderFusion(vp,s).zones;
        const z=output.find(z=>z.id===id); if(!z) throw Error('Missing '+id);
        const b=game.canvas.getBoundingClientRect(), k=r('js/env.js').scale();
        return {x:b.x+(z.rect.x+z.rect.w/2)*k,y:b.y+(z.rect.y+z.rect.h/2)*k};
      }, {id,kind});
      const tap = async (id,kind) => {const p=await point(id,kind); if(touch) await page.touchscreen.tap(p.x,p.y); else await page.mouse.click(p.x,p.y); await page.clock.runFor(32);};
      const drag = async (p,dx,dy=0) => {
        if(touch) {
          const client=await context.newCDPSession(page);
          await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:7}]});
          await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+dx,y:p.y+dy,id:7}]});
          await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await client.detach();
        } else {
          await page.mouse.move(p.x,p.y); await page.mouse.down();
          await page.mouse.move(p.x+dx,p.y+dy,{steps:8}); await page.mouse.up();
        }
        await page.clock.runFor(100);
      };
      await fixture('fusion');
      await page.evaluate(()=>{rolesPreview.game.store.selectFusionRole('athena');rolesPreview.game.render();});
      const fusionGeometry=await page.evaluate(()=>{
        const {game,requireGame:r}=rolesPreview, vp=r('js/env.js').viewport(), l=r('js/layout.js');
        const out=r('js/render.js').renderFusion(vp,game.store.state);
        return {available:l.contentH(vp),bottom:l.contentBottom(vp),zones:out.zones.filter(z=>['fuse-holo','fuse-effect','fusion-get-cards'].includes(z.id))};
      });
      if(fusionGeometry.available>=242) {
        assert.equal(fusionGeometry.zones.length,3);
        for(const z of fusionGeometry.zones) assert.ok(z.rect.y+z.rect.h<=fusionGeometry.bottom-8 && z.rect.h>=32);
      }
      await capture('223-226-fusion-first-screen');
      const inventory=await page.evaluate(()=>JSON.stringify(rolesPreview.game.store.state.fusion));
      for(const expected of ['chronos','hypnos']) {
        const p=await page.evaluate(()=>{const {game,requireGame:r}=rolesPreview,b=game.canvas.getBoundingClientRect(),k=r('js/env.js').scale();return{x:b.x+310*k,y:b.y+(r('js/layout.js').contentTop(r('js/env.js').viewport())+50)*k};});
        await drag(p,-100);
        assert.equal(await page.evaluate(()=>rolesPreview.game.store.state.fusionRoleId),expected);
      }
      assert.equal(await page.evaluate(()=>JSON.stringify(rolesPreview.game.store.state.fusion)),inventory);
      await capture('223-consecutive-stage-drag');
      await fixture('collection');
      await page.evaluate(()=>{
        const {game}=rolesPreview,s=game.store.state;
        s.collection.cards.forEach((c,i)=>c.owned=i===1);s.collectionFilter='owned';s.scroll=3000;game.store.emit();game.render();
      });
      await page.clock.runFor(350);
      const sparse=await page.evaluate(()=>{
        const {game,requireGame:r}=rolesPreview,vp=r('js/env.js').viewport(),out=r('js/render.js').renderCollection(vp,game.store.state);
        return {scroll:game.store.state.scroll,width:vp.width,cards:out.zones.filter(z=>z.id==='card')};
      });
      assert.equal(sparse.scroll,0);assert.equal(sparse.cards.length,1);
      assert.ok(Math.abs(sparse.cards[0].rect.x+sparse.cards[0].rect.w/2-sparse.width/2)<1);
      await capture('228-one-owned-result');
      await page.evaluate(()=>{
        const {game}=rolesPreview;game.store.state.collectionFilter='fusible';
        game.store.state.fusion={version:1,roles:{athena:{plain:3,holo:0,effect:0}}};game.store.emit();game.render();
      });
      await capture('228-one-fusible-result');
      await fixture('collection');
      await page.evaluate(()=>{const {game}=rolesPreview;game.store.selectCard(game.store.state.collection.cards.find(c=>c.id==='artemis'));game.render();});
      const before=await page.evaluate(()=>({...rolesPreview.requireGame('js/render.js').sheetHolo.rect()}));
      await tap('sheet-intro-toggle','sheet');
      const after=await page.evaluate(()=>({...rolesPreview.requireGame('js/render.js').sheetHolo.rect()}));
      assert.deepEqual(after,before);await capture('229-expanded-stable-portrait');
      await tap('sheet-story-jump','sheet');
      const progress=[];
      for(const fraction of [0,.5,1]) {
        progress.push(await page.evaluate(f=>{
          const {game,requireGame:r}=rolesPreview,s=game.store.state,v=r('js/render.js'),vp=r('js/env.js').viewport();
          const m=v.sheetMetricsFor(vp,s);s.sheetScroll=m.storyScrollStart+(m.storyScrollEnd-m.storyScrollStart)*f;
          const draw=r('js/draw.js'),c=draw.getCtx(),texts=[],old=c.fillText;
          c.fillText=function(text,...args){texts.push(String(text));return old.call(this,text,...args);};
          try{game.render();}finally{c.fillText=old;}
          return {start:m.storyScrollStart,max:m.maxScroll,text:texts.find(t=>/阅读进度|故事已读完/.test(t))};
        },fraction));
        await capture('222-reading-'+Math.round(fraction*100));
      }
      assert.match(progress[0].text,/阅读进度 0%/);assert.match(progress[1].text,/阅读进度 50%/);assert.match(progress[2].text,/故事已读完/);
      await tap('sheet-close','sheet');await tap('sheet-story-jump','sheet');
      assert.equal(await page.evaluate(()=>rolesPreview.game.store.state.storyBookmarks.artemis.progress),1);await capture('222-resume-completed');
      await fixture('today');
      await page.evaluate(()=>{const {game,requireGame:r}=rolesPreview;game.store.openSharePreview(r('js/catalog.js').roles().find(c=>c.id==='muse'),'2027-01-02');game.render();});
      await capture('225-share-top');
      let share=await page.evaluate(()=>({...rolesPreview.game.store.state.sharePreview}));
      if(share.scrollMax>0) {
        const p=await point('share-sheet','share');await drag(p,0,-260);
        const scroll=await page.evaluate(()=>rolesPreview.game.store.state.sharePreview.scroll);assert.ok(scroll>0);
        await page.evaluate(()=>{const {game}=rolesPreview,s=game.store.state.sharePreview;s.scroll=s.scrollMax;game.render();});
      }
      await capture('225-share-bottom');
      await page.evaluate(()=>rolesPreview.game.store.closeSharePreview());
      await fixture('today');
      await page.evaluate(async()=>{await rolesPreview.game.store.resumeDraw({pickPack:true});});
      await page.waitForFunction(()=>rolesPreview.pack3d.snapshot().active);
      await page.clock.runFor(350);await capture('227-webgl-copy-reflection');
      const origin=await page.evaluate(()=>rolesPreview.pack3d.snapshot().scene.index);
      const hero=await page.evaluate(()=>{const layer=document.querySelector('.pack3d-layer').getBoundingClientRect(),s=rolesPreview.pack3d.snapshot().scene,p=s.packs[s.index].rect;return{x:layer.x+p.x+p.w/2,y:layer.y+p.y+p.h/2,dx:-60*layer.width/375};});
      await drag(hero,hero.dx);await page.clock.runFor(600);
      assert.equal(await page.evaluate(()=>rolesPreview.pack3d.snapshot().scene.index),(origin+1)%20);await capture('232-short-left-swipe');
      for(let trip=0;trip<3;trip++) {
        await tap('collection','tab');await page.clock.runFor(300);await tap('today','tab');
        await page.waitForFunction(()=>rolesPreview.pack3d.snapshot().active);await page.clock.runFor(600);
        assert.equal(await page.locator('.pack3d-layer').isVisible(),true);await capture('224-227-return-'+trip);
      }
      const separation=await page.evaluate(()=>{
        const {game,requireGame:r}=rolesPreview, vp=r('js/env.js').viewport(),k=r('js/env.js').scale(), b=game.canvas.getBoundingClientRect();
        return {layerBottom:document.querySelector('.pack3d-layer').getBoundingClientRect().bottom,
          copyTop:b.y+(r('js/layout.js').contentBottom(vp)-58-11.5)*k};
      });
      assert.ok(separation.copyTop-separation.layerBottom>=3,'description clears the complete WebGL layer');
      await page.evaluate(()=>{rolesPreview.pack3d.fail(Error('v175 fallback check'));rolesPreview.game.render();});
      await capture('227-canvas-copy-reflection');
      assert.deepEqual(errors,[]);results.push({label,fusionGeometry,sparse,progress,shareScrollMax:share.scrollMax,separation,errors});
      await context.close();console.log(label+': 222–229 preview checks passed');
    }
    await fs.writeFile(path.join(OUT,'browser-verification.json'),JSON.stringify({buildVer:manifest.buildVer,results},null,2)+String.fromCharCode(10));
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
