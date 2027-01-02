/** #237/#239 production preview: actual CSS width, pointer holds and face-preserving release. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright-core');
const {createServer}=require('./serve-web.cjs'),{requestLocal}=require('./test-http.cjs');
const OUT=path.resolve(__dirname,'../docs/v178');
async function main() {
  await fs.mkdir(OUT,{recursive:true});
  const manifest=JSON.parse(await fs.readFile(path.resolve(__dirname,'../web/dist/manifest.json'),'utf8'));
  assert.equal(manifest.buildTag,'v178');
  const executablePath=process.env.PAG_BROWSER||'/opt/hatch/bin/hatch-chromium-sandbox';
  const args=['--enable-unsafe-swiftshader','--disable-crashpad-for-testing'];
  if(/meta-chromium|hatch-chromium/.test(executablePath)) {
    const policy='/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file='+policy,'--hatch-webgl-allowed-domains-sha256='+crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  const browser=await chromium.launch({executablePath,headless:true,args,chromiumSandbox:executablePath.includes('hatch-chromium-sandbox')});
  const server=createServer(),results=[];
  try {
    for(const [label,width,height,touch] of [['desktop-edge',900,900,false],['desktop',1280,900,false],
      ['desktop-large',1920,1080,false],['phone',390,844,true],['short',375,568,true]]) {
      const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:2,isMobile:touch,hasTouch:touch});
      const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
      await page.clock.install({time:new Date('2027-01-02T04:00:00Z')});
      await page.route('http://v178-preview.test/**',async route=>{
        const u=new URL(route.request().url()),res=await requestLocal(server,u.pathname+u.search);
        await route.fulfill({status:res.status,headers:Object.fromEntries([...res.headers].filter(([k])=>!['content-length','content-encoding'].includes(k))),body:Buffer.from(await res.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**',route=>route.abort());
      await page.goto('http://v178-preview.test/',{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>globalThis.rolesPreview?.game.store.state.status==='ready');
      assert.equal(await page.locator('#build-tag').textContent(),'v178 · 18卡');
      const capture=name=>page.screenshot({path:path.join(OUT,label+'-browser-'+name+'.png')});
      const fixture=async tab=>{
        await page.evaluate(tab=>{
          const {game,requireGame:r}=rolesPreview,roles=r('js/catalog.js').roles(),draw={role:roles.find(c=>c.id==='muse'),date:'2027-01-02',tasks:[]};
          Object.assign(game.store.state,{status:'ready',tab,date:draw.date,draw,drawsToday:[draw],activeDrawIndex:0,inPackFlow:false,
            anim:{kind:''},scroll:0,scrollMax:0,selected:null,sharePreview:null,confirmModal:null,adBusy:false,adMock:null,
            collectionFilter:'all',collectionQuery:'',fusionCelebration:null,revealDraws:[],revealSummaryDraws:[],pack3dActive:false,offer:roles.slice(0,9),
            collection:{loading:false,cards:roles.map(c=>({...c,owned:false,times:0}))},fusion:{version:1,roles:{}},
            quota:{base:1,cap:3,used:3,remaining:0,adGrants:2,adMax:2}});
          r('js/today-card.js').reset();game.store.emit();game.render();
        },tab);await page.clock.runFor(700);
      };
      await fixture('fusion');
      const geometry=await page.evaluate(()=>{
        const {game,requireGame:r}=rolesPreview,vp=r('js/env.js').viewport();
        return {viewport:vp,frame:document.querySelector('.phone-frame').getBoundingClientRect().toJSON(),
          zones:r('js/render.js').renderFusion(vp,game.store.state).zones};
      });
      if(!touch) {
        assert.ok(geometry.frame.width>=width-50);assert.ok(geometry.viewport.width>=width-52);
        assert.ok(geometry.zones.find(z=>z.id==='fusion-card').rect.h>=300);
        assert.ok(geometry.zones.find(z=>z.id==='fuse-holo').rect.x>=geometry.viewport.width/2);
      }
      await capture('237-empty-fusion');
      await fixture('today');await capture('237-today');
      await page.evaluate(()=>rolesPreview.game.store.openConfirm({title:'重新开始',message:'清空当前记录，重新开始？',confirmText:'确认清空',cancelText:'取消'}));
      await page.clock.runFor(500);await capture('240-restart');
      const modal=await page.evaluate(()=>{const {game,requireGame:r}=rolesPreview,vp=r('js/env.js').viewport();return {vp,zones:r('js/render.js').renderConfirmModal(vp,game.store.state)};});
      assert.equal(modal.zones.find(z=>z.id==='confirm-backdrop').rect.w,modal.vp.width);
      await page.evaluate(()=>rolesPreview.game.store.resolveConfirm(false));
      await fixture('collection');
      await page.evaluate(()=>rolesPreview.game.store.setCollectionFilter('fusible'));
      await page.clock.runFor(500);await capture('247-empty-filter');
      for(const count of [1,2,3]){
        await fixture('today');await page.evaluate(count=>{const {game,requireGame:r}=rolesPreview,roles=r('js/catalog.js').roles();Object.assign(game.store.state,{inPackFlow:true,anim:{kind:'summary'},revealSummaryDraws:roles.slice(0,count).map(role=>({role,date:'2027-01-02'}))});game.store.emit();game.render();},count);
        await page.clock.runFor(700);await capture('248-summary-'+count);
      }
      for(const roleId of ['muse','psycheeros']){
        await fixture('today');await page.evaluate(id=>{const {game,requireGame:r}=rolesPreview;game.store.openSharePreview(r('js/catalog.js').roles().find(c=>c.id===id),'2027-01-02');},roleId);
        await page.clock.runFor(700);await capture('245-share-'+roleId);
        await page.evaluate(()=>{const {game}=rolesPreview;game.store.state.sharePreview.scroll=game.store.state.sharePreview.scrollMax;game.render();});await capture('245-share-'+roleId+'-end');
      }
      for(const surface of ['today','sheet','viewer']) {
        await fixture('today');
        if(surface!=='today') {
          await page.evaluate(surface=>{
            const {game,requireGame:r}=rolesPreview,c=game.store.state.collection.cards.find(c=>c.id==='muse');
            c.owned=true;c.times=1;game.store.selectCard(c);game.render();
            if(surface==='viewer')r('js/render.js').cardViewer.open(game.store.state);
            game.render();
          },surface);await page.clock.runFor(700);
        }
        const controller=()=>page.evaluate(surface=>{
          const r=rolesPreview.requireGame;return(surface==='today'?r('js/today-card.js'):r('js/render.js')[surface==='viewer'?'cardViewer':'sheetHolo']).snapshot();
        },surface);
        const point=await page.evaluate(surface=>{
          const {game,requireGame:r}=rolesPreview,vp=r('js/env.js').viewport(),v=r('js/render.js');
          const rect=surface==='today'?r('js/today-card.js').render(vp,game.store.state).zones.find(z=>z.id==='today-card').rect:
            v[surface==='viewer'?'cardViewer':'sheetHolo'].rect(vp);
          const b=game.canvas.getBoundingClientRect(),k=r('js/env.js').scale();
          return{x:b.x+(rect.x+rect.w/2)*k,y:b.y+(rect.y+rect.h/2)*k};
        },surface);
        await capture('239-'+surface+'-idle');
        if(surface==='sheet'){
          await page.evaluate(()=>{const {game,requireGame:r}=rolesPreview,m=r('js/render.js').sheetMetricsFor(r('js/env.js').viewport(),game.store.state);game.store.state.sheetScroll=Math.max(0,m.actionRowBottom-m.bodyBottom+4);game.render();});
          await page.clock.runFor(300);await capture('244-story-action');
          await page.evaluate(()=>{const {game,requireGame:r}=rolesPreview,m=r('js/render.js').sheetMetricsFor(r('js/env.js').viewport(),game.store.state);game.store.state.sheetScroll=m.storyScrollStart+.65*(m.storyScrollEnd-m.storyScrollStart);game.render();});
          await capture('222-story-65');
          await page.evaluate(()=>{const {game}=rolesPreview,c=game.store.state.selected;game.store.closeSelected();game.store.selectCard(c);game.store.openSheetStory(0);game.render();});await page.clock.runFor(300);await capture('222-story-reopened');
          assert.ok(await page.evaluate(()=>rolesPreview.game.store.state.storyBookmarks.muse.progress>=.64));
          await page.evaluate(()=>{const {game}=rolesPreview;game.store.returnToSheetDetail();game.store.state.sheetScroll=0;game.render();});await page.clock.runFor(700);
        }
        let client;
        if(touch) {client=await context.newCDPSession(page);await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:7}]});}
        else {await page.mouse.move(point.x,point.y);await page.mouse.down();}
        await page.clock.runFor(700);
        const held=await controller();assert.ok(held.glareAlpha>=.4);assert.equal(held.holoMaterial,false);
        await capture('239-'+surface+'-held');
        if(touch) {await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await client.detach();}
        else await page.mouse.up();
        await page.clock.runFor(700);
        const released=await controller();assert.equal(released.glareAlpha,0);assert.equal(released.back,false);
        if(surface==='sheet')assert.equal(await page.evaluate(()=>rolesPreview.requireGame('js/render.js').cardViewer.isOpen()),false);
        await capture('239-'+surface+'-released');
        if(touch)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
        await page.clock.runFor(700);
        if(surface==='sheet')assert.equal(await page.evaluate(()=>rolesPreview.requireGame('js/render.js').cardViewer.isOpen()),true);
        else assert.equal((await controller()).back,true);
      }
      assert.deepEqual(errors,[]);results.push({label,geometry,errors});await context.close();console.log(label+': #237/#239 passed');
    }
    await fs.writeFile(path.join(OUT,'browser-verification.json'),JSON.stringify({buildVer:manifest.buildVer,results},null,2));
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
