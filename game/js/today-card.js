/** A read-only double-sided role card, projected in Canvas 2D. Uses the shared clock. */
var draw = require('./draw.js');
var env = require('./env.js');
var layout = require('./layout.js');
var theme = require('./theme.js');
var animation = require('./animation.js');
var cardface = require('./cardface.js');
var holoCard = require('./holo-card.js');
var parallaxCard = require('./parallax-card.js');
var assets = require('./assets.js');
var roleLines = require('./role-lines.js');
var PI = Math.PI;
var TURN_MS = 420;
var TW = 280, TH = 420;
var EMPTY_OPTS = {};
var TASK_DONE_PREFIX = 'today_task_done:';
var memoryTaskDone = {};
function taskDoneKey(date, roleId) {
  var d = String(date || '').trim();
  var id = typeof roleId === 'string' ? roleId.trim() : (roleId && roleId.id ? String(roleId.id).trim() : '');
  if (!d || !id) return '';
  return TASK_DONE_PREFIX + d + ':' + id;
}
function taskStorage() {
  try {
    var w = env.getWx();
    if (w && typeof w.getStorageSync === 'function' && typeof w.setStorageSync === 'function') return w;
  } catch (_) {}
  return null;
}
function isTaskDone(date, roleId) {
  var k = taskDoneKey(date, roleId);
  if (!k) return false;
  var w = taskStorage();
  if (w) {
    try {
      var v = w.getStorageSync(k);
      return v === '1' || v === true;
    } catch (_) {}
  }
  return Boolean(memoryTaskDone[k]);
}
function setTaskDone(date, roleId, done) {
  var k = taskDoneKey(date, roleId);
  if (!k) return false;
  var next = Boolean(done);
  var w = taskStorage();
  if (w) {
    try {
      if (next) w.setStorageSync(k, '1');
      else if (typeof w.removeStorageSync === 'function') w.removeStorageSync(k);
      else w.setStorageSync(k, '');
      return next;
    } catch (_) {}
  }
  if (next) memoryTaskDone[k] = true;
  else delete memoryTaskDone[k];
  return next;
}
function toggleTaskDone(date, roleId) {
  return setTaskDone(date, roleId, !isTaskDone(date, roleId));
}
var SHADOW_STOPS = [[0,'rgba(18,15,22,.13)'],[.55,'rgba(18,15,22,.06)'],[1,'rgba(18,15,22,0)']];
var LIGHT_WHITE_STOPS = [[0,'rgba(255,255,255,0)'],[.45,'#ffffff'],[.65,'rgba(255,255,255,0)'],[1,'rgba(255,255,255,0)']];
var LIGHT_BLACK_STOPS = [[0,'rgba(0,0,0,0)'],[.65,'rgba(0,0,0,0)'],[1,'#000000']];
var CORNER_ARC = (function () {
  var list = [];
  for (var corner = 0; corner < 4; corner++) {
    var sx = (corner === 0 || corner === 3) ? -1 : 1;
    var sy = corner < 2 ? -1 : 1;
    for (var step = 0; step <= 4; step++) {
      var a = (corner * 90 + 180 + step * 22.5) * PI / 180;
      list.push({sx: sx, sy: sy, cos: Math.cos(a), sin: Math.sin(a)});
    }
  }
  return list;
})();
function makePoints(n) {
  var list = new Array(n);
  for (var i = 0; i < n; i++) list[i] = {x: 0, y: 0};
  return list;
}
function shrinkCanvas(canvas) {
  if (!canvas) return;
  try { canvas.width = 1; canvas.height = 1; } catch (_) {}
}
var REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
var reducedFn = null, reducedMql = null, reducedValid = false, reducedValue = false, reducedListening = false;
function detachReduced() {
  if (!reducedMql) return;
  if (reducedListening) {
    try {
      if (typeof reducedMql.removeEventListener === 'function') reducedMql.removeEventListener('change', invalidateReduced);
      else if (typeof reducedMql.removeListener === 'function') reducedMql.removeListener(invalidateReduced);
    } catch (_) {}
  }
  reducedMql = null;
  reducedListening = false;
}
function invalidateReduced() {
  detachReduced();
  reducedValid = false;
}
function reducedMotion() {
  var fn = typeof matchMedia === 'function' ? matchMedia : null;
  if (!fn) {
    if (reducedFn || reducedMql || reducedValid) {
      reducedFn = null;
      invalidateReduced();
      reducedValue = false;
    }
    return false;
  }
  if (fn !== reducedFn || !reducedValid) {
    detachReduced();
    reducedFn = fn;
    try {
      reducedMql = matchMedia(REDUCED_QUERY) || null;
    } catch (_) {
      reducedMql = null;
    }
    reducedValue = Boolean(reducedMql && reducedMql.matches);
    reducedValid = true;
    if (reducedMql) {
      try {
        if (typeof reducedMql.addEventListener === 'function') {
          reducedMql.addEventListener('change', invalidateReduced);
          reducedListening = true;
        } else if (typeof reducedMql.addListener === 'function') {
          reducedMql.addListener(invalidateReduced);
          reducedListening = true;
        }
      } catch (_) {}
    }
  }
  return reducedListening ? reducedValue : Boolean(reducedMql && reducedMql.matches);
}
function createViewer(config) {
var holo=config && config.holo ? holoCard.createHoloState() : null;
var backLabel=(config && config.backLabel) || '人物小记';
var showTodayLine=Boolean(config && config.showTodayLine);
var material=holo ? holoCard.createRenderer() : null, holoEnabled=false;
var parallaxRenderer=parallaxCard.createRenderer({width:TW,height:TH,radius:18});
var deviceTiltActive=false, lastParallaxActive=false;
var key = '', role = null, yaw = 0, pitch = 0, gesture = null, motion = null;
var textures = [null, null], frontImage = null, ratio = 0, bounds = null;
var cornerBuf = makePoints(4), outlineBuf = makePoints(20), rearBuf = makePoints(20), gridBuf = makePoints(35);
function releaseTexture(index) {
  if (textures[index]) {
    shrinkCanvas(textures[index]);
    textures[index] = null;
  }
  if (index === 0) frontImage = null;
}
function releaseTextures() {
  releaseTexture(0);
  releaseTexture(1);
}
assets.onLoad(function () {
  if (textures[0] && (!role || !role.id || assets.role(role.id) !== frontImage)) {
    releaseTexture(0);
  }
  if (role && role.id && parallaxCard.hasRole(role) && typeof assets.peekParallax === 'function' && assets.peekParallax(role.id)) {
    if (material) material.release();
  }
});

function sync(state) {
  var next = state && state.draw && state.draw.role ? state.draw.date + ':' + state.draw.role.id + ':' + (state.draw.seed || '') : '';
  if (next !== key) {
    key = next; role = state && state.draw && state.draw.role || null;
    yaw = 0; pitch = 0; gesture = null; motion = null; releaseTextures(); ratio = 0;
    deviceTiltActive = false; lastParallaxActive = false;
    parallaxRenderer.release();
    if(holo) {holoCard.reset(holo);material.release();}
  }
}
function sample(time) {
  if (!motion) return;
  var p = animation.progress(motion.at, motion.ms, time);
  var k = animation.easing.outCubic(p);
  yaw = motion.yaw + (motion.toYaw - motion.yaw) * k;
  pitch = motion.pitch * (1 - k);
  if (p === 1) { yaw = motion.toYaw % (2 * PI); pitch = 0; motion = null; }
}
function settle(target) {
  motion = {at:animation.now(), ms:reducedMotion() ? 0 : TURN_MS,
    yaw:yaw, pitch:pitch, toYaw:target};
  sample(animation.now());
}
function begin(x, y) {
  if(holo) {
    if(!holoEnabled || motion || !follow(x,y)) return false;
    deviceTiltActive = false;
    gesture={exited:false};return true;
  }
  sample(animation.now());
  gesture = {x:x, y:y, yaw:yaw, pitch:pitch}; motion = null;
}
function move(x, y) {
  if(holo) {
    if(!gesture || gesture.exited) return;
    if(!follow(x,y)) {gesture.exited=true;holoCard.release(holo);}
    return;
  }
  if (!gesture || !bounds || !bounds.w || !bounds.h) return;
  yaw = gesture.yaw + (x - gesture.x) / bounds.w * PI;
  pitch = Math.max(-PI / 3, Math.min(PI / 3, gesture.pitch - (y - gesture.y) / bounds.h * 2));
}
function end(cancelled, tapped) {
  if (!gesture) return;
  if(holo) {
    var exited=gesture.exited;gesture=null;holoCard.release(holo);
    if(tapped && !cancelled && !exited) flip();
    return;
  }
  gesture = null;
  settle(Math.round(yaw / PI) * PI + (tapped && !cancelled ? PI : 0));
}
function flip() {
  if (!role || gesture || motion) return;
  deviceTiltActive = false;
  if(holo) holoCard.release(holo);
  settle(Math.round(yaw / PI) * PI + PI);
}
function cancel() {
  deviceTiltActive = false;
  if(holo) holoCard.reset(holo);
  gesture = null; motion = null;
  yaw = Math.round(yaw / PI) * PI % (2 * PI); pitch = 0;
}
function reset() {
  key='';role=null;yaw=0;pitch=0;gesture=null;motion=null;
  deviceTiltActive=false;lastParallaxActive=false;
  releaseTextures();parallaxRenderer.release();ratio=0;bounds=null;holoEnabled=false;
  if(holo) {holoCard.reset(holo);material.release();}
}
function setTilt(nx, ny) {
  if (!holo || !holoEnabled || gesture || motion || Math.cos(yaw) < 0) return false;
  if (!role || !parallaxCard.hasRole(role)) return false;
  deviceTiltActive = true;
  return holoCard.setTarget(holo, nx, ny);
}
function clearTilt() {
  if (!deviceTiltActive) return false;
  deviceTiltActive = false;
  if (holo && !gesture) return holoCard.release(holo);
  return false;
}
function parallaxInput(back) {
  if (back || !role || !parallaxCard.hasRole(role)) return {active:false, nx:0, ny:0};
  if (holo) {
    if (!holoEnabled || motion) return {active:false, nx:0, ny:0};
    return {active:true, nx:holo.nx, ny:holo.ny};
  }
  if (motion) return {active:false, nx:0, ny:0};
  var cy = Math.cos(yaw);
  if (cy <= 0.15) return {active:false, nx:0, ny:0};
  return {
    active: true,
    nx: Math.max(-1, Math.min(1, Math.sin(yaw) * 1.35)),
    ny: Math.max(-1, Math.min(1, -Math.sin(pitch) * 1.35)),
  };
}
function snapshot() {
  sample(animation.now());
  var isBack = Math.cos(yaw) < 0;
  var pReady = Boolean(role && role.id && typeof assets.peekParallax === 'function' && assets.peekParallax(role.id));
  var pIn = parallaxInput(isBack);
  var pOff = parallaxCard.computeOffsets(pIn.active ? pIn.nx : 0, pIn.active ? pIn.ny : 0, bounds ? bounds.w : TW, bounds ? bounds.h : TH);
  return {yaw:yaw, pitch:pitch, back:isBack, busy:Boolean(motion || (holoEnabled && holoCard.busy(holo))), dragging:Boolean(gesture),
    holo:holo ? {enabled:holoEnabled,nx:holo.nx,ny:holo.ny,tiltX:holo.tiltX,tiltY:holo.tiltY,
      glareX:holo.glareX,glareY:holo.glareY,holoOpacity:holo.holoOpacity,holoAngle:holo.holoAngle,
      quality:holo.quality,active:holo.target.active} : null,
    parallax:parallaxCard.hasRole(role) ? {ready:pReady,active:Boolean(pReady && pIn.active),
      nx:pOff.nx,ny:pOff.ny,bgX:pOff.bgX,bgY:pOff.bgY,fgX:pOff.fgX,fgY:pOff.fgY,frameX:pOff.frameX,frameY:pOff.frameY} : null};
}
function rect(vp) {
  var ch = layout.contentH(vp);
  if (showTodayLine) {
    var h = ch < 246
      ? Math.max(150, ch - 30)
      : Math.max(216, Math.min(348, ch - 216));
    var w = h * TW / TH;
    return {x:(layout.W-w)/2, y:layout.contentTop(vp)+6, w:w, h:h};
  }
  var h2 = Math.max(150, Math.min(TH, ch - 104));
  var w2 = h2 * TW / TH;
  return {x:(layout.W-w2)/2, y:layout.contentTop(vp)+(ch-h2-44)/2, w:w2, h:h2};
}
// Invert the same planar perspective used for drawing, not the inflated axis-aligned hit zone.
function localPoint(x,y) {
  if(!bounds) return null;
  var r=bounds;
  var pYaw=yaw+(holoEnabled?holo.tiltY*PI/180:0),pPitch=pitch+(holoEnabled?holo.tiltX*PI/180:0);
  var cy=Math.cos(pYaw),sy=Math.sin(pYaw),cx=Math.cos(pPitch),sx=Math.sin(pPitch);
  var front=Math.cos(yaw)>=0,px=x-r.x-r.w/2,py=y-r.y-r.h/2,z=front?1:-1,d=900;
  var a=d*cy-px*cx*sy,b=px*sx,c=d*sx*sy-py*cx*sy,e=d*cx+py*sx;
  var u=px*(d-cx*cy*z)-d*sy*z,v=py*(d-cx*cy*z)+d*sx*cy*z,det=a*e-b*c;
  if(Math.abs(det)<.0001) return null;
  var lx=(u*e-b*v)/det,ly=(a*v-u*c)/det;
  if(!isFinite(lx) || !isFinite(ly) || Math.abs(lx)>r.w/2 || Math.abs(ly)>r.h/2) return null;
  return {nx:(front?lx:-lx)/(r.w/2),ny:ly/(r.h/2)};
}
function follow(x,y) {
  var p=localPoint(x,y);
  if(!p) return false;
  holoCard.setTarget(holo,p.nx,p.ny);return true;
}
function hover(x,y) {
  if(!holoEnabled || gesture || motion) return false;
  var p=localPoint(x,y);
  return p?holoCard.setTarget(holo,p.nx,p.ny):holoCard.release(holo);
}
function leave() {return holoEnabled && !gesture ? holoCard.release(holo) : false;}
function projectWith(x, y, z, midX, midY, cy, sy, cx, sx, out) {
  var px = x * cy + z * sy;
  var zz = -x * sy + z * cy;
  var py = y * cx - zz * sx;
  zz = y * sx + zz * cx;
  var k = 900 / (900 - zz);
  out.x = midX + px * k;
  out.y = midY + py * k;
}
function fillCorners(r, z, midX, midY, cy, sy, cx, sx) {
  var hw = r.w / 2, hh = r.h / 2;
  projectWith(-hw, -hh, z, midX, midY, cy, sy, cx, sx, cornerBuf[0]);
  projectWith(hw, -hh, z, midX, midY, cy, sy, cx, sx, cornerBuf[1]);
  projectWith(hw, hh, z, midX, midY, cy, sy, cx, sx, cornerBuf[2]);
  projectWith(-hw, hh, z, midX, midY, cy, sy, cx, sx, cornerBuf[3]);
  return cornerBuf;
}
function fillSilhouette(r, z, midX, midY, cy, sy, cx, sx, buf) {
  var radius = 18 * r.w / TW;
  var dx = r.w / 2 - radius, dy = r.h / 2 - radius;
  for (var i = 0; i < 20; i++) {
    var pt = CORNER_ARC[i];
    projectWith(pt.sx * dx + pt.cos * radius, pt.sy * dy + pt.sin * radius,
      z, midX, midY, cy, sy, cx, sx, buf[i]);
  }
  return buf;
}
function path(c, points) {
  c.beginPath(); c.moveTo(points[0].x,points[0].y);
  for (var i=1;i<points.length;i++) c.lineTo(points[i].x,points[i].y);
  c.closePath();
}
function copyLines(text,width,size) {
  var lines=[],line='';
  var c=draw.getCtx();
  c.save();
  try {
    c.font=draw.font(size);
    var glyphs=Array.from(String(text || ''));
    for(var i=0;i<glyphs.length;i++) {
      var ch=glyphs[i];
      if(ch==='\n') {lines.push(line);line='';continue;}
      if(line && c.measureText(line+ch).width>width) {
        // Keep Chinese closing punctuation with a word, rather than alone on a new line.
        if(/[，。、；：！？）》】」』”]/.test(ch)) {
          var chars=Array.from(line);
          if(chars.length>1) {
            var last=chars.pop();
            lines.push(chars.join(''));line=last+ch;
          } else {lines.push(line);line=ch;}
        } else {lines.push(line);line=ch;}
      } else line+=ch;
    }
  } finally {
    c.restore();
  }
  if(line) lines.push(line);
  return lines;
}
function centeredCopy(text, y, width, size, color) {
  copyLines(text,width,size).forEach(function(line,i) {
    draw.text(line,TW/2,y+i*size*1.5,{size:size,color:color,align:'center'});
  });
}
/** Small four-pointed gold star used as a corner ornament on the back panel. */
function star4(c, x, y, r, color) {
  c.save();
  c.fillStyle = color;
  c.beginPath();
  for (var i = 0; i < 8; i++) {
    var a = i * Math.PI / 4 - Math.PI / 2;
    var rad = i % 2 === 0 ? r : r * 0.28;
    var px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  }
  c.closePath();
  c.fill();
  c.restore();
}
/** Repeating star-and-dot motif along one edge of the back panel. */
function edgeOrnament(c, x0, y0, x1, y1) {
  var dx = x1 - x0, dy = y1 - y0;
  var len = Math.sqrt(dx * dx + dy * dy);
  var step = 22;
  var n = Math.floor(len / step);
  for (var i = 1; i < n; i++) {
    var t = i / n;
    var x = x0 + dx * t, y = y0 + dy * t;
    if (i % 2 === 1) star4(c, x, y, 2.5, 'rgba(176,132,52,.55)');
    else {
      c.save();
      c.fillStyle = 'rgba(176,132,52,.5)';
      c.beginPath();
      c.arc(x, y, 1.2, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }
}
function paintFace(back, parallaxLayers, parX, parY) {
  var c = draw.getCtx();
  if (!back) {
    var paintedParallax = parallaxLayers && parallaxCard.paint(
      0, 0, TW, TH, 18, role, parallaxLayers, parX || 0, parY || 0,
      {border:'rgba(237,220,171,.65)',borderWidth:1.2,innerFrame:true},
      parallaxRenderer.glowCanvasFor(role, parallaxLayers)
    );
    if (!paintedParallax) {
      cardface.paint(0,0,TW,TH,18,role,{emojiSize:80,nameSize:32,tagline:false,
        border:'rgba(237,220,171,.65)',borderWidth:1.2});
      draw.strokeRoundRect(11,11,TW-22,TH-22,12,'rgba(255,255,255,.20)',.7);
    }
  } else {
    draw.fillGradientRect(0,0,TW,TH,['#f8f4e9','#eee7d8'],155,18);
    draw.strokeRoundRect(.7,.7,TW-1.4,TH-1.4,18,'rgba(92,71,38,.36)',1);
    draw.strokeRoundRect(12,12,TW-24,TH-24,11,'rgba(92,71,38,.17)',.7);
    // Gold ornamental frame + four corner stars around the text panel.
    draw.strokeRoundRect(6,6,TW-12,TH-12,15,'rgba(176,132,52,.45)',1);
    star4(c,12,12,5,'rgba(176,132,52,.65)');
    star4(c,TW-12,12,5,'rgba(176,132,52,.65)');
    star4(c,12,TH-12,5,'rgba(176,132,52,.65)');
    star4(c,TW-12,TH-12,5,'rgba(176,132,52,.65)');
    // Star-and-dot texture running along all four sides.
    edgeOrnament(c, 24, 12, TW-24, 12);
    edgeOrnament(c, 24, TH-12, TW-24, TH-12);
    edgeOrnament(c, 12, 24, 12, TH-24);
    edgeOrnament(c, TW-12, 24, TW-12, TH-24);
    draw.text(backLabel,TW/2,38,{size:11,color:'#80735f',align:'center'});
    var nameStr = role.name || '';
    var nameSize = 28;
    if (typeof draw.measure === 'function') {
      while (nameSize > 16 && draw.measure(nameStr, nameSize, '600', true) > TW - 44) nameSize -= 1;
    }
    draw.text(nameStr,TW/2,78,{size:nameSize,weight:'600',serif:true,color:'#302c28',align:'center'});
    var tagLines = copyLines(role.tagline || '',TW-52,12);
    for(var ti=0;ti<tagLines.length && ti<2;ti++) {
      draw.text(tagLines[ti],TW/2,104+ti*18,{size:12,color:'#77654d',align:'center'});
    }
    var divY = tagLines.length > 1 ? 136 : 124;
    draw.fillRect(TW/2-26,divY,18,1,'rgba(176,132,52,.38)');
    draw.fillRect(TW/2+8,divY,18,1,'rgba(176,132,52,.38)');
    star4(c,TW/2,divY+.5,2.6,'rgba(176,132,52,.62)');
    // Fit every role's description cleanly, then fill the lower card-back with the character's daily quote note.
    var todayQuote = roleLines.todayOf(role);
    var introY = divY + 26;
    var text = role.intro || role.tagline || '';
    var size = todayQuote ? 13.5 : 14.5;
    var maxIntroH = todayQuote ? 122 : 176;
    var bodyLines = copyLines(text,TW-60,size);
    while(size>10 && bodyLines.length*size*1.6>maxIntroH) {
      size-=.5;
      bodyLines = copyLines(text,TW-60,size);
    }
    var introStep = size * 1.6;
    for(var bi=0;bi<bodyLines.length;bi++) {
      draw.text(bodyLines[bi],30,introY+bi*introStep,{size:size,color:'#403a32'});
    }
    var introBottom = introY + Math.max(0, bodyLines.length - 1) * introStep + 8;
    if (todayQuote) {
      var qSize = 12;
      var qLines = copyLines(todayQuote, TW - 68, qSize);
      while (qSize > 10 && qLines.length > 3) {
        qSize -= .5;
        qLines = copyLines(todayQuote, TW - 68, qSize);
      }
      var backMotto = typeof roleLines.mottoOf === 'function' ? roleLines.mottoOf(role) : '';
      var mLines = backMotto ? copyLines(backMotto, TW - 68, 9.5) : [];
      var qStep = qSize * 1.58;
      var mStep = 13.5;
      var boxH = 34 + qLines.length * qStep + (mLines.length ? 4 + mLines.length * mStep : 0) + 10;
      var availTop = introBottom + 10;
      var availBot = TH - 40;
      var boxY = Math.max(availTop, Math.min(availBot - boxH, availTop + (availBot - availTop - boxH) / 2));
      draw.roundRect(24, boxY, TW - 48, boxH, 10);
      c.fillStyle = 'rgba(176,132,52,.08)';
      c.fill();
      draw.strokeRoundRect(24, boxY, TW - 48, boxH, 10, 'rgba(176,132,52,.28)', .75);
      draw.text(backLabel === '今天这位' ? '今天可以试试' : '人物一句', TW/2, boxY + 19, {size:10,color:'#8b7248',align:'center'});
      for (var qi = 0; qi < qLines.length; qi++) {
        draw.text(qLines[qi], TW/2, boxY + 40 + qi * qStep, {size:qSize,color:'#3a3126',align:'center'});
      }
      if (mLines.length) {
        var mStartY = boxY + 40 + qLines.length * qStep + 2;
        for (var mi = 0; mi < mLines.length; mi++) {
          draw.text(mLines[mi], TW/2, mStartY + mi * mStep, {size:9.5,serif:true,color:'#8b7248',align:'center'});
        }
      }
    } else {
      var ornY = Math.min(TH - 62, introBottom + 28);
      draw.fillRect(TW/2-22,ornY,14,1,'rgba(176,132,52,.28)');
      draw.fillRect(TW/2+8,ornY,14,1,'rgba(176,132,52,.28)');
      star4(c,TW/2,ornY+.5,2.4,'rgba(176,132,52,.5)');
    }
    draw.text('每日角色',TW/2,TH-24,{size:10,color:'#918471',align:'center'});
  }
}
function surface(back) {
  var dpr = Math.max(1,Math.min(1.5,env.size().pixelRatio || 1));
  if (ratio !== dpr) {ratio=dpr;releaseTextures();}
  var index = back ? 1 : 0;
  if (textures[index]) return textures[index];
  var w = env.getWx(), canvas = null;
  var cw = Math.ceil(TW*dpr), ch = Math.ceil(TH*dpr);
  try {
    if (w && typeof w.createOffscreenCanvas === 'function') {
      canvas = w.createOffscreenCanvas({type:'2d',width:cw,height:ch});
    } else if (w && typeof w.createCanvas === 'function') {
      canvas = w.createCanvas();
    }
    if (!canvas || canvas === draw.getCanvas()) return null;
    if (canvas.width !== cw) canvas.width=cw;
    if (canvas.height !== ch) canvas.height=ch;
    draw.withCanvas(canvas,function(c) {
      c.setTransform(dpr,0,0,dpr,0,0); paintFace(back);
    });
    textures[index]=canvas;
    if (!back) frontImage = role && role.id ? assets.role(role.id) : null;
    return canvas;
  } catch (_) {
    shrinkCanvas(canvas);
    return null;
  }
}
/** Fixed gradient ramps move/rotate with the light; tilt only changes their opacity. */
function paintLight(c,r) {
  var sinYaw=Math.sin(yaw);
  var white=Math.abs(sinYaw)*.13,black=Math.abs(Math.sin(pitch))*.16;
  if (!white && !black) return;
  var dx=r.w*(1+.3*sinYaw),dy=r.h,length=Math.sqrt(dx*dx+dy*dy);
  var span=Math.max(r.w,r.h)*4,alpha=c.globalAlpha;
  c.save();c.beginPath();c.rect(r.x-r.w,r.y-r.h,r.w*3,r.h*3);c.clip();
  c.translate(r.x-r.w*.3*sinYaw,r.y);c.rotate(Math.atan2(dy,dx));c.scale(length,1);
  if (white) {
    c.globalAlpha=alpha*white;
    c.fillStyle=draw.gradient(0,0,1,0,LIGHT_WHITE_STOPS);
    c.fillRect(-span/length,-span,span*2/length,span*2);
  }
  if (black) {
    c.globalAlpha=alpha*black;
    c.fillStyle=draw.gradient(0,0,1,0,LIGHT_BLACK_STOPS);
    c.fillRect(-span/length,-span,span*2/length,span*2);
  }
  c.restore();
}
/** Affine triangles of a small mesh approximate a projective texture without WebGL. */
function triangle(c, image, a,b,d, ux,uy,vx,vy,wx,wy) {
  var det=(vx-ux)*(wy-uy)-(wx-ux)*(vy-uy);
  if (Math.abs(det)<.0001) return;
  var ax=((b.x-a.x)*(wy-uy)-(d.x-a.x)*(vy-uy))/det;
  var ay=((b.y-a.y)*(wy-uy)-(d.y-a.y)*(vy-uy))/det;
  var bx=((d.x-a.x)*(vx-ux)-(b.x-a.x)*(wx-ux))/det;
  var by=((d.y-a.y)*(vx-ux)-(b.y-a.y)*(wx-ux))/det;
  // Overlap subpixel clip edges; the outer card silhouette clips the mesh as a whole.
  var mx=(a.x+b.x+d.x)/3, my=(a.y+b.y+d.y)/3;
  var adx=a.x-mx, ady=a.y-my, al=Math.sqrt(adx*adx+ady*ady)||1;
  var bdx=b.x-mx, bdy=b.y-my, bl=Math.sqrt(bdx*bdx+bdy*bdy)||1;
  var ddx=d.x-mx, ddy=d.y-my, dl=Math.sqrt(ddx*ddx+ddy*ddy)||1;
  c.save();
  c.beginPath();
  c.moveTo(a.x+adx/al*2,a.y+ady/al*2);
  c.lineTo(b.x+bdx/bl*2,b.y+bdy/bl*2);
  c.lineTo(d.x+ddx/dl*2,d.y+ddy/dl*2);
  c.closePath();
  c.clip();
  c.transform(ax,ay,bx,by,a.x-ax*ux-bx*uy,a.y-ay*ux-by*uy);
  c.drawImage(image,0,0); c.restore();
}
function measureTaskPanel(roleObj, panelW) {
  var lineText = typeof roleLines.lineOf === 'function' ? roleLines.lineOf(roleObj) : roleLines.todayOf(roleObj);
  var taskText = typeof roleLines.taskOf === 'function' ? roleLines.taskOf(roleObj) : '';
  var mottoText = typeof roleLines.mottoOf === 'function' ? roleLines.mottoOf(roleObj) : '';
  if (!lineText && !taskText && !mottoText) return null;
  var padX = 14, padY = 12, boxSize = 20, boxGap = 10, statusW = 48;
  var headerTextW = Math.max(120, panelW - padX * 2 - boxSize - boxGap - statusW);
  var bodyTextW = Math.max(140, panelW - padX * 2);
  var lineLines = lineText ? copyLines(lineText, headerTextW, 13) : [];
  var lineStep = 18;
  var headerH = Math.max(boxSize, lineLines.length * lineStep);
  var taskLines = taskText ? copyLines(taskText, bodyTextW, 12) : [];
  var taskStep = 17.5;
  var mottoLines = mottoText ? copyLines(mottoText, bodyTextW, 10.5) : [];
  var mottoStep = 15;
  var h = padY * 2 + headerH;
  if (taskLines.length) h += 10 + taskLines.length * taskStep;
  if (mottoLines.length) h += 8 + mottoLines.length * mottoStep;
  return {
    padX: padX, padY: padY, boxSize: boxSize, boxGap: boxGap,
    lineLines: lineLines, lineStep: lineStep, headerH: headerH,
    taskLines: taskLines, taskStep: taskStep,
    mottoLines: mottoLines, mottoStep: mottoStep,
    h: Math.ceil(h),
  };
}
function paintTaskPanel(c, x, y, w, metrics, done) {
  var h = metrics.h, r = 14;
  draw.roundRect(x, y, w, h, r);
  c.fillStyle = done ? 'rgba(243,250,245,0.92)' : 'rgba(255,255,255,0.88)';
  c.fill();
  draw.strokeRoundRect(x + 0.5, y + 0.5, w - 1, h - 1, r,
    done ? 'rgba(52,199,89,0.45)' : 'rgba(0,0,0,0.09)', 1);

  var boxX = x + metrics.padX;
  var boxY = y + metrics.padY + Math.max(0, (metrics.headerH - metrics.boxSize) / 2);
  var bs = metrics.boxSize;
  draw.roundRect(boxX, boxY, bs, bs, 6);
  if (done) {
    c.fillStyle = '#34c759';
    c.fill();
    c.save();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(boxX + bs * 0.25, boxY + bs * 0.52);
    c.lineTo(boxX + bs * 0.44, boxY + bs * 0.72);
    c.lineTo(boxX + bs * 0.77, boxY + bs * 0.30);
    c.stroke();
    c.restore();
  } else {
    c.fillStyle = '#ffffff';
    c.fill();
    draw.strokeRoundRect(boxX + 0.75, boxY + 0.75, bs - 1.5, bs - 1.5, 5.5, 'rgba(0,0,0,0.24)', 1.3);
  }

  var textX = boxX + bs + metrics.boxGap;
  var lineBaseY = y + metrics.padY + 14;
  for (var li = 0; li < metrics.lineLines.length; li++) {
    draw.text(metrics.lineLines[li], textX, lineBaseY + li * metrics.lineStep, {
      size: 13, weight: '600', color: done ? theme.muted : theme.text,
    });
  }
  draw.text(done ? '已完成' : '点此打勾', x + w - metrics.padX, y + metrics.padY + 13.5, {
    size: 11, weight: done ? '600' : '400', color: done ? '#248a3d' : theme.muted, align: 'right',
  });

  var curY = y + metrics.padY + metrics.headerH;
  if (metrics.taskLines.length) {
    draw.fillRect(x + metrics.padX, curY + 5, w - metrics.padX * 2, 1, 'rgba(0,0,0,0.06)');
    curY += 10;
    var taskBaseY = curY + 12.5;
    for (var ti = 0; ti < metrics.taskLines.length; ti++) {
      draw.text(metrics.taskLines[ti], x + metrics.padX, taskBaseY + ti * metrics.taskStep, {
        size: 12, color: done ? theme.muted : theme.body,
      });
    }
    curY += metrics.taskLines.length * metrics.taskStep;
  }
  if (metrics.mottoLines.length) {
    curY += 8;
    var mottoBaseY = curY + 10.5;
    for (var mi = 0; mi < metrics.mottoLines.length; mi++) {
      draw.text(metrics.mottoLines[mi], x + metrics.padX, mottoBaseY + mi * metrics.mottoStep, {
        size: 10.5, serif: true, color: theme.muted,
      });
    }
  }
}
function render(vp,state,opts) {
  var options=opts || EMPTY_OPTS;
  var now=animation.now();
  sync(state); sample(now);
  holoEnabled=Boolean(holo && options.holoEnabled!==false && !(state.anim && state.anim.kind==='reveal'));
  if(holo) holoCard.update(holo,now,holoEnabled,reducedMotion());
  if (!role) return {zones:[],contentH:layout.contentH(vp)};
  var baseRect=options.rect || rect(vp);
  var showTaskArea=Boolean(holo && showTodayLine && !options.rect && options.hint!==false);
  var videoHint=showTodayLine && options.videoHint!==false && role && role.owned!==false
    ? roleLines.videoHintOf(role) : '';
  var panelX=layout.PAD, panelW=layout.innerW();
  var taskMetrics=showTaskArea ? measureTaskPanel(role, panelW) : null;
  var contentTop=layout.contentTop(vp), contentBottom=layout.contentBottom(vp), viewH=layout.contentH(vp);
  var hintOffset=16, videoGap=videoHint ? 15 : 0, panelGap=12;
  var basePanelY=baseRect.y+baseRect.h+hintOffset+videoGap+panelGap;
  var totalContentH=viewH;
  if (taskMetrics) {
    var neededH=basePanelY+taskMetrics.h+12-contentTop;
    if (neededH>totalContentH) totalContentH=neededH;
  }
  var maxScroll=Math.max(0, totalContentH-viewH);
  var scroll=showTaskArea ? Math.max(0, Math.min((state && state.scroll) || 0, maxScroll)) : 0;
  var r=scroll ? {x:baseRect.x,y:baseRect.y-scroll,w:baseRect.w,h:baseRect.h} : baseRect;
  bounds=r;
  var back=Math.cos(yaw)<0;
  var pYaw=yaw+(holoEnabled?holo.tiltY*PI/180:0),pPitch=pitch+(holoEnabled?holo.tiltX*PI/180:0);
  var cy=Math.cos(pYaw),sy=Math.sin(pYaw),cx=Math.cos(pPitch),sx=Math.sin(pPitch);
  var midX=r.x+r.w/2,midY=r.y+r.h/2,frontZ=back?-1:1;
  var points=fillCorners(r,frontZ,midX,midY,cy,sy,cx,sx);
  var outline=fillSilhouette(r,frontZ,midX,midY,cy,sy,cx,sx,outlineBuf);
  var tilted=Math.abs(sy)>.005 || Math.abs(pPitch)>.005;
  var c=draw.getCtx();
  var clipped=Boolean(showTaskArea && maxScroll>0);
  if (clipped) draw.clipRect(0, contentTop, layout.W, viewH);
  var shadowRad=r.w*.72;
  if (shadowRad > 0) {
    c.save();c.translate(midX,r.y+r.h+14);c.scale(shadowRad,shadowRad*.12);
    c.fillStyle=draw.radialGradient(0,0,0,0,0,1,SHADOW_STOPS);
    c.fillRect(-1,-1,2,2);c.restore();
  }
  c.save();
  if(tilted) {
    var rear=fillSilhouette(r,-frontZ,midX,midY,cy,sy,cx,sx,rearBuf);
    var sideLight=holoEnabled?'#d7dee7':'#dacda9',sideDark=holoEnabled?'#8995a4':'#928062';
    for(var side=0;side<outline.length;side++) {
      var j=(side+1)%outline.length;
      c.beginPath();
      c.moveTo(rear[side].x,rear[side].y);
      c.lineTo(rear[j].x,rear[j].y);
      c.lineTo(outline[j].x,outline[j].y);
      c.lineTo(outline[side].x,outline[side].y);
      c.closePath();
      c.fillStyle=side<10?sideLight:sideDark;c.fill();
    }
  }
  var parallaxLayers = !back ? parallaxCard.layersFor(role) : null;
  var pIn = parallaxInput(back);
  var useParallax = Boolean(parallaxLayers);
  if (useParallax !== lastParallaxActive) {
    lastParallaxActive = useParallax;
    if (material) material.release();
  }
  var parX = pIn.active ? pIn.nx : 0;
  var parY = pIn.active ? pIn.ny : 0;
  var image = useParallax
    ? parallaxRenderer.surface(role, parallaxLayers, parX, parY,
        {border:'rgba(237,220,171,.65)',borderWidth:1.2,innerFrame:true})
    : surface(back);
  var showingHolo=holoEnabled && !back && !motion;
  if(showingHolo && image) image=material.surface(image,holo);
  if (image && typeof c.transform === 'function') {
    // Rounded corners are projected with the face, including at steep angles.
    path(c,outline);c.clip();
    if (Math.abs(sy)<.0001 && Math.abs(pPitch)<.0001) {
      c.drawImage(image,r.x,r.y,r.w,r.h);
    } else {
      var reducedMesh=showingHolo && holo.quality==='reduced';
      var nx=reducedMesh?2:4,ny=reducedMesh?3:6,idx=0;
      for (var gy=0;gy<=ny;gy++) for (var gx=0;gx<=nx;gx++) {
        projectWith((back?1-gx/nx:gx/nx)*r.w-r.w/2,gy/ny*r.h-r.h/2,frontZ,midX,midY,cy,sy,cx,sx,gridBuf[idx++]);
      }
      var iw=image.width,ih=image.height;
      for (var iy=0;iy<ny;iy++) {
        var v0=iy/ny*ih,v1=(iy+1)/ny*ih;
        for (var ix=0;ix<nx;ix++) {
          var n=iy*(nx+1)+ix;
          var a=gridBuf[n],b=gridBuf[n+1],d=gridBuf[n+nx+1],e=gridBuf[n+nx+2];
          var u0=ix/nx*iw,u1=(ix+1)/nx*iw;
          triangle(c,image,a,b,d,u0,v0,u1,v0,u0,v1);
          triangle(c,image,b,e,d,u1,v0,u1,v1,u0,v1);
        }
      }
    }
    if(!showingHolo) {
      paintLight(c,r);
    }
  } else {
    // Old Canvas implementations still show both sides and a compressed flip.
    c.translate(midX,midY);c.scale(Math.max(.012,Math.abs(cy))*r.w/TW,cx*r.h/TH);
    c.translate(-TW/2,-TH/2);paintFace(back, parallaxLayers, parX, parY);
    if(holoEnabled && !back) draw.strokeRoundRect(3.5,3.5,TW-7,TH-7,14.5,'#c0c6ce',7);
  }
  c.restore();
  var taskZone=null;
  if(options.hint!==false) {
    if(holo) {
      if (taskMetrics) {
        var hintY=r.y+r.h+hintOffset;
        draw.text(back ? '点一下翻回正面' : '按住划划看反光 · 点一下翻面', layout.W/2, hintY, {size:11.5, color:theme.muted, align:'center'});
        if (videoHint) {
          draw.text(videoHint, layout.W/2, hintY+videoGap, {size:11, color:theme.gold, align:'center'});
        }
        var panelY=r.y+r.h+hintOffset+videoGap+panelGap;
        var taskDate=(state && state.draw && state.draw.date) || (state && state.date) || '';
        var done=typeof options.taskDone==='boolean' ? options.taskDone : isTaskDone(taskDate, role.id);
        paintTaskPanel(c, panelX, panelY, panelW, taskMetrics, done);
        var hitTop=Math.max(contentTop, panelY);
        var hitBottom=Math.min(contentBottom, panelY+taskMetrics.h);
        if (hitBottom>hitTop) {
          taskZone={id:'today-task',date:taskDate,roleId:role.id,
            rect:{x:panelX,y:hitTop,w:panelW,h:hitBottom-hitTop},radius:14};
        }
      } else {
        draw.text(back ? '点一下翻回正面' : '按住划划看反光 · 点一下翻面', layout.W/2, r.y+r.h+42, {size:12, color:theme.bodyBright, align:'center'});
        if (videoHint) {
          draw.text(videoHint, layout.W/2, Math.min(contentBottom - 8, r.y+r.h+60), {size:11, color:theme.gold, align:'center'});
        }
      }
    } else {
      draw.text('划着转转 · 点一下翻面', layout.W/2, r.y+r.h+48, {size:12, color:theme.bodyBright, align:'center'});
    }
  }
  if (clipped) draw.restore();
  var minX=points[0].x,maxX=minX,minY=points[0].y,maxY=minY;
  for(var pi=1;pi<4;pi++) {
    var px=points[pi].x,py=points[pi].y;
    if(px<minX) minX=px; else if(px>maxX) maxX=px;
    if(py<minY) minY=py; else if(py>maxY) maxY=py;
  }
  var cardRect={x:minX-10,y:minY-10,w:maxX-minX+20,h:maxY-minY+20};
  if (clipped) {
    var cTop=Math.max(contentTop, cardRect.y), cBot=Math.min(contentBottom, cardRect.y+cardRect.h);
    cardRect={x:cardRect.x,y:cTop,w:cardRect.w,h:Math.max(0,cBot-cTop)};
  }
  var zones=[];
  if (cardRect.h>0) zones.push({id:options.zoneId || 'today-card',rect:cardRect});
  if (taskZone) zones.push(taskZone);
  return {zones:zones,contentH:totalContentH};
}
return {render:render,sync:sync,begin:begin,move:move,end:end,flip:flip,cancel:cancel,reset:reset,snapshot:snapshot,rect:rect,hover:hover,leave:leave,setTilt:setTilt,clearTilt:clearTilt,TURN_MS:TURN_MS};

}
module.exports=createViewer({holo:true,backLabel:'今天这位',showTodayLine:true});
module.exports.create=createViewer;
module.exports.TASK_DONE_PREFIX=TASK_DONE_PREFIX;
module.exports.taskDoneKey=taskDoneKey;
module.exports.isTaskDone=isTaskDone;
module.exports.setTaskDone=setTaskDone;
module.exports.toggleTaskDone=toggleTaskDone;
