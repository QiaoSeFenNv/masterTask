const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {createController}=require('../game/js/pag-tear.js');
const pack=require('../game/js/pack.js'),spec=require('../game/js/pag-tear-template.js');
const joy=pack.seriesOf('joy'),change={id:'change',top:'#e8f4fd',mid:'#b8d9f7',bottom:'#8cb8e8',accent:'#8fc7ff'};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
function adapter(overrides={}){const created=[],destroyed=[],flushed=[];return {created,destroyed,flushed,supported:()=>true,preload:async()=>true,
  create:async series=>{const r={canvas:{series:series.id},durationMs:spec.durationMs,frameRate:spec.frameRate};created.push(r);return r;},
  destroy:r=>{if(r)destroyed.push(r);},flush:async(r,p)=>{flushed.push(p);},...overrides};}
test('tear is optional without WXWebAssembly, including preload and release',async()=>{
  const a=adapter({supported:()=>false}),c=createController(a);assert.equal(await c.preload(),false);assert.equal(await c.prepare(joy),false);
  assert.equal(c.begin(1,joy),'fallback');assert.equal(c.paint({drawImage(){}},1,joy,{x:0,y:0,w:375,h:500},.5),false);await c.release();assert.equal(a.created.length,0);
});
test('one warmed SDK and same-series preparation are reused; identical PAG frames are not flushed twice',async()=>{
  let preloads=0;const a=adapter({preload:async()=>{preloads++;}}),c=createController(a);await Promise.all([c.preload(),c.preload()]);
  await c.prepare(joy);await c.prepare(joy);assert.equal(c.begin(1,joy),'pag');
  for(const p of [0,.2,.201,.8]){c.seek(p);await c.settled();}assert.equal(preloads,1);assert.equal(a.created.length,1);assert.deepEqual(a.flushed,[26/132,105/132]);await c.release();
});
test('an in-flight flush is unique and release waits for it before freeing the surface',async()=>{
  const gate=deferred();let calls=0,active=0,max=0;const a=adapter({flush:async()=>{calls++;active++;max=Math.max(max,active);await gate.promise;active--;}}),c=createController(a);
  await c.prepare(joy);c.begin(1,joy);c.seek(.2);await tick();c.seek(.8);assert.equal(calls,1);
  const releasing=c.release();assert.equal(a.destroyed.length,0);gate.resolve();await releasing;assert.equal(max,1);assert.equal(a.destroyed.length,1);assert.equal(c.status().ready,false);
});
test('a stale joy packet cannot overwrite a newer change preparation',async()=>{
  const gate=deferred(),a=adapter(),normal=a.create;a.create=series=>series.id==='joy'?gate.promise:normal(series);const c=createController(a);
  const first=c.prepare(joy);await tick();const second=c.prepare(change);const stale={canvas:{series:'joy'},durationMs:spec.durationMs,frameRate:60};gate.resolve(stale);
  assert.equal(await first,false);assert.equal(await second,true);assert.ok(a.destroyed.includes(stale));const drawn=[];
  assert.equal(c.paint({drawImage:canvas=>drawn.push(canvas.series)},2,change,{x:0,y:0,w:375,h:500},0),true);assert.deepEqual(drawn,['change']);await c.release();
});
test('preparation arriving after the swipe keeps Canvas for that entire completion',async()=>{
  const gate=deferred(),a=adapter({create:()=>gate.promise}),c=createController(a);const preparing=c.prepare(joy);assert.equal(c.begin(11,joy),'fallback');
  gate.resolve({canvas:{},durationMs:spec.durationMs,frameRate:60});assert.equal(await preparing,true);assert.equal(c.begin(11,joy),'fallback');assert.equal(c.begin(12,joy),'pag');await c.release();
});
test('SDK or template preparation failure stays skippable by the same slow Canvas extraction',async()=>{
  const c=createController(adapter({create:async()=>{throw new Error('template failed');}}));assert.equal(await c.prepare(joy),false);assert.equal(c.begin(1,joy),'fallback');assert.match(c.status().error,/template failed/);await c.release();
});
test('a failed flush frees the resource and cannot restart PAG in the same completion',async()=>{
  const a=adapter({flush:async()=>{throw new Error('flush failed');}}),c=createController(a);await c.prepare(joy);c.begin(1,joy);c.seek(.4);await c.settled();await c.settled();
  assert.equal(c.status().mode,'fallback');assert.equal(c.status().ready,false);assert.equal(a.destroyed.length,1);assert.match(c.status().error,/flush failed/);
  await c.prepare(joy);assert.equal(c.begin(1,joy),'fallback');await c.release();assert.equal(a.destroyed.length,1);
});
test('background pause suppresses flush; resume samples the shared clock progress',async()=>{
  const a=adapter(),c=createController(a);await c.prepare(joy);c.begin(1,joy);c.pause();c.seek(.4);await c.settled();assert.deepEqual(a.flushed,[]);
  c.resume();c.seek(.75);await c.settled();assert.deepEqual(a.flushed,[99/132]);await c.release();
});
test('Canvas composition failure is a sticky fallback, including a queued flush',async()=>{
  const a=adapter(),c=createController(a);await c.prepare(joy);
  assert.equal(c.paint({drawImage(){throw new Error('canvas failed');}},1,joy,{x:0,y:0,w:375,h:500},.3),false);
  await c.settled();assert.equal(c.begin(1,joy),'fallback');assert.equal(a.destroyed.length,1);assert.match(c.status().error,/canvas failed/);await c.release();
});
test('tear-only packaging preserves bundled bytes and rejects a reveal contract or damaged PAG',async()=>{
  const {validate,packTearTemplate}=require('./pack-pag-tear.cjs'),bundled=require('../game/data/tear-pag.js'),data=Buffer.from(bundled.data,'base64');
  assert.equal(data.length,bundled.byteLength);assert.equal(crypto.createHash('sha256').update(data).digest('hex'),bundled.sha256);
  const temporary=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'roles-tear-pack-'));
  let packaged;
  try{await fs.writeFile(path.join(temporary,'package.json'),'{"type":"commonjs"}');await packTearTemplate(spec,data,temporary);packaged=require(path.join(temporary,'game/data/tear-pag.js'));}
  finally{const resolved=await fs.realpath(temporary),parent=await fs.realpath(require('node:os').tmpdir());
    assert.equal(path.dirname(resolved),parent);assert.ok(path.basename(resolved).startsWith('roles-tear-pack-'));await fs.rm(resolved,{recursive:true,force:true});}
  assert.deepEqual(Buffer.from(packaged.data,'base64'),data);
  assert.equal(packaged.sha256,crypto.createHash('sha256').update(data).digest('hex'));validate(spec,data);
  assert.throws(()=>validate({...spec,durationMs:1000},data),/2200ms/);assert.throws(()=>validate(spec,Buffer.from('bad PAG')),/unencrypted/);
  assert.ok(spec.textures.every(texture=>texture.name!=='card'),'No editable role face is required');
});

test('card backs emerge together as one cohesive centered stack strictly inside pouch mouth, then showcase thickness in Beat 2',()=>{
  const flight=require('../game/js/tear-flight.js'),cards=flight.plan(9);
  const born=p=>cards.filter(card=>flight.sample(card,p).opacity>0).length;
  // Tucked inside opening during initial tear-release beat (0..40ms), then all 9 emerge smoothly together.
  assert.deepEqual([born(0),born(.015),born(.04),born(.30)],[0,0,9,9]);
  assert.equal(new Set(cards.map(card=>card.slot.i)).size,9);
  for(const card of cards)assert.equal(flight.sample(card,card.start).opacity,0);
  // Beat 1: centered compact 3D deck thickness strictly inside pouch mouth width.
  const pkt=pack.tearRect(0,{width:375,height:812,safeTop:44,safeBottom:34});
  const backB1=flight.sample(cards[0],940/flight.DURATION_MS,pkt),frontB1=flight.sample(cards[cards.length-1],940/flight.DURATION_MS,pkt);
  const stackCenter=(frontB1.x+backB1.x)/2;
  assert.ok(Math.abs(stackCenter-(pkt.x+pkt.w/2))<1e-6,'cohesive deck stays horizontally centered inside pouch mouth');
  assert.ok(backB1.x-frontB1.x>=11&&backB1.x-frontB1.x<=16,'Beat 1 deck exposes proportionate right-side 9-card thickness inside mouth');
  assert.ok(frontB1.y-backB1.y>=8&&frontB1.y-backB1.y<=12,'Beat 1 deck exposes clean top-edge 9-card thickness');
  assert.ok(backB1.x+(backB1.scaleX*92)/2<=pkt.x+pkt.w-10,'card stack right edge stays well inside pouch right boundary');
  assert.ok(frontB1.x-(frontB1.scaleX*92)/2>=pkt.x+10,'card stack left edge stays well inside pouch left boundary');
  assert.ok(frontB1.stackStrength>0.9);
  // Beat 2: extended detached showcase tilt/yaw widens side thickness clearly after pouch fades.
  const backB2=flight.sample(cards[0],1240/flight.DURATION_MS,pkt),frontB2=flight.sample(cards[cards.length-1],1240/flight.DURATION_MS,pkt);
  assert.ok(frontB2.rotation<=-8,'Beat 2 tilts deck noticeably to show side thickness');
  assert.ok(backB2.x-frontB2.x>=24,'Beat 2 showcase yaw widens 9-card side thickness');
  assert.equal(flight.sample(cards[cards.length-1],1).stackStrength,0);
});
test('card flight rises monotonically behind the solid pouch and ends on the existing ring without a position cut',()=>{
  const flight=require('../game/js/tear-flight.js'),cards=flight.plan(9);
  for(const card of cards){
    const p=card.start+flight.SLIDE_MS/flight.DURATION_MS*.40,airborne=flight.sample(card,p),end=flight.sample(card,1),slot=card.slot;
    const startFrame=flight.sample(card,card.start);
    assert.ok(airborne.y<startFrame.y,'Cards rise monotonically straight up out of the open pouch mouth');
    assert.ok(Math.abs(end.x-slot.x)<1e-9 && Math.abs(end.y-slot.y)<1e-9);
    assert.ok(Math.abs(end.scaleX*92-slot.w*slot.scale*slot.wscale)<1e-9);
    assert.ok(Math.abs(end.scaleY*138-slot.h*slot.scale)<1e-9);
    assert.ok(Math.abs(end.rotation)<1e-9 && Math.abs(end.opacity-slot.alpha)<1e-9);
  }
});
test('spent wrapper stays solid through mid-slide, then converges and fades cleanly before bottom nav bar while original finish timings remain intact',()=>{
  const flight=require('../game/js/tear-flight.js');
  assert.equal(flight.packet(0).opacity,1);assert.equal(flight.packet(0).curl,0);assert.equal(flight.packet(0).flare,0);
  assert.ok(flight.packet(.08).curl>0.30 && flight.packet(.08).curl<0.70);
  assert.ok(flight.packet(.32).curl>=0.99 && flight.packet(.32).flare>=0.99);
  assert.equal(flight.packet(.30).opacity,1);
  assert.ok(flight.packet(.38).opacity>0.2 && flight.packet(.38).opacity<0.95);
  assert.ok(flight.packet(.50).drop<=115 && flight.packet(.50).opacity===0);
  assert.equal(flight.packet(1).opacity,0);
  assert.equal(pack.TEAR_SWIPE,150);assert.equal(pack.TEAR_FINISH_MS,480);assert.equal(spec.durationMs,2200);assert.equal(flight.DURATION_MS,2200);
});

test('a left gesture never paints a cached right-facing first frame, then reuses the same PAG resource',async()=>{
  const gate=deferred(),seen=[];let paints=0;
  const a=adapter({flush:async(r,p,direction)=>{seen.push({p,direction});await gate.promise;}}),c=createController(a);
  await c.prepare(joy);assert.equal(c.begin(50,joy,-1),'pag');
  const rect={x:0,y:0,w:375,h:500,direction:-1},ctx={drawImage(){paints++;}};
  assert.equal(c.paint(ctx,50,joy,rect,0),false);await tick();
  assert.equal(c.paint(ctx,50,joy,rect,0),false);assert.equal(paints,0);assert.deepEqual(seen,[{p:0,direction:-1}]);
  gate.resolve();await c.settled();assert.equal(c.paint(ctx,50,joy,rect,0),true);assert.equal(paints,1);assert.equal(a.created.length,1);
  await c.release();assert.equal(a.destroyed.length,1);
});
test('pouch seal and PAG clipping share the same upper opening, keeping the printed body intact',()=>{
  assert.equal(spec.packet.seam,require('../game/js/packet-surface.js').SEAM);
  assert.equal(spec.packet.seam,46.5);assert.ok(spec.textures.filter(t=>t.name.startsWith('strip-')).every(t=>t.height===64));
  assert.equal(spec.textures.find(t=>t.name==='packet-mouth').height,40);
});

test('each card slides vertically for 900ms, holds with showcase tilt for 620ms, then orbits directly at final ring height for 640ms',()=>{
  const flight=require('../game/js/tear-flight.js'),cards=flight.plan(9),first=cards[0],front=cards[cards.length-1];
  const holdStart=flight.sample(first,940/flight.DURATION_MS),holdPeak=flight.sample(first,1240/flight.DURATION_MS),holdEnd=flight.sample(first,1560/flight.DURATION_MS);
  assert.equal(holdStart.progress,1);assert.equal(holdPeak.progress,1);assert.equal(holdEnd.progress,1);
  assert.equal(holdStart.spread,0);assert.equal(holdPeak.spread,0);assert.equal(holdEnd.spread,0);
  assert.equal(holdStart.rotation,0);assert.ok(holdPeak.rotation<=-8);assert.equal(holdEnd.rotation,0);
  assert.equal(holdStart.x,holdEnd.x);
  assert.ok(Math.abs(flight.sample(front,1560/flight.DURATION_MS).y-(pack.RING.cyOff+pack.RING.ry))<1e-9,'stack seats at exact final front-card height before Beat 3 blooms');
  assert.equal(flight.SLIDE_MS,900);assert.equal(flight.HOLD_MS,620);assert.equal(flight.SPREAD_MS,640);
  for(const card of cards){
    let previous=flight.sample(card,0);
    for(let ms=1000/60;ms<=flight.DURATION_MS;ms+=1000/60){
      const current=flight.sample(card,ms/flight.DURATION_MS);
      assert.ok(Math.hypot(current.x-previous.x,current.y-previous.y)<14,'No per-frame position cut');
      if(ms<=940||ms>=1560)assert.equal(current.rotation,0,'Cards stay upright outside Beat 2 showcase tilt');
      previous=current;
    }
  }
});

test('main Canvas composites a stable PAG snapshot while the next GL flush is in flight',async()=>{
  const gate=deferred(),live={},snapshot={},drawn=[];
  const a=adapter({create:async()=>({canvas:live,renderCanvas:snapshot,durationMs:spec.durationMs,frameRate:60}),flush:()=>gate.promise});
  const c=createController(a);await c.prepare(joy);c.begin(1,joy);
  c.paint({drawImage:source=>drawn.push(source)},1,joy,{x:0,y:0,w:375,h:500},.2);await tick();
  c.paint({drawImage:source=>drawn.push(source)},1,joy,{x:0,y:0,w:375,h:500},.3);
  assert.deepEqual(drawn,[snapshot,snapshot]);assert.ok(!drawn.includes(live),'Do not copy a WebGL buffer that is still being written');
  gate.resolve();await c.settled();await c.release();
});

test('pag-tear-runtime skips baked strip-* and packet-mouth textures and syncs baked body drop/scale to current tear-flight while keeping all 8 image slots and 5 pose controls intact',async()=>{
  const vm=require('node:vm');
  const painted=[],replaced=[],matrixOps=[];
  const make2dCtx=(w,h)=>({
    globalCompositeOperation:'source-over',
    save(){},restore(){},setTransform(){},beginPath(){},rect(){},clip(){},drawImage(){},clearRect(){},
    getImageData:(x,y,gw,gh)=>({data:new Uint8ClampedArray(gw*gh*4)}),
  });
  const makeCanvas=(type,w,h)=>({
    width:w,height:h,
    getContext:()=>type==='webgl'?{getExtension:()=>null}:make2dCtx(w,h),
  });
  const makeMatrix=(name)=>({
    reset(){matrixOps.push([name,'reset']);},
    setTranslate(dx,dy){matrixOps.push([name,'setTranslate',dx,dy]);},
    postScale(sx,sy,px,py){matrixOps.push([name,'postScale',sx,sy,px,py]);},
    postRotate(deg,px,py){matrixOps.push([name,'postRotate',deg,px,py]);},
    setRotate(deg,px,py){matrixOps.push([name,'setRotate',deg,px,py]);},
    destroy(){},
  });
  const makeLayer=name=>({layerName:()=>name,matrix:()=>makeMatrix(name),setMatrix(){},destroy(){}});
  const fakeFile={
    width:()=>spec.width,height:()=>spec.height,duration:()=>spec.durationMs*1000,frameRate:()=>spec.frameRate,
    numImages:()=>spec.textures.length,
    getLayersByEditableIndex:(index)=>{
      const t=spec.textures[index];
      const count=t.name==='card-back'?spec.cardBacks:t.name==='fiber'?spec.fibers:1;
      return {size:()=>count,get:i=>makeLayer(count>1?`${t.name}-${i}`:t.name),delete(){}};
    },
    replaceImage:(index,img)=>{replaced.push(index);},
    destroy(){},
  };
  const fakeSdk={
    PAGFile:{load:async()=>fakeFile},
    PAGImage:{fromPixels:(pixels,w,h)=>({pixels,w,h,destroy(){}})},
    PAGView:{init:async()=>({setProgress(){},flush:async()=>true,destroy(){}})},
  };
  const src=await fs.readFile(path.join(__dirname,'../game/js/pag-tear-runtime.js'),'utf8');
  const mod={exports:{}};
  const stubRequire=id=>{
    if(id==='./env.js')return {getWx:()=>({}),size:()=>({pixelRatio:1})};
    if(id==='./pag-runtime.js')return {
      supported:()=>true,preloadSdk:async()=>fakeSdk,
      decodeBase64:()=>new ArrayBuffer(require('../game/data/tear-pag.js').byteLength),
      makeCanvas,
    };
    if(id==='./assets.js')return {pack:()=>({width:10,height:10}),foil:()=>null,cardBack:()=>({width:10,height:10}),onLoad(){}};
    if(id==='./tear-textures.js')return {paint:(c,name)=>{painted.push(name);}};
    if(id==='./packet-surface.js')return {paint(){},interior(){},HEIGHT:278,DISPLAY_H:420};
    if(id==='./tear-flight.js')return require('../game/js/tear-flight.js');
    if(id==='./pag-tear-template.js')return spec;
    if(id==='../data/tear-pag.js')return require('../game/data/tear-pag.js');
    if(id==='../vendor/pag/libpag.js')return {types:{ColorType:{RGBA_8888:1},AlphaType:{Unpremultiplied:2}}};
    throw new Error('Unexpected require: '+id);
  };
  vm.runInNewContext('(function(require,module,exports){'+src+'\n})',{Promise,Uint8Array,ArrayBuffer,Math,Error,setTimeout,clearTimeout})(stubRequire,mod,mod.exports);
  const resource=await mod.exports.create(joy);
  assert.deepEqual(painted.sort(),['fiber','packet-body']);
  assert.equal(painted.some(n=>n.startsWith('strip-')),false,'baked PAG strips stay transparent so main Canvas owns the flying curling strip');
  assert.equal(painted.includes('packet-mouth'),false,'baked PAG packet-mouth stays transparent so main Canvas owns the single torn foil rim');
  assert.deepEqual(replaced,[0,1,2,3,4,5,6,7]);
  assert.equal(resource.poseControls.length,5);
  // At 940ms (p = 940/2200), baked baseline drop differs from current tear-flight drop; setDirection compensates dy & scale so only ONE tear seam appears.
  matrixOps.length=0;
  await mod.exports.flush(resource,940/2200,1);
  const bodyTranslate=matrixOps.find(op=>op[0]==='packet-body'&&op[1]==='setTranslate');
  const bodyScale=matrixOps.find(op=>op[0]==='packet-body'&&op[1]==='postScale');
  assert.ok(bodyTranslate&&Math.abs(bodyTranslate[3])>15,`packet-body compensates vertical drop delta to match main-Canvas lip, got ${JSON.stringify(bodyTranslate)}`);
  assert.ok(bodyScale&&Math.abs(bodyScale[2]-1)<0.05,'packet-body compensates scale ratio cleanly');
  mod.exports.destroy(resource);
});

test('tear-textures paints jagged neutral-silver cut-edge on packet-body and front silver lip on packet-mouth while staying self-contained',()=>{
  const vm=require('node:vm');
  const textures=require('../game/js/tear-textures.js');
  const isolated=vm.runInNewContext('('+textures.paint.toString()+')');
  const ops=[],stopsList=[],interiorCalls=[];
  const makeCtx=()=>{
    ops.length=0;stopsList.length=0;
    return {
      fillStyle:'',strokeStyle:'',lineWidth:1,
      save(){},restore(){},clearRect(){},beginPath(){},
      moveTo:(...a)=>ops.push(['moveTo',...a]),
      lineTo:(...a)=>ops.push(['lineTo',...a]),
      quadraticCurveTo:(...a)=>ops.push(['quad',...a]),closePath(){},clip(){},
      stroke(){ops.push(['stroke',this.strokeStyle]);},
      fill(){ops.push(['fill',this.fillStyle]);},
      fillRect(...a){ops.push(['fillRect',...a,this.fillStyle]);},
      drawImage(){},
      createLinearGradient:(...a)=>{const stops=[];stopsList.push({a,stops});return {addColorStop:(p,col)=>stops.push([p,col])};},
      createRadialGradient:()=>({addColorStop(){}}),
    };
  };
  const bodyCtx=makeCtx();
  isolated(bodyCtx,'packet-body',139,278,joy,null,()=>{},null,null,spec.packet);
  const seamLines=ops.filter(op=>op[0]==='lineTo'&&op[1]>5&&op[1]<134&&Math.abs(op[2]-spec.packet.seam)<4);
  assert.ok(seamLines.some(op=>op[2]<spec.packet.seam-1.2)&&seamLines.some(op=>op[2]>spec.packet.seam+1.2),'packet-body traces irregular jagged foil cut matching strip tooth depth along y=seam');
  const hexStops=stopsList.flatMap(g=>g.stops.map(s=>s[1])).filter(c=>/^#[0-9a-f]{6}$/i.test(c));
  assert.ok(hexStops.length>=6,'packet-body cut-edge uses multi-band metallic silver gradient');
  for(const hex of hexStops){
    const n=parseInt(hex.slice(1),16),r=(n>>16)&255,b=n&255;
    assert.ok(b-r<=12,`packet-body silver stop ${hex} stays neutral gray without heavy blue tint`);
  }
  assert.ok(ops.filter(op=>op[0]==='quad').length>=12,'packet-body cut-edge uses irregular oblique flexible-foil micro-wrinkles instead of crystal triangles');
  assert.ok(ops.filter(op=>op[0]==='stroke'&&op[1]==='rgba(26,28,33,0.22)').length>=6,'packet-body cut-edge draws subtle dark oblique flexible-foil wrinkle ticks');
  assert.ok(ops.filter(op=>op[0]==='stroke'&&op[1]==='rgba(246,248,252,0.28)').length>=6,'packet-body cut-edge draws paired satin highlight ticks');
  assert.equal(ops.filter(op=>op[0]==='fill'&&typeof op[1]==='string'&&op[1].startsWith('rgba(24,26,30,')).length,0,'packet-body avoids hard crystal polygon fills');
  assert.equal(ops.filter(op=>op[0]==='fillRect').length,0,'packet-body cut-edge avoids uniform fillRect stripes');
  assert.equal(ops.filter(op=>op[0]==='lineTo'&&op[1]===0&&Math.abs(op[2]-spec.packet.seam)>0.2&&Math.abs(op[2]-spec.packet.seam)<10).length,0,'packet-body silver cut-edge pinches cleanly at x=0 without a blunt vertical end-cap');
  assert.equal(ops.filter(op=>op[0]==='lineTo'&&op[1]===spec.packet.width&&Math.abs(op[2]-spec.packet.seam)>0.2&&Math.abs(op[2]-spec.packet.seam)<10).length,0,'packet-body silver cut-edge pinches cleanly at x=width without a blunt vertical end-cap');
  // Contact shadow, silver cut-edge, and metallic hairline stay inset inside both edges so PAG never double-stacks a blunt edge beneath main-Canvas interior.
  const shadowIdx=ops.findIndex(op=>op[0]==='stroke'&&typeof op[1]==='string'&&op[1].startsWith('rgba(10,11,16,'));
  const hairlineIdx=ops.findIndex(op=>op[0]==='stroke'&&typeof op[1]==='string'&&op[1].startsWith('rgba(202,206,214,'));
  assert.ok(shadowIdx>0&&hairlineIdx>shadowIdx,'packet-body paints feathered contact shadow and hairline');
  const shadowStart=ops.slice(0,shadowIdx).reverse().find(op=>op[0]==='moveTo');
  const hairlineStart=ops.slice(0,hairlineIdx).reverse().find(op=>op[0]==='moveTo');
  assert.ok(shadowStart&&shadowStart[1]>=5.5,'packet-body contact shadow feathers well inside left edge');
  assert.ok(hairlineStart&&hairlineStart[1]>=3.8,'packet-body metallic hairline feathers well inside left edge');

  const mouthCtx=makeCtx();
  isolated(mouthCtx,'packet-mouth',149,40,joy,null,null,(c,rect,s,op,opts)=>interiorCalls.push({rect:{...rect},op,opts:{...opts}}),null,spec.packet);
  assert.equal(interiorCalls.length,1);
  assert.deepEqual(interiorCalls[0].rect,{x:0,y:0,w:149,h:40});
  assert.deepEqual(interiorCalls[0].opts,{part:'front'});
});

test('tear-textures card-back prefers remote cardBackImage without text and uses text-free deep-blue gold-frame fallback',()=>{
  const vm=require('node:vm');
  const textures=require('../game/js/tear-textures.js');
  const isolated=vm.runInNewContext('('+textures.paint.toString()+')');
  const ops=[],stopsList=[];
  const makeCtx=()=>{
    ops.length=0;stopsList.length=0;
    return {
      fillStyle:'',strokeStyle:'',lineWidth:1,font:'',textAlign:'',textBaseline:'',
      save(){},restore(){},clearRect(){},beginPath(){},moveTo(){},lineTo(){},quadraticCurveTo(){},arc(){},closePath(){},clip(){},
      stroke(){ops.push(['stroke',this.strokeStyle]);},
      fill(){ops.push(['fill',this.fillStyle]);},
      fillRect(...a){ops.push(['fillRect',...a]);},
      fillText(...a){ops.push(['fillText',...a]);},
      drawImage(...a){ops.push(['drawImage',...a]);},
      createLinearGradient:(...a)=>{const stops=[];stopsList.push({a,stops});return {addColorStop:(p,col)=>stops.push([p,col])};},
    };
  };
  const remoteImg={width:800,height:1200};
  const imgCtx=makeCtx();
  isolated(imgCtx,'card-back',92,138,joy,null,null,null,null,spec.packet,null,remoteImg);
  assert.equal(ops.filter(op=>op[0]==='drawImage'&&op[1]===remoteImg).length,1,'paints remote cardBackImage when provided');
  assert.equal(ops.filter(op=>op[0]==='fillText').length,0,'never overlays text onto remote cardBackImage');

  const fbCtx=makeCtx();
  isolated(fbCtx,'card-back',92,138,joy,null,null,null,null,spec.packet,null,null);
  assert.equal(ops.filter(op=>op[0]==='drawImage').length,0);
  const colors=stopsList.flatMap(g=>g.stops.map(s=>s[1]));
  assert.ok(colors.includes('#152c52')&&colors.includes('#0e1d3b'),'fallback uses deep-blue glass gradient');
  assert.equal(ops.filter(op=>op[0]==='fillText').length,0,'fallback never overlays text onto card-back');
});
