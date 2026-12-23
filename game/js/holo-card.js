/** Pointer-driven foil material. No timers, RAF, gameplay state or per-frame gradients. */
var env = require('./env.js');
var draw = require('./draw.js');
var animation = require('./animation.js');
var PI = Math.PI, TAU = PI * 2;
var MAX_TILT = 12, RETURN_MS = 420, LERP = .15;
var BORDER_WIDTH = 7, CORNER_RADIUS = 18;
var EPSILON = .0005;
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
function createHoloState() {
  return {nx:0, ny:0, tiltX:0, tiltY:0, glareX:.5, glareY:.5, holoOpacity:0, holoAngle:0,
    target:{nx:0,ny:0,active:false}, returning:null, lastTime:null,
    quality:'full', frozenAngle:0, samples:0, slowFrames:0};
}
function derive(s) {
  s.tiltX = -s.ny * MAX_TILT;
  s.tiltY = s.nx * MAX_TILT;
  s.glareX = s.nx * .5 + .5;
  s.glareY = s.ny * .5 + .5;
  s.holoOpacity = Math.min(1, Math.sqrt(s.nx*s.nx+s.ny*s.ny)) * .55;
}
function setTarget(s, nx, ny) {
  if (!isFinite(nx) || !isFinite(ny)) return false;
  nx = clamp(nx,-1,1); ny = clamp(ny,-1,1);
  var changed = !s.target.active || nx !== s.target.nx || ny !== s.target.ny;
  s.target.nx = nx; s.target.ny = ny; s.target.active = true; s.returning = null;
  return changed;
}
function release(s, time) {
  if (!s.target.active && s.returning) return false;
  var moving = Math.abs(s.nx)>EPSILON || Math.abs(s.ny)>EPSILON;
  var changed = s.target.active || moving;
  s.target.nx = 0; s.target.ny = 0; s.target.active = false;
  if (moving) s.returning = {at:time==null?animation.now():time,nx:s.nx,ny:s.ny};
  else {s.nx=0;s.ny=0;s.returning=null;derive(s);}
  return changed;
}
function busy(s) {
  return Boolean(s.returning || Math.abs(s.nx-s.target.nx)>EPSILON ||
    Math.abs(s.ny-s.target.ny)>EPSILON);
}
function reset(s) {
  s.nx=0;s.ny=0;s.holoAngle=0;s.target.nx=0;s.target.ny=0;s.target.active=false;
  s.returning=null;s.lastTime=null;s.samples=0;s.slowFrames=0;derive(s);
}
function update(s, time, enabled, reduced) {
  if (!enabled) {reset(s);return;}
  var dt = s.lastTime==null ? 1000/60 : Math.max(0,time-s.lastTime);
  s.lastTime = time;
  // Only consecutive interactive frames count; idle gaps/background resumes aren't dropped frames.
  if (busy(s) && dt>0 && dt<=100 && s.quality==='full' && !reduced) {
    s.samples++; if (dt>25) s.slowFrames++;
    if (s.samples>=45) {
      if (s.slowFrames/s.samples>.35) {s.quality='reduced';s.frozenAngle=s.holoAngle;}
      s.samples=0;s.slowFrames=0;
    }
  }
  if (s.returning) {
    var p = animation.progress(s.returning.at, reduced?0:RETURN_MS,time);
    var k = 1-animation.easing.outCubic(p);
    s.nx=s.returning.nx*k;s.ny=s.returning.ny*k;
    if (p===1) {s.nx=0;s.ny=0;s.returning=null;}
  } else {
    var alpha = reduced?1:1-Math.pow(1-LERP,Math.min(dt,64)/(1000/60));
    s.nx+=(s.target.nx-s.nx)*alpha;s.ny+=(s.target.ny-s.ny)*alpha;
    if (Math.abs(s.nx-s.target.nx)<=EPSILON) s.nx=s.target.nx;
    if (Math.abs(s.ny-s.target.ny)<=EPSILON) s.ny=s.target.ny;
  }
  derive(s);
  // Hold the last hue while releasing/at center, rather than jump to atan2(0,0).
  if (s.target.active && s.holoOpacity>.002) {
    var angle=Math.atan2(s.ny,s.nx),delta=(angle-s.holoAngle+PI)%TAU;
    if (delta<0) delta+=TAU;
    s.holoAngle+=delta-PI;
  }
}
function roundPath(c,x,y,w,h,r,reverse) {
  r=Math.min(r,w/2,h/2);
  c.moveTo(x+r,y);
  if (reverse) {
    c.quadraticCurveTo(x,y,x,y+r);c.lineTo(x,y+h-r);
    c.quadraticCurveTo(x,y+h,x+r,y+h);c.lineTo(x+w-r,y+h);
    c.quadraticCurveTo(x+w,y+h,x+w,y+h-r);c.lineTo(x+w,y+r);
    c.quadraticCurveTo(x+w,y,x+w-r,y);c.lineTo(x+r,y);
  } else {
    c.lineTo(x+w-r,y);c.quadraticCurveTo(x+w,y,x+w,y+r);c.lineTo(x+w,y+h-r);
    c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);c.lineTo(x+r,y+h);
    c.quadraticCurveTo(x,y+h,x,y+h-r);c.lineTo(x,y+r);
    c.quadraticCurveTo(x,y,x+r,y);
  }
  c.closePath();
}
function clip(c,x,y,w,h,r) {c.beginPath();roundPath(c,x,y,w,h,r);c.clip();}
var HUE_STOPS=[[255,104,147],[255,179,105],[244,232,149],[127,225,188],
  [115,201,241],[150,152,238],[207,158,237],[255,104,147]];
function hue(h) {
  var p=h*(HUE_STOPS.length-1),i=Math.min(HUE_STOPS.length-2,Math.floor(p)),t=p-i;
  var a=HUE_STOPS[i],b=HUE_STOPS[i+1];
  return 'rgb('+Math.round(a[0]+(b[0]-a[0])*t)+','+
    Math.round(a[1]+(b[1]-a[1])*t)+','+Math.round(a[2]+(b[2]-a[2])*t)+')';
}
function shrinkCanvas(target) {
  if (target) {target.width=1;target.height=1;}
}
function createRenderer(options) {
  var o=options||{},w=o.width||280,h=o.height||420,border=o.borderWidth||BORDER_WIDTH;
  var radius=o.radius||CORNER_RADIUS,cache=null,cacheDpr=0,failed=false,source=null;
  var hasComposed=false,lastNx=0,lastNy=0,lastAngle=0,lastOpacity=0,lastQuality='',lastFrozenAngle=0,lastLevel=1;
  function disposeCache() {
    if (!cache) return;
    shrinkCanvas(cache.film);shrinkCanvas(cache.glare);shrinkCanvas(cache.sweep);
    shrinkCanvas(cache.rim);shrinkCanvas(cache.output);
    cache=null;
  }
  function canvas(width,height) {
    var wx=env.getWx(),target;
    if (o.createCanvas) target=o.createCanvas(width,height);
    else if (wx && typeof wx.createOffscreenCanvas==='function') target=wx.createOffscreenCanvas({type:'2d',width:width,height:height});
    else if (wx && typeof wx.createCanvas==='function') target=wx.createCanvas();
    if (!target || target===draw.getCanvas()) throw new Error('No secondary Canvas');
    if (target.width!==width) target.width=width;
    if (target.height!==height) target.height=height;
    if (!target.getContext('2d')) throw new Error('No secondary 2D context');
    return target;
  }
  function blendMode(c) {
    var previous=c.globalCompositeOperation;
    try {
      for (var i=0;i<2;i++) {
        var mode=i?'soft-light':'overlay';c.globalCompositeOperation=mode;
        if (c.globalCompositeOperation===mode) return mode;
      }
    } catch (_) {}
    finally {c.globalCompositeOperation=previous||'source-over';}
    return 'source-over';
  }
  function prepare(dpr) {
    if (dpr===cacheDpr) return cache;
    disposeCache();
    cacheDpr=dpr;failed=false;source=null;hasComposed=false;
    var allocated=[];
    try {
      // A diagonal-sized square covers all card corners at every rotation angle.
      var size=Math.ceil(Math.sqrt(w*w+h*h)*dpr)+4;
      var film=canvas(size,size);allocated.push(film);
      var fc=film.getContext('2d'),half=size/2;
      for(var i=0;i<128;i++) {
        var a=i/128*TAU,b=(i+1.15)/128*TAU;
        fc.beginPath();fc.moveTo(half,half);fc.arc(half,half,size,a,b);fc.closePath();
        fc.fillStyle=hue(i/128);fc.fill();
      }
      var glare=canvas(Math.ceil(h*dpr),Math.ceil(h*dpr));allocated.push(glare);
      var gc=glare.getContext('2d'),gh=glare.width/2;
      var radial=gc.createRadialGradient(gh,gh,0,gh,gh,gh);
      radial.addColorStop(0,'rgba(255,255,255,.85)');radial.addColorStop(.28,'rgba(255,255,255,.23)');
      radial.addColorStop(1,'rgba(255,255,255,0)');gc.fillStyle=radial;gc.fillRect(0,0,glare.width,glare.height);
      var sweep=canvas(Math.ceil(w*.32*dpr),Math.ceil(h*2*dpr));allocated.push(sweep);
      var sc=sweep.getContext('2d');
      var band=sc.createLinearGradient(0,0,sweep.width,0);
      band.addColorStop(0,'rgba(255,255,255,0)');band.addColorStop(.5,'rgba(255,255,255,.55)');
      band.addColorStop(1,'rgba(255,255,255,0)');sc.fillStyle=band;sc.fillRect(0,0,sweep.width,sweep.height);
      var rim=canvas(Math.ceil(w*dpr),Math.ceil(h*dpr));allocated.push(rim);
      var rc=rim.getContext('2d');
      rc.scale(dpr,dpr);
      var metal=rc.createLinearGradient(0,0,w,h);
      metal.addColorStop(0,'#f4f6f8');metal.addColorStop(.23,'#c0c6ce');metal.addColorStop(.47,'#9aa3ad');
      metal.addColorStop(.7,'#f4f6f8');metal.addColorStop(1,'#b1bbc7');
      rc.beginPath();roundPath(rc,border/2,border/2,w-border,h-border,radius-border/2);
      rc.strokeStyle=metal;rc.lineWidth=border;rc.stroke();
      rc.beginPath();roundPath(rc,.8,.8,w-1.6,h-1.6,radius-.8);
      rc.strokeStyle='rgba(255,255,255,.78)';rc.lineWidth=.8;rc.stroke();
      rc.beginPath();roundPath(rc,border+.5,border+.5,w-2*border-1,h-2*border-1,radius-border);
      rc.strokeStyle='rgba(255,255,255,.45)';rc.lineWidth=.7;rc.stroke();
      var output=canvas(rim.width,rim.height);allocated.push(output);
      var outCtx=output.getContext('2d');
      cache={film:film,glare:glare,sweep:sweep,rim:rim,output:output,ctx:outCtx,dpr:dpr,
        filmW:film.width/dpr,filmH:film.height/dpr,mode:blendMode(outCtx)};
      return cache;
    } catch (_) {
      for (var j=0;j<allocated.length;j++) shrinkCanvas(allocated[j]);
      failed=true;return null;
    }
  }
  function surface(image,s,level) {
    if (!image) return image;
    // 普卡（显式传入 level < 2）绝不套彩虹膜与金属彩光边框
    if (typeof level === 'number' && level < 2) return image;
    var lv=level>=3?3:(level>=2?2:1);
    var dpr=Math.max(1,Math.min(1.5,env.size().pixelRatio||1)),res=prepare(dpr);
    if (!res || failed) return image;
    if (image===source && hasComposed && s.nx===lastNx && s.ny===lastNy && s.holoAngle===lastAngle &&
        s.holoOpacity===lastOpacity && s.quality===lastQuality && s.frozenAngle===lastFrozenAngle && lv===lastLevel) return res.output;
    var c=res.ctx,saved=0;c.save();saved++;
    try {
      c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';
      c.clearRect(0,0,res.output.width,res.output.height);c.scale(dpr,dpr);
      clip(c,0,0,w,h,radius);
      // L0: untouched artwork and typography, already cached by the viewer.
      c.drawImage(image,0,0,w,h);
      var mag=s.holoOpacity/.55,angle=s.quality==='reduced'?s.frozenAngle:s.holoAngle;
      var filmW=res.filmW,filmH=res.filmH,sourceOver=res.mode==='source-over';
      // L1 & L2 share the same inner rounded clip (Lv3 adds subtle resting prism luster without per-frame gradients/shadowBlur).
      var effectiveOpacity=lv>=3?Math.max(s.holoOpacity,.16):s.holoOpacity;
      if (effectiveOpacity>.001) {
        c.save();saved++;clip(c,border,border,w-2*border,h-2*border,radius-border);
        c.globalCompositeOperation=res.mode;
        // L1: faint film; Lv3 boosts prismatic luster while keeping artwork readable.
        c.save();saved++;
        var filmGain=lv>=3?(sourceOver ? .13 : .76):(sourceOver ? .10 : .62);
        c.globalAlpha=effectiveOpacity*filmGain;
        c.translate(w/2,h/2);c.rotate(angle);
        c.drawImage(res.film,-filmW/2,-filmH/2,filmW,filmH);
        c.restore();saved--;
        // L2: both light stamps follow the smoothed pose in local card coordinates.
        var lightMag=lv>=3?Math.min(1,Math.max(.18,mag*1.25)):mag;
        if (lightMag>.002) {
          c.globalAlpha=lightMag*(sourceOver ? .12 : (lv>=3 ? .52 : .42));
          c.drawImage(res.glare,s.glareX*w-h*.5,s.glareY*h-h*.5,h,h);
          c.translate(w/2+s.nx*w*.38,h/2+s.ny*h*.10);c.rotate((-22+s.tiltY*.7-s.tiltX*.25)*PI/180);
          c.globalAlpha=lightMag*(sourceOver ? .08 : (lv>=3 ? .40 : .30));
          c.drawImage(res.sweep,-w*.16,-h,w*.32,h*2);
        }
        c.restore();saved--;
      }
      // L3: rim (Lv1 silver at rest, Lv2 vibrant rainbow rim, Lv3 full prismatic rim + golden highlight hairline).
      c.drawImage(res.rim,0,0,w,h);
      c.save();saved++;c.beginPath();roundPath(c,1.5,1.5,w-3,h-3,radius-1.5);
      roundPath(c,border,border,w-2*border,h-2*border,radius-border,true);c.clip();
      c.globalCompositeOperation='source-over';
      c.globalAlpha=lv>=3?(.86+mag*.14):(lv===2?(.60+mag*.38):(.24+mag*.72));
      c.translate(w/2,h/2);c.rotate(angle);
      c.drawImage(res.film,-filmW/2,-filmH/2,filmW,filmH);
      c.restore();saved--;
      if (lv>=2) {
        c.beginPath();roundPath(c,border+.5,border+.5,w-2*border-1,h-2*border-1,radius-border);
        c.strokeStyle=lv>=3?'rgba(255,246,204,.82)':'rgba(255,255,255,.55)';
        c.lineWidth=lv>=3?1.2:.85;c.stroke();
      }
      source=image;hasComposed=true;
      lastNx=s.nx;lastNy=s.ny;lastAngle=s.holoAngle;lastOpacity=s.holoOpacity;
      lastQuality=s.quality;lastFrozenAngle=s.frozenAngle;lastLevel=lv;
      return res.output;
    } catch (_) {failed=true;return image;}
    finally {while(saved>0) {c.restore();saved--;}}
  }
  function releaseCache() {disposeCache();cacheDpr=0;hasComposed=false;source=null;failed=false;}
  return {surface:surface,release:releaseCache};
}
module.exports={createHoloState:createHoloState,setTarget:setTarget,release:release,update:update,busy:busy,
  reset:reset,createRenderer:createRenderer,MAX_TILT:MAX_TILT,RETURN_MS:RETURN_MS,
  BORDER_WIDTH:BORDER_WIDTH,CORNER_RADIUS:CORNER_RADIUS};
