/** Inspect the built preview's actual Canvas2D commands when Chromium cannot launch. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const OUT=path.resolve(__dirname,'../docs/v176');
function canvas(options={}) {
  const t={width:options.width||1,height:options.height||1,ops:[]};
  let p={font:'12px sans-serif',globalAlpha:1,textAlign:'left'},stack=[];
  const c=new Proxy({}, {set(o,k,v){p[k]=v;t.ops.push(['set',k,v]);return true;},get(o,k){
    if(k in p)return p[k];
    if(k==='measureText')return s=>({width:Array.from(String(s)).reduce((n,ch)=>n+(ch.charCodeAt(0)>127?1:.55),0)*(parseFloat(p.font.match(/[0-9.]+px/)?.[0])||12)});
    if(k==='createLinearGradient'||k==='createRadialGradient')return(...args)=>({type:k,args,stops:[],addColorStop(at,color){this.stops.push([at,color]);}});
    if(k==='save')return()=>{stack.push({...p});t.ops.push(['save']);};
    if(k==='restore')return()=>{p=stack.pop()||p;t.ops.push(['restore']);};
    if(k==='drawImage')return(img,...args)=>t.ops.push(['drawImage',img.ops?{width:img.width,height:img.height,ops:img.ops.slice()}:img,args]);
    return(...args)=>{if(k==='clearRect')t.ops=[];t.ops.push([k,...args]);};
  }});t.getContext=()=>c;return t;
}
async function main() {
  fs.mkdirSync(OUT,{recursive:true});
  const manifest=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../web/dist/manifest.json')));
  assert.equal(manifest.buildTag,'v176');
  const {requireGame:r}=await import(pathToFileURL(path.resolve(__dirname,'../web/dist',manifest.bundleFile)));
  let width=375,height=812,time=20000;
  const env=r('js/env.js'),animation=r('js/animation.js'),info=()=>({windowWidth:width,windowHeight:height,pixelRatio:2,
    platform:width===420?'web':'ios',safeArea:{top:20,bottom:height-20}});
  env.setWx({getWindowInfo:info,getSystemInfoSync:info,createOffscreenCanvas:canvas,
    createImage:()=>({width:750,height:1125,set src(value){this.path=value.startsWith('http')?path.resolve(__dirname,'../static/cards',value.split('/cards/')[1]):path.resolve(__dirname,'../game',value);this.onload();}})});
  env.refreshMetrics();
  const app=r('js/app.js'),s=r('js/store.js'),v=r('js/render.js'),tc=r('js/today-card.js'),roles=r('js/catalog.js').roles(),screen=canvas(),frames=[],checks=[];
  app.setCanvas(screen);
  function base(tab='today',video=false) {
    const draw={role:roles.find(c=>c.id==='muse'),date:'2027-01-02',tasks:[]};
    Object.assign(s.state,{status:'ready',date:draw.date,tab,draw,drawsToday:[draw],activeDrawIndex:0,anim:{kind:''},inPackFlow:false,
      selected:null,sharePreview:null,confirmModal:null,fusionCelebration:null,adBusy:false,adMock:null,offer:roles.slice(0,9),
      revealDraws:[],revealSummaryDraws:[],sheetStoryReturn:null,sheetStoryPending:false,pack3dActive:false,scroll:0,scrollMax:0,
      fusion:{version:1,roles:{}},collection:{loading:false,cards:roles.map(role=>({...role,owned:false,times:0}))},
      quota:{base:1,cap:3,used:video?1:3,remaining:0,adGrants:video?0:2,adMax:2}});
    tc.reset();
  }
  function capture(name) {
    time+=350;app.render(time);time+=350;app.render(time);
    frames.push({name,width:screen.width,height:screen.height,ops:screen.ops.slice()});
  }
  for(const [label,w,h] of [['tiny',375,440],['short',375,568],['phone',375,812],['desktop-frame',420,786]]) {
    width=w;height=h;env.refreshMetrics();app.resize();
    base('fusion');s.selectFusionRole('muse');capture(label+'-236-237-empty-fusion');
    base('fusion');s.state.collection.cards.find(c=>c.id==='muse').owned=true;s.selectFusionRole('muse');capture(label+'-236-owned-shortage');
    base();s.resumeDraw();s.setTab('today');capture(label+'-234-today-exhausted');assert.equal(s.stage(),'');
    const todayZones=tc.render(env.viewport(),s.state).zones;
    const share=todayZones.find(z=>z.id==='share-card');assert.ok(share);
    animation.withTime(time,()=>tc.flip());capture(label+'-238-back-hint-share-row');assert.equal(tc.snapshot().back,true);
    s.state.scroll=s.state.scrollMax;capture(label+'-234-today-task');
    base('today',true);capture(label+'-235-video-entry');
    const oldAd=r('js/ad.js').showRewardedAd;let finish;
    r('js/ad.js').showRewardedAd=o=>new Promise(resolve=>{finish=resolve;o.onProgress({active:true,startedAt:time,durationMs:3000,remainingMs:3000,remainingSec:3,progress:0});});
    const adPromise=s.watchAdForQuota();capture(label+'-235-first-tap-playing');finish({completed:false,reason:'cancelled'});await adPromise;r('js/ad.js').showRewardedAd=oldAd;
    base();Object.assign(s.state,{revealDraws:[s.state.draw,s.state.draw],revealIndex:1,anim:{kind:'reveal',at:time-600}});
    capture(label+'-238-reveal-actions');
    const reveal=animation.withTime(time,()=>r('js/packview.js').render(env.viewport(),s.state));
    const rz=reveal.zones.find(z=>z.id==='share-card'),next=reveal.zones.find(z=>z.id==='reveal-continue');assert.equal(rz.rect.y,next.rect.y);
    base();capture(label+'-239-plain-idle');
    const card=tc.render(env.viewport(),s.state).zones.find(z=>z.id==='today-card').rect;
    animation.withTime(time,()=>tc.begin(card.x+card.w*.55,card.y+card.h*.4));capture(label+'-239-plain-held');
    const glare=animation.withTime(time,()=>tc.snapshot());assert.ok(glare.glareAlpha>=.2);assert.equal(glare.holoMaterial,false);
    animation.withTime(time,()=>tc.end(true,false));capture(label+'-239-plain-released');
    checks.push({label,width:w,height:h,logicalViewport:env.viewport(),todayShare:share.rect,revealShare:rz.rect,glareAlpha:glare.glareAlpha});
  }
  const commands=path.join(OUT,'offscreen-frames.json');fs.writeFileSync(commands,JSON.stringify(frames));
  execFileSync('python3',[path.resolve(__dirname,'v174-render-canvas.py'),commands,OUT],{stdio:'inherit'});fs.unlinkSync(commands);
  fs.writeFileSync(path.join(OUT,'offscreen-verification.json'),JSON.stringify({buildVer:manifest.buildVer,frames:frames.map(f=>f.name),checks,
    adapter:'Cairo replay of built preview Canvas2D commands; browser launch restricted by unshare EPERM. Remote-only card backs are not fetched. This checks Canvas layout, copy and locally available role art, not remote artwork, browser CSS or real device touch.'},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
