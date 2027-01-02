/** Capture the built preview's Canvas commands and replay them locally for visual inspection. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const OUT=path.resolve(__dirname,'../docs/v180');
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
  assert.equal(manifest.buildTag,'v180');
  const {requireGame:r}=await import(pathToFileURL(path.resolve(__dirname,'../web/dist',manifest.bundleFile)));
  let width=375,height=812,time=20000;
  const env=r('js/env.js'),info=()=>({windowWidth:width,windowHeight:height,pixelRatio:2,platform:width>=840?'web':'ios',safeArea:{top:20,bottom:height-20}});
  env.setWx({getWindowInfo:info,getSystemInfoSync:info,createOffscreenCanvas:canvas,
    createImage:()=>({width:750,height:1125,set src(value){this.path=value.startsWith('http')?path.resolve(__dirname,'../static/cards',value.split('/cards/')[1]):path.resolve(__dirname,'../game',value);this.onload();}})});
  const app=r('js/app.js'),store=r('js/store.js'),view=r('js/render.js'),tc=r('js/today-card.js'),roles=r('js/catalog.js').roles();
  const screen=canvas(),frames=[],checks=[]; env.refreshMetrics();app.setCanvas(screen);
  function base(multi=false) {
    view.cardViewer.close();
    const batch=roles.slice(0,multi?3:1).map(role=>({role,date:'2027-01-02',tasks:role.tasks}));
    Object.assign(store.state,{status:'ready',date:'2027-01-02',tab:'today',draw:batch[0],drawsToday:batch,activeDrawIndex:0,anim:{kind:''},inPackFlow:false,
      selected:null,sharePreview:null,confirmModal:null,fusionCelebration:null,adBusy:false,adMock:null,offer:roles.slice(0,9),
      revealDraws:[],revealSummaryDraws:[],sheetStoryReturn:null,sheetStoryPending:false,pack3dActive:false,scroll:0,scrollMax:0,
      collectionFilter:'all',collectionQuery:'',sheetIntroExpanded:false,sheetScroll:0,
      fusion:{version:1,roles:{}},collection:{loading:false,cards:roles.map(c=>({...c,owned:true,times:1}))},
      quota:{base:1,cap:3,used:3,remaining:0,adGrants:2,adMax:2}});tc.reset();
  }
  function capture(name) {time+=350;app.render(time);time+=350;app.render(time);frames.push({name,width:screen.width,height:screen.height,ops:screen.ops.slice()});}
  for(const [label,w,h] of [['wide-short',900,568],['desktop',1232,786],['desktop-large',1872,966],['phone',375,812],['small',320,568],['tall',375,1000]]) {
    width=w;height=h;env.refreshMetrics();app.resize();
    for(const kind of ['pack','packPick','tear']) {
      base();Object.assign(store.state,{draw:null,inPackFlow:true,quota:{base:1,cap:3,used:0,remaining:1,adGrants:0,adMax:2},
        anim:{kind,series:'joy',packIndex:6,at:time,p:0},packCarousel:r('js/pack-flow.js').createCarousel(6)});
      capture(label+'-248-'+kind);
    }
    base(true);capture(label+'-242-today-multi');
    store.state.scroll=store.state.scrollMax;capture(label+'-249-task');
    base();store.selectCard(store.state.collection.cards.find(c=>c.id==='muse'));capture(label+'-237-detail');
    const m=view.sheetMetricsFor(env.viewport(),store.state);
    if(w>=840){assert.equal(env.viewport().width,w);assert.ok(m.storyW>=600);assert.ok(r('js/layout.js').sheetCardRect(env.viewport()).w>=Math.min(300,(h-186)*2/3));}
    store.toggleSheetIntro(true);capture(label+'-237-detail-expanded');
    store.openSheetStory(0);capture(label+'-237-story');
    store.returnToSheetDetail();view.cardViewer.open(store.state);capture(label+'-240-viewer');
    let zs=view.renderSheet(env.viewport(),store.state);checks.push({label,viewport:env.viewport(),viewer:zs.find(z=>z.id==='viewer-card').rect,storyW:m.storyW});
    view.cardViewer.close();store.closeSelected();
    for(const id of ['muse','psycheeros']){base();store.openSharePreview(roles.find(c=>c.id===id),'2027-01-02');capture(label+'-237-share-'+id);store.state.sharePreview.scroll=store.state.sharePreview.scrollMax;capture(label+'-237-share-'+id+'-end');}
    for(const count of [1,2,3]) {base();Object.assign(store.state,{inPackFlow:true,anim:{kind:'summary'},revealSummaryDraws:roles.slice(0,count).map(role=>({role}))});capture(label+'-248-summary-'+count);}
    base();const locked={...roles.find(c=>c.id==='muse'),owned:false,times:0};store.state.collection.cards=[locked];store.selectCard(locked);capture(label+'-242-locked-detail');
    let lm=view.sheetMetricsFor(env.viewport(),store.state),b=lm.storyLayout.blocks.find(b=>b.kind==='lockedChapter');
    store.state.sheetScroll=Math.min(lm.maxScroll,lm.storyStartY+b.y-lm.bodyTop-30);capture(label+'-241-locked-chapters');
    const z=view.renderSheet(env.viewport(),store.state).find(z=>z.id==='sheet-locked-chapter');assert.ok(z);
    const k=env.scale(),t={identifier:1,clientX:(z.rect.x+z.rect.w/2)*k,clientY:(z.rect.y+z.rect.h/2)*k};app.onTouchStart({touches:[t]});app.onTouchEnd({changedTouches:[t]});capture(label+'-241-feedback');assert.match(store.state.confirmModal.message,/抽到.*解锁/);
  }
  const contact=canvas({width:1600,height:790}),ctx=contact.getContext('2d'),assets=r('js/assets.js');
  ctx.fillStyle='#edf2ef';ctx.fillRect(0,0,1600,790);
  for(let i=0;i<20;i++){const image=assets.pack('joy',i);assert.ok(image);ctx.drawImage(image,12+i%10*158,12+Math.floor(i/10)*390,145,360);}
  frames.push({name:'246-all-20-sleeves',width:1600,height:790,ops:contact.ops});
  const share=r('js/share-card.js');
  for(const role of roles){const poster=canvas();share.renderSharePoster(poster,share.shareContentOf(role,'2027-01-02'),null);frames.push({name:'poster-'+role.id,width:poster.width,height:poster.height,ops:poster.ops});}
  const evidence=frames.filter(f=>/248-(pack|packPick|tear)$|242-today-multi$|249-task$|237-detail$|242-locked-detail$|246-all-20-sleeves$/.test(f.name));
  const commands=path.join(OUT,'offscreen-frames.json');fs.writeFileSync(commands,JSON.stringify(evidence));
  execFileSync('python3',[path.resolve(__dirname,'v174-render-canvas.py'),commands,OUT],{stdio:'inherit'});fs.unlinkSync(commands);
  fs.writeFileSync(path.join(OUT,'offscreen-verification.json'),JSON.stringify({buildVer:manifest.buildVer,frames:evidence.map(f=>f.name),checks,
    adapter:'Built preview Canvas2D commands replayed with Cairo. Local art, layout and tap state checked; browser CSS, WebGL rasterization and WeChat device input require a working browser/device.'},null,2));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
