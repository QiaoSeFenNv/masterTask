/**
 * 开卡包过场：卡包展示 → 撕开 → 九张环形 → 翻一张 → 飞起落定 → 揭晓。
 *
 * 只画，不改状态。阶段推进（比如飞行结束自动确认落定）由 app 回调 store 的对应方法。
 */

var draw = require("./draw.js");
var theme = require("./theme.js");
var layout = require("./layout.js");
var pack = require("./pack.js");
var assets = require("./assets.js");
var animation = require("./animation.js");
var effects = require("./effects.js");
var pagReveal = require("./pag-reveal.js");
var pagTear = require("./pag-tear.js");
var tearTemplate = require("./pag-tear-template.js");
var tearStageLayout = require("./tear-stage-layout.js");
var packetSurface = require("./packet-surface.js");
var packMotion = require("./pack-motion.js");
var tearFlight = require("./tear-flight.js");
var roleLines = require("./role-lines.js");
var tearFlightsCache = Object.create(null);
var EMPTY_FLIGHTS = [];
function tearFlightsFor(count) {
  var n = count > 0 ? count : 0;
  if (!n) return EMPTY_FLIGHTS;
  return tearFlightsCache[n] || (tearFlightsCache[n] = tearFlight.plan(n));
}

var W = layout.W;
var PAD = layout.PAD;

/* ---------------- 小工具 ---------------- */

function now() {
  return animation.now();
}

function since(anim) {
  return Math.max(0, now() - (anim.at || 0));
}

function fillRound(x, y, w, h, r, color) {
  var c = draw.getCtx();
  draw.roundRect(x, y, w, h, r);
  c.fillStyle = color;
  c.fill();
}

/** 取出翻开的那张角色（state 里只有 id） */
function pickedRolesOf(state) {
  var out = [];
  var picked = state.picked || [];
  var offer = state.offer || [];
  for (var i = 0; i < picked.length; i++) {
    for (var j = 0; j < offer.length; j++) {
      if (offer[j].id === picked[i]) {
        out.push(offer[j]);
        break;
      }
    }
  }
  return out;
}

/* ---------------- 卡背 / 卡面 ---------------- */

/** 卡背：图自带金框，不再另画内描边；图没到就用系列渐变兜底 */
function cardBack(x, y, w, h, r, series, alpha) {
  var c = draw.getCtx();
  var a = (alpha == null ? 1 : alpha) * c.globalAlpha;
  c.save();

  var img = assets.cardBack();
  // 翻面动画会把卡横向压扁，这时按比例裁切就变成「放大」了，得改成拉伸
  var iw = img ? img.width || img.naturalWidth || 0 : 0;
  var ih = img ? img.height || img.naturalHeight || 0 : 0;
  var fit = "cover";
  if (iw > 0 && ih > 0 && h > 0) {
    var want = w / h;
    var have = iw / ih;
    if (want / have < 0.85 || want / have > 1.18) fit = "stretch";
  }
  if (!draw.image(img, x, y, w, h, r, a, fit)) {
    // 兜底：还是原来那套渐变 + 中央菱形
    c.globalAlpha = a;
    draw.fillGradientRect(x, y, w, h, [series.top, series.mid, series.bottom], 160, r);
    var cx = x + w / 2;
    var cy = y + h / 2;
    var d = Math.min(w, h) * 0.2;
    c.beginPath();
    c.moveTo(cx, cy - d);
    c.lineTo(cx + d * 0.62, cy);
    c.lineTo(cx, cy + d);
    c.lineTo(cx - d * 0.62, cy);
    c.closePath();
    c.fillStyle = series.accent;
    c.globalAlpha = a * 0.5;
    c.fill();
  }

  c.restore();
}

/** 卡面：角色立绘 + 渐变兜底 + 边框 */
var cardFace = require("./cardface.js").paint;

/* ---------------- 阶段一：卡包展示 ---------------- */

/** A shared packet surface for the picker and its movement into the tear stage. */
function paintSeriesPacket(s, rect, opacity, labelOpacity, flipP) {
  var c=draw.getCtx();c.save();c.globalAlpha=opacity;
  flipP = flipP || 0;
  var pose = packMotion.sample(s.id);
  if (flipP !== 0) {
    paintFlippedPacket(c, assets.pack(s.id), rect, s, flipP, {pose: pose});
  } else {
    packetSurface.draw(c,assets.pack(s.id),rect,s,{pose:pose});
  }
  var cx=rect.x+rect.w/2,alpha=opacity*labelOpacity;
  if (alpha > 0) {
    draw.text(s.name,cx,rect.y+rect.h+22,{size:15,weight:"600",serif:true,color:theme.text,align:"center",alpha:alpha});
    draw.text(s.desc,cx,rect.y+rect.h+41,{size:9.5,color:theme.bodyBright,align:"center",alpha:alpha});
  }
  c.restore();
}
function seriesRect(vp, index, at) {
  var top = layout.contentTop(vp);
  var gap = 12, count = pack.SERIES.length, maxW = (layout.innerW() - gap * (count - 1)) / count;
  var tear = pack.tearRect(top, vp);
  var h = Math.min(maxW * packetSurface.HEIGHT / packetSurface.WIDTH, tear.h * 0.88, Math.max(64, layout.contentH(vp) - 130));
  var w = h * packetSurface.WIDTH / packetSurface.HEIGHT;
  var left = (W - w * count - gap * (count - 1)) / 2;
  // 预览包略小于撕包位并微居中偏上，点击进撕包时迎向用户放大落位，不再缩小上移。
  var baseY = Math.max(top + 54, Math.min(top + 68, tear.y + (tear.h - h) * 0.42));
  return { x: left + index * (w + gap), y: baseY + (packMotion.reduced() ? 0 : Math.sin(at / 2600 + index) * 2), w: w, h: h };
}
function renderSeriesPick(vp, state, options) {
  options = options || {};
  var zones = [], top = layout.contentTop(vp);
  var opacity = (options.opacity == null ? 1 : options.opacity) * draw.getCtx().globalAlpha;
  var at = options.at == null ? now() : options.at;
  draw.text("今天的卡包", W/2, top+6, {size:15,weight:"600",color:theme.text,align:"center",alpha:opacity});
  draw.text("点一下拿起来，看看今天轮到谁", W/2, top+28, {size:11,color:theme.muted,align:"center",alpha:opacity});
  pack.SERIES.forEach(function(s,i) {
    if (s.id === options.skip) return;
    var rect = seriesRect(vp,i,at);
    paintSeriesPacket(s,rect,opacity,1,packFlipOf(state.anim));
    // The foil pouch and its caption are one selectable option.
    zones.push({id:"series",seriesId:s.id,rect:{x:rect.x,y:rect.y,w:rect.w,h:rect.h+48}});
  });
  return {zones:zones,contentH:layout.contentH(vp)};
}
function renderOpening(vp, state, anim) {
  packMotion.leave();
  var at = anim.at, s = pack.seriesOf(anim.series), index = pack.SERIES.indexOf(s);
  renderSeriesPick(vp,state,{skip:s.id,at:at,opacity:animation.tween(1,0,at,280,"outCubic")});
  var from = seriesRect(vp,index,at);
  var target = pack.tearRect(layout.contentTop(vp),vp);
  var rect = {x:animation.tween(from.x,target.x,at,pack.OPEN_MS,"inOutCubic"),
    y:animation.tween(from.y,target.y,at,pack.OPEN_MS,"inOutCubic"),
    w:animation.tween(from.w,target.w,at,pack.OPEN_MS,"inOutCubic"),
    h:animation.tween(from.h,target.h,at,pack.OPEN_MS,"inOutCubic")};
  var labelAlpha = animation.tween(1,0,at+160,260,"outCubic");
  var fromFlip = anim.flipFrom || 0;
  if (fromFlip > 0.001 && packMotion.reduced()) {
    // 减弱动效下避免背面瞬间硬切正面：做平滑交叉淡化。
    var cross = animation.tween(0, 1, at, Math.min(260, pack.OPEN_MS), "outCubic");
    if (1 - cross > 0.005) paintSeriesPacket(s, rect, 1 - cross, 0, fromFlip);
    paintSeriesPacket(s, rect, cross, labelAlpha, 0);
  } else {
    paintSeriesPacket(s, rect, 1, labelAlpha, packFlipOf(anim));
  }
  return {zones:[],contentH:layout.contentH(vp)};
}

/* ---------------- 阶段二：撕开 ---------------- */

// 撕口是一条干净的横线：不画锯齿，也不画毛边纤维。

/**
 * 撕开这一阶段**等玩家自己划**，不再按时间自动跑完。
 *
 * 在包面任意位置、任意方向划动都有效，位移推进封口剥离。
 * 累计到原来的距离才撕通，松手保持原有回弹；不要求对齐封口。
 *
 * 之前那个版本把上半张绕撕口转了 35°，看起来像翻书页而不是撕纸，
 * 所以这里改成：已经撕下来的那一条**整条抬起来**跟着手指走，
 * 撕通之后再飘走 —— 全程只有一个平移，没有任何旋转。
 */
var tearGlowStopsCache = {};
function tearGlowStops(color) {
  return tearGlowStopsCache[color] || (tearGlowStopsCache[color] = [[0, color], [1, "rgba(0,0,0,0)"]]);
}

var TEAR_LINE_TAIL_MS = 280; // 撕通后蓝线余辉消退时长，不改变任何流程时长常量
var TEAR_FLASH_MS = 380; // 撕开瞬间强爆发闪光与碎光飞散时长，干脆收光不遮挡卡片与银箔
var TEAR_STRIP_FLY_MS = 900; // 撕通后封口条在画面最顶层向左下翻转飘出 0.9 秒，卡叠升出绝不遮挡（不改流程常量）
var TEAR_TILT_RETURN_MS = 420; // 撕开后卡包回正平滑时长（与 store / pag-tear-runtime 对齐）
var tearSeamScratch = { x: 0, y: 0, w: 0 };
var tearLineOptsScratch = { alpha: 1, scale: 1, reduced: false, showTip: false };
var tearFlashOptsScratch = { scale: 1, reduced: false };
var localPacketScratch = { x: 0, y: 0, w: 0, h: 0 };
var tearStripPoseScratch = {
  active: false,
  detached: false,
  offscreen: false,
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  rotDeg: 0,
  rollRad: 0,
  curl: 0,
  twist: 0,
  droop: 0,
  scaleX: 1,
  scaleY: 1,
  skewX: 0,
  back: false,
  opacity: 0,
  edgeGlow: 0,
  u: 0,
  dir: 1,
};
var pagStripBodyOptsScratch = { shadow: false, pose: null, softTilt: false };
var packInteriorRectScratch = { x: 0, y: 0, w: 0, h: 0 };
var packInteriorOptsScratch = { part: "back", open: 1, tearP: 1, dir: 1, showCardEdge: true, frontCurl: 0 };
// 封口条柔性中性银色铝箔内衬渐变与连续弯折波纹/细碎弯曲折痕表（零水晶三角切面，零每帧分配）
var STRIP_CURL_LIP_STOPS = [
  [0.00, "#bcc0c6"],
  [0.20, "#979ba2"],
  [0.44, "#7a7e85"],
  [0.68, "#9da1a8"],
  [0.88, "#676b72"],
  [1.00, "#4c4f55"],
];
var STRIP_CURL_SHEEN_STOPS = [
  [0.00, "rgba(28,30,36,0.22)"],
  [0.24, "rgba(232,235,240,0.24)"],
  [0.52, "rgba(255,255,255,0.40)"],
  [0.78, "rgba(34,36,42,0.18)"],
  [1.00, "rgba(26,28,34,0.24)"],
];
var STRIP_SHEEN_STOPS = [
  [0.00, "rgba(255,255,255,0)"],
  [0.38, "rgba(234,236,240,0.16)"],
  [0.50, "rgba(255,255,255,0.42)"],
  [0.62, "rgba(220,224,230,0.14)"],
  [1.00, "rgba(255,255,255,0)"],
];
var STRIP_BACK_STOPS = [
  [0.00, "#565a60"],
  [0.16, "#8c9097"],
  [0.36, "#b4b8be"],
  [0.56, "#82868d"],
  [0.76, "#adb1b7"],
  [0.91, "#7c8087"],
  [1.00, "#505359"],
];
var STRIP_BACK_VERT_STOPS = [
  [0.00, "rgba(24,26,30,0.26)"],
  [0.26, "rgba(255,255,255,0.24)"],
  [0.54, "rgba(255,255,255,0.06)"],
  [0.80, "rgba(26,28,34,0.18)"],
  [1.00, "rgba(18,20,24,0.34)"],
];
var STRIP_BACK_SHEEN_STOPS = [
  [0.00, "rgba(255,255,255,0)"],
  [0.37, "rgba(236,239,243,0.18)"],
  [0.47, "rgba(255,255,255,0.56)"],
  [0.53, "rgba(255,255,255,0.64)"],
  [0.62, "rgba(222,226,232,0.16)"],
  [1.00, "rgba(255,255,255,0)"],
];
// 柔性铝箔连续弯折丝光波纹表：[x0, y0, cx, cy, x1, y1, light(1)/dark(0), alpha, width]（宽幅连续柔和起伏，零等距竖线）
var STRIP_FOIL_WAVES = [
  [0.02, 0.34, 0.24, 0.14, 0.50, 0.38, 1, 0.20, 4.2],
  [0.24, 0.62, 0.52, 0.34, 0.80, 0.60, 0, 0.12, 4.0],
  [0.42, 0.24, 0.68, 0.12, 0.94, 0.34, 1, 0.22, 4.2],
  [0.06, 0.72, 0.34, 0.50, 0.62, 0.76, 1, 0.16, 3.6],
  [0.56, 0.70, 0.78, 0.48, 0.98, 0.72, 0, 0.11, 3.4],
  [0.14, 0.46, 0.44, 0.58, 0.72, 0.42, 1, 0.14, 2.8],
];
// 柔性铝箔细碎随机斜向褶皱：[x0, y0, cx, cy, x1, y1, alpha]（非均匀随机聚散、斜向弯曲，彻底消除等距竖直分段线）
var STRIP_FOIL_CREASES = [
  [0.05, 0.24, 0.11, 0.36, 0.16, 0.56, 0.16],
  [0.13, 0.66, 0.19, 0.52, 0.25, 0.40, 0.14],
  [0.21, 0.18, 0.28, 0.30, 0.33, 0.48, 0.16],
  [0.31, 0.68, 0.38, 0.54, 0.45, 0.46, 0.13],
  [0.43, 0.22, 0.51, 0.36, 0.56, 0.60, 0.15],
  [0.52, 0.72, 0.60, 0.56, 0.66, 0.42, 0.14],
  [0.64, 0.20, 0.71, 0.34, 0.78, 0.50, 0.16],
  [0.73, 0.64, 0.81, 0.50, 0.87, 0.36, 0.14],
  [0.83, 0.26, 0.89, 0.42, 0.95, 0.62, 0.15],
  [0.37, 0.32, 0.44, 0.42, 0.49, 0.36, 0.12],
];
// 与 packet-surface.interior / tear-textures.packet-body / effects.tearLine 完全一致的非均匀不规则撕裂折线
var TEAR_FRACTURE = [
  [0.000,  0.00], [0.028,  0.22], [0.056,  0.64], [0.074,  0.14],
  [0.128, -0.42], [0.151, -0.88], [0.172, -0.22], [0.226,  0.10],
  [0.258,  0.76], [0.281,  0.92], [0.304,  0.08], [0.376, -0.34],
  [0.402, -0.90], [0.428, -0.18], [0.494,  0.46], [0.522,  0.86],
  [0.548,  0.20], [0.586, -0.52], [0.648, -0.16], [0.674, -0.94],
  [0.706, -0.24], [0.764,  0.58], [0.790,  0.80], [0.818,  0.12],
  [0.882, -0.68], [0.910, -0.38], [0.946,  0.34], [0.974,  0.14],
  [1.000,  0.00],
];
function sampleTearBodyJag(normU) {
  var clamped = normU <= 0 ? 0 : normU >= 1 ? 1 : normU;
  var lo = 0, hi = TEAR_FRACTURE.length - 1;
  while (hi - lo > 1) {
    var mid = (lo + hi) >> 1;
    if (TEAR_FRACTURE[mid][0] <= clamped) lo = mid; else hi = mid;
  }
  var a = TEAR_FRACTURE[lo], b = TEAR_FRACTURE[hi];
  var du = b[0] - a[0];
  if (du <= 1e-6) return a[1];
  return a[1] + (b[1] - a[1]) * ((clamped - a[0]) / du);
}

/**
 * 纯函数采样撕包封口条的运动与翻卷姿态（供 Canvas 回退与 PAG 两条路径共用）：
 * - 划动中（!detached）：以撕裂点为铰链就地柔弯掀卷（零浮空漂移、零撕裂点白缝），直接露出柔性银灰铝箔背面，下缘与包身撕边互补咬合；
 * - 撕通后（detached）：0.9 秒（900ms）上层显眼翻落飘出——阈值后立刻向左下（左划镜像向右下）分离翻转，
 *   ~100ms 即翻展宽幅银色背面（scaleY≥0.50 绝不压扁消失），150..820ms 全程清晰停留在画面中左至左下视野内、
 *   始终画在最顶层不被升出卡叠遮挡，860..900ms 才完全飘出左缘。
 */
function sampleTearStripPose(out, packet, p, direction, elapsedMs, detached, launchTiltDeg, reduced) {
  var dir = direction === -1 ? -1 : 1;
  // 翻落水平方向：默认（右划）向左下翻落飘出画面，左划镜像向右下翻落飘出画面。
  var fallDir = -dir;
  var designH = packetSurface.HEIGHT || 278;
  var seamRatio = (packetSurface.SEAM || 46.5) / designH;
  var stripH = packet.h * seamRatio;
  var stageScale = packet.h / designH;
  var cx = packet.x + packet.w / 2;
  var cy = packet.y + packet.h / 2;
  var stripOffsetY = (packet.h - stripH) / 2;
  var tilt = launchTiltDeg || 0;
  var tiltRad = tilt * Math.PI / 180;
  var anchorX = cx + Math.sin(tiltRad) * stripOffsetY;
  var anchorY = cy - Math.cos(tiltRad) * stripOffsetY;

  var peelP = detached ? 1 : pack.clamp01(p || 0);
  // 划动中保持贴合撕裂点铰链，零整体浮空与偏转（彻底消除撕口白色背景带与撕裂点缺口）。
  var peelDx = 0;
  var peelDy = 0;
  var peelRot = 0;
  var peelCurl = reduced ? 0 : 0.26 * peelP + 0.42 * peelP * peelP;
  var peelTwist = reduced ? 0 : peelP * 0.40;

  out.detached = Boolean(detached);
  out.w = packet.w;
  out.h = stripH;
  out.dir = dir;

  if (!detached) {
    out.active = peelP > 0.001;
    out.offscreen = false;
    out.u = 0;
    out.x = anchorX + peelDx;
    out.y = anchorY + peelDy;
    out.rotDeg = tilt + peelRot;
    out.rollRad = 0;
    out.curl = peelCurl;
    out.twist = peelTwist;
    out.droop = 0;
    out.scaleX = 1;
    out.scaleY = 1;
    out.skewX = reduced ? 0 : -peelP * 0.06 * dir;
    out.back = false;
    out.opacity = out.active ? 1 : 0;
    out.edgeGlow = peelP * 0.16;
    return out;
  }

  var elapsed = Math.max(0, elapsedMs || 0);
  var u = pack.clamp01(elapsed / TEAR_STRIP_FLY_MS);
  var startX = anchorX + peelDx;
  var startY = anchorY + peelDy;
  var endRotDelta = reduced ? 18 : 72;
  var endRotRad = Math.abs((tilt + peelRot + endRotDelta * fallDir) * Math.PI / 180);
  var endHalfX = (packet.w * 0.89 * 0.5) * Math.cos(endRotRad) + (stripH * 0.88 * 0.5) * Math.sin(endRotRad);
  var exitClear = Math.max(packet.w * 0.48, endHalfX + 18);
  var flyX = fallDir < 0
    ? Math.max(245, startX + exitClear)
    : Math.max(245, W + exitClear - startX);
  var u2 = u * u;
  var u3 = u2 * u;
  // 阈值后立即向左下清晰脱离（零卡顶滞留），中后段（150..820ms）稳稳停留在中左至左下上层视野，900ms 整点飘出屏缘。
  var xEase = 0.68 * u - 0.34 * u2 + 0.66 * u3;
  // 仅极轻微释放弹跳（<=4px），随即顺滑向左下方翻落飘出，不贴顶停滞也不抢卡口银壁。
  var liftY = Math.min(4, Math.max(2, 3 * stageScale));
  var riseEase = Math.sin(Math.min(1, u / 0.08) * Math.PI * 0.5) * (1 - pack.clamp01((u - 0.08) / 0.14));
  var fallU = pack.clamp01(u);
  var droopCurve = fallU * fallU;
  var dropSpan = (230 + 75 * stageScale) * (0.40 * fallU + 0.60 * droopCurve);
  var flutterX = reduced ? 0 : fallDir * 2.5 * Math.sin(u * Math.PI * 2.0) * (1 - u);
  var flutterY = reduced ? 0 : -5.0 * Math.sin(fallU * Math.PI * 2.0) * (1 - fallU);

  out.u = u;
  out.x = startX + flyX * xEase * fallDir + flutterX;
  out.y = startY - liftY * riseEase + dropSpan + flutterY;
  out.droop = reduced ? 0 : droopCurve;

  if (elapsed >= TEAR_STRIP_FLY_MS) {
    out.active = false;
    out.offscreen = true;
    out.opacity = 0;
    out.edgeGlow = 0;
    out.rotDeg = tilt + peelRot + endRotDelta * fallDir;
    out.rollRad = reduced ? 0 : Math.PI * 1.16;
    out.curl = reduced ? 0 : 1;
    out.twist = reduced ? 0 : 1;
    out.scaleX = reduced ? 0.92 : 0.89;
    out.scaleY = reduced ? 1 : Math.max(0.52, Math.abs(Math.cos(out.rollRad)));
    out.skewX = 0;
    out.back = !reduced && Math.cos(out.rollRad) < 0;
    return out;
  }

  out.active = true;
  out.offscreen = false;
  // 前 90%（0..810ms）全实色可见，仅在最后 90ms 飘出屏缘时轻柔收尾。
  out.opacity = u < 0.90 ? 1 : Math.max(0.35, 1 - ((u - 0.90) / 0.10) * 0.65);
  out.edgeGlow = u < 0.16 ? (1 - u / 0.16) * 0.15 : 0;

  if (reduced) {
    out.rotDeg = tilt + peelRot + 18 * u * fallDir;
    out.rollRad = 0;
    out.curl = peelCurl * (1 - u);
    out.twist = 0;
    out.scaleX = 1 - 0.08 * u;
    out.scaleY = 1;
    out.skewX = 0;
    out.back = false;
  } else {
    var rotEase = 0.50 * u + 0.50 * u2;
    out.rotDeg = tilt + peelRot + endRotDelta * rotEase * fallDir;
    // 约 85ms 翻过 90° 迅速展露宽幅银色铝箔背面，随后持续 ~815ms 在画面最顶层清晰向左下翻转飘出。
    var rollRad = Math.PI * 1.04 * animation.easing.outCubic(pack.clamp01(u / 0.36)) + Math.PI * 0.12 * u;
    var cosRoll = Math.cos(rollRad);
    var sinRoll = Math.sin(rollRad);
    out.rollRad = rollRad;
    out.curl = peelCurl + (1 - peelCurl) * animation.easing.outCubic(pack.clamp01(u / 0.24));
    out.twist = peelTwist + (1 - peelTwist) * Math.sin(Math.min(1, u / 0.56) * Math.PI * 0.5);
    out.scaleX = 1 - 0.11 * u;
    out.scaleY = Math.max(0.52, Math.abs(cosRoll));
    out.skewX = (-0.06 * dir * (1 - Math.min(1, u / 0.14))) + (0.22 * sinRoll + 0.15 * droopCurve) * fallDir;
    out.back = cosRoll < 0;
  }
  return out;
}

function tearStripPose(packet, p, direction, elapsedMs, detached, launchTiltDeg, reduced) {
  return sampleTearStripPose({}, packet, p, direction, elapsedMs, detached, launchTiltDeg, reduced);
}

function fillStripGradient(c, x0, y0, x1, y1, stops, rx, ry, rw, rh, fallbackColor) {
  if (!(rw > 0) || !(rh > 0)) return;
  if (typeof draw.getCtx === "function" && c === draw.getCtx() &&
      typeof draw.gradient === "function" && typeof c.translate === "function" && typeof c.scale === "function") {
    var dx = x1 - x0;
    var dy = y1 - y0;
    c.save();
    if (Math.abs(dy) < 1e-6 && dx > 1e-6) {
      c.translate(x0, ry);
      c.scale(dx, rh);
      c.fillStyle = draw.gradient(0, 0, 1, 0, stops);
      c.fillRect((rx - x0) / dx, 0, rw / dx, 1);
    } else if (Math.abs(dx) < 1e-6 && dy > 1e-6) {
      c.translate(rx, y0);
      c.scale(rw, dy);
      c.fillStyle = draw.gradient(0, 0, 0, 1, stops);
      c.fillRect(0, (ry - y0) / dy, 1, rh / dy);
    } else {
      c.fillStyle = draw.gradient(x0, y0, x1, y1, stops);
      c.fillRect(rx, ry, rw, rh);
    }
    c.restore();
    return;
  }
  if (typeof c.createLinearGradient === "function") {
    fillLinearStops(c, x0, y0, x1, y1, stops, rx, ry, rw, rh);
    return;
  }
  c.fillStyle = fallbackColor;
  c.fillRect(rx, ry, rw, rh);
}

/** 在给定矩形框内绘制柔性铝箔连续弯折丝光波纹与细碎随机斜向褶皱（绝无等距竖直分段线或水晶三角切面）。 */
function paintStripFoilFacets(c, boxX, boxY, boxW, boxH, stageScale) {
  if (!(boxW > 0.5) || !(boxH > 0.5)) return;
  var hasQuad = typeof c.quadraticCurveTo === "function";
  c.save();
  c.lineCap = "round";
  for (var wi = 0; wi < STRIP_FOIL_WAVES.length; wi++) {
    var w = STRIP_FOIL_WAVES[wi];
    var wx0 = boxX + boxW * w[0];
    var wy0 = boxY + boxH * w[1];
    var wcx = boxX + boxW * w[2];
    var wcy = boxY + boxH * w[3];
    var wx1 = boxX + boxW * w[4];
    var wy1 = boxY + boxH * w[5];
    c.beginPath();
    c.moveTo(wx0, wy0);
    if (hasQuad) c.quadraticCurveTo(wcx, wcy, wx1, wy1);
    else c.lineTo(wx1, wy1);
    c.strokeStyle = w[6] > 0
      ? "rgba(246,248,252," + w[7] + ")"
      : "rgba(26,28,33," + w[7] + ")";
    c.lineWidth = Math.max(1.2, w[8] * stageScale);
    c.stroke();
  }
  for (var ci = 0; ci < STRIP_FOIL_CREASES.length; ci++) {
    var cr = STRIP_FOIL_CREASES[ci];
    var x0 = boxX + boxW * cr[0];
    var y0 = boxY + boxH * cr[1];
    var qx = boxX + boxW * cr[2];
    var qy = boxY + boxH * cr[3];
    var x1 = boxX + boxW * cr[4];
    var y1 = boxY + boxH * cr[5];
    var alpha = cr[6] || 0.15;
    c.beginPath();
    c.moveTo(x0, y0);
    if (hasQuad) c.quadraticCurveTo(qx, qy, x1, y1);
    else c.lineTo(x1, y1);
    c.strokeStyle = "rgba(26,28,33," + alpha.toFixed(3) + ")";
    c.lineWidth = Math.max(0.45, 0.55 * stageScale);
    c.stroke();

    c.beginPath();
    c.moveTo(x0 + 0.50 * stageScale, y0 - 0.45 * stageScale);
    if (hasQuad) c.quadraticCurveTo(qx + 0.50 * stageScale, qy - 0.45 * stageScale, x1 + 0.50 * stageScale, y1 - 0.45 * stageScale);
    else c.lineTo(x1 + 0.50 * stageScale, y1 - 0.45 * stageScale);
    c.strokeStyle = "rgba(250,252,255," + (alpha * 1.35).toFixed(3) + ")";
    c.lineWidth = Math.max(0.36, 0.44 * stageScale);
    c.stroke();
  }
  c.restore();
}

/** 柔性箔带在归一化位置 segT ∈ [0, 1] 上的连续弯折上/下缘纵坐标（划动中撕裂点端贴合零白缝，下缘与包身撕边互补咬合）。 */
function stripBendTopY(segT, halfH, arch, freeLift, trailDrop, droop, dir, detached) {
  var fromFree = dir > 0 ? (1 - segT) : segT;
  var fromTrail = 1 - fromFree;
  var bell = Math.sin(segT * Math.PI);
  var flexWave = detached ? Math.sin(segT * Math.PI * 1.5 - (dir > 0 ? 0.35 : 1.25)) * halfH * 0.14 * droop : 0;
  if (!detached) {
    // 划动中仅自由端柔和向上掀起，撕裂点端（fromFree=0）自然衔接未撕段上缘。
    return -halfH - freeLift * 0.72 * fromFree * fromFree + bell * arch * 0.16 * fromFree;
  }
  return -halfH - freeLift * fromFree * fromFree + trailDrop * fromTrail * fromTrail + bell * arch * 0.30 + flexWave;
}

function stripBendBotY(segT, fullNormU, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached) {
  var fromFree = dir > 0 ? (1 - segT) : segT;
  var fromTrail = 1 - fromFree;
  var bell = Math.sin(segT * Math.PI);
  var flexWave = detached ? Math.sin(segT * Math.PI * 1.5 - (dir > 0 ? 0.35 : 1.25)) * halfH * 0.14 * droop : 0;
  var pinch = Math.min(1, fullNormU * 7, (1 - fullNormU) * 7, segT * 7, (1 - segT) * 7);
  // 下缘叠加与包身前壁完全一致的非均匀 TEAR_FRACTURE 锯齿（贴合时上下凹凸 1:1 互补咬合）。
  var jag = jagPx > 0.01 ? sampleTearBodyJag(fullNormU) * jagPx * pinch : 0;
  if (!detached) {
    // 划动中撕裂点端（fromFree=0）精确咬合在 halfH + jag 处，自由端柔和掀卷且不高于后银箔内壁，绝不露出白色背景带或撕裂点缺口。
    return halfH - arch * (0.28 * fromFree + 0.22 * bell * fromFree) - freeLift * 0.22 * fromFree * fromFree + jag;
  }
  return halfH - arch * (0.10 + 0.46 * fromFree + 0.56 * bell) - freeLift * 0.72 * fromFree * fromFree + trailDrop * 0.68 * fromTrail * fromTrail + flexWave + jag;
}

/** 描绘柔性连续弯折、下缘带同步不规则撕裂锯齿的封口条轮廓。 */
function traceCurvedStripPath(c, left, right, cw, halfH, arch, twistLift, droop, dir, jagPx, hasQuad, detached) {
  var segW = right - left;
  var midX = (left + right) / 2;
  var ctrlX = midX + dir * segW * 0.14;
  var freeLift = twistLift * (1 - droop * 0.42);
  var trailDrop = detached ? (twistLift * 0.34 + halfH * 0.64 * droop) : 0;
  var leftTopY = stripBendTopY(0, halfH, arch, freeLift, trailDrop, droop, dir, detached);
  var rightTopY = stripBendTopY(1, halfH, arch, freeLift, trailDrop, droop, dir, detached);
  var topCtrlY = detached
    ? (-halfH + arch * 0.58 - halfH * 0.22 * droop)
    : ((leftTopY + rightTopY) * 0.5 + arch * 0.18);
  var uStart = (left + cw / 2) / cw;
  var uEnd = (right + cw / 2) / cw;

  c.beginPath();
  c.moveTo(left, leftTopY);
  if (hasQuad && (arch > 0.15 || freeLift > 0.15 || droop > 0.05)) {
    c.quadraticCurveTo(ctrlX, topCtrlY, right, rightTopY);
  } else {
    c.lineTo(right, rightTopY);
  }
  // 下缘从右向左按非均匀 TEAR_FRACTURE 节点精确描绘同步撕裂锯齿
  c.lineTo(right, stripBendBotY(1, uEnd, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached));
  for (var ki = TEAR_FRACTURE.length - 2; ki >= 1; ki--) {
    var nu = TEAR_FRACTURE[ki][0];
    if (nu > uStart + 0.005 && nu < uEnd - 0.005) {
      var kx = -cw / 2 + nu * cw;
      var st = (kx - left) / segW;
      c.lineTo(kx, stripBendBotY(st, nu, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached));
    }
  }
  c.lineTo(left, stripBendBotY(0, uStart, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached));
  c.closePath();
}

/** 描绘封口条下缘同步非均匀锯齿折线（用于银边描边与微光）。 */
function traceStripBottomJag(c, left, right, cw, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, yOffset, detached) {
  var segW = right - left;
  var uStart = (left + cw / 2) / cw;
  var uEnd = (right + cw / 2) / cw;
  var dy = yOffset || 0;
  c.beginPath();
  c.moveTo(left, stripBendBotY(0, uStart, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached) + dy);
  for (var ki = 1; ki < TEAR_FRACTURE.length - 1; ki++) {
    var nu = TEAR_FRACTURE[ki][0];
    if (nu > uStart + 0.005 && nu < uEnd - 0.005) {
      var kx = -cw / 2 + nu * cw;
      var st = (kx - left) / segW;
      c.lineTo(kx, stripBendBotY(st, nu, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached) + dy);
    }
  }
  c.lineTo(right, stripBendBotY(1, uEnd, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached) + dy);
}

/** 统一绘制分离、翻落飘走并带细碎褶皱银色背面的封口条（Canvas 回退与 PAG 两条路径共用）。 */
function paintTornStrip(c, packet, seamY, img, s, bodyOpts, p, direction, doneAt, launchTiltDeg, reduced, baseOpacity) {
  var detached = Boolean(doneAt);
  var elapsed = detached ? Math.max(0, now() - doneAt) : 0;
  var pose = sampleTearStripPose(tearStripPoseScratch, packet, p, direction, elapsed, detached, launchTiltDeg, reduced);
  if (!pose.active || !(pose.opacity > 0.002)) return false;

  var cw = packet.w;
  var cx = packet.x + cw / 2;
  var y0 = packet.y;
  var stripH = seamY - y0;
  var halfH = stripH / 2;
  var dir = pose.dir;
  var stageScale = packet.h / (packetSurface.HEIGHT || 278);

  var localLeft = -cw / 2;
  var localRight = cw / 2;
  if (!detached) {
    var clampedP = pack.clamp01(p || 0);
    var tearX = packet.x + cw * (dir > 0 ? clampedP : 1 - clampedP);
    localLeft = (dir > 0 ? packet.x : tearX) - cx;
    localRight = (dir > 0 ? tearX : packet.x + cw) - cx;
  }
  var segW = localRight - localLeft;
  if (!(segW > 0.5)) return false;

  var segRatio = Math.min(1, segW / Math.max(1, cw));
  var arch = pose.curl * halfH * (detached ? 0.62 : 0.44) * (0.35 + 0.65 * segRatio);
  var twistLift = (reduced ? 0 : pose.twist * halfH * (detached ? 0.52 : 0.34) * (0.35 + 0.65 * segRatio));
  var droop = reduced ? 0 : (pose.droop || 0);
  var hasQuad = typeof c.quadraticCurveTo === "function";
  var midX = (localLeft + localRight) / 2;
  var ctrlX = midX + dir * segW * 0.14;
  var freeLift = twistLift * (1 - droop * 0.42);
  var trailDrop = detached ? (twistLift * 0.34 + halfH * 0.64 * droop) : 0;
  var jagPx = 2.40 * stageScale;
  var uStart = (localLeft + cw / 2) / cw;
  var uEnd = (localRight + cw / 2) / cw;
  var leftBotY = stripBendBotY(0, uStart, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached);
  var rightBotY = stripBendBotY(1, uEnd, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached);
  var botCtrlY = detached
    ? (halfH - arch * 1.12 - halfH * 0.18 * droop)
    : ((leftBotY + rightBotY) * 0.5 - arch * 0.30);
  var sinRoll = Math.sin(pose.rollRad);
  var cosRoll = Math.cos(pose.rollRad);

  c.save();
  c.globalAlpha = baseOpacity * pose.opacity;
  c.translate(pose.x, pose.y);
  if (pose.rotDeg) c.rotate(pose.rotDeg * Math.PI / 180);
  if (pose.skewX && typeof c.transform === "function") {
    c.transform(1, 0, pose.skewX, 1, 0, 0);
  }
  if (pose.scaleX !== 1 || pose.scaleY !== 1) {
    c.scale(pose.scaleX, pose.scaleY);
  }

  // 分离飞落时的柔和投影，使银色背面在浅色背景与深色卡叠上都立体清晰、稳居画面最顶层。
  if (detached && !reduced) {
    c.save();
    c.translate(-3.5 * dir * stageScale, (6.5 + 5.0 * droop) * stageScale);
    traceCurvedStripPath(c, localLeft, localRight, cw, halfH, arch, twistLift, droop, dir, jagPx, hasQuad, detached);
    c.fillStyle = "rgba(8,10,18,0.34)";
    c.fill();
    c.restore();
  }

  traceCurvedStripPath(c, localLeft, localRight, cw, halfH, arch, twistLift, droop, dir, jagPx, hasQuad, detached);
  c.save();
  c.clip();

  if (!pose.back) {
    // 正面封口印刷：采用 12 段细切片连续弯折映射，呈现柔软铝箔连续弯曲变形。
    var slices = (!reduced && (arch > 0.5 || twistLift > 0.5)) ? (detached ? 12 : 9) : 1;
    if (slices === 1) {
      c.save();
      c.translate(-cx, -(y0 + halfH));
      packetSurface.draw(c, img, packet, s, bodyOpts);
      c.restore();
    } else {
      var sw = segW / slices;
      for (var si = 0; si < slices; si++) {
        var sx0 = localLeft + si * sw;
        var tMid = (si + 0.5) / slices;
        var fromFree = dir > 0 ? (1 - tMid) : tMid;
        var fromTrail = 1 - fromFree;
        var bendY = detached
          ? (-freeLift * fromFree * fromFree + trailDrop * fromTrail * fromTrail - Math.sin(tMid * Math.PI) * arch * 0.28)
          : (-freeLift * 0.55 * fromFree * fromFree - Math.sin(tMid * Math.PI) * arch * 0.18 * fromFree);
        c.save();
        c.beginPath();
        c.rect(sx0 - 0.8, -halfH - freeLift - arch - 6, sw + 1.6, stripH + freeLift + trailDrop + arch * 2 + 12);
        c.clip();
        c.translate(-cx, -(y0 + halfH) + bendY);
        packetSurface.draw(c, img, packet, s, bodyOpts);
        c.restore();
      }
    }

    // 翻转迎光丝光扫面
    var sheenStrength = Math.abs(sinRoll) * 0.72;
    if (!reduced && sheenStrength > 0.04) {
      var sheenShift = sinRoll * segW * 0.35;
      c.save();
      c.globalAlpha *= sheenStrength;
      fillStripGradient(
        c, localLeft + sheenShift, 0, localRight + sheenShift, 0,
        STRIP_SHEEN_STOPS, localLeft, -halfH - freeLift - arch, segW, stripH + freeLift + trailDrop + arch * 2,
        "rgba(232,242,255,0.22)"
      );
      c.restore();
    }

    // 撕口下缘向上翻卷露出细碎褶皱中性银灰铝箔背面
    var showUnderside = (!reduced && pose.curl > 0.02) || (reduced && (detached || segRatio > 0.04));
    if (showUnderside) {
      var uDetach = detached ? animation.easing.outCubic(pack.clamp01(pose.u / 0.22)) : 0;
      var freeCurlH = reduced
        ? stripH * 0.30
        : stripH * Math.min(0.92, (0.44 + 0.40 * pose.curl) * (0.58 + 0.42 * segRatio) + 0.16 * uDetach);
      var trailCurlH = reduced
        ? stripH * 0.22
        : stripH * Math.min(0.84, (detached ? (0.14 + 0.16 * pose.curl) : 0.04) + 0.50 * uDetach);
      var leftCurlTopY = leftBotY - (dir > 0 ? freeCurlH : trailCurlH);
      var rightCurlTopY = rightBotY - (dir > 0 ? trailCurlH : freeCurlH);
      var midCurlTopY = botCtrlY - (freeCurlH * 0.62 + trailCurlH * 0.38);

      // 翻卷银箔背面压在深蓝正面上的深灰折影，强化真实柔性翻折立体感
      c.save();
      c.strokeStyle = "rgba(10,12,18,0.62)";
      c.lineWidth = Math.max(2.0, 3.2 * stageScale);
      c.beginPath();
      c.moveTo(localLeft, leftCurlTopY - 0.8 * stageScale);
      if (hasQuad) c.quadraticCurveTo(ctrlX, midCurlTopY - 1.4 * stageScale, localRight, rightCurlTopY - 0.8 * stageScale);
      else c.lineTo(localRight, rightCurlTopY - 0.8 * stageScale);
      c.stroke();
      c.restore();

      c.save();
      c.beginPath();
      c.moveTo(localLeft, leftCurlTopY);
      if (hasQuad) c.quadraticCurveTo(ctrlX, midCurlTopY, localRight, rightCurlTopY);
      else c.lineTo(localRight, rightCurlTopY);
      c.lineTo(localRight, rightBotY + jagPx + 2);
      c.lineTo(localLeft, leftBotY + jagPx + 2);
      c.closePath();
      c.clip();
      var lipTopY = Math.min(leftCurlTopY, rightCurlTopY, midCurlTopY) - 2;
      var lipBoxH = Math.max(4, halfH + trailDrop + jagPx + 8 - lipTopY);
      fillStripGradient(
        c, 0, lipTopY, 0, lipTopY + lipBoxH,
        STRIP_CURL_LIP_STOPS, localLeft, lipTopY, segW, lipBoxH,
        "#858990"
      );
      fillStripGradient(
        c, -cw / 2, 0, cw / 2, 0,
        STRIP_CURL_SHEEN_STOPS, localLeft, lipTopY, segW, lipBoxH,
        "rgba(148,152,158,0.28)"
      );
      paintStripFoilFacets(c, -cw / 2, lipTopY, cw, lipBoxH, stageScale);
      c.restore();

      // 卷翻折脊细亮银边
      c.save();
      c.strokeStyle = "rgba(240,243,248,0.82)";
      c.lineWidth = Math.max(0.85, 1.15 * stageScale);
      c.beginPath();
      c.moveTo(localLeft, leftCurlTopY);
      if (hasQuad) c.quadraticCurveTo(ctrlX, midCurlTopY, localRight, rightCurlTopY);
      else c.lineTo(localRight, rightCurlTopY);
      c.stroke();
      c.restore();
    }

  // 封口条撕口下缘互补对齐的同步锯齿金属切口与深灰轮廓（无发白空隙带）
    c.save();
    c.strokeStyle = "rgba(28,30,36,0.68)";
    c.lineWidth = Math.max(1.0, 1.25 * stageScale);
    traceStripBottomJag(c, localLeft, localRight, cw, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, 0.3, detached);
    c.stroke();
    c.strokeStyle = "rgba(202,206,214,0.66)";
    c.lineWidth = Math.max(0.55, 0.72 * stageScale);
    traceStripBottomJag(c, localLeft, localRight, cw, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, 0, detached);
    c.stroke();
    c.restore();
  } else {
    // 翻转至银色铝箔背面：连续柔软箔面起伏 + 细碎随机斜向褶皱 + 动态扫光
    var backTop = -halfH - freeLift - 4;
    var backH = stripH + freeLift + trailDrop + jagPx + 8;
    fillStripGradient(
      c, localLeft, 0, localRight, 0,
      STRIP_BACK_STOPS, localLeft, backTop, segW, backH,
      "#858990"
    );
    fillStripGradient(
      c, 0, backTop, 0, backTop + backH,
      STRIP_BACK_VERT_STOPS, localLeft, backTop, segW, backH,
      "rgba(24,26,30,0.16)"
    );
    paintStripFoilFacets(c, localLeft, backTop, segW, backH, stageScale);

    var backShift = sinRoll * segW * 0.30;
    fillStripGradient(
      c, localLeft + backShift, 0, localRight + backShift, 0,
      STRIP_BACK_SHEEN_STOPS, localLeft, backTop, segW, backH,
      "rgba(255,255,255,0.42)"
    );

    // 背面下缘同步锯齿银箔切口亮脊
    c.save();
    c.strokeStyle = "rgba(236,239,244,0.86)";
    c.lineWidth = Math.max(0.85, 1.05 * stageScale);
    traceStripBottomJag(c, localLeft, localRight, cw, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, 0, detached);
    c.stroke();
    c.restore();
  }

  c.restore(); // end curved clip

  // 翻过 90° 侧缘时的金属边缘闪光
  if (!reduced && detached && Math.abs(cosRoll) < 0.26) {
    c.save();
    c.globalAlpha *= (1 - Math.abs(cosRoll) / 0.26) * 0.72;
    c.strokeStyle = "#EAEDF0";
    c.lineWidth = Math.max(1.2, 1.7 * stageScale);
    c.beginPath();
    c.moveTo(localLeft, 0);
    c.lineTo(localRight, 0);
    c.stroke();
    c.restore();
  }

  // 飞行轮廓边：背面用清晰深灰外框确保在浅色背景与深色卡叠上都清晰可读，内侧叠细亮金属边
  if (pose.back || detached) {
    c.save();
    traceCurvedStripPath(c, localLeft, localRight, cw, halfH, arch, twistLift, droop, dir, jagPx, hasQuad, detached);
    c.strokeStyle = pose.back ? "rgba(34,36,44,0.78)" : "rgba(30,32,42,0.44)";
    c.lineWidth = Math.max(1.25, 1.60 * stageScale);
    c.stroke();
    if (pose.back) {
      c.strokeStyle = "rgba(246,248,252,0.74)";
      c.lineWidth = Math.max(0.65, 0.82 * stageScale);
      c.stroke();
    }
    c.restore();
  }

  // 撕口下缘克制金属冷银微光（沿同步锯齿下缘）
  if (pose.edgeGlow > 0.02) {
    c.save();
    c.lineCap = "round";
    c.globalAlpha *= pose.edgeGlow * 0.20;
    c.strokeStyle = "#7CB4DC";
    c.lineWidth = Math.max(1.0, 1.35 * stageScale);
    traceStripBottomJag(c, localLeft, localRight, cw, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, 0, detached);
    c.stroke();

    c.globalAlpha = baseOpacity * pose.opacity * pose.edgeGlow * 0.36;
    c.strokeStyle = "#EEF2F6";
    c.lineWidth = Math.max(0.55, 0.72 * stageScale);
    traceStripBottomJag(c, localLeft, localRight, cw, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, 0, detached);
    c.stroke();
    c.restore();
  }

  c.restore();
  return true;
}

var STACK_LAYER_TONES = [
  "#faf5e8",
  "#e6decb",
  "#f6f0e2",
  "#dfd6c2",
  "#f8f2e5",
  "#e2d9c6",
  "#f4eee0",
  "#dcd3be",
  "#f2ebdc",
];
var STACK_TOP_LAYER_TONES = [
  "#fcf8ee",
  "#ebe3d1",
  "#f7f2e6",
  "#e3dac7",
  "#faf5ea",
  "#e7dfcd",
  "#f5efe2",
  "#e0d7c3",
  "#f3ecde",
];

/** 绘制 9 张卡整叠滑出时的侧面与顶部逐张分层卡纸（层距拉开 + 深暗层间凹槽与明亮纸脊严格分离，一眼数满 9 层）。 */
function paintCardStackThickness(c, frontFrame, backFrame, top, cardCount, strength) {
  if (!(strength > 0.02)) return;
  var fw = 92 * frontFrame.scaleX;
  var fh = 138 * frontFrame.scaleY;
  var bw = 92 * backFrame.scaleX;
  var bh = 138 * backFrame.scaleY;
  var fx = frontFrame.x;
  var fy = top + frontFrame.y;
  var bx = backFrame.x;
  var by = top + backFrame.y;
  var rx0 = fx + fw / 2;
  var rx1 = bx + bw / 2;
  var ty0 = fy - fh / 2;
  var ty1 = by - bh / 2;
  var dx = rx1 - rx0;
  var dy = ty1 - ty0;
  if (!(dx > 0.6) && !(dy < -0.6)) return;
  var layers = Math.max(2, Math.min(12, cardCount || 9));
  var corner = Math.min(9 * frontFrame.scaleX, fw * 0.14);

  c.save();
  c.globalAlpha *= strength * frontFrame.opacity;

  // 右侧 9 张独立卡边逐层绘制（亮卡纸主体占 ~54%，深色层间阴影槽+软过渡占 ~46%，绝不粘连，一眼清晰数满 9 层）
  if (dx > 0.6) {
    var layerDx = dx / layers;
    var grooveW = Math.max(0.95, Math.min(1.45, layerDx * 0.33));
    var softW = Math.max(0.38, Math.min(0.58, layerDx * 0.13));
    for (var li = layers - 1; li >= 0; li--) {
      var t0 = li / layers;
      var t1 = (li + 1) / layers;
      var x0 = rx0 + dx * t0 - (li === 0 ? 0.5 : 0);
      var x1 = rx0 + dx * t1;
      var yTop0 = ty0 + dy * t0 + corner * 0.38;
      var yTop1 = ty0 + dy * t1 + corner * 0.38;
      var yBot0 = ty0 + fh + (ty1 + bh - (ty0 + fh)) * t0 - corner * 0.38;
      var yBot1 = ty0 + fh + (ty1 + bh - (ty0 + fh)) * t1 - corner * 0.38;
      var spanX = Math.max(0.5, x1 - x0);
      var slopeTop = (yTop1 - yTop0) / spanX;
      var slopeBot = (yBot1 - yBot0) / spanX;

      c.beginPath();
      c.moveTo(x0, yTop0);
      c.lineTo(x1, yTop1);
      c.lineTo(x1, yBot1);
      c.lineTo(x0, yBot0);
      c.closePath();
      c.fillStyle = STACK_LAYER_TONES[li % STACK_LAYER_TONES.length];
      c.fill();

      // 层间深暗阴影凹槽（画在每层左缘，将相邻两张亮纸边清晰隔开）
      if (li > 0) {
        c.beginPath();
        c.moveTo(x0, yTop0);
        c.lineTo(x0 + grooveW, yTop0 + slopeTop * grooveW);
        c.lineTo(x0 + grooveW, yBot0 + slopeBot * grooveW);
        c.lineTo(x0, yBot0);
        c.closePath();
        c.fillStyle = "rgba(12,8,4,0.95)";
        c.fill();

        c.beginPath();
        c.moveTo(x0 + grooveW, yTop0 + slopeTop * grooveW);
        c.lineTo(x0 + grooveW + softW, yTop0 + slopeTop * (grooveW + softW));
        c.lineTo(x0 + grooveW + softW, yBot0 + slopeBot * (grooveW + softW));
        c.lineTo(x0 + grooveW, yBot0 + slopeBot * grooveW);
        c.closePath();
        c.fillStyle = "rgba(20,14,8,0.38)";
        c.fill();
      }
    }

    // 每张卡纸中右部细亮纸脊高光丝（严格落在亮卡纸中央，不压到暗槽，9 条亮脊与 8 条深槽清晰交替）
    c.strokeStyle = "rgba(255,254,248,0.94)";
    c.lineWidth = Math.max(0.52, Math.min(0.78, layerDx * 0.18));
    c.beginPath();
    for (var hi = 0; hi < layers; hi++) {
      var ht = (hi + 0.66) / layers;
      var hx = rx0 + dx * ht;
      var hTop = ty0 + dy * ht + corner * 0.42;
      var hBot = ty0 + fh + (ty1 + bh - (ty0 + fh)) * ht - corner * 0.42;
      c.moveTo(hx, hTop);
      c.lineTo(hx, hBot);
    }
    c.stroke();

    // 最前一张卡与背后 8 张卡叠的深色立体接缝 + 末卡外轮廓
    c.strokeStyle = "rgba(12,9,6,0.95)";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(rx0, ty0 + corner * 0.38);
    c.lineTo(rx0, ty0 + fh - corner * 0.38);
    c.moveTo(rx1, ty1 + corner * 0.38);
    c.lineTo(rx1, ty1 + bh - corner * 0.38);
    c.stroke();
  }

  // 顶部 9 张独立卡边逐层绘制 + 清晰深暗层间阴影槽
  if (dy < -0.6) {
    var lx0 = fx - fw / 2 + corner * 0.46;
    var lx1 = bx - bw / 2 + corner * 0.46;
    var layerDy = Math.abs(dy) / layers;
    var topGrooveH = Math.max(0.68, Math.min(1.05, layerDy * 0.34));
    for (var ti = layers - 1; ti >= 0; ti--) {
      var tt0 = ti / layers;
      var tt1 = (ti + 1) / layers;
      var tLeft0 = lx0 + (lx1 - lx0) * tt0;
      var tLeft1 = lx0 + (lx1 - lx0) * tt1;
      var tRight0 = rx0 + dx * tt0 - corner * 0.24;
      var tRight1 = rx0 + dx * tt1 - corner * 0.24;
      var tY0 = ty0 + dy * tt0 + (ti === 0 ? 0.5 : 0);
      var tY1 = ty0 + dy * tt1;
      c.beginPath();
      c.moveTo(tLeft0, tY0);
      c.lineTo(tLeft1, tY1);
      c.lineTo(tRight1, tY1);
      c.lineTo(tRight0, tY0);
      c.closePath();
      c.fillStyle = STACK_TOP_LAYER_TONES[ti % STACK_TOP_LAYER_TONES.length];
      c.fill();

      if (ti > 0) {
        var frac = topGrooveH / Math.max(0.5, Math.abs(tY1 - tY0));
        c.beginPath();
        c.moveTo(tLeft0, tY0);
        c.lineTo(tLeft0 + (tLeft1 - tLeft0) * frac, tY0 - topGrooveH);
        c.lineTo(tRight0 + (tRight1 - tRight0) * frac, tY0 - topGrooveH);
        c.lineTo(tRight0, tY0);
        c.closePath();
        c.fillStyle = "rgba(12,8,4,0.93)";
        c.fill();
      }
    }

    c.strokeStyle = "rgba(255,254,248,0.90)";
    c.lineWidth = Math.max(0.44, Math.min(0.65, layerDy * 0.22));
    c.beginPath();
    for (var th = 0; th < layers; th++) {
      var tht = (th + 0.66) / layers;
      var thy = ty0 + dy * tht;
      c.moveTo(lx0 + (lx1 - lx0) * tht, thy);
      c.lineTo(rx0 + dx * tht - corner * 0.24, thy);
    }
    c.stroke();

    // 顶部前缘与最末卡顶边深色收边线
    c.strokeStyle = "rgba(12,9,6,0.90)";
    c.lineWidth = 1.05;
    c.beginPath();
    c.moveTo(lx0, ty0);
    c.lineTo(rx0 - corner * 0.24, ty0);
    c.moveTo(lx1, ty1);
    c.lineTo(rx1 - corner * 0.24, ty1);
    c.stroke();
  }

  c.restore();
}

/** 屏幕坐标统一绘制 9 张卡整叠滑出（带卡叠侧面厚度）与展开进卡环（Canvas 回退与 PAG 路径共用）。 */
function paintExtractedCards(c, state, packet, top, fin, s, dropPx, exitOpacity) {
  if (!(fin > 0)) return;
  var flights = tearFlightsFor(state && state.offer ? state.offer.length : 0);
  if (!flights.length) return;
  localPacketScratch.x = packet.x;
  localPacketScratch.y = packet.y - top;
  localPacketScratch.w = packet.w;
  localPacketScratch.h = packet.h;

  var frames = new Array(flights.length);
  for (var fi = 0; fi < flights.length; fi++) {
    frames[fi] = tearFlight.sample(flights[fi], fin, localPacketScratch);
  }
  var frontFrame = frames[frames.length - 1];
  var backFrame = frames[0];
  var stackStrength = frontFrame && frontFrame.stackStrength != null ? frontFrame.stackStrength : 0;

  // 卡叠尚在包口内滑出时裁切包底以下区域，确保超矮屏也不会从卡包底边穿出。
  var clipBottom = (exitOpacity == null ? 1 : exitOpacity) > 0.02 && stackStrength > 0.45 && typeof c.rect === "function" && typeof c.clip === "function";
  if (clipBottom) {
    var bottomY = packet.y + packet.h + (dropPx || 0) - 2;
    c.save();
    c.beginPath();
    c.rect(0, 0, W, Math.max(1, bottomY));
    c.clip();
  }

  for (var di = 0; di < frames.length; di++) {
    var frame = frames[di];
    if (frame.opacity <= 0.002) continue;
    // 在最前一张卡背之前绘出 9 张卡叠的侧面/顶部纸边厚度，让整叠滑出立体可读。
    if (di === frames.length - 1 && frames.length > 1 && stackStrength > 0.02) {
      paintCardStackThickness(c, frontFrame, backFrame, top, frames.length, stackStrength);
    }
    c.save();
    c.translate(frame.x, top + frame.y);
    if (frame.rotation) c.rotate(frame.rotation * Math.PI / 180);
    c.scale(frame.scaleX, frame.scaleY);
    c.globalAlpha *= frame.opacity;
    cardBack(-46, -69, 92, 138, 9, s, 1);
    c.restore();
  }

  if (clipBottom) c.restore();
}

/** 在卡包撕口坐标系内叠画发光蓝线与撕开闪光，供 Canvas 回退与 PAG 两条路径共用。 */
function paintTearSeamEffects(c, packet, seamY, cx, drop, scale, tiltDeg, p, direction, doneAt, reduced) {
  var lineAlpha = 0;
  var showTip = false;
  var flashP = 0;
  if (doneAt) {
    var elapsed = Math.max(0, now() - doneAt);
    if (elapsed < TEAR_LINE_TAIL_MS) {
      lineAlpha = 1 - animation.easing.outCubic(elapsed / TEAR_LINE_TAIL_MS);
    }
    flashP = animation.progress(doneAt, TEAR_FLASH_MS);
  } else if (p > 0.005) {
    lineAlpha = 1;
    showTip = p < 1;
  }
  if (!(lineAlpha > 0.005) && !(flashP > 0 && flashP < 1)) return;

  var cy = packet.y + packet.h / 2;
  var seamScale = packet.w / (packetSurface.WIDTH || 139);
  tearSeamScratch.x = packet.x;
  tearSeamScratch.y = seamY;
  tearSeamScratch.w = packet.w;

  c.save();
  c.translate(cx, cy + drop);
  if (tiltDeg) c.rotate(tiltDeg * Math.PI / 180);
  if (scale !== 1) c.scale(scale, scale);
  c.translate(-cx, -cy);

  if (lineAlpha > 0.005 && typeof effects.tearLine === "function") {
    tearLineOptsScratch.alpha = lineAlpha;
    tearLineOptsScratch.scale = seamScale;
    tearLineOptsScratch.reduced = reduced;
    tearLineOptsScratch.showTip = showTip;
    effects.tearLine(tearSeamScratch, doneAt ? 1 : p, direction, tearLineOptsScratch);
  }
  if (flashP > 0 && flashP < 1 && typeof effects.tearFlash === "function") {
    tearFlashOptsScratch.scale = seamScale;
    tearFlashOptsScratch.reduced = reduced;
    effects.tearFlash(tearSeamScratch, flashP, tearFlashOptsScratch);
  }
  c.restore();
}

/** 在卡包撕口坐标系内绘制柔软银箔内壁（back）或锐利锯齿前唇/向下弯卷敞口银边（front），供 Canvas 与 PAG 两条路径共用。 */
function paintPackInteriorLayer(c, packet, seamY, cx, drop, scale, tiltDeg, s, alpha, part, open, tearP, dir, showCardEdge, frontCurl) {
  if (!(alpha > 0.002) || !(tearP > 0.004) || typeof packetSurface.interior !== "function") return;
  var stageScale = packet.h / (packetSurface.HEIGHT || 278);
  var padX = 5 * stageScale;
  var mouthH = 40 * stageScale;
  packInteriorRectScratch.x = packet.x - padX;
  packInteriorRectScratch.y = seamY - mouthH / 2;
  packInteriorRectScratch.w = packet.w + padX * 2;
  packInteriorRectScratch.h = mouthH;
  packInteriorOptsScratch.part = part;
  packInteriorOptsScratch.open = open;
  packInteriorOptsScratch.tearP = tearP;
  packInteriorOptsScratch.dir = dir;
  packInteriorOptsScratch.showCardEdge = showCardEdge;
  packInteriorOptsScratch.frontCurl = frontCurl || 0;

  var cy = packet.y + packet.h / 2;
  c.save();
  c.globalAlpha *= alpha;
  c.translate(cx, cy + drop);
  if (tiltDeg) c.rotate(tiltDeg * Math.PI / 180);
  if (scale !== 1) c.scale(scale, scale);
  c.translate(-cx, -cy);
  packetSurface.interior(c, packInteriorRectScratch, s, 1, packInteriorOptsScratch);
  c.restore();
}

/** 光滑宽缓柔软前壁卷边弧（与 packet-surface.interior.frontCurlProfile 1:1 对齐，柔和圆润 U 弧、绝无锐利 V 缺口或硬折纸感）。 */
function frontWallCurlProfile(segT, dir) {
  var t = segT <= 0 ? 0 : segT >= 1 ? 1 : segT;
  var s = dir > 0 ? t : (1 - t);
  var sine = Math.sin(s * Math.PI);
  var arch = Math.pow(sine, 1.55);
  var asym = 0.78 + 0.44 * (s * s * (3 - 2 * s));
  var ripple = 1 + 0.035 * Math.sin(s * Math.PI * 2.5 - 0.5);
  return Math.max(0, arch * asym * ripple);
}

/** 描绘卡包前壁非均匀撕裂锯齿边与撕后被卡叠撑开的柔软弯卷弧（Canvas 与 PAG 双路径共用）。 */
function frontWallEdgeY(x, x0, cw, tornL, tornR, seamY, frontCurl, stageScale, dir) {
  var jNorm = (x - x0) / cw;
  var segT = (x - tornL) / Math.max(1, tornR - tornL);
  var jPinch = Math.min(1, jNorm * 7, (1 - jNorm) * 7, segT * 7, (1 - segT) * 7);
  var bowPx = frontCurl > 0.001
    ? frontCurl * 8.6 * stageScale * frontWallCurlProfile(segT, dir === -1 ? -1 : 1)
    : 0;
  var jagWeight = 1 - 0.84 * frontCurl;
  return seamY + bowPx + sampleTearBodyJag(jNorm) * (2.40 * stageScale) * jagWeight * jPinch;
}

function traceFrontBodyClip(c, packet, seamY, tornL, tornR, frontCurl, flare, stageScale, dir) {
  var x0 = packet.x, cw = packet.w, y0 = packet.y, ch = packet.h;
  var d = dir === -1 ? -1 : 1;
  var flarePx = (flare || 0) * 1.4 * stageScale;
  var leftFlare = flarePx * (d > 0 ? 0.84 : 1.16);
  var rightFlare = flarePx * (d > 0 ? 1.16 : 0.84);
  var hasQuad = typeof c.quadraticCurveTo === "function";
  var shoulderY = seamY + (y0 + ch - seamY) * 0.44;
  c.beginPath();
  c.moveTo(x0 - leftFlare, seamY);
  if (tornR > tornL + 1) {
    if (tornL > x0 + 0.5) c.lineTo(tornL, seamY);
    var prevJx = tornL;
    for (var ji = 1; ji < TEAR_FRACTURE.length - 1; ji++) {
      var jx = x0 + cw * TEAR_FRACTURE[ji][0];
      if (jx > tornL + 0.5 && jx < tornR - 0.5) {
        if (frontCurl > 0.08 && jx - prevJx > cw * 0.032) {
          var mx = (prevJx + jx) * 0.5;
          c.lineTo(mx, frontWallEdgeY(mx, x0, cw, tornL, tornR, seamY, frontCurl, stageScale, d));
        }
        c.lineTo(jx, frontWallEdgeY(jx, x0, cw, tornL, tornR, seamY, frontCurl, stageScale, d));
        prevJx = jx;
      }
    }
    if (tornR < x0 + cw - 0.5) c.lineTo(tornR, seamY);
  }
  c.lineTo(x0 + cw + rightFlare, seamY);
  if (hasQuad && rightFlare > 0.15) {
    c.quadraticCurveTo(x0 + cw + rightFlare * 0.55, shoulderY, x0 + cw, y0 + ch);
  } else {
    c.lineTo(x0 + cw, y0 + ch);
  }
  c.lineTo(x0, y0 + ch);
  if (hasQuad && leftFlare > 0.15) {
    c.quadraticCurveTo(x0 - leftFlare * 0.55, shoulderY, x0 - leftFlare, seamY);
  }
  c.closePath();
}

/** 为 PAG 透明包身裁出前壁柔软弯卷开口（保留包身两侧纤维/投影，只挖空前壁柔软弯曲弧以上开口）。 */
function tracePagOpenMouthClip(c, packet, seamY, frontCurl, stageScale, dir) {
  var x0 = packet.x, cw = packet.w, y0 = packet.y, ch = packet.h;
  var d = dir === -1 ? -1 : 1;
  var pad = 320;
  c.beginPath();
  c.moveTo(x0 - pad, seamY - pad);
  c.lineTo(x0 - pad, y0 + ch + pad);
  c.lineTo(x0 + cw + pad, y0 + ch + pad);
  c.lineTo(x0 + cw + pad, seamY - pad);
  c.lineTo(x0 + cw, seamY - pad);
  c.lineTo(x0 + cw, seamY);
  var prevJx = x0 + cw;
  for (var ji = TEAR_FRACTURE.length - 2; ji >= 1; ji--) {
    var jx = x0 + cw * TEAR_FRACTURE[ji][0];
    if (frontCurl > 0.08 && prevJx - jx > cw * 0.032) {
      var mx = (prevJx + jx) * 0.5;
      c.lineTo(mx, frontWallEdgeY(mx, x0, cw, x0, x0 + cw, seamY, frontCurl, stageScale, d));
    }
    c.lineTo(jx, frontWallEdgeY(jx, x0, cw, x0, x0 + cw, seamY, frontCurl, stageScale, d));
    prevJx = jx;
  }
  c.lineTo(x0, seamY);
  c.lineTo(x0, seamY - pad);
  c.closePath();
}

/** 叠画前壁随柔软卷边弯曲鼓起过渡的 3D 柔性箔明暗（柔和连续曲面过渡，绝无硬折纸压痕线，Canvas 与 PAG 双路径共用）。 */
function paintFrontWallBendShading(c, packet, seamY, frontCurl, flare, stageScale, dir) {
  if (!(frontCurl > 0.02)) return;
  var x0 = packet.x, cw = packet.w, y0 = packet.y, ch = packet.h;
  var bodyH = y0 + ch - seamY;
  if (!(bodyH > 4)) return;
  var d = dir === -1 ? -1 : 1;
  var hasQuad = typeof c.quadraticCurveTo === "function";
  var flarePx = (flare || frontCurl) * 3.6 * stageScale;
  var peakU = d > 0 ? 0.58 : 0.42;
  var peakX = x0 + cw * peakU;
  var bowPeakY = seamY + frontCurl * 10.5 * stageScale;
  var castBotY = bowPeakY + (13.0 + 11.0 * frontCurl) * stageScale;

  // 1. 柔软卷边投在前壁印刷上的羽化弯曲暗影（严格收敛在包宽内，不产生外缘细线）
  c.save();
  c.beginPath();
  c.moveTo(x0, seamY);
  if (hasQuad) {
    c.quadraticCurveTo(peakX, bowPeakY + 3.6 * stageScale * frontCurl, x0 + cw, seamY);
    c.lineTo(x0 + cw, seamY + 9 * stageScale * frontCurl);
    c.quadraticCurveTo(peakX, castBotY + 7 * stageScale * frontCurl, x0, seamY + 9 * stageScale * frontCurl);
  } else {
    c.lineTo(x0 + cw, seamY);
    c.lineTo(x0 + cw, castBotY);
    c.lineTo(x0, castBotY);
  }
  c.closePath();
  if (typeof c.createLinearGradient === "function") {
    var sg = c.createLinearGradient(0, seamY, 0, castBotY + 12 * stageScale);
    sg.addColorStop(0.00, "rgba(6,8,14," + (0.36 * frontCurl).toFixed(3) + ")");
    sg.addColorStop(0.50, "rgba(8,10,18," + (0.18 * frontCurl).toFixed(3) + ")");
    sg.addColorStop(1.00, "rgba(8,10,18,0)");
    c.fillStyle = sg;
  } else {
    c.fillStyle = "rgba(8,10,18," + (0.20 * frontCurl).toFixed(3) + ")";
  }
  c.fill();

  // 2. 紧贴卷边下方的前壁柔软鼓起亮带（平滑弧形过渡）
  if (hasQuad) {
    c.beginPath();
    c.moveTo(x0, seamY + 3.5 * stageScale * frontCurl);
    c.quadraticCurveTo(peakX, bowPeakY + 8 * stageScale * frontCurl, x0 + cw, seamY + 3.5 * stageScale * frontCurl);
    c.lineTo(x0 + cw, seamY + 22 * stageScale * frontCurl);
    c.quadraticCurveTo(peakX, bowPeakY + 30 * stageScale * frontCurl, x0, seamY + 22 * stageScale * frontCurl);
    c.closePath();
    if (typeof c.createLinearGradient === "function") {
      var cg = c.createLinearGradient(0, seamY + 3.5 * stageScale * frontCurl, 0, bowPeakY + 30 * stageScale * frontCurl);
      cg.addColorStop(0.00, "rgba(244,248,255,0)");
      cg.addColorStop(0.42, "rgba(246,250,255," + (0.16 * frontCurl).toFixed(3) + ")");
      cg.addColorStop(0.75, "rgba(226,234,252," + (0.06 * frontCurl).toFixed(3) + ")");
      cg.addColorStop(1.00, "rgba(255,255,255,0)");
      c.fillStyle = cg;
    } else {
      c.fillStyle = "rgba(244,248,255," + (0.11 * frontCurl).toFixed(3) + ")";
    }
    c.fill();
  }

  // 3. 前壁随柔软卷边向外鼓起过渡的宽缓弧面折光带（向下平滑融回包身）
  if (typeof c.createLinearGradient === "function") {
    var bulgeTop = seamY + 3.5 * stageScale * frontCurl;
    var bulgeH = Math.max(12, Math.min(bodyH * 0.58, 76 * stageScale));
    var bg = c.createLinearGradient(x0, bulgeTop, x0 + cw, bulgeTop);
    bg.addColorStop(0.00, "rgba(6,8,16," + (0.24 * frontCurl).toFixed(3) + ")");
    bg.addColorStop(0.20, "rgba(255,255,255," + (0.05 * frontCurl).toFixed(3) + ")");
    bg.addColorStop(peakU, "rgba(238,244,255," + (0.16 * frontCurl).toFixed(3) + ")");
    bg.addColorStop(0.84, "rgba(255,255,255," + (0.05 * frontCurl).toFixed(3) + ")");
    bg.addColorStop(1.00, "rgba(6,8,16," + (0.24 * frontCurl).toFixed(3) + ")");
    c.fillStyle = bg;
    c.fillRect(x0, bulgeTop, cw, bulgeH);

    var vg = c.createLinearGradient(0, bowPeakY, 0, Math.min(y0 + ch, bowPeakY + bulgeH));
    vg.addColorStop(0.00, "rgba(255,255,255,0)");
    vg.addColorStop(0.28, "rgba(244,248,255," + (0.13 * frontCurl).toFixed(3) + ")");
    vg.addColorStop(0.62, "rgba(220,228,248," + (0.04 * frontCurl).toFixed(3) + ")");
    vg.addColorStop(1.00, "rgba(255,255,255,0)");
    c.fillStyle = vg;
    c.fillRect(x0, bowPeakY, cw, Math.min(y0 + ch - bowPeakY, bulgeH));
  }

  // 4. 两侧肩角极轻柔宽弧丝光过渡（取代硬折纸斜线，保持软膜张力感）
  if (hasQuad) {
    c.lineCap = "round";
    var folds = d > 0 ? [
      [x0 + cw * 0.08, seamY + 5 * stageScale, x0 + cw * 0.24, bowPeakY + 12 * stageScale, x0 + cw * 0.36, bowPeakY + 22 * stageScale],
      [x0 + cw * 0.92, seamY + 5 * stageScale, x0 + cw * 0.74, bowPeakY + 15 * stageScale, x0 + cw * 0.58, bowPeakY + 28 * stageScale],
    ] : [
      [x0 + cw * 0.08, seamY + 5 * stageScale, x0 + cw * 0.26, bowPeakY + 15 * stageScale, x0 + cw * 0.42, bowPeakY + 28 * stageScale],
      [x0 + cw * 0.92, seamY + 5 * stageScale, x0 + cw * 0.76, bowPeakY + 12 * stageScale, x0 + cw * 0.64, bowPeakY + 22 * stageScale],
    ];
    for (var fi = 0; fi < folds.length; fi++) {
      var fl = folds[fi];
      c.beginPath();
      c.moveTo(fl[0], fl[1]);
      c.quadraticCurveTo(fl[2], fl[3], fl[4], fl[5]);
      c.strokeStyle = "rgba(8,10,20," + (0.06 * frontCurl).toFixed(3) + ")";
      c.lineWidth = Math.max(2.4, 3.4 * stageScale);
      c.stroke();

      c.beginPath();
      c.moveTo(fl[0] + 1.2 * stageScale, fl[1] + 1.0 * stageScale);
      c.quadraticCurveTo(fl[2] + 1.2 * stageScale, fl[3] + 1.0 * stageScale, fl[4] + 1.2 * stageScale, fl[5] + 1.0 * stageScale);
      c.strokeStyle = "rgba(244,248,255," + (0.09 * frontCurl).toFixed(3) + ")";
      c.lineWidth = Math.max(1.5, 2.2 * stageScale);
      c.stroke();
    }
  }
  c.restore();
}

function renderTear(vp, state, anim, skipCards) {
  var zones = [];
  var top = layout.contentTop(vp);
  var p = pack.clamp01(anim.p || 0); // 撕口走过包口全长的比例
  var fin = anim.doneAt ? pack.clamp01((now() - anim.doneAt) / (anim.finishMs || tearFlight.DURATION_MS || pack.TEAR_FINISH_MS)) : 0;
  var paperP = anim.doneAt ? animation.progress(anim.doneAt, pack.TEAR_FINISH_MS) : 0;
  var s = pack.seriesOf(anim.series);
  var c = draw.getCtx();
  var opacity = c.globalAlpha;

  var packet = pack.tearRect(top,vp);
  var w = packet.w;
  var h = packet.h;
  var cx = W / 2;
  var x0 = packet.x;
  var y0 = packet.y;
  var cw = w;
  var ch = h;
  var stageScale = packet.h / (packetSurface.HEIGHT || 278);
  var exit = tearFlight.packet(fin);
  var dropPx = exit.drop * stageScale;
  var frontCurl = anim.doneAt ? (exit.curl != null ? exit.curl : animation.easing.outCubic(pack.clamp01(Math.max(0, now() - anim.doneAt) / 380))) : 0;
  var frontFlare = anim.doneAt ? (exit.flare != null ? exit.flare : frontCurl) : 0;

  // 从真正的封口剥离；起手位置无需与它对齐，闭合时不画撕线。
  var seamY = y0 + packetSurface.SEAM * packet.h / packetSurface.HEIGHT;
  var direction = anim.tearDirection === -1 ? -1 : 1;
  var seed = (s.id.charCodeAt(0) || 1) * 0.37;
  var tearX = x0 + cw * (direction > 0 ? p : 1-p);
  var tiltDeg = anim.tilt || 0;
  var tearP = anim.doneAt ? 1 : p;
  var mouthOpen = anim.doneAt
    ? 0.90 + 0.10 * animation.easing.outCubic(pack.clamp01(Math.max(0, now() - anim.doneAt) / 216))
    : 0.62 + 0.38 * p;
  var img = assets.pack(s.id);

  // 1. 包身投影与细碎褶皱银箔后内壁（绘于抽出卡叠之后，撕通后前壁向外弯卷露出银色内壁）
  if (exit.opacity > 0.002 && !skipCards) {
    c.save();
    c.translate(cx, y0 + ch / 2 + dropPx);
    if (tiltDeg) c.rotate(tiltDeg * Math.PI / 180);
    if (exit.scale !== 1) c.scale(exit.scale, exit.scale);
    c.translate(-cx, -(y0 + ch / 2));
    c.globalAlpha *= exit.opacity;
    packetSurface.draw(c, img, packet, s, { shadowOnly: true, tilt: tiltDeg });
    c.restore();
    if (tearP > 0.004) {
      paintPackInteriorLayer(
        c, packet, seamY, cx, dropPx, exit.scale, tiltDeg,
        s, exit.opacity * Math.min(1, tearP * 3.0), "back", mouthOpen, tearP, direction, fin < 0.08, frontCurl
      );
    }
  }

  // 2. 9 张卡整叠从包装开口内逐步分段探出（侧面清晰 9 层卡边），再自然展开成现有卡环。
  if (fin > 0) {
    if (!skipCards) paintExtractedCards(c, state, packet, top, fin, s, dropPx, exit.opacity);
    if (paperP > 0 && paperP < 1) {
      var mouth = {x:x0,y:seamY+dropPx-6,w:cw,h:12};
      effects.burst(mouth, paperP, s.accent, seed, 12);
    }
  }

  /* 撕口处极克制冷银微光：大幅弱化蓝色背光，绝不把银箔内腔染成深蓝发光空腔 */
  var seamGlowFade = anim.doneAt ? 1 - animation.progress(anim.doneAt, 220) : 1;
  if (p > 0.01 && seamGlowFade > 0.01 && typeof c.createRadialGradient === "function") {
    var gx = x0 + cw * (direction > 0 ? 0.5 * p : 1 - 0.5 * p);
    var radX = cw * (0.36 + p * 0.16);
    var radY = radX * 0.24;
    c.save();
    c.globalAlpha = opacity * (0.04 + p * 0.05) * seamGlowFade * exit.opacity;
    if (typeof draw.radialGradient === "function" && typeof c.translate === "function" && typeof c.scale === "function") {
      c.translate(gx, seamY + dropPx);
      c.scale(radX, radY);
      c.fillStyle = draw.radialGradient(0, 0, 0, 0, 0, 1, tearGlowStops("#6EB2E8"));
      c.fillRect(-1, -1, 2, 2);
    } else {
      var g = c.createRadialGradient(gx, seamY + dropPx, 0, gx, seamY + dropPx, radX);
      g.addColorStop(0, "#6EB2E8");
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(gx - radX, seamY + dropPx - radY, radX * 2, radY * 2);
    }
    c.restore();
  }

  /** 有生成图就贴图，没有就退回渐变；还没撕时可以 3D 翻面看背面封条 */
  var flipP = packFlipOf(anim);
  var pose = packMotion.sample(s.id);
  var bodyOpts = {shadow:false,pose:pose,softTilt:false};
  function body(img) {
    if (p <= 0 && (flipP !== 0 || (anim.flipTo || 0) !== 0)) {
      paintFlippedPacket(c, img, packet, s, flipP, bodyOpts);
      return;
    }
    packetSurface.draw(c,img,packet,s,bodyOpts);
  }

  // 3. 包身前壁：沿非均匀不规则撕边裁切，撕后被卡叠撑开向外弯卷并露出银色内壁，绝非平直矩形。
  if (exit.opacity > 0.002) {
    c.save();
    c.translate(cx, y0 + ch / 2 + dropPx);
    if (tiltDeg) c.rotate(tiltDeg * Math.PI / 180);
    if (exit.scale !== 1) c.scale(exit.scale, exit.scale);
    c.translate(-cx, -(y0 + ch / 2));
    c.globalAlpha *= exit.opacity;

    if (p <= 0 && !anim.doneAt) {
      body(img);
    } else {
      var tornL = anim.doneAt ? x0 : (direction > 0 ? x0 : tearX);
      var tornR = anim.doneAt ? x0 + cw : (direction > 0 ? tearX : x0 + cw);
      c.save();
      traceFrontBodyClip(c, packet, seamY, tornL, tornR, frontCurl, frontFlare, stageScale, direction);
      c.clip();
      body(img);
      paintFrontWallBendShading(c, packet, seamY, frontCurl, frontFlare, stageScale, direction);
      c.restore();

      /* --- 撕口以上、还没撕到的那一段：底部与撕裂点端微重叠 1.5px 杜绝抗锯齿发白细缝与撕裂点白缺口 --- */
      if (!anim.doneAt && p < 1) {
        c.save();
        c.beginPath();
        var keepLeft = direction > 0 ? Math.max(x0, tearX - 1.5) : x0;
        var keepRight = direction > 0 ? x0 + cw : Math.min(x0 + cw, tearX + 1.5);
        c.moveTo(keepLeft, y0 - 2);
        c.lineTo(keepRight, y0 - 2);
        c.lineTo(keepRight, seamY + 1.5);
        c.lineTo(keepLeft, seamY + 1.5);
        c.closePath();
        c.clip();
        body(img);
        c.restore();
      }
    }
    c.restore();

    /* --- 撕口前缘非均匀银边与撕后向外弯卷的细碎褶皱银色内壁唇（绘于包身之上） --- */
    if (tearP > 0.004) {
      paintPackInteriorLayer(
        c, packet, seamY, cx, dropPx, exit.scale, tiltDeg,
        s, exit.opacity * Math.min(1, tearP * 3.0), "front", mouthOpen, tearP, direction, false, frontCurl
      );
    }
  }

  /* --- 沿撕口的发光蓝线（划动中延伸增强）与撕开瞬间聚焦闪光 --- */
  if (p > 0.005 || anim.doneAt) {
    c.save();
    c.globalAlpha = opacity * exit.opacity;
    paintTearSeamEffects(c, packet, seamY, cx, dropPx, exit.scale, tiltDeg, p, direction, anim.doneAt, packMotion.reduced());
    c.restore();
  }

  /* --- 封口条：放在蓝线与闪光上层，撕开中沿同步锯齿掀卷，撕通后 840ms 翻出银色背面翻落飘走 --- */
  if (p > 0 || anim.doneAt) {
    var launchTilt = anim.doneAt ? (anim.tiltFrom != null ? anim.tiltFrom : tiltDeg) : tiltDeg;
    paintTornStrip(
      c, packet, seamY, img, s, bodyOpts,
      p, direction, anim.doneAt, launchTilt,
      packMotion.reduced(), opacity
    );
  }

  if (fin <= 0) {
    var hint = p <= 0.01 ? "划一下，把包撕开" : p < 1 ? "再划一点…" : "开了";
    draw.text(hint, W / 2, Math.min(y0 + ch + 32, layout.contentBottom(vp) - 14), {
      size: 12,
      color: theme.bodyBright,
      align: "center",
      alpha: opacity * exit.opacity,
    });
  }

  return { zones: zones, contentH: layout.contentH(vp) };
}

/** The complete transparent PAG packet replaces, rather than doubles, the Canvas packet. */
function renderTearFinish(vp, state, anim) {
  var top = layout.contentTop(vp);
  var s = pack.seriesOf(anim.series);
  var finish = animation.progress(anim.doneAt, anim.finishMs);
  if (anim.finishMode === "pag") {
    // 每帧按当前卡包矩形对齐舞台，卡包放大或窗口变化都不跳变；
    // 细碎褶皱银箔后内壁 -> 9 张卡分段探出滑出（侧面 9 层分层线） -> 向外弯卷敞口 PAG 包身 -> 弯卷银色内壁前唇。
    var packet = pack.tearRect(top, vp);
    var rect = tearStageLayout.stageRect(packet, tearTemplate);
    rect.direction = anim.tearDirection || 1;
    var c = draw.getCtx();
    var exit = tearFlight.packet(finish);
    var seamY = packet.y + (packetSurface.SEAM || 46.5) * packet.h / (packetSurface.HEIGHT || 278);
    var templatePacket = tearTemplate.packet;
    var stageScale = templatePacket && templatePacket.height ? packet.h / templatePacket.height : 1;
    var dir = rect.direction === -1 ? -1 : 1;
    var dropPx = exit.drop * stageScale;
    var frontCurl = exit.curl != null ? exit.curl : animation.easing.outCubic(pack.clamp01(Math.max(0, now() - (anim.doneAt || 0)) / 380));
    var frontFlare = exit.flare != null ? exit.flare : frontCurl;
    var tiltDeg = ((templatePacket && templatePacket.tiltDegrees) || 0) *
      (1 - animation.easing.outCubic(pack.clamp01(finish * (tearTemplate.durationMs || anim.finishMs || 2200) / TEAR_TILT_RETURN_MS))) * dir;
    var pagElapsed = Math.max(0, now() - (anim.doneAt || 0));
    var pagMouthOpen = 0.90 + 0.10 * animation.easing.outCubic(pack.clamp01(pagElapsed / 216));
    var cx = packet.x + packet.w / 2;
    var cy = packet.y + packet.h / 2;
    if (exit.opacity > 0.002) {
      paintPackInteriorLayer(
        c, packet, seamY, cx, dropPx, exit.scale, tiltDeg,
        s, exit.opacity, "back", pagMouthOpen, 1, dir, finish < 0.08, frontCurl
      );
    }
    paintExtractedCards(c, state, packet, top, finish, s, dropPx, exit.opacity);
    c.save();
    if (frontCurl > 0.005 && exit.scale > 0.001 && typeof c.clip === "function") {
      c.translate(cx, cy + dropPx);
      if (tiltDeg) c.rotate(tiltDeg * Math.PI / 180);
      if (exit.scale !== 1) c.scale(exit.scale, exit.scale);
      c.translate(-cx, -cy);
      tracePagOpenMouthClip(c, packet, seamY, frontCurl, stageScale, dir);
      c.clip();
      c.translate(cx, cy);
      if (exit.scale !== 1) c.scale(1 / exit.scale, 1 / exit.scale);
      if (tiltDeg) c.rotate(-tiltDeg * Math.PI / 180);
      c.translate(-cx, -(cy + dropPx));
    }
    c.globalAlpha *= exit.opacity;
    var painted = pagTear.paint(c, anim.doneAt, s, rect, finish);
    c.restore();
    if (painted) {
      // PAG 路径同步叠画前壁向外弯卷的 3D 凸面折光/阴影与弯卷银色内壁前唇，与 Canvas 路径完全一致。
      if (exit.opacity > 0.002) {
        if (frontCurl > 0.02) {
          c.save();
          c.globalAlpha *= exit.opacity;
          c.translate(cx, cy + dropPx);
          if (tiltDeg) c.rotate(tiltDeg * Math.PI / 180);
          if (exit.scale !== 1) c.scale(exit.scale, exit.scale);
          c.translate(-cx, -cy);
          traceFrontBodyClip(c, packet, seamY, packet.x, packet.x + packet.w, frontCurl, frontFlare, stageScale, dir);
          if (typeof c.clip === "function") c.clip();
          paintFrontWallBendShading(c, packet, seamY, frontCurl, frontFlare, stageScale, dir);
          c.restore();
        }
        paintPackInteriorLayer(
          c, packet, seamY, cx, dropPx, exit.scale, tiltDeg,
          s, exit.opacity, "front", pagMouthOpen, 1, dir, false, frontCurl
        );
      }
      // PAG 烘焙包身之上叠画与撕口几何对齐的克制冷银微光、细撕线余辉和克制闪光（不抢银箔内壁与封口条背面）。
      var pagGlowFade = 1 - animation.progress(anim.doneAt, 220);
      if (pagGlowFade > 0.01 && typeof c.createRadialGradient === "function") {
        var pgx = cx;
        var pRadX = packet.w * 0.52;
        var pRadY = pRadX * 0.24;
        c.save();
        c.globalAlpha *= 0.07 * pagGlowFade * exit.opacity;
        if (typeof draw.radialGradient === "function" && typeof c.translate === "function" && typeof c.scale === "function") {
          c.translate(pgx, seamY + dropPx);
          c.scale(pRadX, pRadY);
          c.fillStyle = draw.radialGradient(0, 0, 0, 0, 0, 1, tearGlowStops("#6EB2E8"));
          c.fillRect(-1, -1, 2, 2);
        } else {
          var pg = c.createRadialGradient(pgx, seamY + dropPx, 0, pgx, seamY + dropPx, pRadX);
          pg.addColorStop(0, "#6EB2E8");
          pg.addColorStop(1, "rgba(0,0,0,0)");
          c.fillStyle = pg;
          c.fillRect(pgx - pRadX, seamY + dropPx - pRadY, pRadX * 2, pRadY * 2);
        }
        c.restore();
      }
      c.save();
      c.globalAlpha *= exit.opacity;
      paintTearSeamEffects(c, packet, seamY, cx, dropPx, exit.scale, tiltDeg, 1, dir, anim.doneAt, packMotion.reduced());
      c.restore();
      // PAG 路径共用主画布屏幕坐标封口条 840ms 银色背面翻落飘走收尾（叠在闪光之上，确保条身全程清晰可见）。
      var pagLaunchTilt = anim.tiltFrom != null ? anim.tiltFrom : ((templatePacket && templatePacket.tiltDegrees) || 0) * dir;
      pagStripBodyOptsScratch.pose = packMotion.sample(s.id);
      paintTornStrip(
        c, packet, seamY, assets.pack(s.id), s, pagStripBodyOptsScratch,
        1, dir, anim.doneAt, pagLaunchTilt,
        packMotion.reduced(), c.globalAlpha
      );
      return {zones:[],contentH:layout.contentH(vp)};
    }
    return renderTear(vp, state, anim, true);
  }
  return renderTear(vp, state, anim, false);
}

/* ---------------- 阶段三：环形九张 ---------------- */

/**
 * 环的角度完全由玩家拖动决定（state.ringSpin），不自动转。
 * 试过一圈 36 秒的慢速流转，用户说不要旋转，只要上下浮动。
 */
function spinOf(state) {
  return (state && state.ringSpin) || 0;
}

var ringStarts = new WeakMap();
/** 漂浮和摇摆一直不停；渲染、点选和起飞共用同一组位置。 */
function ringOf(state, top, time) {
  var anim = state.anim || {}, start = ringStarts.get(state);
  if (anim.kind === "ring" && (!start || start.anim !== anim)) {
    start = { anim: anim, at: anim.at || 0 };
    ringStarts.set(state, start);
  }
  var elapsed = Math.max(0, (time == null ? now() : time) - (start ? start.at : anim.at || 0));
  var reduced = packMotion.reduced();
  // 漂浮的时间不停在走（从 t=0 起，和飞入落点同一相位，不会跳变）。
  var list = pack.ring(state.offer.length, spinOf(state), top, elapsed);
  if (reduced) {
    for (var i = 0; i < list.length; i++) {
      var slot = list[i];
      slot.y = top + pack.RING.cyOff + Math.cos(slot.a) * pack.RING.ry;
      slot.bob = 0;
    }
  }
  return list;
}

/** 某张已点开的牌翻面进度 0..1 */
/** 卡包厚度分布 t(y)：对齐 packet-surface.js 的上下封口压边（上 0~22.24、下 250.2~278）与背面纸封条（36~56.85）。
    真实装卡箔包侧面约包宽 7.6%~8.5%（设计宽 139）：上下封口扁平压紧 3.0（显示约 4.5~5.1px），
    肩部仅 12 单位快速过渡（22~34 / 238~250，避开背面纸封条避免斜切），
    装卡区 34~238（204 单位、占全高 73%）为平直厚平台 11.0，中央仅微鼓至 11.8（显示约 18~20px），
    形成强对比且侧边贯通至上下圆角。 */
var PACK_T_SEAL = 3.0;
var PACK_T_CARD = 11.0;
var PACK_T_MAX = 11.8;
var PACK_CORNER_R = 5; // 与 packet-surface.js face() 圆角一致
var PACK_TOP_SEAL_END = 22;
var PACK_TOP_CARD_START = 34;
var PACK_BOT_CARD_END = 238;
var PACK_BOT_SEAL_START = 250;
// 极近 90° 区间：面片平滑收拢进薄封口内侧，在 k<=K0 时暴露宽已归零，彻底消除 90° 附近漏色与硬切跳变。
var PACK_FLIP_K0 = 0.015;
var PACK_FLIP_K1 = 0.038;
function packThickness(y) {
  var u;
  if (y <= PACK_TOP_SEAL_END) return PACK_T_SEAL;
  if (y < PACK_TOP_CARD_START) {
    u = (y - PACK_TOP_SEAL_END) / (PACK_TOP_CARD_START - PACK_TOP_SEAL_END);
    return PACK_T_SEAL + (PACK_T_CARD - PACK_T_SEAL) * u * u * (3 - 2 * u);
  }
  if (y <= PACK_BOT_CARD_END) {
    var cs = Math.cos(Math.PI * (y - PACK_TOP_CARD_START) / (PACK_BOT_CARD_END - PACK_TOP_CARD_START));
    var c2 = cs * cs;
    return PACK_T_CARD + (PACK_T_MAX - PACK_T_CARD) * (1 - c2 * c2);
  }
  if (y < PACK_BOT_SEAL_START) {
    u = (PACK_BOT_SEAL_START - y) / (PACK_BOT_SEAL_START - PACK_BOT_CARD_END);
    return PACK_T_SEAL + (PACK_T_CARD - PACK_T_SEAL) * u * u * (3 - 2 * u);
  }
  return PACK_T_SEAL;
}
/** 与 packet-surface.js 二次贝塞尔圆角一致的水平内缩量，侧边沿圆角贯通到顶底角部。 */
function packCornerInset(y, h) {
  var r = PACK_CORNER_R, t;
  if (y < r) { t = 1 - Math.sqrt(Math.max(0, y) / r); return r * t * t; }
  if (y > h - r) { t = 1 - Math.sqrt(Math.max(0, h - y) / r); return r * t * t; }
  return 0;
}
// 非均匀采样：密集命中上下圆角、封口直段、12 单位短肩部与长卡叠平台。
var PACK_SIDE_YS = [
  0, 0.5, 1.5, 3, 5, 13, 22,
  23.5, 25, 26.5, 28, 29.5, 31, 32.5, 34,
  40, 48, 58, 68, 80, 92, 104, 116, 128, 140, 152, 164, 176, 188, 200, 212, 222, 230, 238,
  239.5, 241, 242.5, 244, 245.5, 247, 248.5, 250,
  262, 273, 275, 276.5, 277.5, 278,
];
/** 平台边缘的极轻微不规则鼓胀（箔包被卡撑起的自然感）：仅作用于装卡平台内侧，端点平滑归零，
    上限严格不超过 PACK_T_MAX/2，保持厚度参数、几何居中与过 90° 零跳变不变。 */
function packSideEdgeHalf(y, sideSign) {
  var base = 0.5 * packThickness(y);
  if (y <= PACK_TOP_CARD_START || y >= PACK_BOT_CARD_END) return base;
  var v = (y - PACK_TOP_CARD_START) / (PACK_BOT_CARD_END - PACK_TOP_CARD_START);
  var sv = Math.sin(Math.PI * v);
  var env = sv * sv;
  var sym = 0.16 * Math.sin(v * Math.PI * 3.0 - 0.35) + 0.10 * Math.sin(v * Math.PI * 5.0 + 0.85) - 0.03;
  var asym = sideSign * (0.06 * Math.sin(v * Math.PI * 2.0 + 0.30) + 0.05 * Math.sin(v * Math.PI * 4.0 - 0.50));
  return Math.min(0.5 * PACK_T_MAX, Math.max(0.5 * PACK_T_CARD - 0.12, base + env * (sym + asym)));
}
var PACK_SIDE_LEFT_HALF = PACK_SIDE_YS.map(function (y) { return packSideEdgeHalf(y, -1); });
var PACK_SIDE_RIGHT_HALF = PACK_SIDE_YS.map(function (y) { return packSideEdgeHalf(y, 1); });
var PACK_SIDE_LEFT_NORM = PACK_SIDE_LEFT_HALF.map(function (h) { return h / PACK_T_MAX; });
var PACK_SIDE_RIGHT_NORM = PACK_SIDE_RIGHT_HALF.map(function (h) { return h / PACK_T_MAX; });
var PACK_CORNER_INSETS = PACK_SIDE_YS.map(function (y) {
  return packCornerInset(y, packetSurface.HEIGHT || 278);
});
// 真实箔包哑光侧面基底（以厚实向内包覆的靛蓝箔层为主，占 ~76%；中央仅露 ~21% 压暗去饱和的冷灰细卡叠槽），
// 前后两层箔明度略有差别（正面侧略亮、背面侧略沉），45° 时与正面深色边缘自然拉开，过 90° 零跳变。
var PACK_SIDE_CARD_STOPS = [
  [0.00, "#1A182E"],
  [0.08, "#252342"],
  [0.20, "#333056"],
  [0.30, "#24223F"],
  [0.355, "#151428"],
  [0.38, "#0D0C19"],
  [0.395, "#4A4956"],
  [0.44, "#615F6B"],
  [0.47, "#454451"],
  [0.50, "#696772"],
  [0.53, "#474653"],
  [0.56, "#62606C"],
  [0.605, "#4C4B58"],
  [0.62, "#0F0E1D"],
  [0.645, "#211F3E"],
  [0.70, "#383562"],
  [0.80, "#565388"],
  [0.92, "#434070"],
  [1.00, "#2E2B52"],
];
// 中央细卡叠槽（x ∈ [0.395, 0.605]）的多张卡边分层线：细密卡层缝 + 有机横向纸边微纹（零每帧分配）。
var PACK_CARD_SEAM_XS = [0.422, 0.458, 0.494, 0.532, 0.568];
var PACK_CARD_EDGE_XS = [0.405, 0.474, 0.548];
var PACK_CARD_GRAIN_ROWS = (function () {
  var rows = [];
  var y = 35.5;
  var idx = 0;
  while (y < 236.5) {
    var phase = (idx * 7 + 3) % 5;
    var x0 = phase === 1 ? 0.415 : phase === 3 ? 0.435 : 0.395;
    var x1 = phase === 2 ? 0.585 : phase === 4 ? 0.565 : 0.605;
    rows.push([y, x0, x1 - x0]);
    y += 4.8 + (phase % 3) * 0.85;
    idx++;
  }
  return rows;
})();
// 上下封口压紧区：两层箔纸直接热压贴合（无卡叠浅层），中央保留细暗熔合缝，前后两层箔保持轻微明度差。
var PACK_SIDE_TOP_SEAL_STOPS = [
  [0.00, "#333055"],
  [0.36, "#37345B"],
  [0.43, "#46436E"],
  [0.50, "#211F3B"],
  [0.57, "#5C588B"],
  [0.64, "#4A4676"],
  [1.00, "#43406C"],
];
var PACK_SIDE_BOT_SEAL_STOPS = [
  [0.00, "#1A1827"],
  [0.36, "#1E1C2E"],
  [0.43, "#2C2941"],
  [0.50, "#100F19"],
  [0.57, "#3D3958"],
  [0.64, "#2B2840"],
  [1.00, "#262339"],
];
// 肩部过渡遮罩：封口热压箔色经折痕暗线平滑露出下方三层卡叠区。
var PACK_SIDE_TOP_SHOULDER_STOPS = [
  [0.00, "rgba(56,53,92,0.96)"],
  [0.24, "rgba(20,19,36,0.74)"],
  [0.62, "rgba(32,30,54,0.28)"],
  [1.00, "rgba(32,30,54,0)"],
];
var PACK_SIDE_BOT_SHOULDER_STOPS = [
  [0.00, "rgba(22,20,34,0)"],
  [0.38, "rgba(22,20,34,0.28)"],
  [0.76, "rgba(12,11,20,0.76)"],
  [1.00, "rgba(28,26,42,0.96)"],
];
// 哑光定向柔光（替代刺眼的塑料/金属中央高光条），随旋转角平滑过渡，90° 对称。
var PACK_SIDE_MATTE_LIGHT_STOPS = [
  [0.00, "rgba(10,10,22,0.18)"],
  [0.34, "rgba(10,10,22,0.03)"],
  [0.50, "rgba(236,232,240,0.06)"],
  [0.66, "rgba(10,10,22,0.03)"],
  [1.00, "rgba(10,10,22,0.18)"],
];
// 侧面柔和斜向箔面高光：一道宽缓斜掠丝光，让 45° 时侧面不与正面深色边缘融在一起，过 90° 连续无跳变。
var PACK_SIDE_FOIL_SHEEN_STOPS = [
  [0.00, "rgba(218,222,250,0)"],
  [0.22, "rgba(218,222,250,0)"],
  [0.37, "rgba(226,230,255,0.18)"],
  [0.46, "rgba(234,238,255,0.24)"],
  [0.57, "rgba(220,224,250,0.09)"],
  [0.74, "rgba(218,222,250,0)"],
  [1.00, "rgba(218,222,250,0)"],
];
// 纵向明暗：顶部微提亮、上下封口肩折微压暗，底部沉入正反面 #100e11 暗底。
var PACK_SIDE_VERT_STOPS = [
  [0.00, "rgba(186,192,222,0.10)"],
  [0.078, "rgba(10,10,22,0.16)"],
  [0.125, "rgba(255,255,255,0.02)"],
  [0.50, "rgba(255,255,255,0.03)"],
  [0.85, "rgba(12,10,20,0.06)"],
  [0.90, "rgba(10,8,16,0.28)"],
  [1.00, "rgba(10,8,14,0.48)"],
];
// 背面翻面倾斜期远侧（左侧 x=0）柔暗弧度过渡：随 sinθ 平滑增减，180° 静止时归零，不改背面美术；
// 缓解背面无侧缘暗角导致的纸封条左侧折口浅灰三角在 135° 外轮廓处的突兀感。
var PACK_BACK_EDGE_STOPS = [
  [0.00, "rgba(14,13,26,0.46)"],
  [0.42, "rgba(14,13,26,0.20)"],
  [1.00, "rgba(14,13,26,0)"],
];
// 封口压纹横条（设计 Y 坐标）：清晰但不脏的热压箔纸凹凸压边触感。
var PACK_TOP_CRIMP_YS = [2.0, 4.75, 7.5, 10.25, 13.0, 15.75, 18.5];
var PACK_BOT_CRIMP_YS = [251.5, 254.25, 257.0, 259.75, 262.5, 265.25, 268.0, 270.75, 273.5];
/** 计算翻面时的刚性正交投影几何：
    侧边始终以 sideMid 对称展开 ±t(y)*sinθ/2，封口处与面片齐平无缝；
    极近 90°（k ∈ [K0, K1]）时面片平滑收拢进薄封口内侧，避免封口漏出孤立色块且全程精确居中、过 90° 零跳变。 */
function packFlipMetrics(rect, flipP) {
  var theta = flipP * Math.PI;
  var s = Math.sin(theta);
  var cosT = Math.cos(theta);
  var k = Math.abs(cosT);
  var front = flipP < 0.5;
  var sgn = front ? 1 : -1;
  var scale = rect.w / packetSurface.WIDTH;
  var hMax = 0.5 * PACK_T_MAX * scale;
  var hSeal = 0.5 * PACK_T_SEAL * scale;
  var halfFace = (rect.w / 2) * k;
  var u = k <= PACK_FLIP_K0 ? 0 : k >= PACK_FLIP_K1 ? 1 : (k - PACK_FLIP_K0) / (PACK_FLIP_K1 - PACK_FLIP_K0);
  var ease = u * u * (3 - 2 * u);
  var protrude = 2 * halfFace * ease;
  var sideMidOffset = -sgn * 0.5 * Math.max(0, hSeal * s + protrude - hMax * s);
  var faceShift = sideMidOffset + sgn * (hSeal * s + protrude - halfFace);
  return {
    theta: theta,
    s: s,
    cosT: cosT,
    k: k,
    front: front,
    sgn: sgn,
    scale: scale,
    hMax: hMax,
    hSeal: hSeal,
    halfFace: halfFace,
    protrude: protrude,
    sideMidOffset: sideMidOffset,
    faceShift: faceShift,
  };
}
/** 翻面时面片中心的水平偏移：让面片+侧边的整体轮廓居中不漂移。 */
function packFlipShift(rect, flipP) {
  return packFlipMetrics(rect, flipP).faceShift;
}
function tracePackFacePath(c, rx, ry, rw, rh, cr) {
  c.beginPath();
  c.moveTo(rx + cr, ry);
  c.lineTo(rx + rw - cr, ry);
  c.quadraticCurveTo(rx + rw, ry, rx + rw, ry + cr);
  c.lineTo(rx + rw, ry + rh - cr);
  c.quadraticCurveTo(rx + rw, ry + rh, rx + rw - cr, ry + rh);
  c.lineTo(rx + cr, ry + rh);
  c.quadraticCurveTo(rx, ry + rh, rx, ry + rh - cr);
  c.lineTo(rx, ry + cr);
  c.quadraticCurveTo(rx, ry, rx + cr, ry);
  c.closePath();
}
/** 翻面时的刚性卡包绘制（选包页与撕包页共用）：先画面片，再画对称剖面侧边。 */
function paintFlippedPacket(c, img, rect, series, flipP, baseOpts) {
  var m = packFlipMetrics(rect, flipP);
  var cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
  // k <= PACK_FLIP_K0 时面片已平滑收拢至薄封口内侧（暴露宽=0），跳过绘制彻底杜绝 90° 附近漏色。
  if (m.k > PACK_FLIP_K0) {
    var pose = baseOpts.pose;
    // 选包页按压拖翻时 hover softTilt 会横向压缩并斜切面片，造成与竖直侧边错位；
    // 翻起初段平滑衰减 rx/ry 到 0，静止（0°/180°）时完整保留 hover 倾斜。
    if (pose && baseOpts.softTilt !== false && m.s > 0 && (pose.rx || pose.ry)) {
      var tiltDamp = 1 - Math.min(1, m.s * 8);
      pose = { rx: pose.rx * tiltDamp, ry: pose.ry * tiltDamp, mx: pose.mx, my: pose.my, glow: pose.glow, reduced: pose.reduced };
    }
    var opts = {
      shadow: baseOpts.shadow,
      pose: pose,
      softTilt: baseOpts.softTilt,
      back: !m.front,
    };
    c.save();
    // 目标中心 (cx + faceShift, cy)，按 k 刚性压扁，再以原中心 (-cx, -cy) 对齐，避免 shift 被误缩为 (1-k)*shift。
    c.translate(cx + m.faceShift, cy);
    c.scale(m.k, 1); // 硬挺的箔袋只转不拉伸：不放大、不晃
    c.translate(-cx, -cy);
    packetSurface.draw(c, img, rect, series, opts);
    // 掠射角柔暗：面片接近侧视时自然沉入阴影（45°/135° 时 <0.4%，不改面片本色）。
    var oneMinusK = 1 - m.k;
    var grazeShade = 0.42 * oneMinusK * oneMinusK * oneMinusK * oneMinusK;
    var backEdgeA = !m.front && m.s > 0.01 ? m.s : 0;
    if (grazeShade > 0.01 || backEdgeA > 0) {
      var rx = rect.x, ry = rect.y, rw = rect.w, rh = rect.h;
      var cr = Math.min(PACK_CORNER_R * m.scale, rw / 2, rh / 2);
      tracePackFacePath(c, rx, ry, rw, rh, cr);
      if (grazeShade > 0.01) {
        c.fillStyle = "rgba(14,14,28," + grazeShade.toFixed(3) + ")";
        c.fill();
      }
      if (backEdgeA > 0) {
        var edgeW = rw * 0.085;
        c.save();
        c.clip();
        c.globalAlpha *= backEdgeA;
        if (typeof draw.getCtx === "function" && c === draw.getCtx() &&
            typeof draw.gradient === "function" && typeof c.translate === "function" && typeof c.scale === "function") {
          c.translate(rx, ry);
          c.scale(edgeW, rh);
          c.fillStyle = draw.gradient(0, 0, 1, 0, PACK_BACK_EDGE_STOPS);
          c.fillRect(0, 0, 1, 1);
        } else if (typeof c.createLinearGradient === "function") {
          fillLinearStops(c, rx, 0, rx + edgeW, 0, PACK_BACK_EDGE_STOPS, rx, ry, edgeW, rh);
        }
        c.restore();
      }
    }
    c.restore();
  }
  drawPackSide(c, rect, flipP, m);
}
/** 批量绘制中央细卡叠槽的多张卡边分层线（细密卡层缝 + 有机横向纸边微纹），零渐变分配。 */
function paintPackCardLayers(c, baseX, spanW, hRatio, yOff) {
  var yTop = yOff + 28 * hRatio;
  var yH = (244 - 28) * hRatio;
  var seamW = 0.015 * spanW;
  var edgeW = 0.014 * spanW;
  var grainDarkH = 0.70 * hRatio;
  var grainLightH = 0.55 * hRatio;
  var i, row, gy;
  c.beginPath();
  for (i = 0; i < PACK_CARD_SEAM_XS.length; i++) {
    c.rect(baseX + PACK_CARD_SEAM_XS[i] * spanW, yTop, seamW, yH);
  }
  c.fillStyle = "rgba(10,9,20,0.58)";
  c.fill();
  c.beginPath();
  for (i = 0; i < PACK_CARD_EDGE_XS.length; i++) {
    c.rect(baseX + PACK_CARD_EDGE_XS[i] * spanW, yTop, edgeW, yH);
  }
  c.fillStyle = "rgba(168,166,180,0.18)";
  c.fill();
  c.beginPath();
  for (i = 0; i < PACK_CARD_GRAIN_ROWS.length; i++) {
    row = PACK_CARD_GRAIN_ROWS[i];
    c.rect(baseX + row[1] * spanW, yOff + row[0] * hRatio, row[2] * spanW, grainDarkH);
  }
  c.fillStyle = "rgba(10,9,20,0.28)";
  c.fill();
  c.beginPath();
  for (i = 0; i < PACK_CARD_GRAIN_ROWS.length; i += 2) {
    row = PACK_CARD_GRAIN_ROWS[i];
    gy = yOff + row[0] * hRatio + grainDarkH;
    c.rect(baseX + row[1] * spanW, gy, row[2] * spanW, grainLightH);
  }
  c.fillStyle = "rgba(176,174,188,0.12)";
  c.fill();
}
/** 批量绘制封口段细密横压纹（暗槽+哑光亮脊），零渐变分配。 */
function paintPackCrimpBand(c, minX, spanX, ys, hRatio, yOff, grooveColor, ridgeColor) {
  var grooveH = 1.15 * hRatio;
  var ridgeH = 1.00 * hRatio;
  var i, y;
  c.beginPath();
  for (i = 0; i < ys.length; i++) {
    y = yOff + ys[i] * hRatio;
    c.rect(minX, y, spanX, grooveH);
  }
  c.fillStyle = grooveColor;
  c.fill();
  c.beginPath();
  for (i = 0; i < ys.length; i++) {
    y = yOff + ys[i] * hRatio + grooveH;
    c.rect(minX, y, spanX, ridgeH);
  }
  c.fillStyle = ridgeColor;
  c.fill();
}
function fillLinearStops(c, x0, y0, x1, y1, stops, rx, ry, rw, rh) {
  var g = c.createLinearGradient(x0, y0, x1, y1);
  for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
  c.fillStyle = g;
  c.fillRect(rx, ry, rw, rh);
}
/** 翻面时卡包的侧边（厚度）：对称扁平封口 + 短肩部 + 长平卡叠平台（带克制不规则微鼓），贯通上下圆角，90° 居中且零跳变。
    哑光箔纸分层质感：装卡区以厚实向内包覆的双侧箔层为主，中央露压暗去饱和细卡叠分层线；封口区热压箔色 + 清晰横压纹。 */
function drawPackSide(c, rect, flipP, m) {
  m = m || packFlipMetrics(rect, flipP);
  var s = m.s;
  if (s < 0.01) return;
  var maxW = 2 * m.hMax * s;
  if (!(maxW > 0.12)) return;
  var cx = rect.x + rect.w / 2;
  var sideMid = cx + m.sideMidOffset;
  var leftX = sideMid - m.hMax * s;
  // 仅在薄封口/肩部下端（与面片重叠不足处）向面片内微压 ≤0.35 设计单位，消除抗锯齿接缝透底；
  // 近 90° 时 protrude 归零，seamTuck 自动归零，保持 90° 精确对称。
  var seamTuck = Math.min(0.35 * m.scale, m.protrude * 0.5) * s;
  var cornerFactor = m.sgn * m.scale * m.k;
  var ys = PACK_SIDE_YS, insets = PACK_CORNER_INSETS;
  var leftNorms = PACK_SIDE_LEFT_NORM, rightNorms = PACK_SIDE_RIGHT_NORM;
  var n = ys.length, i, halfN, ci, px, py, tuck;
  var designH = packetSurface.HEIGHT || 278;
  var hRatio = rect.h / designH;
  var sealHalfNorm = 0.5 * PACK_T_SEAL / PACK_T_MAX;
  var topSealH = PACK_TOP_SEAL_END * hRatio;
  var topShY = topSealH;
  var topShH = (PACK_TOP_CARD_START - PACK_TOP_SEAL_END) * hRatio;
  var botShY = PACK_BOT_CARD_END * hRatio;
  var botShH = (PACK_BOT_SEAL_START - PACK_BOT_CARD_END) * hRatio;
  var botSealY = PACK_BOT_SEAL_START * hRatio;
  var botSealH = (designH - PACK_BOT_SEAL_START) * hRatio;
  var lightOffset = 0.22 * m.cosT;
  var sheenShift = 0.08 * m.cosT;
  var local = typeof draw.getCtx === "function" && c === draw.getCtx() &&
    typeof draw.gradient === "function" && typeof c.translate === "function" && typeof c.scale === "function";
  c.save();
  if (local) {
    // 始终使用正缩放 scale(maxW, 1) 避免负缩放 CTM，全部渐变复用单位缓存（零每帧分配）。
    var invMaxW = 1 / maxW;
    var seamTuckLocal = seamTuck * invMaxW;
    var cornerLocal = cornerFactor * invMaxW;
    var maxCornerLocal = PACK_CORNER_R * Math.abs(cornerLocal);
    var minLocalX = -seamTuckLocal - maxCornerLocal - 0.1;
    var spanLocalX = 1 + 2 * seamTuckLocal + 2 * maxCornerLocal + 0.2;
    c.translate(leftX, rect.y);
    c.scale(maxW, 1);
    c.beginPath();
    for (i = 0; i < n; i++) {
      halfN = leftNorms[i];
      ci = insets[i] * cornerLocal;
      tuck = m.front ? 0 : Math.max(0, seamTuckLocal - (halfN - sealHalfNorm));
      px = 0.5 + ci - halfN - tuck;
      py = ys[i] * hRatio;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    for (i = n - 1; i >= 0; i--) {
      halfN = rightNorms[i];
      ci = insets[i] * cornerLocal;
      tuck = m.front ? Math.max(0, seamTuckLocal - (halfN - sealHalfNorm)) : 0;
      px = 0.5 + ci + halfN + tuck;
      py = ys[i] * hRatio;
      c.lineTo(px, py);
    }
    c.closePath();
    // 1. 装卡区箔包主导三层哑光基底（背面厚箔—中央细暗冷灰卡叠—正面厚箔）
    c.fillStyle = draw.gradient(0, 0, 1, 0, PACK_SIDE_CARD_STOPS);
    c.fill();
    c.clip();
    // 2. 中央细卡叠槽的多张卡边分层线（在封口与肩部遮罩之下，两端自然融进封口）
    paintPackCardLayers(c, 0, 1, hRatio, 0);
    // 3. 上下封口压紧区专用热压箔色（与装卡区明确区分）
    c.fillStyle = draw.gradient(0, 0, 1, 0, PACK_SIDE_TOP_SEAL_STOPS);
    c.fillRect(minLocalX, 0, spanLocalX, topSealH + 0.5);
    c.fillStyle = draw.gradient(0, 0, 1, 0, PACK_SIDE_BOT_SEAL_STOPS);
    c.fillRect(minLocalX, botSealY - 0.5, spanLocalX, botSealH + 0.5);
    // 4. 短肩部过渡（封口压边经折痕暗线平滑露出卡叠层）
    c.save();
    c.translate(0, topShY);
    c.scale(1, topShH);
    c.fillStyle = draw.gradient(0, 0, 0, 1, PACK_SIDE_TOP_SHOULDER_STOPS);
    c.fillRect(minLocalX, 0, spanLocalX, 1);
    c.restore();
    c.save();
    c.translate(0, botShY);
    c.scale(1, botShH);
    c.fillStyle = draw.gradient(0, 0, 0, 1, PACK_SIDE_BOT_SHOULDER_STOPS);
    c.fillRect(minLocalX, 0, spanLocalX, 1);
    c.restore();
    // 5. 上下封口横压纹（收紧明暗对比，保持克制热压凹凸质感）
    paintPackCrimpBand(c, minLocalX, spanLocalX, PACK_TOP_CRIMP_YS, hRatio, 0, "rgba(10,8,22,0.50)", "rgba(206,208,236,0.26)");
    paintPackCrimpBand(c, minLocalX, spanLocalX, PACK_BOT_CRIMP_YS, hRatio, 0, "rgba(4,3,10,0.54)", "rgba(170,168,202,0.24)");
    // 6. 随旋转角平滑过渡的哑光柔光 + 一道柔和斜向箔面高光
    c.save();
    c.translate(lightOffset, 0);
    c.fillStyle = draw.gradient(0, 0, 1, 0, PACK_SIDE_MATTE_LIGHT_STOPS);
    c.fillRect(minLocalX - lightOffset, 0, spanLocalX, rect.h);
    c.restore();
    c.save();
    c.translate(0, sheenShift * rect.h);
    c.scale(1, rect.h);
    c.fillStyle = draw.gradient(0, 0, 0.14, 1, PACK_SIDE_FOIL_SHEEN_STOPS);
    c.fillRect(minLocalX, -sheenShift, spanLocalX, 1);
    c.restore();
    // 7. 纵向明暗衔接顶底
    c.scale(1, rect.h);
    c.fillStyle = draw.gradient(0, 0, 0, 1, PACK_SIDE_VERT_STOPS);
    c.fillRect(minLocalX, 0, spanLocalX, 1);
  } else {
    var edgeScale = s * m.scale;
    var sealHalf = 0.5 * PACK_T_SEAL;
    var padX = PACK_CORNER_R * Math.abs(cornerFactor) + seamTuck + 1;
    var minX = leftX - padX;
    var spanX = maxW + 2 * padX;
    c.beginPath();
    for (i = 0; i < n; i++) {
      tuck = m.front ? 0 : Math.max(0, seamTuck - (PACK_SIDE_LEFT_HALF[i] - sealHalf) * edgeScale);
      px = sideMid + insets[i] * cornerFactor - PACK_SIDE_LEFT_HALF[i] * edgeScale - tuck;
      py = rect.y + ys[i] * hRatio;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    for (i = n - 1; i >= 0; i--) {
      tuck = m.front ? Math.max(0, seamTuck - (PACK_SIDE_RIGHT_HALF[i] - sealHalf) * edgeScale) : 0;
      px = sideMid + insets[i] * cornerFactor + PACK_SIDE_RIGHT_HALF[i] * edgeScale + tuck;
      py = rect.y + ys[i] * hRatio;
      c.lineTo(px, py);
    }
    c.closePath();
    var grad = c.createLinearGradient(leftX, 0, leftX + maxW, 0);
    for (i = 0; i < PACK_SIDE_CARD_STOPS.length; i++) {
      grad.addColorStop(PACK_SIDE_CARD_STOPS[i][0], PACK_SIDE_CARD_STOPS[i][1]);
    }
    c.fillStyle = grad;
    c.fill();
    c.clip();
    paintPackCardLayers(c, leftX, maxW, hRatio, rect.y);
    fillLinearStops(c, leftX, 0, leftX + maxW, 0, PACK_SIDE_TOP_SEAL_STOPS, minX, rect.y, spanX, topSealH + 0.5);
    fillLinearStops(c, leftX, 0, leftX + maxW, 0, PACK_SIDE_BOT_SEAL_STOPS, minX, rect.y + botSealY - 0.5, spanX, botSealH + 0.5);
    fillLinearStops(c, 0, rect.y + topShY, 0, rect.y + topShY + topShH, PACK_SIDE_TOP_SHOULDER_STOPS, minX, rect.y + topShY, spanX, topShH);
    fillLinearStops(c, 0, rect.y + botShY, 0, rect.y + botShY + botShH, PACK_SIDE_BOT_SHOULDER_STOPS, minX, rect.y + botShY, spanX, botShH);
    paintPackCrimpBand(c, minX, spanX, PACK_TOP_CRIMP_YS, hRatio, rect.y, "rgba(10,8,22,0.50)", "rgba(206,208,236,0.26)");
    paintPackCrimpBand(c, minX, spanX, PACK_BOT_CRIMP_YS, hRatio, rect.y, "rgba(4,3,10,0.54)", "rgba(170,168,202,0.24)");
    fillLinearStops(c, leftX + lightOffset * maxW, 0, leftX + (1 + lightOffset) * maxW, 0, PACK_SIDE_MATTE_LIGHT_STOPS, minX, rect.y, spanX, rect.h);
    if (typeof c.translate === "function" && typeof c.scale === "function") {
      c.save();
      c.translate(leftX, rect.y + sheenShift * rect.h);
      c.scale(maxW, rect.h);
      fillLinearStops(c, 0, 0, 0.14, 1, PACK_SIDE_FOIL_SHEEN_STOPS, (minX - leftX) / maxW, -sheenShift, spanX / maxW, 1);
      c.restore();
    } else {
      fillLinearStops(c, leftX, rect.y + sheenShift * rect.h, leftX + maxW, rect.y + (1 + sheenShift) * rect.h, PACK_SIDE_FOIL_SHEEN_STOPS, minX, rect.y, spanX, rect.h);
    }
    fillLinearStops(c, 0, rect.y, 0, rect.y + rect.h, PACK_SIDE_VERT_STOPS, minX, rect.y, spanX, rect.h);
  }
  c.restore();
}
/** 卡包翻面进度：0=正面，1=背面（封条）；没有翻面记录就是正面 */
function packFlipOf(anim) {
  if (!anim) return 0;
  if (anim.flipP != null) return anim.flipP; // 拖着翻面：进度跟着手指走
  if (!anim.flipAt) return anim.flipTo || 0;
  if (packMotion.reduced()) return anim.flipTo || 0;
  return animation.tween(anim.flipFrom || 0, anim.flipTo || 0, anim.flipAt, pack.PACK_FLIP_MS, "outCubic");
}

function ringMotionReduced() {
  return packMotion.reduced();
}

function flipOf(state, roleId) {
  var at = (state.pickedAt || {})[roleId];
  if (!at) return 1;
  return animation.tween(0, 1, at, pack.FLIP_MS, "inOutCubic");
}

var CARD_SHADOW_STOPS = [
  [0, "rgba(0,0,0,0.34)"], [0.30, "rgba(0,0,0,0.16)"],
  [0.65, "rgba(0,0,0,0.05)"], [1, "rgba(0,0,0,0)"],
];

/** 卡底的柔和接触阴影：侧转时收窄，远处更淡，始终保持扁椭圆。 */
function cardShadow(slot, w, h, shadow) {
  var c = draw.getCtx();
  if (!shadow) return;
  var rx = w * slot.wscale * 0.46;
  var ry = Math.min(10 * slot.scale, rx * 0.24);
  if (rx <= 0 || ry <= 0) return;
  // 漂得越高，影子越淡：浮起来才有离地感。
  var lift = slot.bob ? Math.max(0, -slot.bob) / pack.RING.bob : 0;
  c.save();
  c.globalAlpha *= (0.10 + pack.clamp01(slot.depth) * 0.22) * (1 - lift * 0.4);
  c.translate(slot.x, slot.y + h / 2);
  c.scale(rx, ry);
  c.fillStyle = shadow;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

function renderRing(vp, state, anim) {
  var zones = [];
  var top = layout.contentTop(vp);
  var s = pack.seriesOf(anim.series);
  var list = ringOf(state, top);
  var c = draw.getCtx();
  var reduced = packMotion.reduced();
  var picked = state.picked || [];
  var shadowGrad = typeof c.createRadialGradient === "function" && typeof draw.radialGradient === "function"
    ? draw.radialGradient(0, 0, 0, 0, 0, 1, CARD_SHADOW_STOPS)
    : null;

  draw.text("左右拨一拨，看中哪张点哪张", W / 2, top + 8, {
    size: 12,
    color: theme.bodyBright,
    align: "center",
  });

  for (var idx = 0; idx < list.length; idx++) {
    var slot = list[idx];
    var role = state.offer[slot.i];
    if (!role) continue;
    var on = picked.indexOf(role.id) >= 0;
    var cw = slot.w * slot.scale * slot.wscale;
    var ch = slot.h * slot.scale;

    cardShadow(slot, slot.w * slot.scale, ch, shadowGrad);

    // 卡一律正立，不跟着环歪着摆 —— 长方形就该是长方形。
    // 「转过去」靠横向压扁（wscale）表现，不用真旋转。
    c.save();
    c.translate(slot.x, slot.y);
    c.globalAlpha *= slot.alpha == null ? 1 : slot.alpha;

    if (on) {
      // 过中点才换面，翻开前仍只画卡背。
      var p = flipOf(state, role.id);
      var side = Math.sin(p * Math.PI);
      var k = Math.max(0.015, Math.abs(Math.cos(p * Math.PI)));
      var pop = reduced ? 1 : 1 + side * side * 0.035;
      c.save();
      c.scale(k, pop);
      if (p < 0.5) {
        cardBack(-cw / 2, -ch / 2, cw, ch, 14, s, 1);
      } else {
        cardFace(-cw / 2, -ch / 2, cw, ch, 14, role, {
          scale: slot.scale,
          border: theme.gold,
          borderWidth: 2,
          emojiSize: 62,
          nameSize: 22,
          taglineSize: 11,
        });
      }
      if (!reduced && side > 1e-4) {
        // 侧对镜头时压暗，像有厚度的牌转过去；遮罩只盖当前卡片。
        var left = -cw / 2, right = cw / 2, upper = -ch / 2, lower = ch / 2;
        var radius = Math.min(14, cw / 2, ch / 2);
        c.beginPath();
        c.moveTo(left + radius, upper);
        c.lineTo(right - radius, upper);
        c.quadraticCurveTo(right, upper, right, upper + radius);
        c.lineTo(right, lower - radius);
        c.quadraticCurveTo(right, lower, right - radius, lower);
        c.lineTo(left + radius, lower);
        c.quadraticCurveTo(left, lower, left, lower - radius);
        c.lineTo(left, upper + radius);
        c.quadraticCurveTo(left, upper, left + radius, upper);
        c.closePath();
        c.fillStyle = "rgba(12,18,30," + (0.22 * side * side) + ")";
        c.fill();
      }
      c.restore();
      if (!reduced && side > 0.05) {
        // 不随横向压缩变细，侧向保留一条克制的薄边。
        c.save();
        c.strokeStyle = "rgba(255,239,205," + (0.18 * Math.pow(side, 8)) + ")";
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(0, -ch * pop * 0.43);
        c.lineTo(0, ch * pop * 0.43);
        c.stroke();
        c.restore();
      }
      var pickedAt = state.pickedAt && state.pickedAt[role.id];
      if (pickedAt) {
        effects.burst({ x: -cw / 2, y: -ch / 2, w: cw, h: ch },
          animation.progress(pickedAt + pack.FLIP_MS / 2, 660),
          role.accent || theme.gold, slot.i + 1, 10);
      }
    } else {
      cardBack(-cw / 2, -ch / 2, cw, ch, 14, s, 1);
    }
    c.restore();

  }

  // 拖动提示：环下方一对箭头，暗示「可以左右拨」。
  // 要排在正前方那张的下边缘之外 —— 那张牌的最低点比环心低 ry + cardH/2。
  // 注意：这里只显示「第 N / 9 张」位置，不显示正前方那张的人物名；
  // 抽卡是盲抽，名字要等点开翻面之后才揭晓，提前露名就剧透了。
  var hintY = Math.min(top + pack.RING.cyOff + pack.RING.ry + pack.RING.cardH / 2 + 26, layout.contentBottom(vp) - 36);
  var front = list[list.length - 1];
  var frontRole = front && state.offer[front.i];
  if (frontRole) {
    // A short viewport keeps the caption readable above navigation without moving the ring.
    if (hintY < front.y + front.h * front.scale / 2 + 18) {
      fillRound(PAD, hintY - 21, layout.innerW(), 48, 12, theme.bg);
    }
    draw.text("第 " + (front.i + 1) + " / " + state.offer.length + " 张", W / 2, hintY, {
      size: 10.5, color: theme.muted, align: "center",
    });
  }
  var chevY = hintY - 3.5;
  c.save();
  c.globalAlpha *= 0.22;
  c.strokeStyle = theme.faint;
  c.lineWidth = 1.1;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.beginPath();
  c.moveTo(W / 2 - 48, chevY - 3.5);
  c.lineTo(W / 2 - 53, chevY);
  c.lineTo(W / 2 - 48, chevY + 3.5);
  c.moveTo(W / 2 + 48, chevY - 3.5);
  c.lineTo(W / 2 + 53, chevY);
  c.lineTo(W / 2 + 48, chevY + 3.5);
  c.stroke();
  c.restore();

  return { zones: zones, contentH: layout.contentH(vp), ring: list };
}

// TOP_POSE_BEGIN
/** 飞起姿态：位置与尺寸共用 outCubic 进度，叠一条抬升弧线，终点精确。 */
function topPose(start, dst, targetTop, at, time, reduced) {
  if (time == null) time = now();
  var p = Math.max(0, Math.min(1, (time - at) / pack.TOP_MS));
  var u = 1 - Math.pow(1 - p, 3);
  var endX = dst.x + dst.w / 2;
  var endY = targetTop + dst.y + dst.h / 2;
  var dx = endX - start.x;
  var dy = endY - start.y;
  // 目标在上方时限制弧高，保证 y 不越过落点再返回。
  var height = reduced ? 0 : Math.min(28, Math.abs(dy) * 0.24);
  var lift = 4 * u * (1 - u) * height;
  var tilt = reduced ? 0 :
    (dx < 0 ? -1 : dx > 0 ? 1 : 0) * 0.025 * Math.sin(Math.PI * u);
  // 明确返回精确终值，避免 sin(π) 和插值舍入残差。
  if (p >= 1) return { x: endX, y: endY, w: dst.w, h: dst.h, tilt: 0 };
  var startW = start.w * start.scale * start.wscale;
  var startH = start.h * start.scale;
  return {
    x: start.x + dx * u,
    y: start.y + dy * u - lift,
    w: startW + (dst.w - startW) * u,
    h: startH + (dst.h - startH) * u,
    tilt: tilt,
  };
}
// TOP_POSE_END

var revealTargetScratch = { available: 0, cx: W / 2, cy: 0, w: 0, h: 0 };
var topDstScratch = { x: 0, y: 0, w: 0, h: 0 };

/** 翻卡飞行终点与揭晓聚焦共用同一中央几何，保证单向飞向中央并持续放大。 */
function revealLayout(vp, top) {
  var available = layout.contentH(vp);
  var height = Math.min(270, available * 0.58);
  var width = height * 2 / 3;
  revealTargetScratch.available = available;
  revealTargetScratch.cx = W / 2;
  revealTargetScratch.cy = top + available * 0.42;
  revealTargetScratch.w = width;
  revealTargetScratch.h = height;
  return revealTargetScratch;
}

/** 单张飞起：翻开的牌单向飞向中央并放大，其余 8 张柔退淡出，随后自动确认。 */
function renderTop(vp, state, anim) {
  // 翻面完成之前继续画整个环，不能把等待时间画成一张静止的卡背。
  if (now() < anim.at) return renderRing(vp, state, anim);
  var top = layout.contentTop(vp);
  var c = draw.getCtx();
  var s = pack.seriesOf(anim.series);
  var picked = pickedRolesOf(state);
  var pickedIds = state.picked || [];
  // 冻结起飞位置，飞行过程中不再跟随环的漂浮重新算起点。
  var list = ringOf(state, top, anim.at);
  var from = {};
  for (var li = 0; li < list.length; li++) {
    var slotRole = state.offer[list[li].i];
    if (slotRole) from[slotRole.id] = list[li];
  }
  var flightTime = now();
  var reduced = packMotion.reduced();
  var target = revealLayout(vp, top);

  // 其余 8 张平滑淡出并轻退，不再同帧瞬间消失。
  var othersOut = animation.easing.outCubic(animation.progress(anim.at, pack.TOP_MS * 0.55, flightTime));
  if (othersOut < 0.998) {
    var scaleDown = reduced ? 1 : 1 - 0.08 * othersOut;
    var baseAlpha = c.globalAlpha;
    for (var oi = 0; oi < list.length; oi++) {
      var oslot = list[oi];
      var orole = state.offer[oslot.i];
      if (!orole || pickedIds.indexOf(orole.id) >= 0) continue;
      var oAlpha = (oslot.alpha == null ? 1 : oslot.alpha) * (1 - othersOut);
      if (oAlpha <= 0.002) continue;
      var ocw = oslot.w * oslot.scale * oslot.wscale;
      var och = oslot.h * oslot.scale;
      var ox = reduced ? 0 : (oslot.x - W / 2) * 0.10 * othersOut;
      var oy = reduced ? 0 : 12 * othersOut;
      c.save();
      c.translate(oslot.x + ox, oslot.y + oy);
      if (scaleDown !== 1) c.scale(scaleDown, scaleDown);
      c.globalAlpha = baseAlpha * oAlpha;
      cardBack(-ocw / 2, -och / 2, ocw, och, 14, s, 1);
      c.restore();
    }
  }

  // 「就这张了」随卡牌升起渐入，临近落定淡出，顺滑交接揭晓页标题。
  var labelIn = animation.tween(0, 1, anim.at + 40, 180, "outCubic", flightTime);
  var labelOut = animation.tween(1, 0, anim.at + pack.TOP_MS - 140, 140, "inOutCubic", flightTime);
  var labelAlpha = labelIn * labelOut;
  if (labelAlpha > 0.01) {
    var labelY = Math.max(top + 14, target.cy - target.h / 2 - 22);
    draw.text("就这张了", W / 2, labelY, {
      size: 12, color: theme.muted, align: "center", alpha: labelAlpha,
    });
  }

  // 目标落位在中央揭晓位（0.96 倍），交接揭晓时继续微放大至 1.00，全程单向放大不折返。
  var dstW = target.w * 0.96;
  var dstH = target.h * 0.96;
  topDstScratch.x = target.cx - dstW / 2;
  topDstScratch.y = (target.cy - top) - dstH / 2;
  topDstScratch.w = dstW;
  topDstScratch.h = dstH;

  for (var pi = 0; pi < picked.length; pi++) {
    var role = picked[pi];
    var start = from[role.id] || { x: W / 2, y: top + 220, w: pack.RING.cardW, h: pack.RING.cardH, scale: 0.9, wscale: 1 };
    var pose = topPose(start, topDstScratch, top, anim.at, flightTime, reduced);
    var accent = role.accent || theme.gold;
    c.save();
    c.translate(pose.x, pose.y);
    if (pose.tilt) c.rotate(pose.tilt);
    c.scale(pose.w / target.w, pose.h / target.h);
    // 与揭晓页共用卡面排版规格，交接零字号/描边跳变。
    cardFace(-target.w / 2, -target.h / 2, target.w, target.h, 16, role, {
      emojiSize: 64, nameSize: 24, taglineSize: 11, border: accent, borderWidth: 2,
    });
    c.restore();
  }
  return { zones: [], contentH: layout.pickContentH(), done: animation.progress(anim.at, pack.TOP_MS) >= 1 };
}

/* ---------------- 阶段五：落定揭晓 ---------------- */

function splitCenteredLines(text, maxW, size, maxLines) {
  var str = String(text || "");
  if (!str) return [];
  var measure = typeof draw.measure === "function"
    ? function (s) { return draw.measure(s, size); }
    : function (s) { return Array.from(s).length * size; };
  var glyphs = Array.from(str);
  var lines = [];
  var line = "";
  for (var i = 0; i < glyphs.length; i++) {
    var ch = glyphs[i];
    if (ch === "\n") { lines.push(line); line = ""; continue; }
    if (line && measure(line + ch) > maxW) {
      if (/[，。、；：！？）》】」』]/.test(ch)) {
        var chars = Array.from(line);
        if (chars.length > 1) {
          var last = chars.pop();
          lines.push(chars.join(""));
          line = last + ch;
        } else {
          lines.push(line);
          line = ch;
        }
      } else {
        lines.push(line);
        line = ch;
      }
    } else {
      line += ch;
    }
  }
  if (line) lines.push(line);
  if (maxLines && lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
  }
  return lines;
}

function renderReveal(vp, state, anim) {
  var c = draw.getCtx();
  var role = state.draw.role;
  var top = layout.contentTop(vp);
  var target = revealLayout(vp, top);
  var available = target.available;
  var width = target.w;
  var height = target.h;
  var curve = "outCubic";
  var x = target.cx;
  var y = target.cy;
  var w = animation.tween(width * 0.96, width, anim.at, pack.REVEAL_FOCUS_MS, curve);
  var h = animation.tween(height * 0.96, height, anim.at, pack.REVEAL_FOCUS_MS, curve);
  var fade = animation.tween(1, 0, anim.at + pack.REVEAL_MS - 180, 180, "inOutCubic");
  var titleIn = animation.tween(0, 1, anim.at, 220, "outCubic");
  var rect = { x: x - w / 2, y: y - h / 2, w: w, h: h, r: 16 };
  var accent = role.accent || theme.gold;

  c.save();
  c.beginPath();
  c.rect(0, 0, W, layout.contentBottom(vp));
  c.clip();
  c.globalAlpha *= fade;
  c.fillStyle = theme.bg;
  c.fillRect(0, 0, W, layout.contentBottom(vp));
  var pagPainted = pagReveal.paint(c, anim, role, { x: x, y: y, w: w, h: h }, animation.progress(anim.at, pack.REVEAL_MS));
  if (!pagPainted) {
    effects.halo(rect, accent, animation.tween(0, 1, anim.at, 300));
    c.save();
    c.translate(x, y);
    c.scale(w / width, h / height);
    cardFace(-width / 2, -height / 2, width, height, 16, role, {
      emojiSize: 64, nameSize: 24, taglineSize: 11, border: accent, borderWidth: 2,
    });
    c.restore();
    effects.sweep(rect, animation.progress(anim.at + 220, 500));
    effects.burst(rect, animation.progress(anim.at + 100, 820), accent, (role.id || "").length + 1);
  }
  var cardBottom = y + height / 2;
  var titleY = Math.max(cardBottom + 26, top + available * 0.73);
  draw.text("今天你是" + role.name, W / 2, titleY, {
    size: 17, weight: "600", serif: true, color: theme.text, align: "center",
    alpha: fade * titleIn,
  });
  var revealQuote = roleLines.revealOf(role);
  var quoteBottom = titleY;
  if (revealQuote) {
    var quoteIn = animation.tween(0, 1, anim.at + 70, 220, "outCubic");
    var qSize = 12;
    var qLines = splitCenteredLines(revealQuote, W - PAD * 2 - 12, qSize, 2);
    var qStartY = titleY + 23;
    for (var qi = 0; qi < qLines.length; qi++) {
      draw.text(qLines[qi], W / 2, qStartY + qi * 17, {
        size: qSize, color: theme.body, align: "center",
        alpha: fade * quoteIn,
      });
    }
    quoteBottom = qStartY + (qLines.length - 1) * 17;
  }
  var continueY = Math.min(top + available - 14, Math.max(quoteBottom + 22, top + available * 0.89));
  draw.text("点一下，开始今天", W / 2, continueY, {
    size: 11, color: theme.muted, align: "center",
    alpha: fade * animation.tween(0, 1, anim.at + pack.REVEAL_FOCUS_MS, 180),
  });
  c.restore();
  return {
    zones: [{ id: "reveal", rect: { x: 0, y: top, w: W, h: available } }],
    contentH: available,
  };
}

/* ---------------- 入口 ---------------- */

/** 按阶段画，返回 { zones, contentH, done } */
function render(vp, state) {
  var anim = state.anim || {};
  var kind = anim.kind || "pack";
  if (kind === "reveal" && state.draw) return renderReveal(vp, state, anim);
  if (!state.offer || !state.offer.length) {
    return { zones: [], contentH: layout.contentH(vp) };
  }
  if (kind === "opening") return renderOpening(vp, state, anim);
  if (kind === "tear") return renderTear(vp, state, anim);
  if (kind === "tearFinish") return renderTearFinish(vp, state, anim);
  if (kind === "ring") return renderRing(vp, state, anim);
  if (kind === "top") return renderTop(vp, state, anim);
  return renderSeriesPick(vp, state);
}

/** 过场还在动吗（需要连续出帧） */
function busy(state) {
  var anim = state.anim || {};
  if (anim.kind === "opening") return since(anim) < pack.OPEN_MS;
  if (anim.kind === "tear") {
    if (anim.flipAt && now() - anim.flipAt < pack.PACK_FLIP_MS) return true;
    if (packMotion.busy(anim.series)) return true;
    // 撕开等玩家划；但撕通之后那条纸还在翻落飘走，这一段要连着出帧
    return Boolean(anim.doneAt) && now() - anim.doneAt < Math.max(pack.TEAR_FINISH_MS, TEAR_STRIP_FLY_MS);
  }
  if (anim.kind === "tearFinish") return now() - anim.doneAt < Math.max(anim.finishMs || 0, TEAR_STRIP_FLY_MS);
  if (anim.kind === "reveal") return since(anim) < pack.REVEAL_MS;
  if (anim.kind === "ring") {
    // 滑行中要出帧推进惯性；刚打开减弱动效时也要出帧让 store 清理残余速度。
    if (state.ringMotion && state.ringMotion.sliding) return true;
    // 漂浮摇摆一直动，要连着出帧；不然浮动只在拖动/点选时才跳一格，看着又卡又僵。
    // 减弱动效下才停（翻面和点选的余波仍要出帧）。
    if (!packMotion.reduced()) return true;
    var pickedAt = state.pickedAt || {};
    var t = now();
    var flipEnd = Math.max(pack.FLIP_MS, pack.FLIP_MS / 2 + 660);
    for (var id in pickedAt) {
      if (t - pickedAt[id] < flipEnd) return true;
    }
    return false;
  }
  if (anim.kind === "top") return since(anim) < pack.TOP_MS;
  if (anim.kind === "pack") { if (anim.flipAt && now() - anim.flipAt < pack.PACK_FLIP_MS) return true; return !packMotion.reduced() || packMotion.busy(); } // 呼吸动画
  return false;
}

/** 环形里点中了哪张（没有就返回空） */
function hitRing(vp, state, x, y) {
  var anim = state.anim || {};
  if (anim.kind !== "ring" || !state.offer || !state.offer.length) return "";
  var top = layout.contentTop(vp);
  var list = ringOf(state, top);
  // 命中按绘制顺序的逆序找（近的优先）；不跳过已翻开的牌，确认失败回到环上后可点它重试。
  for (var i = list.length - 1; i >= 0; i--) {
    var slot = list[i];
    var role = state.offer[slot.i];
    if (!role) continue;
    var cw = slot.w * slot.scale;
    var ch = slot.h * slot.scale;
    if (pack.hitCard({ x: slot.x, y: slot.y, rot: 0, w: cw, h: ch, scale: 1, wscale: slot.wscale }, x, y)) {
      return role.id;
    }
  }
  return "";
}

/** 某张牌现在在屏幕上的中心点（测试和小游戏里都用得上） */
function pointOf(vp, state, roleId) {
  if (!state.offer || !state.offer.length) return null;
  var top = layout.contentTop(vp);
  var list = ringOf(state, top);
  for (var i = 0; i < list.length; i++) {
    var role = state.offer[list[i].i];
    if (role && role.id === roleId) return { x: list[i].x, y: list[i].y };
  }
  return null;
}

function hover(vp,state,x,y) {
  packMotion.leave();
  if(state.tab!=="today" || state.draw || !state.anim) return false;
  var kind=state.anim.kind,rect,id;
  if(kind==="pack") {
    for(var i=0;i<pack.SERIES.length;i++) {var r=seriesRect(vp,i,now());if(x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h) {rect=r;id=pack.SERIES[i].id;break;}}
  } else if(kind==="tear") {rect=pack.tearRect(layout.contentTop(vp),vp);id=state.anim.series;}
  if(rect&&x>=rect.x&&x<=rect.x+rect.w&&y>=rect.y&&y<=rect.y+rect.h) packMotion.move(id,x,y,rect);
  return kind==="pack" || kind==="tear";
}
module.exports = {
  hover:hover,
  leave:packMotion.leave,
  resetMotion:packMotion.reset,
  render: render,
  busy: busy,
  hitRing: hitRing,
  pointOf: pointOf,
  spinOf: spinOf,
  ringMotionReduced: ringMotionReduced,
  tearStripPose: tearStripPose,
  TEAR_STRIP_FLY_MS: TEAR_STRIP_FLY_MS,
  TEAR_SWIPE: pack.TEAR_SWIPE,
  TEAR_FINISH_MS: pack.TEAR_FINISH_MS,
  TOP_MS: pack.TOP_MS,
};
