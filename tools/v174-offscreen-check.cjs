/** Built production Canvas2D display-list capture for environments without browser IPC. */
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const OUT=path.resolve(__dirname,'../docs/v174');fs.mkdirSync(OUT,{recursive:true});
const frames=[];let time=20000;
function canvas(options={}){
  const t={width:options.width||1,height:options.height||1,ops:[]};let p={font:'12px sans-serif',globalAlpha:1,textAlign:'left'},stack=[];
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
async function main(){
  const manifest=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../web/dist/manifest.json')));
  const {requireGame:r}=await import(pathToFileURL(path.resolve(__dirname,'../web/dist',manifest.bundleFile)));
  let height=568;
  const env=r('js/env.js'),info=()=>({windowWidth:375,windowHeight:height,pixelRatio:2,platform:'ios',safeArea:{top:20,bottom:height-20}});
  env.setWx({getWindowInfo:info,getSystemInfoSync:info,createOffscreenCanvas:canvas,createImage:()=>({width:750,height:1125,set src(value){this.path=value.startsWith('http')?path.resolve(__dirname,'../static/cards',value.split('/cards/')[1]):path.resolve(__dirname,'../game',value);this.onload();}})});env.refreshMetrics();
  const app=r('js/app.js'),s=r('js/store.js'),v=r('js/render.js'),roles=r('js/catalog.js').roles(),screen=canvas();app.setCanvas(screen);
  const base=()=>Object.assign(s.state,{status:'ready',date:'2027-01-02',tab:'collection',anim:{kind:''},selected:null,sharePreview:null,scroll:0,collectionFilter:'all',collectionQuery:'',fusion:{version:1,roles:{}},collection:{loading:false,cards:roles.map(role=>({...role,owned:true,times:1}))}});
  const capture=name=>{time+=350;app.render(time);time+=350;app.render(time);frames.push({name,width:screen.width,height:screen.height,ops:screen.ops.slice()});};
  for(const h of [440,568,812]){
    height=h;env.refreshMetrics();app.resize();base();s.state.tab='fusion';s.selectFusionRole('muse');capture(h+'-226-fusion');
    base();s.selectCard(s.state.collection.cards.find(c=>c.id==='artemis'));capture(h+'-229-before');s.toggleSheetIntro();capture(h+'-229-expanded');
    const m=v.sheetMetricsFor(env.viewport(),s.state);s.openSheetStory(m.storyScrollStart);capture(h+'-222-reading-start');s.state.sheetScroll=m.maxScroll;capture(h+'-222-reading-end');
    base();s.openSharePreview(roles.find(c=>c.id==='muse'),'2027-01-02');capture(h+'-225-share-top');s.state.sharePreview.scroll=s.state.sharePreview.scrollMax;capture(h+'-225-share-bottom');
    base();s.state.collection.cards.forEach((c,i)=>c.owned=i===1);s.state.collectionFilter='owned';capture(h+'-228-sparse-owned');
    base();Object.assign(s.state,{tab:'today',inPackFlow:true,anim:{kind:'packPick',series:'joy',at:time},packCarousel:{position:0,auto:null}});capture(h+'-227-canvas-carousel');
  }
  fs.writeFileSync(path.join(OUT,'offscreen-frames.json'),JSON.stringify(frames));
  execFileSync('python3',[path.resolve(__dirname,'v174-render-canvas.py'),path.join(OUT,'offscreen-frames.json'),OUT],{stdio:'inherit'});
  fs.unlinkSync(path.join(OUT,'offscreen-frames.json'));
  fs.writeFileSync(path.join(OUT,'offscreen-verification.json'),JSON.stringify({buildVer:manifest.buildVer,frames:frames.map(f=>f.name),adapter:'Cairo replay of built Canvas2D commands; browser launch blocked by sandbox'},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
