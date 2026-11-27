/** Drives the actual production Canvas preview through opening, reveal, hover and touch. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright-core');
const {browserExecutable}=require('./build-pag-template.cjs');
const {build}=require('./build-web.cjs'),{createServer}=require('./serve-web.cjs');
const OUT=path.join(__dirname,'.web-preview');
async function point(page,x,y) {return page.evaluate(({x,y})=>{const r=document.querySelector('#game').getBoundingClientRect();return {x:r.left+x*r.width/375,y:r.top+y*r.width/375};},{x,y});}
async function pose(page) {return page.evaluate(()=>rolesPreview.requireGame('js/today-card.js').snapshot());}
async function tap(page,p,touch) {
  if(touch)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);
  await page.clock.runFor(32);
}
async function start(page,p,touch) {
  if(touch)await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});
  else {await page.mouse.move(p.x,p.y);await page.mouse.down();}
}
async function move(page,p,touch) {
  if(touch)await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...p,id:1}]});
  else await page.mouse.move(p.x,p.y);
}
async function end(page,touch,canceled=false) {
  if(touch)await touch.send('Input.dispatchTouchEvent',{type:canceled?'touchCancel':'touchEnd',touchPoints:[]});
  else await page.mouse.up();
}
async function clickPackZone(page,id,touch) {
  const r=await page.evaluate(id=>{const {requireGame,game}=rolesPreview;const zone=requireGame('js/packview.js').render(requireGame('js/env.js').viewport(),game.store.state).zones.find(z=>z.id===id);if(!zone)throw Error('Missing zone '+id);return zone.rect;},id);
  await tap(page,await point(page,r.x+r.w/2,r.y+r.h/2),touch);
}
async function openCard(page,touch) {
  await clickPackZone(page,'series',touch);await page.clock.runFor(800);
  await page.evaluate(()=>rolesPreview.requireGame('js/pag-tear.js').settled());
  const r=await page.evaluate(()=>{const {requireGame}=rolesPreview;return requireGame('js/pack.js').tearRect(requireGame('js/layout.js').contentTop(requireGame('js/env.js').viewport()));});
  await start(page,await point(page,r.x+20,r.y+r.h/2),touch);
  await move(page,await point(page,r.x+185,r.y+r.h/2),touch);await end(page,touch);
  await page.clock.runFor(2400);assert.equal(await page.evaluate(()=>rolesPreview.game.store.stage()),'ring');
  for(let i=0;i<3;i++) {
    const p=await page.evaluate(()=>{
      const {requireGame,game}=rolesPreview,s=game.store.state,vp=requireGame('js/env.js').viewport();
      const pv=requireGame('js/packview.js'),pack=requireGame('js/pack.js'),layout=requireGame('js/layout.js');
      const ring=pack.ring(s.offer.length,pv.spinOf(s),layout.contentTop(vp));
      for(let j=ring.length-1;j>=0;j--){const r=ring[j],id=pv.hitRing(vp,s,r.x,r.y);if(id&&!s.picked.includes(id))return r;}
      throw Error('No unpicked ring card');
    });
    await tap(page,await point(page,p.x,p.y),touch);await page.clock.runFor(480);
  }
  await page.clock.runFor(1200);await clickPackZone(page,'slot',touch);
  await page.evaluate(()=>rolesPreview.requireGame('js/pag-reveal.js').settled());
  await clickPackZone(page,'confirm-pick',touch);
  assert.equal(await page.evaluate(()=>rolesPreview.game.store.stage()),'reveal');
  const reveal=await pose(page);assert.equal(reveal.holo.enabled,false);assert.equal(reveal.holo.holoOpacity,0);
  await page.screenshot({path:path.join(OUT,'holo-'+(touch?'touch':'mouse')+'-reveal.png')});
  await page.clock.runFor(1100);await page.evaluate(()=>rolesPreview.requireGame('js/pag-reveal.js').settled());
  await page.clock.runFor(300);assert.equal(await page.evaluate(()=>rolesPreview.game.store.stage()),'');
  assert.equal((await pose(page)).holo.enabled,true);
}
async function run(browser,base,options) {
  const context=await browser.newContext({viewport:options.fallback?{width:320,height:568}:options.touch?{width:375,height:667}:{width:1050,height:900},deviceScaleFactor:2,isMobile:Boolean(options.touch),hasTouch:Boolean(options.touch)});
  if(options.fallback)await context.addInitScript(()=>{
    Object.defineProperty(globalThis,'WebAssembly',{value:undefined,configurable:true});
    for(const type of [globalThis.CanvasRenderingContext2D,globalThis.OffscreenCanvasRenderingContext2D])if(type){
      const d=Object.getOwnPropertyDescriptor(type.prototype,'globalCompositeOperation');
      Object.defineProperty(type.prototype,'globalCompositeOperation',{...d,set(v){if(v!=='overlay'&&v!=='soft-light')d.set.call(this,v);}});
    }
  });
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-11-27T15:00:00+08:00')});
  await page.clock.pauseAt(new Date('2026-11-27T15:00:01+08:00'));
  await page.goto(base,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>globalThis.rolesPreview?.game.store.state.status==='ready');
  await page.clock.runFor(300);
  const touch=options.touch?await context.newCDPSession(page):null;
  await openCard(page,touch);
  const r=await page.evaluate(()=>rolesPreview.requireGame('js/today-card.js').rect(rolesPreview.requireGame('js/env.js').viewport()));
  const center=await point(page,r.x+r.w/2,r.y+r.h/2),left=await point(page,r.x+r.w*.24,r.y+r.h*.24),right=await point(page,r.x+r.w*.76,r.y+r.h*.76);
  const name=options.fallback?'fallback':options.touch?'touch':'mouse';
  await page.screenshot({path:path.join(OUT,'holo-'+name+'-idle.png')});
  if(touch)await start(page,center,touch);
  await move(page,left,touch);await page.clock.runFor(200);
  const a=await pose(page);assert.ok(a.holo.tiltY<0&&a.holo.tiltX>0);
  await page.screenshot({path:path.join(OUT,'holo-'+name+'-left.png')});
  await move(page,right,touch);await page.clock.runFor(200);
  const b=await pose(page);assert.ok(b.holo.tiltY>0&&b.holo.tiltX<0);
  assert.ok(Math.abs(a.holo.holoAngle-b.holo.holoAngle)>1);
  assert.ok(Math.abs(b.holo.tiltY)<=12&&Math.abs(b.holo.tiltX)<=12);
  assert.ok(b.holo.glareX>.5&&b.holo.glareY>.5);
  await page.screenshot({path:path.join(OUT,'holo-'+name+'-right.png')});
  await page.clock.runFor(800);const held=await pose(page);await page.clock.runFor(400);
  assert.equal((await pose(page)).holo.holoAngle,held.holo.holoAngle,'Held hue does not spin');
  if(touch)await end(page,touch);else await move(page,await point(page,10,100),null);
  await page.clock.runFor(210);const mid=await pose(page);assert.ok(Math.abs(mid.holo.tiltY)<Math.abs(held.holo.tiltY)&&mid.holo.tiltY!==0);
  await page.clock.runFor(240);const neutral=await pose(page);assert.equal(neutral.holo.tiltY,0);assert.equal(neutral.holo.holoOpacity,0);assert.equal(neutral.busy,false);
  // A card-origin drag exits once; moving back inside during the same drag cannot reactivate it.
  await start(page,center,touch);await move(page,right,touch);await page.clock.runFor(100);
  await move(page,await point(page,10,100),touch);await move(page,left,touch);await page.clock.runFor(450);
  assert.equal((await pose(page)).holo.active,false);assert.equal((await pose(page)).holo.tiltY,0);
  await end(page,touch);await page.clock.runFor(450);assert.equal((await pose(page)).back,false);
  if(touch) {
    await start(page,center,touch);await move(page,right,touch);await page.clock.runFor(160);
    await end(page,touch,true);await page.clock.runFor(450);
    assert.equal((await pose(page)).holo.tiltY,0);assert.equal((await pose(page)).back,false);
  }
  await tap(page,center,touch);await page.clock.runFor(450);assert.equal((await pose(page)).back,true);
  await page.screenshot({path:path.join(OUT,'holo-'+name+'-back.png')});
  await tap(page,center,touch);await page.clock.runFor(450);assert.equal((await pose(page)).back,false);
  // Simulate dropped display frames in the adapter, without changing the production animation clock.
  await page.evaluate(()=>{
    const env=rolesPreview.requireGame('js/env.js');env.__holoRequest=env.requestFrame;
    env.requestFrame=(callback,canvas)=>env.__holoRequest(()=>env.__holoRequest(callback,canvas),canvas);
  });
  if(touch)await start(page,center,touch);
  for(let i=0;i<100;i++){await move(page,i%2?left:right,touch);await page.clock.runFor(34);}
  await page.evaluate(()=>{const env=rolesPreview.requireGame('js/env.js');env.requestFrame=env.__holoRequest;});
  const reduced=await pose(page);assert.equal(reduced.holo.quality,'reduced');assert.ok(reduced.holo.holoOpacity>0);
  const mesh=await page.evaluate(()=>{
    const c=rolesPreview.requireGame('js/draw.js').getCtx(),original=c.drawImage;let calls=0;
    c.drawImage=function(...args){calls++;return original.apply(this,args);};
    try{rolesPreview.game.render();}finally{c.drawImage=original;}
    return calls;
  });
  assert.ok(mesh<30,'Low-quality uses one coarse projected surface, not four full meshes');
  await page.screenshot({path:path.join(OUT,'holo-'+name+'-reduced.png')});
  if(touch)await end(page,touch);else await move(page,await point(page,10,100),null);
  await page.clock.runFor(500);
  const stable=await page.evaluate(()=>document.querySelector('#game').toDataURL());
  await page.clock.runFor(600);assert.equal(await page.evaluate(()=>document.querySelector('#game').toDataURL()),stable,'Idle card does not flash');
  assert.deepEqual(errors,[]);
  const result={input:name,role:await page.evaluate(()=>rolesPreview.game.store.state.draw.role.id),left:a.holo,right:b.holo,returned:neutral.holo,reduced:reduced.holo,mainDraws:mesh,errors};
  await context.close();return result;
}
(async()=>{
  if(!process.argv.includes('--no-build'))await build();await fs.mkdir(OUT,{recursive:true});
  const server=createServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});let browser;
  try{
    browser=await chromium.launch({executablePath:await browserExecutable(),headless:true,args:['--use-angle=d3d11']});
    const results=[],base='http://127.0.0.1:'+server.address().port;
    for(const options of [{},{touch:true},{touch:true,fallback:true}])results.push(await run(browser,base,options));
    await fs.writeFile(path.join(OUT,'holo-verification.json'),JSON.stringify({verifiedAt:new Date().toISOString(),results},null,2));
    console.log(JSON.stringify({passed:results.length,cases:results.map(r=>({input:r.input,quality:r.reduced.quality,mainDraws:r.mainDraws,errors:r.errors}))},null,2));
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
