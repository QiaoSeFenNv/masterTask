/** Capture the built preview's Canvas commands and replay them locally for visual inspection. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const OUT=path.resolve(__dirname,'../docs/v177');
function canvas(options={}) {
  const target={width:options.width||1,height:options.height||1,ops:[]};
  let state={font:'12px sans-serif',globalAlpha:1,textAlign:'left'},stack=[];
  const ctx=new Proxy({}, {set(o,k,v){state[k]=v;target.ops.push(['set',k,v]);return true;},get(o,k){
    if(k in state)return state[k];
    if(k==='measureText')return s=>({width:Array.from(String(s)).reduce((n,ch)=>n+(ch.charCodeAt(0)>127?1:.55),0)*(parseFloat(state.font.match(/[0-9.]+px/)?.[0])||12)});
    if(k==='createLinearGradient'||k==='createRadialGradient')return(...args)=>({type:k,args,stops:[],addColorStop(at,color){this.stops.push([at,color]);}});
    if(k==='save')return()=>{stack.push({...state});target.ops.push(['save']);};
    if(k==='restore')return()=>{state=stack.pop()||state;target.ops.push(['restore']);};
    if(k==='drawImage')return(img,...args)=>target.ops.push(['drawImage',img.ops?{width:img.width,height:img.height,ops:img.ops.slice()}:img,args]);
    return(...args)=>{if(k==='clearRect')target.ops=[];target.ops.push([k,...args]);};
  }});target.getContext=()=>ctx;return target;
}
async function main() {
  fs.mkdirSync(OUT,{recursive:true});
  const manifest=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../web/dist/manifest.json')));
  assert.equal(manifest.buildTag,'v177');
  const {requireGame:r}=await import(pathToFileURL(path.resolve(__dirname,'../web/dist',manifest.bundleFile)));
  let width=375,height=812,time=20000;
  const env=r('js/env.js'),animation=r('js/animation.js'),info=()=>({windowWidth:width,windowHeight:height,pixelRatio:2,
    platform:width>=840?'web':'ios',safeArea:{top:20,bottom:height-20}});
  env.setWx({getWindowInfo:info,getSystemInfoSync:info,createOffscreenCanvas:canvas,
    createImage:()=>({width:750,height:1125,set src(value){this.path=value.startsWith('http')?path.resolve(__dirname,'../static/cards',value.split('/cards/')[1]):path.resolve(__dirname,'../game',value);this.onload();}})});
  env.refreshMetrics();
  const app=r('js/app.js'),store=r('js/store.js'),view=r('js/render.js'),tc=r('js/today-card.js');
  const roles=r('js/catalog.js').roles(),screen=canvas(),frames=[],checks=[];app.setCanvas(screen);
  function base(tab='today') {
    const role=roles.find(c=>c.id==='muse'),draw={role,date:'2027-01-02',tasks:[]};
    Object.assign(store.state,{status:'ready',date:draw.date,tab,draw,drawsToday:[draw],activeDrawIndex:0,anim:{kind:''},inPackFlow:false,
      selected:null,sharePreview:null,confirmModal:null,fusionCelebration:null,adBusy:false,adMock:null,offer:roles.slice(0,9),
      revealDraws:[],revealSummaryDraws:[],sheetStoryReturn:null,sheetStoryPending:false,pack3dActive:false,scroll:0,scrollMax:0,
      fusion:{version:1,roles:{}},collection:{loading:false,cards:roles.map(c=>({...c,owned:false,times:0}))},
      quota:{base:1,cap:3,used:3,remaining:0,adGrants:2,adMax:2}});
    tc.reset();
  }
  function capture(name) {
    time+=350;app.render(time);time+=350;app.render(time);
    frames.push({name,width:screen.width,height:screen.height,ops:screen.ops.slice()});
  }
  for(const [label,w,h] of [['desktop-edge',848,786],['desktop',1232,786],['desktop-large',1872,966],
    ['desktop-short',848,508],['phone',375,812],['short',375,568],['tiny',375,440]]) {
    width=w;height=h;env.refreshMetrics();app.resize();
    base('fusion');capture(label+'-237-empty-fusion');
    const vp=env.viewport(),fusion=view.renderFusion(vp,store.state);
    const card=fusion.zones.find(z=>z.id==='fusion-card').rect;
    if(w>=840) {assert.equal(vp.width,w);assert.ok(card.h>=(h>=568?300:180));}
    for(const id of ['fuse-holo','fuse-effect','fusion-get-cards']) {
      const z=fusion.zones.find(z=>z.id===id);assert.ok(z,id);
      assert.ok(z.rect.y+z.rect.h<=r('js/layout.js').contentBottom(vp)-8);
      if(w>=840)assert.ok(z.rect.x>=w/2);
    }
    base();capture(label+'-237-today');
    const today=tc.render(env.viewport(),store.state),task=today.zones.find(z=>z.id==='today-task');
    if(w>=840) {assert.ok(task);assert.equal(store.state.scrollMax,0);}
    checks.push({label,viewport:env.viewport(),fusionCard:card,todayTask:task?.rect});
    if(!['desktop','phone'].includes(label))continue;
    for(const surface of ['today','sheet','viewer']) {
      width=w;env.refreshMetrics();app.resize();
      base();capture(label+'-'+surface+'-setup');frames.pop();
      let controller=tc;
      if(surface!=='today') {
        // The preview host removes workspace-wide for a sheet and resizes its Canvas.
        width=Math.min(w,390);env.refreshMetrics();app.resize();
        const owned=store.state.collection.cards.find(c=>c.id==='muse');owned.owned=true;owned.times=1;
        store.selectCard(owned);capture(label+'-'+surface+'-setup');frames.pop();
        if(surface==='viewer') {view.cardViewer.open(store.state);capture(label+'-'+surface+'-setup');frames.pop();}
        controller=surface==='viewer'?view.cardViewer:view.sheetHolo;
      }
      capture(label+'-239-'+surface+'-idle');
      const rect=surface==='today'?tc.render(env.viewport(),store.state).zones.find(z=>z.id==='today-card').rect:controller.rect(env.viewport());
      const began=animation.withTime(time,()=>controller.begin(rect.x+rect.w/2,rect.y+rect.h/2));
      capture(label+'-239-'+surface+'-held');
      const held=controller.snapshot();assert.ok(held.glareAlpha>=.4,JSON.stringify({label,surface,began,rect,held}));assert.equal(held.holoMaterial,false);
      animation.withTime(time,()=>controller.end(false,true));capture(label+'-239-'+surface+'-released');
      const released=controller.snapshot();assert.equal(released.glareAlpha,0);assert.equal(released.back,false);
      if(surface==='sheet')assert.equal(view.cardViewer.isOpen(),false);
      checks.push({label,surface,rect,heldGlare:held.glareAlpha,releasedBack:released.back});
    }
  }
  const commands=path.join(OUT,'offscreen-frames.json');fs.writeFileSync(commands,JSON.stringify(frames));
  execFileSync('python3',[path.resolve(__dirname,'v174-render-canvas.py'),commands,OUT],{stdio:'inherit'});fs.unlinkSync(commands);
  fs.writeFileSync(path.join(OUT,'offscreen-verification.json'),JSON.stringify({buildVer:manifest.buildVer,frames:frames.map(f=>f.name),checks,
    adapter:'Cairo replay of the actual built preview Canvas2D commands. Checks local art, layout and reflection; does not validate browser CSS, native touch or remote-only card-back art.'},null,2));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
