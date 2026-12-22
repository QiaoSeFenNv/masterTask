/** Read-only calendar card lightbox. Supports single or multiple draws on the same day; viewer & texture cache are independent of today. */
var draw=require('./draw.js');
var layout=require('./layout.js');
var theme=require('./theme.js');
var animation=require('./animation.js');
var cardLevel=require('./card-level.js');
var roles=require('../data/roles.js').roles;
var viewer=require('./today-card.js').create();
var items=[],activeIndex=0,item=null,dateStr='',from=null,at=0,closing=false,closeFrom=null,originHeight=0;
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
function cardTargetRect(vp) {
  return viewer.rect(vp);
}
function sample(vp) {
  if(!item) return null;
  var p=animation.progress(at,reduced()?0:(closing?CLOSE_MS:OPEN_MS));
  var k=animation.easing.inOutCubic(p);
  var target=cardTargetRect(vp);
  return {rect:closing?blend(closeFrom,targetSource(vp),k):blend(from,target,k),
    opacity:closing?1-k:k,busy:p<1};
}
function targetSource(vp) {
  if(vp.height===originHeight) return from;
  // Keep the origin within the visible month if the viewport changes while inspecting.
  return {x:from.x,y:Math.max(layout.contentTop(vp)+76,Math.min(from.y,layout.contentBottom(vp)-from.h-32)),w:from.w,h:from.h};
}
function buildItem(date,entry,idx) {
  var role=roles.find(function(r){return r.id===entry.roleId;}) ||
    {id:entry.roleId || entry.roleName,name:entry.roleName,emoji:entry.emoji,gradient:entry.gradient,
      tagline:'',intro:'那天当的是这位'};
  var times=typeof entry.times==='number'?entry.times:0;
  var lv=typeof entry.level==='number' && entry.level>0?entry.level:cardLevel.levelOf(times);
  return {
    draw:{
      date:date,
      role:role,
      seed:entry.seed || (date+':'+idx+':'+role.id),
      seq:entry.seq || (idx+1),
      source:entry.source || 'base',
      times:times,
      level:lv,
    },
  };
}
function headerLabel() {
  var base=String(dateStr || '').replace(/-/g,' / ')+' · '+layout.weekdayZh(dateStr);
  if(items.length>1) return base+' · 第 '+(activeIndex+1)+' / '+items.length+' 张';
  return base;
}
function open(zone,vp) {
  if(!zone || item) return;
  var list=Array.isArray(zone.entries) && zone.entries.length ? zone.entries : (zone.entry ? [zone.entry] : []);
  if(!list.length) return;
  dateStr=zone.date || '';
  items=list.map(function(e,idx){return buildItem(dateStr,e,idx);});
  activeIndex=0;
  item=items[0];
  from=Object.assign({},zone.sourceRect || zone.rect);
  at=animation.now();closing=false;closeFrom=null;originHeight=vp.height;
  viewer.cancel();
  viewer.sync(item);
}
function select(index) {
  if(!items.length || closing) return false;
  var next=Math.max(0,Math.min(items.length-1,Number(index)||0));
  if(next===activeIndex && item===items[next]) return false;
  activeIndex=next;
  item=items[activeIndex];
  viewer.cancel();
  viewer.sync(item);
  return true;
}
function prev() {
  if(items.length<=1 || closing) return false;
  return select((activeIndex-1+items.length)%items.length);
}
function next() {
  if(items.length<=1 || closing) return false;
  return select((activeIndex+1)%items.length);
}
function close(vp) {
  if(!item || closing) return;
  closeFrom=sample(vp).rect;closing=true;at=animation.now();viewer.cancel();
}
function release() {items=[];activeIndex=0;item=null;dateStr='';closing=false;closeFrom=null;viewer.reset();}
function active() {return Boolean(item);}
function interactive() {return item && !closing;}
function busy(vp) {return Boolean(item && (sample(vp).busy || viewer.snapshot().busy));}
function snapshot() {
  return Object.assign({
    active:active(),
    date:item && item.draw.date,
    roleId:item && item.draw.role.id,
    count:items.length,
    activeIndex:activeIndex,
    level:item && item.draw.level || 0,
    times:item && item.draw.times || 0,
    closing:closing,
  },viewer.snapshot());
}
function render(vp) {
  if(!item) return [];
  var pose=sample(vp);
  if(closing && !pose.busy) {release();return [];}
  var c=draw.getCtx();
  var bottom=layout.contentBottom(vp);
  c.save();c.globalAlpha*=pose.opacity;
  // Hide the calendar title and statistics while the focused card owns the view.
  c.fillStyle=theme.sheetFill;c.fillRect(0,0,layout.W,bottom);
  draw.text(headerLabel(),layout.W/2,vp.safeTop+40,
    {size:14,color:theme.bodyBright,align:'center'});
  var closeRect={x:layout.W-layout.PAD-40,y:vp.safeTop+16,w:40,h:40};
  draw.text('×',closeRect.x+20,closeRect.y+27,{size:26,color:theme.bodyBright,align:'center'});
  c.restore();
  // The moving miniature uses the same card texture as the final interactive view.
  var curTimes=item.draw.times || 0;
  var curLevel=item.draw.level || cardLevel.levelOf(curTimes);
  var zones=viewer.render(vp,item,{rect:pose.rect,hint:false,zoneId:'calendar-card',times:curTimes,level:curLevel}).zones;
  var extraZones=[];
  if(!closing) {
    c.save();c.globalAlpha*=pose.opacity;
    var vSnap=viewer.snapshot();
    if(!vSnap.back && curLevel>=1) {
      cardLevel.paintBadge(pose.rect.x+pose.rect.w-10,pose.rect.y+10,curLevel,curTimes,{
        align:'right',
        showTimes:curTimes>=2,
      });
    }
    if(items.length>1) {
      var r=cardTargetRect(vp);
      // 左右快速切换箭头
      var arrowY=r.y+r.h/2-20;
      var prevRect={x:Math.max(4,r.x-42),y:arrowY,w:36,h:40};
      var nextRect={x:Math.min(layout.W-40,r.x+r.w+6),y:arrowY,w:36,h:40};
      draw.text('‹',prevRect.x+18,prevRect.y+28,{size:28,color:theme.bodyBright,align:'center'});
      draw.text('›',nextRect.x+18,nextRect.y+28,{size:28,color:theme.bodyBright,align:'center'});
      extraZones.push({id:'calendar-card-prev',rect:prevRect});
      extraZones.push({id:'calendar-card-next',rect:nextRect});
    }
    c.restore();
  }
  var out=[{id:'calendar-card-dismiss',rect:{x:0,y:0,w:layout.W,h:bottom}}];
  if(!closing) {
    for(var i=0;i<zones.length;i++) out.push(zones[i]);
    for(var ei=0;ei<extraZones.length;ei++) out.push(extraZones[ei]);
  }
  out.push({id:'calendar-card-close',rect:closeRect});
  return out;
}
function begin(x,y) {if(interactive())viewer.begin(x,y);}
function move(x,y) {if(interactive())viewer.move(x,y);}
function end(cancelled,tapped) {if(interactive())viewer.end(cancelled,tapped);}
function flip() {if(interactive())viewer.flip();}
function cancel() {viewer.cancel();}
module.exports={open:open,close:close,select:select,prev:prev,next:next,render:render,active:active,interactive:interactive,busy:busy,
  snapshot:snapshot,begin:begin,move:move,end:end,flip:flip,cancel:cancel,release:release,rect:viewer.rect,OPEN_MS:OPEN_MS,CLOSE_MS:CLOSE_MS};
