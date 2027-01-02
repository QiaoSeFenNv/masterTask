/** Built production Canvas2D display-list capture for environments without browser IPC. */
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const OUT=path.resolve(__dirname,'../docs/v175');fs.mkdirSync(OUT,{recursive:true});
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
  const base=()=>Object.assign(s.state,{status:'ready',date:'2027-01-02',tab:'collection',anim:{kind:''},selected:null,sharePreview:null,fusionCelebration:null,sheetStoryReturn:null,sheetStoryPending:false,storyBookmarks:{},pack3dActive:false,scroll:0,collectionFilter:'all',collectionQuery:'',fusion:{version:1,roles:{}},collection:{loading:false,cards:roles.map(role=>({...role,owned:true,times:1}))}});
  const capture=name=>{time+=350;app.render(time);time+=350;app.render(time);frames.push({name,width:screen.width,height:screen.height,ops:screen.ops.slice()});};
  for(const h of [440,568,812]){
    height=h;env.refreshMetrics();app.resize();base();s.state.tab='fusion';s.selectFusionRole('muse');capture(h+'-226-fusion');
    base();s.selectCard(s.state.collection.cards.find(c=>c.id==='artemis'));capture(h+'-229-before');s.toggleSheetIntro();capture(h+'-229-expanded');
    const m=v.sheetMetricsFor(env.viewport(),s.state);s.openSheetStory(m.storyScrollStart);capture(h+'-222-reading-start');s.state.sheetScroll=m.storyScrollEnd;capture(h+'-222-reading-end');s.returnToSheetDetail();s.openSheetStory(m.storyScrollStart);capture(h+'-222-resumed');
    base();s.openSharePreview(roles.find(c=>c.id==='muse'),'2027-01-02');capture(h+'-225-share-top');s.state.sharePreview.scroll=s.state.sharePreview.scrollMax;capture(h+'-225-share-bottom');
    base();s.state.collection.cards.forEach((c,i)=>c.owned=i===1);s.state.collectionFilter='owned';capture(h+'-228-sparse-owned');
    for(const target of ['holo','effect']){base();s.state.fusionCelebration={roleId:'muse',target,tier:target==='holo'?2:3,at:time-500};capture(h+'-213-'+target);}
    base();s.state.collection.cards.forEach((c,i)=>c.owned=i===0);s.selectCard(s.state.collection.cards[0]);capture(h+'-231-owned-detail');v.cardViewer.open(s.state);capture(h+'-231-owned-viewer');v.cardViewer.close();
    base();Object.assign(s.state,{tab:'today',inPackFlow:true,anim:{kind:'packPick',series:'joy',at:time},quota:{remaining:3,base:1,adGrants:2,adMax:2,cap:3,used:0},packCarousel:{position:0,auto:null}});capture(h+'-227-canvas-carousel');s.state.tab='collection';s.emit();s.state.tab='today';s.emit();capture(h+'-224-227-return-carousel');
  }
  const draw=r('js/draw.js');screen.width=1080;screen.height=990;draw.init(screen);screen.getContext('2d').clearRect(0,0,1080,990);draw.fillRect(0,0,1080,990,'#f8f9f8');
  roles.forEach((role,i)=>{const x=i%6*180,y=Math.floor(i/6)*330;r('js/cardface.js').paint(x+4,y+4,172,258,8,role);draw.text(String(i+1).padStart(2,'0')+' '+role.id,x+90,y+282,{size:12,align:'center',color:'#182226'});});
  frames.push({name:'216-all-18-single-composition',width:1080,height:990,ops:screen.ops.slice()});
  fs.writeFileSync(path.join(OUT,'offscreen-frames.json'),JSON.stringify(frames));
  execFileSync('python3',[path.resolve(__dirname,'v174-render-canvas.py'),path.join(OUT,'offscreen-frames.json'),OUT],{stdio:'inherit'});
  fs.unlinkSync(path.join(OUT,'offscreen-frames.json'));
  fs.writeFileSync(path.join(OUT,'offscreen-verification.json'),JSON.stringify({buildVer:manifest.buildVer,frames:frames.map(f=>f.name),adapter:'Cairo replay of built preview Canvas2D commands; Chromium launch denied: unshare EPERM'},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
