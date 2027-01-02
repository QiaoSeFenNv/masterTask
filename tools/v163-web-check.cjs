/** Cold portraits through three real horizontal tears, then Pothos story/motto. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const OUT = path.resolve(__dirname, '../docs/v163');
async function checkArtifact(manifest) {
  const dist = path.resolve(__dirname, '../web/dist');
  const source = await fs.readFile(path.join(dist,manifest.bundleFile),'utf8');
  assert.equal(crypto.createHash('sha256').update(source).digest('hex'),manifest.bundleSha256);
  const {createPreviewAPI} = await import(require('node:url').pathToFileURL(path.join(dist,manifest.runtimeFiles['preview-api.js'])).href);
  const results=[];
  for(const height of [812,568,812]) {
    const req=require('node:vm').runInNewContext(source.replace('export function requireGame','function requireGame')+'\nrequireGame;',
      {setTimeout,clearTimeout,console});
    const memory=new Map(),requests=[],texts=[],images=[],stack=[],roles=req('data/roles.js').roles;
    const preview=createPreviewAPI(roles,{getToday:()=> '2027-01-02',storage:{
      getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}});
    const ctx=new Proxy({globalAlpha:1,save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()??1;},
      measureText:s=>({width:String(s).length*12.5}),createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),
      fillText(s){texts.push({text:String(s),alpha:this.globalAlpha});},drawImage(img){images.push({img,alpha:this.globalAlpha});}},
      {get:(o,k)=>k in o?o[k]:()=>{}});
    const canvas={width:750,height:height*2,getContext:()=>ctx},env=req('js/env.js');
    const info=()=>({windowWidth:375,windowHeight:height,pixelRatio:2,safeArea:{top:20,bottom:height}});
    env.setWx({getWindowInfo:info,getSystemInfoSync:info,createCanvas:()=>canvas,
      createImage(){const img={width:768,height:1152};Object.defineProperty(img,'src',{set(src){img.source=src;requests.push(img);}});return img;},
      getStorageSync:k=>memory.get(k)||'',setStorageSync:(k,v)=>memory.set(k,v),removeStorageSync:k=>memory.delete(k),
      login:o=>o.success({code:'v163-built-artifact'}),request:o=>queueMicrotask(()=>o.success(preview.request(o.method,o.url,o.data)))});
    env.refreshMetrics();
    const app=req('js/app.js'),store=req('js/store.js'),view=req('js/packview.js'),animation=req('js/animation.js');
    app.setCanvas(canvas);await store.loadToday({nowDate:'2027-01-02'});
    while(store.state.quota.remaining<3) await store.watchAdForQuota({mockDelayMs:0});
    store.chooseSeries('joy');store.choosePack(0);store.enterTear();
    const packet=req('js/pack.js').tearRect(req('js/layout.js').contentTop(env.viewport()),env.viewport());
    store.swipeTear(packet.w*.86);assert.ok(store.state.anim.doneAt);
    const draws=await store.completeTear();assert.equal(draws.length,3);
    draws.forEach((d,i)=>{d.role=roles.find(r=>r.id===['chronos','hebe','pothos'][i]);});
    const seen=[];
    for(let i=0;i<3;i++){
      let at=store.state.anim.at;
      texts.length=0;app.render(at+5000);
      assert.equal(store.state.revealIndex,i);assert.equal(view.revealReady(store.state),false);
      assert.ok(!texts.some(p=>p.alpha>.001&&(p.text.startsWith('今天你是')||p.text==='下一张'||p.text==='去今日')));
      const img=requests.find(img=>img.source.endsWith(req('js/config.js').CARD_FILES[draws[i].role.id]));assert.ok(img);img.onload();
      app.render(at+5100);at=store.state.anim.at;texts.length=0;images.length=0;app.render(at+700);
      assert.ok(images.some(p=>p.img===img&&p.alpha>.9));assert.equal(view.revealReady(store.state),true);
      assert.ok(texts.some(p=>p.text==='今天你是'+draws[i].role.name&&p.alpha>.9));seen.push(draws[i].role.id);
      animation.withTime(at+700,()=>{const z=view.render(env.viewport(),store.state).zones.find(z=>z.id==='reveal-continue');
        app.dispatch(z.rect.x+z.rect.w/2,z.rect.y+z.rect.h/2);});
    }
    assert.equal(store.stage(),'');assert.equal(store.state.quota.remaining,0);
    const stories=roles.map(role=>({id:role.id,roleId:req('js/story.js').storyForRole(role.id)?.roleId}));
    assert.equal(stories.length,18);assert.ok(stories.every(s=>s.id===s.roleId));
    store.selectCard({...roles.find(r=>r.id==='pothos'),owned:true,times:1});store.toggleSheetIntro();
    const m=req('js/render.js').sheetMetricsFor(env.viewport(),store.state);
    assert.equal(m.unlock.totalCount,3);assert.equal(m.hasStoryJump,true);
    assert.ok(m.mottoStart+22+(m.mottoLayout.lines.length-1)*19-m.sheetScroll<=m.bodyBottom-2);
    results.push({height,seen,stories,remaining:store.state.quota.remaining,mottoVisible:true});
  }
  await fs.writeFile(path.join(OUT,'artifact-verification.json'),JSON.stringify({buildVer:manifest.buildVer,
    bundleSha256:manifest.bundleSha256,sourceSnapshot:manifest.sourceSnapshot,visualVerified:false,results},null,2)+'\n');
  console.log('Built artifact: three tears, delayed portraits for all three cards, 18 stories and Pothos motto passed');
}
async function check() {
  await fs.mkdir(OUT, {recursive: true});
  const manifest = JSON.parse(await fs.readFile(path.resolve(__dirname, '../web/dist/manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v163');
  await checkArtifact(manifest);
  if(process.argv.includes('--no-browser')) return;
  const executablePath = process.env.PAG_BROWSER || '/opt/meta-chromium/chrome';
  const args = ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-crashpad-for-testing'];
  if (executablePath === '/opt/meta-chromium/chrome') {
    const policy = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
    args.push('--hatch-webgl-allowed-domains-file=' + policy,
      '--hatch-webgl-allowed-domains-sha256=' + crypto.createHash('sha256').update(await fs.readFile(policy)).digest('hex'));
  }
  const browser = await chromium.launch({executablePath, headless: true, args}), server = createServer(), results = [];
  try {
    for (const [round,width,height,reduced] of [[1,390,844,false],[2,320,568,false],[3,390,844,true]]) {
      const context = await browser.newContext({viewport:{width,height},deviceScaleFactor:2,isMobile:true,hasTouch:true,
        reducedMotion:reduced?'reduce':'no-preference'});
      const page = await context.newPage(), errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.clock.install({time:new Date('2027-01-02T04:00:00Z')});
      let release, held=true, portraitRequests=0;
      const pending = new Promise(resolve=>{release=resolve;});
      await page.route('http://v163-preview.test/**',async route=>{
        const url=new URL(route.request().url());
        if(url.pathname.includes('/cards/greek18-v156/')) { portraitRequests++; if(held) await pending; }
        const response=await requestLocal(server,url.pathname+url.search);
        await route.fulfill({status:response.status,
          headers:Object.fromEntries([...response.headers].filter(([k])=>!['content-length','content-encoding'].includes(k))),
          body:Buffer.from(await response.arrayBuffer())});
      });
      await page.route('https://roles-api.keyseek.online/**',route=>route.abort());
      await page.goto('http://v163-preview.test/');
      await page.waitForFunction(()=>globalThis.rolesPreview?.game.store.state.status==='ready');
      assert.equal(await page.evaluate(()=>rolesPreview.buildVer),manifest.buildVer);
      // Real draw requests/quota, with deterministic role copy in this test transport.
      await page.evaluate(async()=>{
        const {game,requireGame:r}=rolesPreview,store=game.store,api=r('js/api.js'),post=api.post;
        globalThis.drawRequests163=0;
        api.post=function(url,...args){
          if(url!=='/api/draw') return post.call(this,url,...args);
          const id=['chronos','hebe','pothos'][drawRequests163++];
          return post.call(this,url,...args).then(d=>({...d,role:r('data/roles.js').roles.find(role=>role.id===id)}));
        };
        while(store.state.quota.remaining<3) await store.watchAdForQuota({mockDelayMs:0});
        store.chooseSeries('joy');store.choosePack(0);store.enterTear();game.render();
      });
      const point=(x,y)=>page.evaluate(({x,y})=>{
        const b=document.querySelector('#game').getBoundingClientRect();
        return {x:b.left+x*b.width/375,y:b.top+y*b.width/375};
      },{x,y});
      const packet=await page.evaluate(()=>{
        const r=rolesPreview.requireGame,vp=r('js/env.js').viewport();
        return r('js/pack.js').tearRect(r('js/layout.js').contentTop(vp),vp);
      });
      const start=await point(packet.x+8,packet.y+packet.h/2),end=await point(packet.x+8+packet.w*.86,packet.y+packet.h/2);
      const cdp=await context.newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...start,id:1}]});
      for(let step=1;step<=8;step++) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',
        touchPoints:[{x:start.x+(end.x-start.x)*step/8,y:start.y,id:1}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await page.clock.runFor(3500);
      await page.waitForFunction(()=>rolesPreview.game.store.stage()==='reveal');
      await page.clock.runFor(5000);
      const waiting=await page.evaluate(()=>{
        const {game,requireGame:r}=rolesPreview,s=game.store.state,v=r('js/packview.js');game.render();
        return {index:s.revealIndex,role:s.draw.role.id,ready:v.revealReady(s),remaining:s.quota.remaining,
          count:s.revealDraws.length,requests:drawRequests163,zones:v.render(r('js/env.js').viewport(),s).zones.map(z=>z.id)};
      });
      assert.equal(waiting.index,0);assert.equal(waiting.role,'chronos');assert.equal(waiting.ready,false);
      assert.equal(waiting.count,3);assert.equal(waiting.remaining,0);assert.equal(waiting.requests,3);
      assert.ok(!waiting.zones.includes('reveal-continue'));
      await page.screenshot({path:path.join(OUT,round+'-cold-art-wait.png')});
      held=false;release();
      await page.waitForFunction(()=>rolesPreview.requireGame('js/assets.js').peekRole('chronos'));
      await page.evaluate(()=>rolesPreview.game.render());await page.clock.runFor(800);
      const seen=[];
      for(let index=0;index<3;index++){
        const frame=await page.evaluate(()=>{
          const {game,requireGame:r}=rolesPreview,s=game.store.state,v=r('js/packview.js');game.render();
          return {index:s.revealIndex,role:s.draw.role.id,ready:v.revealReady(s),
            rect:v.render(r('js/env.js').viewport(),s).zones.find(z=>z.id==='reveal-continue')?.rect};
        });
        assert.equal(frame.index,index);assert.equal(frame.ready,true);seen.push(frame.role);
        await page.screenshot({path:path.join(OUT,round+'-front-'+(index+1)+'.png')});
        const p=await point(frame.rect.x+frame.rect.w/2,frame.rect.y+frame.rect.h/2);
        await page.touchscreen.tap(p.x,p.y);await page.clock.runFor(800);
      }
      assert.deepEqual(seen,['chronos','hebe','pothos']);
      assert.equal(await page.evaluate(()=>rolesPreview.game.store.stage()),'');
      await page.evaluate(async()=>{
        const {game}=rolesPreview,store=game.store;store.setTab('collection');await store.loadCollection();
        store.selectCard({...store.state.collection.cards.find(c=>c.id==='pothos'),owned:true,times:1});game.render();
      });
      const tapSheet=async id=>{
        const rect=await page.evaluate(id=>{
          const {game,requireGame:r}=rolesPreview;
          return r('js/render.js').renderSheet(r('js/env.js').viewport(),game.store.state).find(z=>z.id===id)?.rect;
        },id);
        assert.ok(rect,id);const p=await point(rect.x+rect.w/2,rect.y+rect.h/2);
        await page.touchscreen.tap(p.x,p.y);await page.clock.runFor(100);
      };
      await tapSheet('sheet-intro-toggle');
      const expanded=await page.evaluate(()=>{
        const {game,requireGame:r}=rolesPreview,s=game.store.state;game.render();
        const m=r('js/render.js').sheetMetricsFor(r('js/env.js').viewport(),s);
        return {expanded:s.sheetIntroExpanded,chapters:m.unlock.totalCount,scroll:m.sheetScroll,
          mottoVisible:m.mottoStart+22+(m.mottoLayout.lines.length-1)*19-m.sheetScroll<=m.bodyBottom-2};
      });
      assert.equal(expanded.expanded,true);assert.equal(expanded.chapters,3);assert.equal(expanded.mottoVisible,true);
      await page.screenshot({path:path.join(OUT,round+'-pothos-expanded-motto.png')});
      await tapSheet('sheet-story-jump');await page.screenshot({path:path.join(OUT,round+'-pothos-story.png')});
      const stories=await page.evaluate(()=>{
        const r=rolesPreview.requireGame;
        return r('data/roles.js').roles.map(role=>({id:role.id,story:r('js/story.js').storyForRole(role.id)?.roleId}));
      });
      assert.equal(stories.length,18);assert.ok(stories.every(s=>s.id===s.story));assert.deepEqual(errors,[]);
      results.push({round,width,height,reduced,waiting,seen,expanded,stories,portraitRequests,errors});
      await context.close();
      console.log('Round '+round+': cold art, three real-touch reveals, Pothos motto/story passed');
    }
    await fs.writeFile(path.join(OUT,'browser-verification.json'),JSON.stringify({buildVer:manifest.buildVer,
      sourceSnapshot:manifest.sourceSnapshot,verifiedAt:new Date().toISOString(),results},null,2)+'\n');
  } finally {await browser.close();}
}
check().catch(error=>{console.error(error);process.exitCode=1;});
