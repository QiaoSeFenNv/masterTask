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
function hue(h) {
  var stops=[[255,104,147],[255,179,105],[244,232,149],[127,225,188],
    [115,201,241],[150,152,238],[207,158,237],[255,104,147]];
  var p=h*(stops.length-1),i=Math.min(stops.length-2,Math.floor(p)),t=p-i;
  return 'rgb('+stops[i].map(function(n,j){return Math.round(n+(stops[i+1][j]-n)*t);}).join(',')+')';
}
function createRenderer(options) {
  var o=options||{},w=o.width||280,h=o.height||420,border=o.borderWidth||BORDER_WIDTH;
  var radius=o.radius||CORNER_RADIUS,cache=null,cacheKey='',failed=false,composedKey='',source=null;
  function canvas(width,height) {
    var wx=env.getWx(),target;
    if (o.createCanvas) target=o.createCanvas(width,height);
    else if (typeof wx.createOffscreenCanvas==='function') target=wx.createOffscreenCanvas({type:'2d',width:width,height:height});
    else if (typeof wx.createCanvas==='function') target=wx.createCanvas();
    if (!target || target===draw.getCanvas()) throw new Error('No secondary Canvas');
    target.width=width;target.height=height;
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
    var next=String(dpr);
    if (next===cacheKey) return cache;
    cacheKey=next;cache=null;failed=false;source=null;composedKey='';
    try {
      // A diagonal-sized square covers all card corners at every rotation angle.
      var size=Math.ceil(Math.sqrt(w*w+h*h)*dpr)+4;
      var film=canvas(size,size),fc=film.getContext('2d'),half=size/2;
      for(var i=0;i<128;i++) {
        var a=i/128*TAU,b=(i+1.15)/128*TAU;
        fc.beginPath();fc.moveTo(half,half);fc.arc(half,half,size,a,b);fc.closePath();
        fc.fillStyle=hue(i/128);fc.fill();
      }
      var glare=canvas(Math.ceil(h*dpr),Math.ceil(h*dpr)),gc=glare.getContext('2d'),gh=glare.width/2;
      var radial=gc.createRadialGradient(gh,gh,0,gh,gh,gh);
      radial.addColorStop(0,'rgba(255,255,255,.85)');radial.addColorStop(.28,'rgba(255,255,255,.23)');
      radial.addColorStop(1,'rgba(255,255,255,0)');gc.fillStyle=radial;gc.fillRect(0,0,glare.width,glare.height);
      var sweep=canvas(Math.ceil(w*.32*dpr),Math.ceil(h*2*dpr)),sc=sweep.getContext('2d');
      var band=sc.createLinearGradient(0,0,sweep.width,0);
      band.addColorStop(0,'rgba(255,255,255,0)');band.addColorStop(.5,'rgba(255,255,255,.55)');
      band.addColorStop(1,'rgba(255,255,255,0)');sc.fillStyle=band;sc.fillRect(0,0,sweep.width,sweep.height);
      var rim=canvas(Math.ceil(w*dpr),Math.ceil(h*dpr)),rc=rim.getContext('2d');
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
      var output=canvas(rim.width,rim.height);
      cache={film:film,glare:glare,sweep:sweep,rim:rim,output:output,dpr:dpr,
        mode:blendMode(output.getContext('2d'))};
      return cache;
    } catch (_) {failed=true;return null;}
  }
  function surface(image,s) {
    if (!image) return image;
    var dpr=Math.max(1,Math.min(1.5,env.size().pixelRatio||1)),res=prepare(dpr);
    if (!res || failed) return image;
    var key=[s.nx,s.ny,s.holoAngle,s.holoOpacity,s.quality,s.frozenAngle].join(':');
    if (image===source && key===composedKey) return res.output;
    var c=res.output.getContext('2d'),saved=0;c.save();saved++;
    try {
      c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';
      c.clearRect(0,0,res.output.width,res.output.height);c.scale(dpr,dpr);
      clip(c,0,0,w,h,radius);
      // L0: untouched artwork and typography, already cached by the viewer.
      c.drawImage(image,0,0,w,h);
      var mag=s.holoOpacity/.55,angle=s.quality==='reduced'?s.frozenAngle:s.holoAngle;
      // L1: faint film; no idle animation or temporal sweep. Low-quality freezes hue rotation.
      if (s.holoOpacity>.001) {
        c.save();saved++;clip(c,border,border,w-2*border,h-2*border,radius-border);
        c.globalCompositeOperation=res.mode;c.globalAlpha=s.holoOpacity*(res.mode==='source-over' ? .10 : .32);
        c.translate(w/2,h/2);c.rotate(angle);
        c.drawImage(res.film,-res.film.width/dpr/2,-res.film.height/dpr/2,res.film.width/dpr,res.film.height/dpr);
        c.restore();saved--;
      }
      // L2: both light stamps follow the smoothed pose in local card coordinates.
      if (mag>.002) {
        c.save();saved++;clip(c,border,border,w-2*border,h-2*border,radius-border);
        c.globalCompositeOperation=res.mode;c.globalAlpha=mag*(res.mode==='source-over' ? .12 : .42);
        c.drawImage(res.glare,s.glareX*w-h*.5,s.glareY*h-h*.5,h,h);
        c.translate(w/2+s.nx*w*.38,h/2+s.ny*h*.10);c.rotate((-22+s.tiltY*.7-s.tiltX*.25)*PI/180);
        c.globalAlpha=mag*(res.mode==='source-over' ? .07 : .30);
        c.drawImage(res.sweep,-w*.16,-h,w*.32,h*2);c.restore();saved--;
      }
      // L3: silver dominates at rest. Opposite winding clips a ring without evenodd/mask support.
      c.drawImage(res.rim,0,0,w,h);
      c.save();saved++;c.beginPath();roundPath(c,1.5,1.5,w-3,h-3,radius-1.5);
      roundPath(c,border,border,w-2*border,h-2*border,radius-border,true);c.clip();
      c.globalCompositeOperation='source-over';c.globalAlpha=.16+mag*.54;
      c.translate(w/2,h/2);c.rotate(angle);
      c.drawImage(res.film,-res.film.width/dpr/2,-res.film.height/dpr/2,res.film.width/dpr,res.film.height/dpr);
      c.restore();saved--;source=image;composedKey=key;
      return res.output;
    } catch (_) {failed=true;return image;}
    finally {while(saved>0) {c.restore();saved--;}}
  }
  function releaseCache() {cache=null;cacheKey='';composedKey='';source=null;failed=false;}
  return {surface:surface,release:releaseCache};
}
module.exports={createHoloState:createHoloState,setTarget:setTarget,release:release,update:update,busy:busy,
  reset:reset,createRenderer:createRenderer,MAX_TILT:MAX_TILT,RETURN_MS:RETURN_MS,
  BORDER_WIDTH:BORDER_WIDTH,CORNER_RADIUS:CORNER_RADIUS};
