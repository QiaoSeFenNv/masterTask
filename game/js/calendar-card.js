/** Read-only calendar card lightbox. Its viewer and texture cache are independent of today. */
var draw=require('./draw.js');
var layout=require('./layout.js');
var theme=require('./theme.js');
var animation=require('./animation.js');
var roles=require('../data/roles.js').roles;
var viewer=require('./today-card.js').create();
var item=null,headerText='',from=null,at=0,closing=false,closeFrom=null,originHeight=0;
var OPEN_MS=240,CLOSE_MS=200;
var REDUCED_QUERY='(prefers-reduced-motion: reduce)';
var reducedFn=null,reducedMql=null,reducedValid=false,reducedValue=false,reducedListening=false;
function detachReduced() {
  if(!reducedMql) return;
  if(reducedListening) {
    try {
      if(typeof reducedMql.removeEventListener==='function') reducedMql.removeEventListener('change',invalidateReduced);
      else if(typeof reducedMql.removeListener==='function') reducedMql.removeListener(invalidateReduced);
    } catch(_) {}
  }
  reducedMql=null;
  reducedListening=false;
}
function invalidateReduced() {
  detachReduced();
  reducedValid=false;
}
function reduced() {
  var fn=typeof matchMedia==='function'?matchMedia:null;
  if(!fn) {
    if(reducedFn || reducedMql || reducedValid) {
      reducedFn=null;
      invalidateReduced();
      reducedValue=false;
    }
    return false;
  }
  if(fn!==reducedFn || !reducedValid) {
    detachReduced();
    reducedFn=fn;
    try {
      reducedMql=matchMedia(REDUCED_QUERY) || null;
    } catch(_) {
      reducedMql=null;
    }
    reducedValue=Boolean(reducedMql && reducedMql.matches);
    reducedValid=true;
    if(reducedMql) {
      try {
        if(typeof reducedMql.addEventListener==='function') {
          reducedMql.addEventListener('change',invalidateReduced);
          reducedListening=true;
        } else if(typeof reducedMql.addListener==='function') {
          reducedMql.addListener(invalidateReduced);
          reducedListening=true;
        }
      } catch(_) {}
    }
  }
  return reducedListening?reducedValue:Boolean(reducedMql && reducedMql.matches);
}
function blend(a,b,p) {return {x:a.x+(b.x-a.x)*p,y:a.y+(b.y-a.y)*p,w:a.w+(b.w-a.w)*p,h:a.h+(b.h-a.h)*p};}
function sample(vp) {
  if(!item) return null;
  var p=animation.progress(at,reduced()?0:(closing?CLOSE_MS:OPEN_MS));
  var k=animation.easing.inOutCubic(p);
  var target=viewer.rect(vp);
  return {rect:closing?blend(closeFrom,targetSource(vp),k):blend(from,target,k),
    opacity:closing?1-k:k,busy:p<1};
}
function targetSource(vp) {
  if(vp.height===originHeight) return from;
  // Keep the origin within the visible month if the viewport changes while inspecting.
  return {x:from.x,y:Math.max(layout.contentTop(vp)+76,Math.min(from.y,layout.contentBottom(vp)-from.h-32)),w:from.w,h:from.h};
}
function open(zone,vp) {
  if(!zone || !zone.entry || item) return;
  var entry=zone.entry;
  var role=roles.find(function(role){return role.id===entry.roleId;}) ||
    {id:entry.roleId || entry.roleName,name:entry.roleName,emoji:entry.emoji,gradient:entry.gradient,
      tagline:'',intro:'那天当的是这位'};
  item={draw:{date:zone.date,role:role}};
  headerText=String(zone.date || '').replace(/-/g,' / ')+' · '+layout.weekdayZh(zone.date);
  from=Object.assign({},zone.sourceRect || zone.rect);
  at=animation.now();closing=false;closeFrom=null;originHeight=vp.height;
  viewer.cancel();
  viewer.sync(item);
}
function close(vp) {
  if(!item || closing) return;
  closeFrom=sample(vp).rect;closing=true;at=animation.now();viewer.cancel();
}
function release() {item=null;headerText='';closing=false;closeFrom=null;viewer.reset();}
function active() {return Boolean(item);}
function interactive() {return item && !closing;}
function busy(vp) {return Boolean(item && (sample(vp).busy || viewer.snapshot().busy));}
function snapshot() {return Object.assign({active:active(),date:item && item.draw.date,roleId:item && item.draw.role.id,closing:closing},viewer.snapshot());}
function render(vp) {
  if(!item) return [];
  var pose=sample(vp);
  if(closing && !pose.busy) {release();return [];}
  var c=draw.getCtx();
  var bottom=layout.contentBottom(vp);
  c.save();c.globalAlpha*=pose.opacity;
  // Hide the calendar title and statistics while the focused card owns the view.
  c.fillStyle=theme.sheetFill;c.fillRect(0,0,layout.W,bottom);
  draw.text(headerText,layout.W/2,vp.safeTop+40,
    {size:14,color:theme.bodyBright,align:'center'});
  var closeRect={x:layout.W-layout.PAD-40,y:vp.safeTop+16,w:40,h:40};
  draw.text('×',closeRect.x+20,closeRect.y+27,{size:26,color:theme.bodyBright,align:'center'});
  c.restore();
  // The moving miniature uses the same card texture as the final interactive view.
  var zones=viewer.render(vp,item,{rect:pose.rect,hint:false,zoneId:'calendar-card'}).zones;
  if(!closing) {
    c.save();c.globalAlpha*=pose.opacity;
    var r=viewer.rect(vp);
    draw.text('划着转转 · 点一下翻面',layout.W/2,r.y+r.h+48,{size:12,color:theme.bodyBright,align:'center'});
    c.restore();
  }
  var out=[{id:'calendar-card-dismiss',rect:{x:0,y:0,w:layout.W,h:bottom}}];
  if(!closing) {
    for(var i=0;i<zones.length;i++) out.push(zones[i]);
  }
  out.push({id:'calendar-card-close',rect:closeRect});
  return out;
}
function begin(x,y) {if(interactive())viewer.begin(x,y);}
function move(x,y) {if(interactive())viewer.move(x,y);}
function end(cancelled,tapped) {if(interactive())viewer.end(cancelled,tapped);}
function flip() {if(interactive())viewer.flip();}
function cancel() {viewer.cancel();}
module.exports={open:open,close:close,render:render,active:active,interactive:interactive,busy:busy,
  snapshot:snapshot,begin:begin,move:move,end:end,flip:flip,cancel:cancel,release:release,rect:viewer.rect,OPEN_MS:OPEN_MS,CLOSE_MS:CLOSE_MS};
