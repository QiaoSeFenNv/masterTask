/** A read-only double-sided role card, projected in Canvas 2D. Uses the shared clock. */
var draw = require('./draw.js');
var env = require('./env.js');
var layout = require('./layout.js');
var theme = require('./theme.js');
var animation = require('./animation.js');
var cardface = require('./cardface.js');
var cardback = require('./cardback.js');
var holoCard = require('./holo-card.js');
var parallaxCard = require('./parallax-card.js');
var assets = require('./assets.js');
var roleLines = require('./role-lines.js');
var cardLevel = require('./card-level.js');
var fusion = require('./fusion.js');
var athenaFx = require('./athena-fx.js');
var athenaSurface = athenaFx.createRenderer();
var effects = require('./effects.js');
var PI = Math.PI;
var TURN_MS = 420;
var TAP_MAX_MS = 300;
function isTapRelease(startedAt) {
  var elapsed = animation.now() - startedAt;
  return elapsed >= 0 && elapsed <= TAP_MAX_MS;
}
/** White surface reflection is independent of foil and remains visible at the card center. */
function plainGlareAlpha(held, tilt, returning, back, flipping) {
  if (back || flipping) return 0;
  return held ? Math.max(0.56, tilt * 0.62) : (returning ? tilt * 0.36 : 0);
}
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
/** 按 roleId 去重当天已抽卡（保首次出现顺序），记录该角色当天抽到次数与最新一次 draw */
function dedupeDrawsToday(drawsToday) {
  if (!Array.isArray(drawsToday) || !drawsToday.length) return [];
  var out = [];
  var byRole = {};
  for (var i = 0; i < drawsToday.length; i++) {
    var d = drawsToday[i];
    if (!d || !d.role || !d.role.id) continue;
    var rid = d.role.id;
    if (Object.prototype.hasOwnProperty.call(byRole, rid)) {
      var entry = byRole[rid];
      entry.count++;
      entry.draw = d;
      entry.rawIndex = i;
      entry.rawIndices.push(i);
    } else {
      var item = {
        roleId: rid,
        draw: d,
        count: 1,
        rawIndex: i,
        firstIndex: i,
        rawIndices: [i],
      };
      byRole[rid] = item;
      out.push(item);
    }
  }
  return out;
}
/** 根据 state.draw / state.activeDrawIndex 解析当前展示卡在去重列表中的索引 */
function activeUniqueIndex(uniqueList, state) {
  if (!Array.isArray(uniqueList) || !uniqueList.length) return 0;
  var curRoleId = state && state.draw && state.draw.role && state.draw.role.id;
  if (curRoleId) {
    for (var i = 0; i < uniqueList.length; i++) {
      if (uniqueList[i].roleId === curRoleId) return i;
    }
  }
  var rawList = state && Array.isArray(state.drawsToday) ? state.drawsToday : null;
  var rawIdx = state && typeof state.activeDrawIndex === 'number' ? state.activeDrawIndex : -1;
  if (rawList && rawIdx >= 0 && rawIdx < rawList.length) {
    var rawRoleId = rawList[rawIdx] && rawList[rawIdx].role && rawList[rawIdx].role.id;
    if (rawRoleId) {
      for (var j = 0; j < uniqueList.length; j++) {
        if (uniqueList[j].roleId === rawRoleId) return j;
      }
    }
  }
  return Math.max(0, Math.min(uniqueList.length - 1, rawIdx >= 0 ? rawIdx : uniqueList.length - 1));
}
var SHADOW_STOPS = [[0,'rgba(18,15,22,.13)'],[.55,'rgba(18,15,22,.06)'],[1,'rgba(18,15,22,0)']];
var STAGE_SPOTLIGHT_STOPS = [[0,'rgba(244,210,126,0.16)'],[.46,'rgba(28,140,140,0.11)'],[1,'rgba(9,32,40,0)']];
// #78/#86 今日三段色带与底栏自然融合过渡（顶浅→深青舞台→柔雾海瓷→底栏，缓存色标零每帧分配、零 shadowBlur）
var STAGE_TOP_BRIDGE_STOPS = [[0,'rgba(14,56,64,0)'],[.42,'rgba(14,56,64,0.10)'],[.78,'rgba(11,42,50,0.32)'],[1,'rgba(9,32,40,0.56)']];
var STAGE_BOT_BRIDGE_STOPS = [[0,'rgba(14,62,68,0.28)'],[.28,'rgba(44,112,114,0.16)'],[.64,'rgba(146,192,190,0.08)'],[1,'rgba(220,238,236,0)']];
var STAGE_TOP_FEATHER_STOPS = [[0,'rgba(228,241,238,0.52)'],[.28,'rgba(116,174,170,0.20)'],[.64,'rgba(18,66,74,0.06)'],[1,'rgba(9,32,40,0)']];
var STAGE_BOT_FEATHER_STOPS = [[0,'rgba(7,26,34,0)'],[.30,'rgba(14,58,66,0.10)'],[.58,'rgba(64,126,128,0.28)'],[.82,'rgba(168,206,204,0.58)'],[1,'rgba(232,244,242,0.88)']];
var STAGE_SEAM_SHEEN_STOPS = [[0,'rgba(229,190,103,0)'],[.22,'rgba(229,190,103,0.14)'],[.5,'rgba(245,216,138,0.26)'],[.78,'rgba(229,190,103,0.14)'],[1,'rgba(229,190,103,0)']];
var LIGHT_WHITE_STOPS = [[0,'rgba(255,255,255,0)'],[.45,'#ffffff'],[.65,'rgba(255,255,255,0)'],[1,'rgba(255,255,255,0)']];
var LIGHT_BLACK_STOPS = [[0,'rgba(0,0,0,0)'],[.65,'rgba(0,0,0,0)'],[1,'#000000']];
var TOUCH_GLARE_STOPS = [[0,'rgba(255,255,255,0)'],[.22,'rgba(255,255,255,0.16)'],[.46,'rgba(255,255,255,0.9)'],[.54,'rgba(255,255,255,0.9)'],[.78,'rgba(255,255,255,0.16)'],[1,'rgba(255,255,255,0)']];
var SWIPE_REBOUND_MS = 180;
var SIDE_ARROW_W = 30;
var SIDE_ARROW_H = 30;
var SIDE_ARROW_GAP = 8;
var SIDE_ARROW_SAFE = 10;
/** #131 左右切换箭头可点/禁用样式常量（禁用态满不透明度+清晰柔灰底/边/字，对比度足够可辨认是禁用、不隐身也不像可点） */
var SIDE_ARROW_STYLE = {
  enabled: {
    fill: '#ffffff',
    border: 'rgba(14,124,123,0.42)',
    borderWidth: 1.2,
    symbolColor: '#182226',
  },
  disabled: {
    fill: '#eceff0',
    border: 'rgba(48,66,72,0.24)',
    borderWidth: 1.0,
    symbolColor: '#687980',
  },
};
/** #131 计算左右切换箭头几何（安全区内、不压卡、不挡内容） */
function computeSideArrowRects(vp, cardRect, opts) {
  var o = opts || EMPTY_OPTS;
  var aw = o.w || SIDE_ARROW_W;
  var ah = o.h || SIDE_ARROW_H;
  var gap = o.gap != null ? o.gap : SIDE_ARROW_GAP;
  var safeL = Math.max(SIDE_ARROW_SAFE, (vp && vp.safeLeft) || 0);
  var safeR = Math.max(SIDE_ARROW_SAFE, (vp && vp.safeRight) || 0);
  var arrowY = Math.round(cardRect.y + cardRect.h / 2 - ah / 2);
  var leftAvailEnd = cardRect.x - gap;
  var leftX = Math.round((safeL + leftAvailEnd - aw) / 2);
  if (leftX + aw > leftAvailEnd) leftX = Math.floor(leftAvailEnd - aw);
  if (leftX < safeL) leftX = safeL;
  var rightAvailStart = cardRect.x + cardRect.w + gap;
  var rightAvailEnd = ((vp && vp.cardLaneWidth) || layout.W) - safeR;
  var rightX = Math.round((rightAvailStart + rightAvailEnd - aw) / 2);
  if (rightX < rightAvailStart) rightX = Math.ceil(rightAvailStart);
  if (rightX + aw > rightAvailEnd) rightX = rightAvailEnd - aw;
  return {
    prev: { x: leftX, y: arrowY, w: aw, h: ah, r: Math.min(aw, ah) / 2 },
    next: { x: rightX, y: arrowY, w: aw, h: ah, r: Math.min(aw, ah) / 2 },
  };
}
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
function createProjector() {
  var cornerBuf = makePoints(4);
  var outlineBuf = makePoints(20);
  var rearBuf = makePoints(20);
  var gridBuf = makePoints(35);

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
  function fillSilhouette(r, z, radius, midX, midY, cy, sy, cx, sx, buf) {
    var rad = Math.max(0, Math.min(radius, r.w / 2, r.h / 2));
    var dx = r.w / 2 - rad, dy = r.h / 2 - rad;
    for (var i = 0; i < 20; i++) {
      var pt = CORNER_ARC[i];
      projectWith(pt.sx * dx + pt.cos * rad, pt.sy * dy + pt.sin * rad,
        z, midX, midY, cy, sy, cx, sx, buf[i]);
    }
    return buf;
  }
  function path(c, points) {
    c.beginPath(); c.moveTo(points[0].x, points[0].y);
    for (var i = 1; i < points.length; i++) c.lineTo(points[i].x, points[i].y);
    c.closePath();
  }
  /** Fixed gradient ramps move/rotate with the light; tilt only changes their opacity. */
  function paintLight(c, r, lightYaw, lightPitch) {
    var sinYaw = Math.sin(lightYaw || 0);
    var white = Math.abs(sinYaw) * .13, black = Math.abs(Math.sin(lightPitch || 0)) * .16;
    if (!white && !black) return;
    var dx = r.w * (1 + .3 * sinYaw), dy = r.h, length = Math.sqrt(dx * dx + dy * dy);
    var span = Math.max(r.w, r.h) * 4, alpha = c.globalAlpha;
    c.save(); c.beginPath(); c.rect(r.x - r.w, r.y - r.h, r.w * 3, r.h * 3); c.clip();
    c.translate(r.x - r.w * .3 * sinYaw, r.y); c.rotate(Math.atan2(dy, dx)); c.scale(length, 1);
    if (white) {
      c.globalAlpha = alpha * white;
      c.fillStyle = draw.gradient(0, 0, 1, 0, LIGHT_WHITE_STOPS);
      c.fillRect(-span / length, -span, span * 2 / length, span * 2);
    }
    if (black) {
      c.globalAlpha = alpha * black;
      c.fillStyle = draw.gradient(0, 0, 1, 0, LIGHT_BLACK_STOPS);
      c.fillRect(-span / length, -span, span * 2 / length, span * 2);
    }
    c.restore();
  }
  /** #128 克制的按住/拖拽高光带（纯白柔光、缓存渐变零分配、仅按住/拖拽时跟随指针，松手消失、静止停帧零消耗） */
  function paintTouchGlare(c, r, glareX, glareY, glareAlpha) {
    if (!(glareAlpha > 0.004) || !r || !r.w || !r.h) return;
    var gx = r.x + r.w * (glareX == null ? 0.5 : glareX);
    var gy = r.y + r.h * (glareY == null ? 0.5 : glareY);
    var bandW = Math.max(48, r.w * 0.78);
    var bandH = Math.max(r.w, r.h) * 2.2;
    var prevAlpha = c.globalAlpha;
    c.save();
    c.translate(gx, gy);
    c.rotate(-0.42);
    c.scale(bandW, 1);
    c.globalAlpha = prevAlpha * Math.min(0.8, glareAlpha * 1.4);
    c.fillStyle = draw.gradient(-0.5, 0, 0.5, 0, TOUCH_GLARE_STOPS);
    c.fillRect(-0.5, -bandH * 0.5, 1, bandH);
    c.restore();
  }
  function paintGlare(c, r, opts) {
    var o = opts || EMPTY_OPTS;
    if (!(o.glareAlpha > 0.004)) return;
    c.save();
    draw.roundRect(r.x, r.y, r.w, r.h, o.radius || 0); c.clip();
    paintTouchGlare(c, r, o.glareX, o.glareY, o.glareAlpha);
    c.restore();
  }
  /** Affine triangles of a small mesh approximate a projective texture without WebGL. */
  function triangle(c, image, a, b, d, ux, uy, vx, vy, wx, wy) {
    var det = (vx - ux) * (wy - uy) - (wx - ux) * (vy - uy);
    if (Math.abs(det) < .0001) return;
    var ax = ((b.x - a.x) * (wy - uy) - (d.x - a.x) * (vy - uy)) / det;
    var ay = ((b.y - a.y) * (wy - uy) - (d.y - a.y) * (vy - uy)) / det;
    var bx = ((d.x - a.x) * (vx - ux) - (b.x - a.x) * (wx - ux)) / det;
    var by = ((d.y - a.y) * (vx - ux) - (b.y - a.y) * (wx - ux)) / det;
    // Overlap subpixel clip edges; the outer card silhouette clips the mesh as a whole.
    var mx = (a.x + b.x + d.x) / 3, my = (a.y + b.y + d.y) / 3;
    var adx = a.x - mx, ady = a.y - my, al = Math.sqrt(adx * adx + ady * ady) || 1;
    var bdx = b.x - mx, bdy = b.y - my, bl = Math.sqrt(bdx * bdx + bdy * bdy) || 1;
    var ddx = d.x - mx, ddy = d.y - my, dl = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
    c.save();
    c.beginPath();
    c.moveTo(a.x + adx / al * 2, a.y + ady / al * 2);
    c.lineTo(b.x + bdx / bl * 2, b.y + bdy / bl * 2);
    c.lineTo(d.x + ddx / dl * 2, d.y + ddy / dl * 2);
    c.closePath();
    c.clip();
    c.transform(ax, ay, bx, by, a.x - ax * ux - bx * uy, a.y - ay * ux - by * uy);
    c.drawImage(image, 0, 0); c.restore();
  }
  /** 共享 3D 透视卡面绘制（供今日大卡与图鉴详情/全屏欣赏大卡复用） */
  function paintSurface(c, r, image, opts) {
    var o = opts || EMPTY_OPTS;
    var yaw = o.yaw || 0;
    var pitch = o.pitch || 0;
    var pYaw = o.pYaw != null ? o.pYaw : yaw;
    var pPitch = o.pPitch != null ? o.pPitch : pitch;
    var back = Boolean(o.back);
    var radius = o.radius != null ? o.radius : (18 * r.w / TW);
    var cy = Math.cos(pYaw), sy = Math.sin(pYaw), cx = Math.cos(pPitch), sx = Math.sin(pPitch);
    var midX = r.x + r.w / 2, midY = r.y + r.h / 2, frontZ = back ? -1 : 1;
    var points = fillCorners(r, frontZ, midX, midY, cy, sy, cx, sx);
    var outline = fillSilhouette(r, frontZ, radius, midX, midY, cy, sy, cx, sx, outlineBuf);
    var tilted = Math.abs(sy) > .005 || Math.abs(pPitch) > .005;
    if (!image || typeof c.transform !== 'function') {
      return { drawn: false, points: points, outline: outline, cy: cy, sy: sy, cx: cx, sx: sx, midX: midX, midY: midY };
    }
    c.save();
    if (tilted) {
      var rear = fillSilhouette(r, -frontZ, radius, midX, midY, cy, sy, cx, sx, rearBuf);
      var sideLight = o.hasHoloFoil ? '#d7dee7' : '#dacda9';
      var sideDark = o.hasHoloFoil ? '#8995a4' : '#928062';
      for (var side = 0; side < outline.length; side++) {
        var j = (side + 1) % outline.length;
        c.beginPath();
        c.moveTo(rear[side].x, rear[side].y);
        c.lineTo(rear[j].x, rear[j].y);
        c.lineTo(outline[j].x, outline[j].y);
        c.lineTo(outline[side].x, outline[side].y);
        c.closePath();
        c.fillStyle = side < 10 ? sideLight : sideDark; c.fill();
      }
    }
    // Rounded corners are projected with the face, including at steep angles.
    path(c, outline); c.clip();
    if (Math.abs(sy) < .0001 && Math.abs(pPitch) < .0001) {
      c.drawImage(image, r.x, r.y, r.w, r.h);
    } else {
      var nx = o.reducedMesh ? 2 : 4, ny = o.reducedMesh ? 3 : 6, idx = 0;
      for (var gy = 0; gy <= ny; gy++) for (var gx = 0; gx <= nx; gx++) {
        projectWith((back ? 1 - gx / nx : gx / nx) * r.w - r.w / 2, gy / ny * r.h - r.h / 2, frontZ, midX, midY, cy, sy, cx, sx, gridBuf[idx++]);
      }
      var iw = image.width, ih = image.height;
      for (var iy = 0; iy < ny; iy++) {
        var v0 = iy / ny * ih, v1 = (iy + 1) / ny * ih;
        for (var ix = 0; ix < nx; ix++) {
          var n = iy * (nx + 1) + ix;
          var a = gridBuf[n], b = gridBuf[n + 1], d = gridBuf[n + nx + 1], e = gridBuf[n + nx + 2];
          var u0 = ix / nx * iw, u1 = (ix + 1) / nx * iw;
          triangle(c, image, a, b, d, u0, v0, u1, v0, u0, v1);
          triangle(c, image, b, e, d, u1, v0, u1, v1, u0, v1);
        }
      }
    }
    if (typeof o.afterFace === 'function') {
      o.afterFace(c, r, { midX: midX, midY: midY, cy: cy, sy: sy, cx: cx, sx: sx });
    }
    if (!o.showingHolo) {
      paintLight(c, r, o.lightYaw != null ? o.lightYaw : yaw, o.lightPitch != null ? o.lightPitch : pitch);
      if (o.glareAlpha > 0.004) {
        paintTouchGlare(c, r, o.glareX, o.glareY, o.glareAlpha);
      }
    }
    c.restore();
    return { drawn: true, points: points, outline: outline, cy: cy, sy: sy, cx: cx, sx: sx, midX: midX, midY: midY };
  }
  return {
    projectWith: projectWith,
    fillCorners: fillCorners,
    fillSilhouette: fillSilhouette,
    paintLight: paintLight,
    paintGlare: paintGlare,
    paintSurface: paintSurface,
  };
}

function createViewer(config) {
var holo=config && config.holo ? holoCard.createHoloState() : null;
var showTodayLine=Boolean(config && config.showTodayLine);
var material=holo ? holoCard.createRenderer() : null, holoEnabled=false;
var parallaxRenderer=parallaxCard.createRenderer({width:TW,height:TH,radius:18});
var projector=createProjector();
var deviceTiltActive=false, lastParallaxActive=false, currentLevel=1, currentAthenaFx=false, swipeOffsetX=0, swipeRebound=null;
var key = '', role = null, yaw = 0, pitch = 0, gesture = null, motion = null;
var textures = [null, null], frontImage = null, backImage = null, frontLevel = 1, ratio = 0, bounds = null;
function releaseTexture(index) {
  if (textures[index]) {
    shrinkCanvas(textures[index]);
    textures[index] = null;
  }
  if (index === 0) frontImage = null;
  else if (index === 1) backImage = null;
}
function releaseTextures() {
  releaseTexture(0);
  releaseTexture(1);
}
function currentBackImage() {
  var id = role && role.id ? role.id : '';
  if (id && typeof assets.cardBackFor === 'function') {
    var img = assets.cardBackFor(id);
    if (img) return img;
  }
  return typeof assets.cardBack === 'function' ? assets.cardBack() : null;
}
assets.onLoad(function () {
  if (textures[0] && (!role || !role.id || assets.role(role.id) !== frontImage)) {
    releaseTexture(0);
  }
  if (textures[1]) {
    if (currentBackImage() !== backImage) {
      releaseTexture(1);
    }
  }
  if (role && role.id && parallaxCard.hasRole(role) && typeof assets.peekParallax === 'function' && assets.peekParallax(role.id)) {
    if (material) material.release(); athenaSurface.release();
  }
});

function sync(state) {
  var uniqueDraws = showTodayLine ? dedupeDrawsToday(state && state.drawsToday) : [];
  var activeIdx = uniqueDraws.length ? activeUniqueIndex(uniqueDraws, state) : 0;
  var activeDraw = (uniqueDraws.length && uniqueDraws[activeIdx] && uniqueDraws[activeIdx].draw) || (state && state.draw) || null;
  var activeRole = (activeDraw && activeDraw.role) || null;
  var multi = uniqueDraws.length > 1;
  var activePart = multi ? ':' + activeIdx : '';
  var next = activeDraw && activeRole ? activeDraw.date + ':' + activeRole.id + ':' + (activeDraw.seed || '') + activePart : '';
  if (next !== key) {
    key = next; role = activeRole;
    yaw = 0; pitch = 0; gesture = null; motion = null; swipeOffsetX = 0; swipeRebound = null; releaseTextures(); ratio = 0;
    deviceTiltActive = false; lastParallaxActive = false; currentAthenaFx = false;
    parallaxRenderer.release();
    if(holo) {holoCard.reset(holo);material.release(); athenaSurface.release();}
  }
}
function sample(time) {
  if (swipeRebound) {
    var sp = animation.progress(swipeRebound.at, swipeRebound.ms, time);
    var sk = 1 - animation.easing.outCubic(sp);
    swipeOffsetX = swipeRebound.from * sk;
    if (sp >= 1) { swipeOffsetX = 0; swipeRebound = null; }
  }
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
    gesture={exited:false,at:animation.now()};return true;
  }
  sample(animation.now());
  gesture = {x:x, y:y, yaw:yaw, pitch:pitch, at:animation.now()}; motion = null;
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
  tapped = Boolean(tapped && isTapRelease(gesture.at));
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
  swipeOffsetX = 0;
  swipeRebound = null;
  if(holo) holoCard.reset(holo);
  gesture = null; motion = null;
  yaw = Math.round(yaw / PI) * PI % (2 * PI); pitch = 0;
}
function faceFront() {
  deviceTiltActive = false;
  swipeOffsetX = 0;
  swipeRebound = null;
  if(holo) holoCard.reset(holo);
  gesture = null; motion = null;
  yaw = 0; pitch = 0;
}
function reset() {
  key='';role=null;yaw=0;pitch=0;gesture=null;motion=null;swipeOffsetX=0;swipeRebound=null;
  deviceTiltActive=false;lastParallaxActive=false;currentLevel=1;currentAthenaFx=false;
  releaseTextures();parallaxRenderer.release();ratio=0;bounds=null;holoEnabled=false;
  if(holo) {holoCard.reset(holo);material.release(); athenaSurface.release();}
}
function setSwipeOffset(dx) {
  swipeRebound = null;
  var n = Number(dx);
  swipeOffsetX = isFinite(n) ? Math.max(-150, Math.min(150, n)) : 0;
}
function clearSwipeOffset() {
  swipeRebound = null;
  swipeOffsetX = 0;
}
function reboundSwipeOffset() {
  if (Math.abs(swipeOffsetX) <= 0.5 || reducedMotion()) {
    swipeRebound = null;
    swipeOffsetX = 0;
    return false;
  }
  swipeRebound = { from: swipeOffsetX, at: animation.now(), ms: SWIPE_REBOUND_MS };
  return true;
}
function parallaxAllowed() {
  return Boolean(role && parallaxCard.hasRole(role) && fusion.shouldUseParallax(role, currentLevel, 'today'));
}
function setTilt(nx, ny) {
  if (!holo || !holoEnabled || gesture || motion || Math.cos(yaw) < 0) return false;
  if (!parallaxAllowed()) return false;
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
  if (back || !parallaxAllowed()) return {active:false, nx:0, ny:0};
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
function touchGlareAlphaNow(isBack, showingHolo) {
  if (showingHolo) return 0;
  var tiltMag = holo ? Math.min(1, Math.sqrt(holo.nx * holo.nx + holo.ny * holo.ny)) : 0;
  return plainGlareAlpha(Boolean(gesture), tiltMag, holo && holoCard.busy(holo), isBack, motion);
}
function snapshot() {
  sample(animation.now());
  var isBack = Math.cos(yaw) < 0;
  var allowPar = parallaxAllowed();
  var pReady = Boolean(allowPar && role && role.id && typeof assets.peekParallax === 'function' && assets.peekParallax(role.id));
  var pIn = parallaxInput(isBack);
  var pBoost = cardLevel.parallaxBoostOf(currentLevel);
  var pOff = parallaxCard.computeOffsets(pIn.active ? pIn.nx : 0, pIn.active ? pIn.ny : 0, bounds ? bounds.w : TW, bounds ? bounds.h : TH, pBoost);
  var fxBusy = Boolean(currentAthenaFx && !isBack && !reducedMotion());
  var foilActive = Boolean(holoEnabled && currentLevel >= 2 && !isBack && !motion);
  return {yaw:yaw, pitch:pitch, back:isBack, level:currentLevel, tier:currentLevel,
    athenaFx:Boolean(currentAthenaFx && !isBack),
    holoMaterial:foilActive,
    swipeOffsetX:swipeOffsetX,
    glareAlpha:touchGlareAlphaNow(isBack, foilActive),
    busy:Boolean(motion || swipeRebound || fxBusy || (holoEnabled && holoCard.busy(holo))), dragging:Boolean(gesture),
    holo:holo ? {enabled:holoEnabled,materialActive:foilActive,nx:holo.nx,ny:holo.ny,tiltX:holo.tiltX,tiltY:holo.tiltY,
      glareX:holo.glareX,glareY:holo.glareY,holoOpacity:holo.holoOpacity,holoAngle:holo.holoAngle,
      quality:holo.quality,active:holo.target.active} : null,
    parallax:allowPar ? {ready:pReady,active:Boolean(pReady && pIn.active),
      nx:pOff.nx,ny:pOff.ny,bgX:pOff.bgX,bgY:pOff.bgY,fgX:pOff.fgX,fgY:pOff.fgY,frameX:pOff.frameX,frameY:pOff.frameY} : null};
}
function rect(vp) {
  var ch = layout.contentH(vp);
  if (showTodayLine) {
    var ws = vp.width >= env.WIDE_LAYOUT_MIN_WIDTH ? layout.workspace(vp) : null;
    var laneW = ws ? ws.laneW : layout.W;
    var maxW = laneW - layout.PAD * 2 - 8;
    var maxH = maxW * TH / TW;
    var h = Math.max(120, Math.min(maxH, ch - 60));
    var w = h * TW / TH;
    var y = layout.contentTop(vp) + Math.max(10, (ch - h - 42) / 2);
    return {x:(ws ? ws.x : 0)+(laneW-w)/2, y:y, w:w, h:h};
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
function copyLines(text,width,size,weight) {
  var lines=[],line='';
  var c=draw.getCtx();
  c.save();
  try {
    c.font=draw.font(size, weight);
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
function paintFace(back, parallaxLayers, parX, parY, level) {
  var lv = level || 1;
  if (!back) {
    var paintedParallax = parallaxLayers && parallaxCard.paint(
      0, 0, TW, TH, 18, role, parallaxLayers, parX || 0, parY || 0,
      {border:'rgba(180,174,162,0.32)',borderWidth:1,innerFrame:true,level:lv,parallaxBoost:cardLevel.parallaxBoostOf(lv)},
      parallaxRenderer.glowCanvasFor(role, parallaxLayers)
    );
    if (!paintedParallax) {
      cardface.paint(0,0,TW,TH,18,role,{emojiSize:80,nameSize:32,tagline:false,
        border:'rgba(180,174,162,0.32)',borderWidth:1});
      draw.strokeRoundRect(11,11,TW-22,TH-22,12,'rgba(255,255,255,0.10)',.65);
    }
    if (lv >= 2 && !holoEnabled) {
      cardLevel.paintBorder(0, 0, TW, TH, 18, lv);
    }
  } else {
    var backRoleId = role && role.id ? role.id : '';
    if (typeof cardback.paintFor === 'function') {
      cardback.paintFor(backRoleId, 0, 0, TW, TH, 18);
    } else {
      cardback.paint(0, 0, TW, TH, 18, backRoleId ? {roleId: backRoleId} : undefined);
    }
  }
}
function surface(back, level) {
  var lv = level || 1;
  var dpr = Math.max(1,Math.min(1.5,env.size().pixelRatio || 1));
  if (ratio !== dpr) {ratio=dpr;releaseTextures();}
  var index = back ? 1 : 0;
  if (textures[index]) {
    if (back && currentBackImage() !== backImage) {
      releaseTexture(1);
    } else if (!back && !holoEnabled && frontLevel !== lv) {
      releaseTexture(0);
    } else {
      return textures[index];
    }
  }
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
      c.setTransform(dpr,0,0,dpr,0,0); paintFace(back, null, 0, 0, lv);
    });
    textures[index]=canvas;
    if (!back) { frontImage = role && role.id ? assets.role(role.id) : null; frontLevel = lv; }
    else backImage = currentBackImage();
    return canvas;
  } catch (_) {
    shrinkCanvas(canvas);
    return null;
  }
}
function measureTaskPanel(roleObj, panelW, done, wide) {
  var lineText = typeof roleLines.lineOf === 'function' ? roleLines.lineOf(roleObj) : roleLines.todayOf(roleObj);
  var taskText = typeof roleLines.taskOf === 'function' ? roleLines.taskOf(roleObj) : '';
  var doneReply = typeof roleLines.doneReplyOf === 'function' ? roleLines.doneReplyOf(roleObj) : '';
  if (!lineText && !taskText) return null;
  var padX = 16, padY = 14, boxSize = 22, boxGap = 10;
  var numberW = 28, taskSize = wide ? 16 : 13;
  var bodyTextW = Math.max(100, panelW - padX * 2 - numberW);
  var headerH = boxSize;
  // The reveal owns the invitation; Today has one actionable task.
  var lineLines = [];
  var lineStep = 20;
  var taskLines = taskText ? copyLines(taskText, bodyTextW, taskSize, '400') : [];
  var taskStep = wide ? 26 : 20;
  var replyLines = (done && doneReply) ? copyLines(doneReply, bodyTextW, 12.5, '500') : [];
  var replyStep = 18;
  var h = padY * 2 + headerH;
  if (lineLines.length) h += 12 + lineLines.length * lineStep;
  if (taskLines.length) h += (lineLines.length ? 6 : 12) + taskLines.length * taskStep;
  if (replyLines.length) h += 10 + replyLines.length * replyStep;
  return {
    padX: padX, padY: padY, boxSize: boxSize, boxGap: boxGap,
    lineLines: lineLines, lineStep: lineStep, headerH: headerH,
    taskLines: taskLines, taskStep: taskStep,
    taskSize: taskSize, numberW: numberW,
    replyLines: replyLines, replyStep: replyStep,
    h: Math.ceil(h),
  };
}
function paintTaskPanel(c, x, y, w, metrics, done) {
  var h = metrics.h, r = theme.surfaceRadiusPanel || 14;
  if (typeof draw.paintLightSurface === 'function') {
    draw.paintLightSurface(x, y, w, h, r, {
      colors: done
        ? ['#f3fcf6', '#e6f8ec']
        : [theme.surfaceTop || '#fffdf7', theme.surfaceMid || '#f6faf9', theme.surfaceBot || '#ebf4f2'],
      borderColor: done ? 'rgba(52,199,89,0.52)' : (theme.surfaceBorder || 'rgba(197,148,54,0.34)'),
      borderWidth: done ? 1.2 : 1.05,
      innerGlow: theme.surfaceInnerGlow || 'rgba(255,254,248,0.88)',
      shadowSoft: theme.surfaceShadowSoft || 'rgba(14,52,58,0.055)',
      shadowAmbient: theme.surfaceShadowAmbient || 'rgba(14,52,58,0.028)',
    });
  } else {
    draw.roundRect(x, y, w, h, r);
    c.fillStyle = done ? 'rgba(236,249,240,0.96)' : 'rgba(255,255,255,0.94)';
    c.fill();
    draw.strokeRoundRect(x + 0.5, y + 0.5, w - 1, h - 1, r,
      done ? 'rgba(52,199,89,0.52)' : (theme.surfaceBorder || theme.softBorder || 'rgba(197,148,54,0.34)'), done ? 1.2 : 1);
  }

  var boxX = x + metrics.padX;
  var boxY = y + metrics.padY;
  var bs = metrics.boxSize;
  draw.roundRect(boxX, boxY, bs, bs, 6);
  if (done) {
    c.fillStyle = '#34c759';
    c.fill();
    c.save();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2.2;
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
    draw.strokeRoundRect(boxX + 0.75, boxY + 0.75, bs - 1.5, bs - 1.5, 5.5, 'rgba(60,60,67,0.28)', 1.35);
  }

  // 顶行固定单行（勾选框 + 今日小任务 + 状态），正文断行全宽排在下方，整体共用唯一一个 today-task 完整点击区
  var textX = boxX + bs + metrics.boxGap;
  draw.text('今日小任务', textX, y + metrics.padY + 15.5, {
    size: 12.5, weight: '600', color: done ? '#1e7e34' : theme.muted,
  });
  draw.text(done ? '已完成 ✓' : '点此打勾', x + w - metrics.padX, y + metrics.padY + 15.5, {
    size: 12.5, weight: '600', color: done ? '#1e7e34' : '#096362', align: 'right',
  });

  var curY = y + metrics.padY + metrics.headerH;
  if (metrics.lineLines.length || metrics.taskLines.length) {
    draw.fillRect(x + metrics.padX, curY + 6, w - metrics.padX * 2, 1, done ? 'rgba(52,199,89,0.20)' : (theme.line || 'rgba(0,0,0,0.06)'));
    curY += 12;
  }
  if (metrics.lineLines.length) {
    var lineBaseY = curY + 14;
    for (var li = 0; li < metrics.lineLines.length; li++) {
      draw.text(metrics.lineLines[li], x + metrics.padX, lineBaseY + li * metrics.lineStep, {
        size: 14, weight: '600', color: done ? theme.muted : theme.text,
      });
    }
    curY += metrics.lineLines.length * metrics.lineStep;
  }
  if (metrics.taskLines.length) {
    if (metrics.lineLines.length) curY += 6;
    var taskBaseY = curY + metrics.taskSize + 1;
    draw.text('01', x + metrics.padX, taskBaseY, {size:13,weight:'600',color:theme.gold});
    for (var ti = 0; ti < metrics.taskLines.length; ti++) {
      draw.text(metrics.taskLines[ti], x + metrics.padX + metrics.numberW, taskBaseY + ti * metrics.taskStep, {
        size: metrics.taskSize, color: done ? theme.muted : theme.body,
      });
    }
    curY += metrics.taskLines.length * metrics.taskStep;
  }
  if (done && metrics.replyLines && metrics.replyLines.length) {
    curY += 10;
    var replyBaseY = curY + 13;
    for (var ri = 0; ri < metrics.replyLines.length; ri++) {
      draw.text(metrics.replyLines[ri], x + metrics.padX, replyBaseY + ri * metrics.replyStep, {
        size: 12.5, weight: '500', color: '#1e7e34',
      });
    }
  }
}
function paintTodayPill(c, x, y, w, h, label, variant, pressed, badge, onDark) {
  var mode = variant === true ? 'primary' : (variant === false || !variant ? 'secondary' : variant);
  var isPrimary = mode === 'primary';
  var isGhost = mode === 'ghost';
  var isDisabled = mode === 'disabled';
  var py = pressed && !isDisabled ? y + 1 : y;
  var r = h / 2;
  c.save();
  var hasGradTodayPill = Boolean(typeof draw.fillGradientRect === 'function' && c && typeof c.createLinearGradient === 'function');
  var useLightSurface = Boolean(!onDark && !isPrimary && !pressed && typeof draw.paintLightSurface === 'function');
  if (useLightSurface) {
    // #110/#120/#126 今日页浅色按钮：可点 ghost 用清晰白底+青色描边，与灰置禁用态清晰区分
    draw.paintLightSurface(x, py, w, h, r, {
      baseFill: isDisabled
        ? (theme.disabledFill || 'rgba(120,132,136,0.16)')
        : (isGhost ? (theme.ghostFill || '#ffffff') : (theme.secondaryFill || '#ffffff')),
      colors: isDisabled
        ? [theme.pillDisabledTop || 'rgba(232,238,238,0.80)', theme.pillDisabledBot || 'rgba(220,228,229,0.74)']
        : (isGhost ? ['#ffffff', '#f7fbfa'] : [theme.pillLightTop || 'rgba(255,254,249,0.96)', theme.pillLightBot || 'rgba(241,249,247,0.92)']),
      angle: 180,
      borderColor: isDisabled
        ? (theme.disabledBorder || 'rgba(48,66,72,0.18)')
        : (isGhost ? (theme.ghostBorder || 'rgba(14,124,123,0.62)') : (theme.surfaceBorderTeal || 'rgba(14,124,123,0.28)')),
      borderWidth: isGhost ? 1.25 : 1,
      innerGlow: isDisabled ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.92)',
      shadowSoft: theme.surfaceShadowSoft || 'rgba(14,52,58,0.055)',
      shadowAmbient: theme.surfaceShadowAmbient || 'rgba(14,52,58,0.028)',
      shadow: !isDisabled,
    });
  } else {
    if (!onDark && !isDisabled && !pressed) {
      draw.roundRect(x, py + 1.4, w, h, r);
      c.fillStyle = isPrimary ? 'rgba(10,74,74,0.14)' : (theme.surfaceShadowSoft || 'rgba(14,52,58,0.055)');
      c.fill();
    }
    draw.roundRect(x, py, w, h, r);
    if (isDisabled) {
      c.fillStyle = onDark
        ? (theme.disabledDarkFill || 'rgba(164,174,178,0.18)')
        : (theme.disabledFill || 'rgba(120,132,136,0.16)');
    } else if (isPrimary) {
      c.fillStyle = pressed
        ? (theme.primaryPressed || '#0a5e5d')
        : (theme.primaryFill || theme.gold || '#0e7c7b');
    } else if (isGhost) {
      c.fillStyle = pressed
        ? (theme.ghostPressed || 'rgba(14,124,123,0.10)')
        : (theme.ghostFill || '#ffffff');
    } else {
      c.fillStyle = pressed
        ? (theme.secondaryPressed || 'rgba(14,124,123,0.10)')
        : (theme.secondaryFill || '#ffffff');
    }
    c.fill();
    draw.strokeRoundRect(x + 0.5, py + 0.5, w - 1, h - 1, Math.max(0, r - 0.5),
      isDisabled
        ? (onDark ? (theme.disabledDarkBorder || 'rgba(176,188,192,0.38)') : (theme.disabledBorder || 'rgba(48,66,72,0.18)'))
        : (isPrimary
          ? (theme.primaryBorder || 'rgba(14,124,123,0.92)')
          : (isGhost ? (theme.ghostBorder || 'rgba(14,124,123,0.62)') : (theme.surfaceBorderTeal || 'rgba(14,124,123,0.28)'))),
      isPrimary || isGhost ? 1.25 : 1);
  }
  draw.text(label, x + w / 2, py + h / 2 + 4.5, {
    size: isPrimary ? 13 : 12.5,
    weight: '600',
    color: isDisabled
      ? (onDark ? (theme.disabledDarkText || 'rgba(212,222,224,0.76)') : (theme.disabledText || '#2e3e44'))
      : (isPrimary
        ? (theme.primaryText || '#ffffff')
        : (isGhost ? (theme.ghostText || '#085857') : theme.body)),
    align: 'center',
  });
  // #55 计数 badge 角标：与稳定主标签分离，零 shadowBlur
  if (badge !== undefined && badge !== null && badge !== '') {
    var bText = String(badge);
    var bH = 16;
    var bMeas = typeof draw.measure === 'function' ? draw.measure(bText, 9.5, '700', false) : (bText.length * 9);
    var bW = Math.max(24, Math.min(54, Math.ceil(bMeas + 10)));
    var bX = Math.min(layout.W - 4 - bW, x + w - bW + 4);
    var bY = py - 7;
    draw.roundRect(bX, bY, bW, bH, bH / 2);
    c.fillStyle = theme.ritualGold || '#c59436';
    c.fill();
    draw.strokeRoundRect(bX + 0.5, bY + 0.5, bW - 1, bH - 1, bH / 2 - 0.5, 'rgba(255,253,245,0.92)', 1.1);
    draw.text(bText, bX + bW / 2, bY + bH / 2 + 3.2, {
      size: 9.5,
      weight: '700',
      color: '#ffffff',
      align: 'center',
    });
  }
  c.restore();
}
function paintTodayMutedPill(c, x, y, w, h, label, onDark) {
  var r = h / 2;
  c.save();
  if (!onDark && typeof draw.paintLightSurface === 'function') {
    draw.paintLightSurface(x, y, w, h, r, {
      colors: [theme.pillDisabledTop || 'rgba(232,238,238,0.80)', theme.pillDisabledBot || 'rgba(220,228,229,0.74)'],
      angle: 180,
      borderColor: theme.disabledBorder || 'rgba(48,66,72,0.22)',
      borderWidth: 1,
      innerGlow: 'rgba(255,255,255,0.52)',
      shadow: false,
    });
  } else {
    draw.roundRect(x, y, w, h, r);
    c.fillStyle = onDark ? 'rgba(255,255,255,0.14)' : (theme.disabledFill || 'rgba(120,120,128,0.12)');
    c.fill();
    draw.strokeRoundRect(x + 0.5, y + 0.5, w - 1, h - 1, Math.max(0, r - 0.5),
      onDark ? 'rgba(244,210,126,0.42)' : (theme.disabledBorder || 'rgba(60,60,67,0.16)'), 0.95);
  }
  draw.text(label, x + w / 2, y + h / 2 + 4, {
    size: 12,
    weight: '500',
    color: onDark ? '#eef6f4' : (theme.disabledText || '#3f4d52'),
    align: 'center',
  });
  c.restore();
}
/** #89/#94/#95 灰色视频按钮下方的清晰高对比说明标签（字号恒 >= 11.5，深衬底高对比防洗白，零 shadowBlur） */
function paintTodayAdExhaustedNote(c, anchorX, baselineY, onDark) {
  var text = '今日视频次数已用完';
  var fontSize = 11.5;
  var padX = 8;
  var pillH = 18;
  var tw = typeof draw.measure === 'function' ? draw.measure(text, fontSize, '600', false) : (text.length * fontSize);
  var pillW = Math.ceil(tw + padX * 2);
  var cx = anchorX;
  var minCx = 8 + pillW / 2;
  var maxCx = layout.W - 8 - pillW / 2;
  if (cx < minCx) cx = minCx;
  if (cx > maxCx) cx = maxCx;
  var px = Math.round(cx - pillW / 2);
  var py = Math.round(baselineY - 13);
  c.save();
  draw.roundRect(px, py, pillW, pillH, pillH / 2);
  c.fillStyle = onDark ? 'rgba(5,20,27,0.88)' : 'rgba(255,253,248,0.92)';
  c.fill();
  draw.strokeRoundRect(px + 0.5, py + 0.5, pillW - 1, pillH - 1, pillH / 2 - 0.5,
    onDark ? 'rgba(244,210,126,0.56)' : 'rgba(48,66,72,0.26)', 0.9);
  draw.text(text, cx, baselineY, {
    size: fontSize,
    weight: '600',
    color: onDark ? (theme.disabledDarkNote || '#ffe69e') : (theme.disabledNote || '#2c3e44'),
    align: 'center',
  });
  c.restore();
}
function paintTodayHolidayBadge(c, cx, y, label, onDark) {
  if (!label) return;
  var text = '✦ ' + label;
  var h = 21;
  var tw = typeof draw.measure === 'function' ? draw.measure(text, 11.5, '700', false) : (text.length * 11.5);
  var w = Math.max(76, Math.ceil(tw + 20));
  var x = Math.round(cx - w / 2);
  var r = h / 2;
  c.save();
  draw.roundRect(x, y, w, h, r);
  c.fillStyle = onDark ? 'rgba(255,244,210,0.96)' : 'rgba(255,244,210,0.94)';
  c.fill();
  draw.strokeRoundRect(x + 0.5, y + 0.5, w - 1, h - 1, Math.max(0, r - 0.5),
    onDark ? (theme.ritualGoldBright || '#e5be67') : (theme.ritualGold || '#c59436'), 1.1);
  draw.text(text, cx, y + h / 2 + 4, {
    size: 11.5,
    weight: '700',
    color: theme.ritualGoldInk || '#4a2d02',
    align: 'center',
  });
  c.restore();
}
function paintTodayOrdinalBadge(c, x, y, label) {
  if (!label) return;
  var fontSize = 9.5;
  var h = 18;
  var padX = 7;
  var tw = typeof draw.measure === 'function' ? draw.measure(label, fontSize, '600') : label.length * fontSize * 0.65;
  var w = Math.ceil(tw + padX * 2);
  var r = h / 2;
  c.save();
  draw.roundRect(x, y, w, h, r);
  c.fillStyle = 'rgba(18,22,30,0.68)';
  c.fill();
  draw.strokeRoundRect(x + 0.5, y + 0.5, w - 1, h - 1, Math.max(0, r - 0.5), 'rgba(255,255,255,0.28)', 0.8);
  draw.text(label, x + w / 2, y + h / 2 + fontSize * 0.35, {
    size: fontSize,
    weight: '600',
    color: 'rgba(255,255,255,0.92)',
    align: 'center',
  });
  c.restore();
}
/** #129 次级小字一行 ghost 合成入口（不抢主卡与主按钮焦点，零投影，仍完整可达） */
function paintSecondaryFusionLink(c, x, y, w, h, label, pressed) {
  var r = h / 2;
  var py = pressed ? y + 1 : y;
  c.save();
  draw.roundRect(x, py, w, h, r);
  c.fillStyle = pressed ? 'rgba(14,124,123,0.10)' : 'rgba(14,124,123,0.035)';
  c.fill();
  draw.strokeRoundRect(x + 0.5, py + 0.5, w - 1, h - 1, Math.max(0, r - 0.5),
    pressed ? 'rgba(14,124,123,0.44)' : 'rgba(14,124,123,0.24)', 0.9);
  draw.text(label, x + w / 2, py + h / 2 + 4, {
    size: 11.5,
    weight: '500',
    color: '#096362',
    align: 'center',
  });
  c.restore();
}
function paintSideArrow(c, x, y, w, h, symbol, enabled) {
  var r = Math.min(w, h) / 2;
  var st = enabled ? SIDE_ARROW_STYLE.enabled : SIDE_ARROW_STYLE.disabled;
  c.save();
  draw.roundRect(x, y, w, h, r);
  c.fillStyle = st.fill;
  c.fill();
  draw.strokeRoundRect(x + 0.5, y + 0.5, w - 1, h - 1, Math.max(0, r - 0.5), st.border, st.borderWidth);
  draw.text(symbol, x + w / 2, y + h / 2 + 5.5, {
    size: 16,
    weight: enabled ? '600' : '500',
    color: st.symbolColor,
    align: 'center',
  });
  c.restore();
}
function gestureHintLines(text,width,size,weight) {
  var lines=[],line='';
  text.split(' · ').forEach(function(phrase){
    var candidate=line ? line+' · '+phrase : phrase;
    if(line && draw.measure(candidate,size,weight,false)>width) {lines.push(line);line=phrase;}
    else line=candidate;
  });
  if(line) lines.push(line);
  return lines;
}
function render(vp,state,opts) {
  var options=opts || EMPTY_OPTS;
  var wide = Boolean(showTodayLine && vp.width >= env.WIDE_LAYOUT_MIN_WIDTH && !options.rect);
  var ws = wide ? layout.workspace(vp) : null;
  var W = ws ? ws.laneW : layout.W, originX = ws ? ws.x : 0, cardCX = originX + W / 2;
  var now=animation.now();
  sync(state); sample(now);
  holoEnabled=Boolean(holo && options.holoEnabled!==false && !(state.anim && state.anim.kind==='reveal'));
  if(holo) holoCard.update(holo,now,holoEnabled,reducedMotion());
  if (!role) return {zones:[],contentH:layout.contentH(vp)};
  var baseRect=options.rect || rect(vp);
  var suppressHints = Boolean(options.suppressHints);
  // SE128 视觉减法：今日页回到安静洁净浅色留白底，聚焦卡面本身，去掉厚重深青舞台与多层装饰线
  var onDarkStage = false;
  var showTaskArea=Boolean(holo && showTodayLine && !options.rect && options.hint!==false);
  var uniqueDraws = showTaskArea ? dedupeDrawsToday(state && state.drawsToday) : [];
  var hasMultiDraws = uniqueDraws.length > 1;
  var activeIdx = uniqueDraws.length ? activeUniqueIndex(uniqueDraws, state) : 0;
  var activeItem = uniqueDraws.length ? uniqueDraws[activeIdx] : null;
  var activeDraw = (activeItem && activeItem.draw) || (state && state.draw) || null;
  var todayCount = activeItem ? activeItem.count : 1;
  var roleTimes = cardLevel.timesOf(state, role.id, options.times);
  if (typeof options.times !== 'number') {
    if (activeDraw && typeof activeDraw.times === 'number' && activeDraw.times > roleTimes) {
      roleTimes = activeDraw.times;
    }
    if (todayCount > roleTimes) roleTimes = todayCount;
  }
  // 展示档位严格由合成库存决定（不再由重复抽卡次数自动升级）
  var explicitTier = typeof options.tier === 'number' && options.tier > 0
    ? options.tier
    : (typeof options.level === 'number' && options.level > 0 ? options.level : undefined);
  var roleLevel = cardLevel.tierOfState(state, role.id, explicitTier) || 1;
  currentLevel = roleLevel;
  var videoHint=showTodayLine && options.videoHint!==false && !suppressHints && role && role.owned!==false
    ? roleLines.videoHintOf(role) : '';
  var fusionHint = showTaskArea && state && state.fusion ? fusion.fusionHintFor(state.fusion, role) : null;
  // #129 今日页仅当真有可合成目标时展示降级次级一行 ghost 入口；无可合成目标时不催促
  var fusionActionable = false; // 合成走底部「合成」入口，今日页不重复堆入口
  var rawQuota = showTaskArea && state && state.quota ? state.quota : null;
  var quota = rawQuota && typeof layout.normalizeQuota === 'function'
    ? layout.normalizeQuota(rawQuota, state && state.drawsToday)
    : rawQuota;
  var showResume = Boolean(quota); // 抽卡页保留：用完也能进抽卡页看视频
  var adExhaustedFlag = Boolean(rawQuota && typeof layout.isAdExhausted === 'function'
    && layout.isAdExhausted(rawQuota, state && state.drawsToday));
  var showAd = Boolean(rawQuota && !adExhaustedFlag && (typeof layout.canWatchAd === 'function'
    ? layout.canWatchAd(rawQuota, state && state.drawsToday)
    : ((Number(quota.adGrants) || 0) < (Number(quota.adMax) || 2) && (Number(quota.base) || 1) + (Number(quota.adGrants) || 0) < (Number(quota.cap) || 3))));
  var adExhausted = Boolean(quota && (adExhaustedFlag || !showAd));
  var quotaExhausted = Boolean(quota && !showResume && (adExhausted || !showAd));
  var hasQuotaBar = showResume;
  var panelX=wide ? originX + W + 24 : layout.PAD, panelW=wide ? W : layout.innerW();
  var taskDateNow = (activeDraw && activeDraw.date) || (state && state.draw && state.draw.date) || (state && state.date) || '';
  var holTag = (showTaskArea && quota && typeof layout.holidayBonusLabel === 'function')
    ? layout.holidayBonusLabel(taskDateNow || (state && state.date), quota, state && state.drawsToday)
    : '';
  var taskDoneNow = typeof options.taskDone === 'boolean' ? options.taskDone : isTaskDone(taskDateNow, role.id);
  var taskMetrics=showTaskArea ? measureTaskPanel(role, panelW, taskDoneNow, wide) : null;
  var wideIntro=wide && role.intro ? copyLines(role.intro,panelW-32,15.5,'400') : [];
  var wideMotto=wide ? copyLines(role.motto || roleLines.mottoOf(role) || '',panelW-32,15.5,'400') : [];
  var showNameLabel = Boolean(showTaskArea && taskMetrics && role && role.name);
  var showScrollCue = Boolean(showTaskArea && taskMetrics && !wide);
  var contentTop=layout.contentTop(vp), contentBottom=layout.contentBottom(vp), viewH=layout.contentH(vp);
  var nameOffset = showNameLabel ? 22 : 0;
  var frontHint = hasMultiDraws ? '左右滑切卡 · 按住看反光 · 点一下翻面' : '按住看反光 · 点一下翻面';
  var isDesktopInput = typeof env.inputMode === 'function' && env.inputMode() === 'desktop';
  var scrollCuePart = isDesktopInput ? '滚轮看今日任务 ↓' : '往下划看今日任务 ↓';
  var hintBack=Math.cos(yaw)<0;
  var hintLines = gestureHintLines(hintBack ? '点一下翻回正面' : frontHint,W-layout.PAD*2,12.5,'400');
  var cueLines = gestureHintLines(hintBack ? scrollCuePart : frontHint+' · '+scrollCuePart,W-layout.PAD*2,11.5,'500');
  var hintOffset = (showNameLabel ? 19 : 22) + (hintLines.length-1)*17;
  var videoGap=videoHint ? 15 : 0;
  var fusionHintGap = fusionActionable ? 6 : 0;
  var fusionHintH = fusionActionable ? 24 : 0;
  var stripH = hasMultiDraws ? 50 : 0, stripGap = hasMultiDraws ? 8 : 0;
  var holBadgeH = holTag ? 21 : 0, holBadgeGap = holTag ? 6 : 0;
  var adPrimaryToday = Boolean(!showResume && showAd);
  var adNoteH = adExhausted && quota && Number(quota.remaining) <= 0 ? 22 : 0;
  var pillRowH = showResume ? 38 : 0;
  var barH = pillRowH + (hasQuotaBar ? adNoteH : 0);
  var barGap = hasQuotaBar ? 8 : 0;
  var cueGap = showScrollCue ? 6 : 0, cueH = showScrollCue ? 18+(cueLines.length-1)*16 : 0;
  // #200: the clock and gesture hint each need their own row, including short screens.
  var cueReserve = showScrollCue ? (cueGap + cueH) : 0;
  // #95/#101/#131 实测兜底：确保今日页首屏 scroll=0 下灰置按钮不压底栏，且多卡时左右箭头在安全区内绝不压卡。
  if (showTaskArea && (showNameLabel || hasMultiDraws || hasQuotaBar || fusionActionable || showScrollCue || holTag)) {
    var belowCardH = nameOffset + (wide ? hintOffset : 0) + videoGap + fusionHintGap + fusionHintH + stripGap + stripH + holBadgeGap + holBadgeH + (wide ? 0 : barGap + barH) + cueReserve + 6;
    var hardCardFloor = Math.max(48, Math.min(84, viewH - belowCardH - 8));
    var minCardFloor = Math.min(150, Math.max(hardCardFloor, viewH - belowCardH - 8));
    var maxCardH = Math.max(minCardFloor, Math.min(baseRect.h, viewH - belowCardH - 12));
    var adjW = maxCardH * TW / TH;
    if (hasMultiDraws) {
      var safeSide = Math.max(SIDE_ARROW_SAFE, (vp && vp.safeLeft) || 0, (vp && vp.safeRight) || 0);
      var maxMultiW = Math.max(110, W - 2 * (safeSide + SIDE_ARROW_W + SIDE_ARROW_GAP + 2));
      if (adjW > maxMultiW) {
        adjW = maxMultiW;
        maxCardH = adjW * TH / TW;
      }
    }
    var blockH = maxCardH + belowCardH - 6;
    var startY = contentTop + Math.max(4, wide ? (viewH - blockH) / 2 : Math.min(14, (viewH - blockH) / 2));
    baseRect = { x: originX + (W - adjW) / 2, y: startY, w: adjW, h: maxCardH };
  }
  var panelGap=16, panelBottomPad=18;
  var firstScreenBottom = baseRect.y + baseRect.h + nameOffset + videoGap + fusionHintGap + fusionHintH + stripGap + stripH + holBadgeGap + holBadgeH + barGap + barH + cueGap + cueH;
  var basePanelY=wide && taskMetrics ? contentTop+12 : Math.max(contentBottom+panelGap, firstScreenBottom+panelGap);
  var wideInfoY=basePanelY+(taskMetrics ? taskMetrics.h : 0)+30;
  var wideMottoY=wideInfoY+wideIntro.length*25+30;
  var wideInfoBottom=wideMotto.length ? wideMottoY+24+(wideMotto.length-1)*25+8 : wideInfoY+wideIntro.length*25;
  var wideBarY=wide ? Math.max(wideInfoBottom+24,contentBottom-barH-8) : 0;
  var totalContentH=viewH;
  if (taskMetrics) {
    var neededH=basePanelY+taskMetrics.h+panelBottomPad-contentTop;
    if (neededH>totalContentH) totalContentH=neededH;
    if(wide) totalContentH=Math.max(totalContentH,wideBarY+barH+8-contentTop);
  }
  var maxScroll=Math.max(0, totalContentH-viewH);
  var scroll=showTaskArea ? Math.max(0, Math.min((state && state.scroll) || 0, maxScroll)) : 0;
  var shiftX = hasMultiDraws ? swipeOffsetX : 0;
  // 下滑看今日任务时：卡面平滑上移停靠在内容区顶部以内并等比缩小，绝不向上越界裁掉角色头像/头部
  var r;
  if (showTaskArea && taskMetrics && maxScroll > 0 && scroll > 0 && !wide) {
    var scrollT = Math.max(0, Math.min(1, scroll / maxScroll));
    var minCardTop = Math.min(baseRect.y, contentTop + 8);
    var finalPanelY = basePanelY - maxScroll;
    var dockBelowH = (showNameLabel ? nameOffset : 0) + hintOffset + (videoHint ? videoGap : 0) + 12;
    var dockCardH = Math.max(104, Math.min(baseRect.h, finalPanelY - minCardTop - dockBelowH));
    var curH = baseRect.h + (dockCardH - baseRect.h) * scrollT;
    var curW = curH * TW / TH;
    var curY = baseRect.y + (minCardTop - baseRect.y) * scrollT;
    r = { x: originX + (W - curW) / 2 + shiftX, y: curY, w: curW, h: curH };
  } else {
    r = ((!wide && scroll) || shiftX) ? {x:baseRect.x+shiftX,y:baseRect.y-(wide ? 0 : scroll),w:baseRect.w,h:baseRect.h} : baseRect;
  }
  bounds=r;
  var back=Math.cos(yaw)<0;
  var pYaw=yaw+(holoEnabled?holo.tiltY*PI/180:0),pPitch=pitch+(holoEnabled?holo.tiltX*PI/180:0);
  var midX=r.x+r.w/2,midY=r.y+r.h/2;
  var c=draw.getCtx();
  // #78 三段色带融合：先在裁切区外的顶/底邻接带铺极柔过渡雾，让明亮顶栏与底栏自然衔接到深青舞台，消除硬切接缝
  if (onDarkStage && typeof c.createLinearGradient === 'function' && typeof draw.gradient === 'function') {
    var topBridgeY0 = Math.max((vp && vp.safeTop ? vp.safeTop + 52 : 52), contentTop - 36);
    var topBridgeH = Math.max(0, contentTop - topBridgeY0);
    if (topBridgeH > 2) {
      c.save();
      c.fillStyle = draw.gradient(0, topBridgeY0, 0, contentTop, STAGE_TOP_BRIDGE_STOPS);
      c.fillRect(0, topBridgeY0, W, topBridgeH);
      c.restore();
    }
    var botBridgeY1 = Math.min((vp && vp.height) || (contentBottom + 36), contentBottom + 36);
    var botBridgeH = Math.max(0, botBridgeY1 - contentBottom);
    if (botBridgeH > 2) {
      c.save();
      c.fillStyle = draw.gradient(0, contentBottom, 0, botBridgeY1, STAGE_BOT_BRIDGE_STOPS);
      c.fillRect(0, contentBottom, W, botBridgeH);
      c.restore();
    }
  }
  var clipped=Boolean(onDarkStage || (showTaskArea && maxScroll>0));
  if (clipped) draw.clipRect(0, contentTop, wide ? vp.width : W, viewH);
  // #73 深舞台延续今日不降级：揭晓深青舞台进入今日页后延续深青底 + 聚光 + 一致金青 motif，其余屏仍保持明亮主题
  if (onDarkStage) {
    var stageTopCol = theme.stageDeepTop || '#092028';
    var stageMidCol = theme.stageDeepMid || '#0f3842';
    var stageBotCol = theme.stageDeepBottom || '#071a22';
    if (typeof draw.fillGradientRect === 'function') {
      draw.fillGradientRect(0, contentTop, W, viewH, [stageTopCol, stageMidCol, stageBotCol], 155, 0);
    } else {
      c.fillStyle = stageMidCol;
      c.fillRect(0, contentTop, W, viewH);
    }
    // #78/#86/#89 深舞台顶/底羽化融合带 + 居中微金光丝（两端淡出到 0），底部柔雾收紧在最底 14-20px，丝滑衔接底栏且绝不洗白上方按钮与「今日视频次数已用完」
    if (typeof c.createLinearGradient === 'function' && typeof draw.gradient === 'function') {
      var topFeatherH = Math.min(48, Math.max(22, Math.round(viewH * 0.088)));
      var botFeatherH = Math.min(20, Math.max(14, Math.round(viewH * 0.036)));
      c.save();
      c.fillStyle = draw.gradient(0, contentTop, 0, contentTop + topFeatherH, STAGE_TOP_FEATHER_STOPS);
      c.fillRect(0, contentTop, W, topFeatherH);
      c.fillStyle = draw.gradient(0, contentBottom - botFeatherH, 0, contentBottom, STAGE_BOT_FEATHER_STOPS);
      c.fillRect(0, contentBottom - botFeatherH, W, botFeatherH);
      c.fillStyle = draw.gradient(0, contentTop, W, contentTop, STAGE_SEAM_SHEEN_STOPS);
      c.fillRect(0, contentTop, W, 1);
      c.fillRect(0, contentBottom - 1, W, 1);
      c.restore();
    }
    if (typeof c.createRadialGradient === 'function' && typeof draw.radialGradient === 'function') {
      var spotR = Math.max(r.w, r.h) * 0.82;
      if (spotR > 0) {
        c.save();
        c.translate(midX, midY);
        c.scale(spotR * 0.9, spotR);
        c.fillStyle = draw.radialGradient(0, 0, 0, 0, 0, 1, STAGE_SPOTLIGHT_STOPS);
        c.fillRect(-1, -1, 2, 2);
        c.restore();
      }
    }
    if (effects && typeof effects.paintMotif === 'function') {
      effects.paintMotif(c, W, viewH, {
        offsetY: contentTop,
        goldLine: theme.stageMotifGold || 'rgba(238,200,112,0.48)',
        goldAccent: theme.stageKickerText || '#f5d88a',
        tealLine: theme.stageMotifTeal || 'rgba(68,198,194,0.34)',
      });
    }
  }
  var shadowRad=r.w*.72;
  if (shadowRad > 0) {
    c.save();c.translate(midX,r.y+r.h+14);c.scale(shadowRad,shadowRad*.12);
    c.fillStyle=draw.radialGradient(0,0,0,0,0,1,SHADOW_STOPS);
    c.fillRect(-1,-1,2,2);c.restore();
  }
  var effLevel = roleLevel || 1;
  var hasHoloFoil = Boolean(holoEnabled && effLevel >= 2);
  var isRevealStage = Boolean(state && state.anim && state.anim.kind === 'reveal');
  var stageName = isRevealStage ? 'reveal' : 'today';
  var allowParallax = fusion.shouldUseParallax(role, effLevel, stageName);
  var parallaxLayers = (!back && allowParallax) ? parallaxCard.layersFor(role) : null;
  var pIn = parallaxInput(back);
  var useParallax = Boolean(parallaxLayers);
  if (useParallax !== lastParallaxActive) {
    lastParallaxActive = useParallax;
    if (material) material.release(); athenaSurface.release();
  }
  var parX = pIn.active ? pIn.nx : 0;
  var parY = pIn.active ? pIn.ny : 0;
  var useAthenaFx = Boolean(!back && fusion.shouldUseAthenaFx(role, effLevel, stageName));
  currentAthenaFx = useAthenaFx;
  var image = useParallax
    ? parallaxRenderer.surface(role, parallaxLayers, parX, parY,
        {border:'rgba(180,174,162,0.32)',borderWidth:1,innerFrame:true,level:effLevel,parallaxBoost:cardLevel.parallaxBoostOf(effLevel)})
    : surface(back, effLevel);
  // 只有彩光/特效（tier >= 2）启用彩虹 holo 材质与彩光边；普卡（tier 1）保持拖动倾斜/翻面与克制按住反光，绝无彩光
  var showingHolo=hasHoloFoil && !back && !motion;
  if(showingHolo && image) image=material.surface(image,holo,effLevel);
  var projectedAthena = false;
  if (useAthenaFx && image && Math.cos(yaw) > 0.25) {
    var fxImage = athenaSurface.surface(image, now, {reduced: reducedMotion(), nx: holo ? holo.nx : 0, ny: holo ? holo.ny : 0});
    if (fxImage) { image = fxImage; projectedAthena = true; }
  } else athenaSurface.release();
  var glareAlpha = touchGlareAlphaNow(back, showingHolo);
  var proj = projector.paintSurface(c, r, image, {
    yaw: yaw,
    pitch: pitch,
    pYaw: pYaw,
    pPitch: pPitch,
    lightYaw: pYaw,
    lightPitch: pPitch,
    glareX: holo ? holo.glareX : 0.5,
    glareY: holo ? holo.glareY : 0.5,
    glareAlpha: glareAlpha,
    back: back,
    radius: 18 * r.w / TW,
    hasHoloFoil: hasHoloFoil,
    showingHolo: showingHolo,
    reducedMesh: showingHolo && holo.quality === 'reduced',
    afterFace: !projectedAthena && useAthenaFx && Math.cos(yaw) > 0.25 ? function (ctx, rectNow) {
      athenaFx.paint(ctx, rectNow, now, {
        radius: 18 * rectNow.w / TW,
        reduced: reducedMotion(),
        nx: holo ? holo.nx : 0,
        ny: holo ? holo.ny : 0,
        skipClip: true,
      });
    } : null,
  });
  var points = proj.points;
  // #73 深舞台卡框边清晰：沿 3D 投影轮廓描清晰暖金外框（无 shadowBlur，平放与倾斜态均锐利分明）
  if (proj.drawn && onDarkStage && proj.outline && proj.outline.length) {
    c.save();
    c.beginPath();
    c.moveTo(proj.outline[0].x, proj.outline[0].y);
    for (var oi = 1; oi < proj.outline.length; oi++) c.lineTo(proj.outline[oi].x, proj.outline[oi].y);
    c.closePath();
    c.strokeStyle = theme.ritualGoldBright || '#e5be67';
    c.lineWidth = effLevel >= 2 ? 2.0 : 1.75;
    c.stroke();
    c.restore();
  }
  if (!proj.drawn) {
    // Old Canvas implementations still show both sides and a compressed flip.
    c.save();
    c.translate(midX,midY);c.scale(Math.max(.012,Math.abs(proj.cy))*r.w/TW,proj.cx*r.h/TH);
    c.translate(-TW/2,-TH/2);paintFace(back, parallaxLayers, parX, parY, effLevel);
    if (!showingHolo) projector.paintGlare(c, {x:0,y:0,w:TW,h:TH}, {
      radius:18,glareX:holo ? holo.glareX : .5,glareY:holo ? holo.glareY : .5,glareAlpha:glareAlpha,
    });
    if (useAthenaFx && Math.cos(yaw) > 0.25) {
      athenaFx.paint(c, { x: 0, y: 0, w: TW, h: TH, r: 18 }, now, {
        radius: 18,
        reduced: reducedMotion(),
        nx: holo ? holo.nx : 0,
        ny: holo ? holo.ny : 0,
      });
    }
    if(holoEnabled && !back && effLevel >= 2) {
      cardLevel.paintBorder(0,0,TW,TH,18,effLevel);
    }
    if (onDarkStage) {
      draw.strokeRoundRect(0.5, 0.5, TW - 1, TH - 1, 18, theme.ritualGoldBright || '#e5be67', 2.0);
    }
    c.restore();
  }
  // 正面显示合成最高档位标识（背面不叠任何文字）
  if (!back && Math.cos(yaw) > 0.5 && options.hint !== false && !suppressHints && roleLevel >= 2) {
    cardLevel.paintBadge(r.x + r.w - 10, r.y + 10, roleLevel, roleTimes, {
      align: 'right',
      showTimes: false,
    });
  }
  // #122 统一库存总数口径（与图鉴库存完全同源：普卡 + 彩光 + 特效）
  var activeStock = typeof cardLevel.stockCountOf === 'function'
    ? cardLevel.stockCountOf(state, role.id, todayCount)
    : todayCount;
  if (showTaskArea && (hasMultiDraws || activeStock > 1) && !back && Math.cos(yaw) > 0.5 && options.hint !== false && !suppressHints) {
    var ordLabel = '';
    if (hasMultiDraws && activeStock > 1) {
      ordLabel = (activeIdx + 1) + '/' + uniqueDraws.length + ' · 库存×' + activeStock;
    } else if (hasMultiDraws) {
      ordLabel = (activeIdx + 1) + '/' + uniqueDraws.length;
    } else {
      ordLabel = '库存×' + activeStock;
    }
    paintTodayOrdinalBadge(c, r.x + 10, r.y + 10, ordLabel);
  }
  var extraZones=[];
  var taskZone=null;
  if (hasMultiDraws && options.hint !== false && !suppressHints && holo && taskMetrics) {
    var arrowRects = computeSideArrowRects(wide ? Object.assign({},vp,{cardLaneWidth:originX+W,safeLeft:originX+SIDE_ARROW_SAFE}) : vp, { x: baseRect.x, y: r.y, w: r.w, h: r.h });
    var prevR = arrowRects.prev;
    var nextR = arrowRects.next;
    if (prevR.y + prevR.h > contentTop && prevR.y < contentBottom) {
      var canPrev = activeIdx > 0;
      var canNext = activeIdx < uniqueDraws.length - 1;
      paintSideArrow(c, prevR.x, prevR.y, prevR.w, prevR.h, '‹', canPrev);
      paintSideArrow(c, nextR.x, nextR.y, nextR.w, nextR.h, '›', canNext);
      var aHitTop = Math.max(contentTop, prevR.y - 6);
      var aHitBot = Math.min(contentBottom, prevR.y + prevR.h + 6);
      if (aHitBot > aHitTop) {
        if (canPrev) {
          extraZones.push({ id: 'today-prev', rect: { x: Math.max(0, prevR.x - 4), y: aHitTop, w: prevR.w + 8, h: aHitBot - aHitTop }, radius: prevR.r });
        }
        if (canNext) {
          extraZones.push({ id: 'today-next', rect: { x: nextR.x - 4, y: aHitTop, w: nextR.w + 8, h: aHitBot - aHitTop }, radius: nextR.r });
        }
      }
    }
  }
  if(options.hint!==false && !suppressHints) {
    if(holo) {
      if (taskMetrics) {
        var nameY = r.y + r.h + nameOffset;
        var panelY = basePanelY - scroll;
        var cueAlpha = (showScrollCue && maxScroll > 0)
          ? (panelY < contentBottom - 8 ? 0 : Math.max(0, Math.min(1, 1 - scroll / 36)))
          : 0;
        if (showNameLabel) {
          // #238：卡背的返回说明紧贴卡下，不再藏在远处的滚动提示里。
          draw.text(back && cueAlpha > .02 ? '点一下翻回正面' : role.name, r.x + r.w / 2, nameY, {
            size: back && cueAlpha > .02 ? 12.5 : 16, weight: '600', serif: true, color: onDarkStage ? (theme.stageGoldText || '#ffe69e') : theme.text, align: 'center',
          });
        }
        // #130 一屏最多一处操作提示 + 统一手势说法：
        // - 首屏可滚动（cueAlpha > 0.02）时，仅底部展示唯一一句合并提示（含按住看反光/点一下翻面/往下划/滚轮）；
        // - 滚到下方或不可滚动时，仅在卡下展示唯一一句翻转提示（不重复第二处提示）。
        var useBottomSingleHint = cueAlpha > 0.02;
        var cursorY = showNameLabel ? nameY : (r.y + r.h);
        if (!useBottomSingleHint) {
          var hintY = cursorY + (showNameLabel ? 19 : 22);
          hintLines.forEach(function(line,index){draw.text(line, cardCX, hintY+index*17, {
            size: 12.5,
            color: onDarkStage ? 'rgba(245,243,236,0.92)' : theme.muted,
            align: 'center',
          });});
          cursorY += hintOffset;
        }
        if (videoHint) {
          draw.text(videoHint, cardCX, cursorY + videoGap, {
            size: 12,
            color: onDarkStage ? (theme.stageKickerText || '#f5d88a') : theme.gold,
            align: 'center',
          });
          cursorY += videoGap;
        }
        var middleAlpha = wide || scroll <= 0 ? 1 : Math.max(0, Math.min(1, 1 - scroll / Math.max(36, maxScroll * 0.45)));
        var showMiddle = middleAlpha > 0.05;
        var pressedId = state && state.pressedZoneId;
        if (fusionActionable && showMiddle) {
          var fBtnY = cursorY + fusionHintGap;
          if (fBtnY + fusionHintH <= panelY - 6 && fBtnY < contentBottom && fBtnY + fusionHintH > contentTop) {
            var fTextW = typeof draw.measure === 'function' ? draw.measure(fusionHint.text, 11.5, '500', false) : (fusionHint.text.length * 11.5);
            var fBtnW = Math.min(panelW, Math.max(168, Math.ceil(fTextW + 24)));
            var fBtnX = originX + Math.round((W - fBtnW) / 2);
            c.save();
            c.globalAlpha *= middleAlpha;
            paintSecondaryFusionLink(c, fBtnX, fBtnY, fBtnW, fusionHintH, fusionHint.text, pressedId === 'go-collection-fusion');
            c.restore();
            var fhTop = Math.max(contentTop, fBtnY);
            var fhBot = Math.min(contentBottom, fBtnY + fusionHintH);
            if (fhBot > fhTop && middleAlpha > 0.25) {
              extraZones.push({
                id: 'go-collection-fusion',
                roleId: role.id,
                rect: { x: fBtnX, y: fhTop, w: fBtnW, h: fhBot - fhTop },
                radius: fusionHintH / 2,
              });
            }
          }
          cursorY = fBtnY + fusionHintH;
        }
        if (hasMultiDraws && showMiddle) {
          var tw = 34, th = 50, tgap = 10;
          var totalW = uniqueDraws.length * tw + (uniqueDraws.length - 1) * tgap;
          var startX = originX + (W - totalW) / 2;
          var ty = cursorY + stripGap;
          if (wide || ty + th <= panelY - 6) {
            c.save();
            c.globalAlpha *= middleAlpha;
            for (var di = 0; di < uniqueDraws.length; di++) {
              var item = uniqueDraws[di];
              var itemDraw = item && item.draw;
              if (!itemDraw || !itemDraw.role) continue;
              var tx = startX + di * (tw + tgap);
              var isSelected = di === activeIdx;
              var itemLv = cardLevel.tierOfState(state, itemDraw.role.id) || 1;
              cardface.paint(tx, ty, tw, th, 6, itemDraw.role, {
                border: isSelected ? (onDarkStage ? (theme.ritualGoldBright || '#e5be67') : theme.gold) : 'rgba(230,218,187,.45)',
                borderWidth: isSelected ? 1.8 : 0.9,
              });
              if (itemLv >= 2) {
                cardLevel.paintBorder(tx, ty, tw, th, 6, itemLv, { lineWidth: 1.5, sparkles: false, sheen: false });
              }
              // #122 缩略图 ×N 统一使用库存总数口径，与图鉴「库存：N」一致
              var itemStock = typeof cardLevel.stockCountOf === 'function'
                ? cardLevel.stockCountOf(state, itemDraw.role.id, item.count)
                : item.count;
              if (itemStock > 1) {
                var countLabel = '×' + itemStock;
                var bw = countLabel.length >= 3 ? 20 : 16;
                var bh = 11;
                var bx = tx + tw - bw - 2;
                var by = ty + 2;
                draw.roundRect(bx, by, bw, bh, 3.5);
                c.fillStyle = isSelected ? 'rgba(218,178,92,0.94)' : 'rgba(18,22,30,0.78)';
                c.fill();
                draw.text(countLabel, bx + bw / 2, by + 8.2, {
                  size: 7.5,
                  weight: '700',
                  color: isSelected ? '#2a1e0a' : '#ffffff',
                  align: 'center',
                });
              }
              if (isSelected) {
                draw.strokeRoundRect(tx - 2.5, ty - 2.5, tw + 5, th + 5, 8, onDarkStage ? (theme.ritualGoldBright || '#e5be67') : theme.gold, 1.6);
              }
              var tHitTop = Math.max(contentTop, ty - 2);
              var tHitBot = Math.min(contentBottom, ty + th + 2);
              if (tHitBot > tHitTop && middleAlpha > 0.25) {
                extraZones.push({
                  id: 'today-thumb',
                  index: di,
                  rawIndex: item.rawIndex,
                  roleId: item.roleId,
                  rect: { x: tx - 3, y: tHitTop, w: tw + 6, h: tHitBot - tHitTop },
                  radius: 6,
                });
              }
            }
            c.restore();
          }
          cursorY = ty + th;
        }
        if (holTag && showMiddle) {
          var holY = cursorY + holBadgeGap;
          if ((wide || holY + holBadgeH <= panelY - 6) && holY < contentBottom && holY + holBadgeH > contentTop) {
            c.save();
            c.globalAlpha *= middleAlpha;
            paintTodayHolidayBadge(c, cardCX, holY, holTag, onDarkStage);
            c.restore();
          }
          cursorY = holY + holBadgeH;
        }
        if (hasQuotaBar && (wide || showMiddle)) {
          // #178：次数与视频均耗尽时统一灰置，不保留抽卡命中区或金色行动角标。
          var by = wide ? wideBarY-scroll : cursorY + barGap;
          if (scroll <= 0 && adExhausted && by + barH > contentBottom - 4) {
            if(!wide) by = Math.max(contentTop + 4, contentBottom - barH - 4);
          }
          var adLoading = Boolean(state && (state.adBusy || state.adMock));
          var adText = state && state.adMock ? '模拟播放中…' : (state && state.adBusy ? '视频加载中…' : '看视频再翻');
          var drawDisabled = Number(quota.remaining) <= 0 && adExhausted;
          var resumeVar = drawDisabled ? 'disabled' : (typeof theme.buttonVariant === 'function' ? theme.buttonVariant('resume-draw') : 'primary');
          var adVar = adLoading ? 'disabled' : (typeof theme.buttonVariant === 'function' ? theme.buttonVariant('watch-ad') : 'ghost');
          var resumeBadge = '剩' + quota.remaining;
          var bHitTop = Math.max(contentTop, by);
          var bHitBot = Math.min(contentBottom, by + pillRowH);
          if (wide || by + barH <= panelY - 6 || (scroll <= 0 && adExhausted)) {
            c.save();
            c.globalAlpha *= wide ? 1 : middleAlpha;
            var rwOnly = 200;
            var shareW = 82, shareGap = 10;
            var actionCX=wide ? panelX+panelW/2 : cardCX;
            var rxOnly = actionCX-(rwOnly+shareGap+shareW)/2;
            var drawLabel = Number(quota.remaining) > 0 ? '抽卡' : (adExhausted ? '今日次数已用完' : '看视频得抽卡机会');
            paintTodayPill(c, rxOnly, by, rwOnly, pillRowH, drawLabel, resumeVar, !drawDisabled && pressedId === 'resume-draw', Number(quota.remaining) > 0 ? '可用 ' + Number(quota.remaining) : '', onDarkStage);
            if (!drawDisabled && bHitBot > bHitTop && (wide || middleAlpha > 0.25)) {
              extraZones.push({ id: 'resume-draw', rect: { x: rxOnly, y: bHitTop, w: rwOnly, h: bHitBot - bHitTop }, radius: pillRowH / 2 });
            }
            var shareX = rxOnly + rwOnly + shareGap;
            paintTodayPill(c, shareX, by, shareW, pillRowH, '分享卡图', 'ghost', pressedId === 'share-card', '', onDarkStage);
            if (bHitBot > bHitTop && (wide || middleAlpha > .25)) extraZones.push({id:'share-card', role:role, date:taskDateNow,
              rect:{x:shareX,y:bHitTop,w:shareW,h:bHitBot-bHitTop},radius:pillRowH/2});
            if (drawDisabled) draw.text(layout.quotaRefreshText(), actionCX, by+pillRowH+16, {size:12,color:theme.muted,align:'center'});
            c.restore();
          }
          cursorY = by + barH;
        }
        if (useBottomSingleHint) {
          var cueY = Math.min(contentBottom - 8-(cueLines.length-1)*16, cursorY + cueGap + 12);
          if (cueY > contentTop && cueY <= contentBottom - 4) {
            cueLines.forEach(function(line,index){draw.text(line, cardCX, cueY+index*16, {
              size: 11.5,
              weight: '500',
              color: theme.muted,
              align: 'center',
              alpha: cueAlpha,
            });});
          }
        }
        if (panelY < contentBottom && panelY + taskMetrics.h > contentTop) {
          paintTaskPanel(c, panelX, panelY, panelW, taskMetrics, taskDoneNow);
          var hitTop=Math.max(contentTop, panelY);
          var hitBottom=Math.min(contentBottom, panelY+taskMetrics.h);
          if (hitBottom>hitTop) {
            taskZone={id:'today-task',date:taskDateNow,roleId:role.id,
              rect:{x:panelX,y:hitTop,w:panelW,h:hitBottom-hitTop},radius:14};
          }
        }
        if(wide) {
          for(var wi=0;wi<wideIntro.length;wi++) draw.text(wideIntro[wi],panelX+16,wideInfoY-scroll+wi*25,
            {size:15.5,color:theme.body});
          if(wideMotto.length) {
            draw.fillRect(panelX+16,wideMottoY-scroll-16,panelW-32,1,theme.line);
            draw.text('寄语',panelX+16,wideMottoY-scroll,{size:12,weight:'600',color:theme.gold});
            for(var wm=0;wm<wideMotto.length;wm++) draw.text(wideMotto[wm],panelX+16,wideMottoY-scroll+24+wm*25,
              {size:15.5,color:theme.body});
          }
        }
      } else {
        var plainHintY=r.y+r.h+(showTodayLine ? hintOffset : 42);
        draw.text(back ? '点一下翻回正面' : '按住看反光 · 点一下翻面', cardCX, plainHintY, {
          size: 12.5,
          color: onDarkStage ? (theme.stageBodyText || '#f5f3ec') : theme.muted,
          align: 'center',
        });
        if (videoHint) {
          draw.text(videoHint, cardCX, Math.min(contentBottom - 8, plainHintY+(showTodayLine ? videoGap : 18)), {
            size: 12,
            color: onDarkStage ? (theme.stageKickerText || '#f5d88a') : theme.gold,
            align: 'center',
          });
        }
      }
    } else {
      draw.text(back ? '点一下翻回正面' : '按住看反光 · 点一下翻面', cardCX, r.y+r.h+48, {size:12.5, color:theme.muted, align:'center'});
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
  for (var ei = 0; ei < extraZones.length; ei++) zones.push(extraZones[ei]);
  if (taskZone) zones.push(taskZone);
  return {zones:zones,contentH:totalContentH};
}
return {render:render,sync:sync,begin:begin,move:move,end:end,flip:flip,cancel:cancel,faceFront:faceFront,reset:reset,snapshot:snapshot,rect:rect,hover:hover,leave:leave,setTilt:setTilt,clearTilt:clearTilt,setSwipeOffset:setSwipeOffset,clearSwipeOffset:clearSwipeOffset,reboundSwipeOffset:reboundSwipeOffset,TURN_MS:TURN_MS};

}
module.exports=createViewer({holo:true,showTodayLine:true});
module.exports.create=createViewer;
module.exports.createProjector=createProjector;
module.exports.isTapRelease=isTapRelease;
module.exports.plainGlareAlpha=plainGlareAlpha;
module.exports.TASK_DONE_PREFIX=TASK_DONE_PREFIX;
module.exports.taskDoneKey=taskDoneKey;
module.exports.isTaskDone=isTaskDone;
module.exports.setTaskDone=setTaskDone;
module.exports.toggleTaskDone=toggleTaskDone;
module.exports.dedupeDrawsToday=dedupeDrawsToday;
module.exports.activeUniqueIndex=activeUniqueIndex;
module.exports.SIDE_ARROW_STYLE=SIDE_ARROW_STYLE;
module.exports.computeSideArrowRects=computeSideArrowRects;
