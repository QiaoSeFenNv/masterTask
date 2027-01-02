/** #234–239: production preview with mouse/touch, readable states and screenshots. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright-core');
const {createServer}=require('./serve-web.cjs'),{requestLocal}=require('./test-http.cjs');
const OUT=path.resolve(__dirname,'../docs/v176');
async function main() {
  await fs.mkdir(OUT,{recursive:true});
  const manifest=JSON.parse(await fs.readFile(path.resolve(__dirname,'../web/dist/manifest.json'),'utf8'));
  assert.equal(manifest.buildTag,'v176');
  const executablePath=process.env.PAG_BROWSER||'/opt/hatch/bin/hatch-chromium-sandbox';
  const args=['--enable-unsafe-swiftshader','--disable-crashpad-for-testing'];
  if(/meta-chromium|hatch-chromium/.test(executablePath)) {
    const policy='/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file='+policy,'--hatch-webgl-allowed-domains-sha256='+crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  const browser=await chromium.launch({executablePath,headless:true,args,chromiumSandbox:executablePath.includes('hatch-chromium-sandbox')});
  const server=createServer(),results=[];
  try {
    for(const [label,width,height,touch] of [['desktop',1280,900,false],['phone',390,844,true],['short',375,568,true],['tiny',375,440,true]]) {
      const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:2,isMobile:touch,hasTouch:touch});
      const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.clock.install({time:new Date('2027-01-02T04:00:00Z')});
      await page.route('http://v176-preview.test/**',async route=>{
        const u=new URL(route.request().url()),res=await requestLocal(server,u.pathname+u.search);
        await route.fulfill({status:res.status,headers:Object.fromEntries([...res.headers].filter(([k])=>!['content-length','content-encoding'].includes(k))),body:Buffer.from(await res.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**',r=>r.abort());
      await page.goto('http://v176-preview.test/',{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>globalThis.rolesPreview?.game.store.state.status==='ready');
      assert.equal(await page.locator('#build-tag').textContent(),'v176 · 18卡');
      const capture=name=>page.screenshot({path:path.join(OUT,label+'-'+name+'.png')});
      const fixture=async(tab='today',video=false)=>{
        await page.evaluate(({tab,video})=>{
          const {game,requireGame:r}=rolesPreview,roles=r('js/catalog.js').roles(),draw={role:roles.find(c=>c.id==='muse'),date:'2027-01-02',tasks:[]};
          Object.assign(game.store.state,{status:'ready',tab,date:draw.date,draw,drawsToday:[draw],activeDrawIndex:0,inPackFlow:false,
            anim:{kind:''},scroll:0,scrollMax:0,selected:null,sharePreview:null,confirmModal:null,adBusy:false,adMock:null,
            fusionCelebration:null,revealDraws:[],revealSummaryDraws:[],pack3dActive:false,offer:roles.slice(0,9),
            collection:{loading:false,cards:roles.map(c=>({...c,owned:false,times:0}))},fusion:{version:1,roles:{}},
            quota:{base:1,cap:3,used:video?1:3,remaining:0,adGrants:video?0:2,adMax:2}});
          r('js/today-card.js').reset();game.store.emit();game.render();
        },{tab,video});await page.clock.runFor(650);
      };
      const point=async(id,kind='today')=>page.evaluate(({id,kind})=>{
        const {game,requireGame:r}=rolesPreview,vp=r('js/env.js').viewport(),s=game.store.state,v=r('js/render.js');game.render();
        const zones=kind==='tab'?v.renderTabbar(vp,s.tab):kind==='pack'?r('js/packview.js').render(vp,s).zones:
          kind==='fusion'?v.renderFusion(vp,s).zones:r('js/today-card.js').render(vp,s).zones;
        const z=zones.find(z=>z.id===id);if(!z)throw Error('Missing '+id);const rect=z.rect||z,b=game.canvas.getBoundingClientRect(),k=r('js/env.js').scale();
        return {x:b.x+(rect.x+rect.w/2)*k,y:b.y+(rect.y+rect.h/2)*k};
      },{id,kind});
      const tap=async(id,kind)=>{const p=await point(id,kind);await(touch?page.touchscreen.tap(p.x,p.y):page.mouse.click(p.x,p.y));await page.clock.runFor(32);};
      await fixture();await page.evaluate(()=>rolesPreview.game.store.resumeDraw());await page.clock.runFor(350);
      await tap('today','tab');assert.equal(await page.evaluate(()=>rolesPreview.game.store.stage()),'');
      await page.clock.runFor(350);await capture('234-today-after-exhaustion');
      await fixture('today',true);await tap('resume-draw');
      assert.equal(await page.evaluate(()=>rolesPreview.game.store.state.adBusy),true);
      assert.ok(await page.evaluate(()=>rolesPreview.game.store.state.adMock));await capture('235-first-tap-video');
      await page.evaluate(()=>rolesPreview.game.store.cancelAdMock());await page.clock.runFor(50);
      await fixture('fusion');await page.evaluate(()=>rolesPreview.game.store.selectFusionRole('muse'));await page.clock.runFor(350);
      const geometry=await page.evaluate(()=>{
        const {game,requireGame:r}=rolesPreview,vp=r('js/env.js').viewport(),out=r('js/render.js').renderFusion(vp,game.store.state);
        return {available:r('js/layout.js').contentH(vp),bottom:r('js/layout.js').contentBottom(vp),zones:out.zones,frameWidth:document.querySelector('.phone-frame').getBoundingClientRect().width};
      });
      if(!touch)assert.ok(geometry.frameWidth<=420);
      const card=geometry.zones.find(z=>z.id==='fusion-card');assert.ok(card.rect.h>=(geometry.available>=350?140:60));
      for(const id of ['fuse-holo','fuse-effect','fusion-get-cards'])assert.ok(geometry.zones.find(z=>z.id===id).rect.y+geometry.zones.find(z=>z.id===id).rect.h<=geometry.bottom-8);
      await capture('236-237-empty-fusion');await tap('fuse-holo','fusion');
      assert.match(await page.evaluate(()=>rolesPreview.game.store.state.confirmModal.message),/普卡/);await capture('236-plain-shortage');
      await fixture();await page.evaluate(()=>rolesPreview.requireGame('js/today-card.js').flip());await page.clock.runFor(650);await capture('238-back-return-hint');
      await tap('share-card');assert.ok(await page.evaluate(()=>rolesPreview.game.store.state.sharePreview));
      await fixture();await page.evaluate(()=>{
        const {game}=rolesPreview,s=game.store.state;s.revealDraws=[s.draw,s.draw];s.revealIndex=1;s.anim={kind:'reveal',at:Date.now()-1000};game.render();
      });await capture('238-reveal-action-group');await tap('share-card','pack');assert.ok(await page.evaluate(()=>rolesPreview.game.store.state.sharePreview));
      await fixture();const p=await point('today-card');let client;
      if(touch){client=await context.newCDPSession(page);await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:7}]});}
      else{await page.mouse.move(p.x,p.y);await page.mouse.down();}
      await page.clock.runFor(150);
      const glare=await page.evaluate(()=>rolesPreview.requireGame('js/today-card.js').snapshot());
      assert.ok(glare.glareAlpha>=.2);assert.equal(glare.holoMaterial,false);await capture('239-plain-held-glare');
      if(touch){await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await client.detach();}else await page.mouse.up();
      await page.clock.runFor(650);assert.equal(await page.evaluate(()=>rolesPreview.requireGame('js/today-card.js').snapshot().glareAlpha),0);
      assert.deepEqual(errors,[]);results.push({label,geometry,glare:glare.glareAlpha,errors});await context.close();
      console.log(label+': #234–239 passed');
    }
    await fs.writeFile(path.join(OUT,'browser-verification.json'),JSON.stringify({buildVer:manifest.buildVer,results},null,2));
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
