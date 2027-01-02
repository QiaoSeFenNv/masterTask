/**
 * 开卡包的过场。
 *
 * 现在只有一个「每日角色」卡包，一个槽位，
 * 纯粹是外观展示，不影响抽到谁。
 *
 * 这里只放几何、时序、命中这类纯计算，用户的选择存在 store 里。
 */

var animation = require("./animation.js");
var env = require('./env.js');
var layout = require("./layout.js");
var packetSurface = require("./packet-surface.js");

var SERIES = [
  {
    id: "joy",
    name: "每日角色",
    desc: "希腊神话 · 抽一张角色，今天扮演这个角色",
    top: "#d8f0f8",
    mid: "#7ec4de",
    bottom: "#2a6f96",
    accent: "#e8c468",
  },
];

function seriesOf(id) {
  for (var i = 0; i < SERIES.length; i++) {
    if (SERIES[i].id === id) return SERIES[i];
  }
  return SERIES[0];
}

/* ---------------- 时序 ---------------- */

var OPEN_MS = 480; // 卡包放大移动到撕包位置
var TEAR_SWIPE = 150; // 仅兼容旧工具的导出值，实际阈值由 tearRect 宽度与 packFlow.TEAR_RATIO 计算
var TEAR_FINISH_MS = 480; // 撕通之后，上半条飘走的时长
var TOP_MS = 620; // 翻开的卡飞到中央揭晓起点的时长
var FLIP_MS = 420; // 圆环中单张卡翻开
var PACK_FLIP_MS = 340; // 卡包翻面：硬挺的箔袋，翻得干脆，不拉伸不弹
var REVEAL_MS = 2400; // 落定后的聚焦揭晓
var REVEAL_FOCUS_MS = 380; // 聚焦完成后可点击继续

/* ---------------- 环 ---------------- */

/** 环的几何（设计稿单位，相对内容区顶部） */
var RING = {
  cx: 187.5,
  cyOff: 270, // 环心离内容区顶部的距离（ry 很小，基本就是正前方那张的纵向中心）
  rx: 160, // 环在屏幕上的横向半径：再大 ±36° 那两张就整个跑到正面牌外面去了
  ry: 16, // 纵向半径：压扁后后排卡顶部完全藏在前排之后，避免露出一截半透明灰帽
  camK: 3.5, // 透视强度，越大越接近正交（远近差越小）
  bob: 5.5, // 上下漂浮的幅度
  wMin: 0.42, // 转到正侧面时保留清晰卡宽，减轻两侧压扁感
  cardW: 140,
  cardH: 210,
};

/**
 * 把九张牌摆成一圈——立着的轮盘／旋转木马，不是摊平的椭圆。
 *
 * a = 0 在正前方，a = π 在正后方。卡片「立」在圆周上、法线朝外：
 *   - 位置：横向 sin(a)·rx，纵向 cos(a)·ry，投影出来就是那个椭圆环
 *   - 大小：近大远小，正前方最大、正后方约四成
 *   - 宽窄：侧着看被压扁（cos a），转到侧面只剩一条薄边
 *   - 明暗：后面的压暗，再叠一层按相位错开的上下漂浮
 *
 * 画家排序：远的先画，正前方那张最后画、盖在最上面。
 * ry 和 camK 是照着「正前方那张把后面全挡住」调的：后方的牌缩得够小、
 * 又只上下错开 ±ry，落进正前方那张的矩形里就看不见了，
 * 只在左右两侧露出一角，一眼才只有一张是完整的。
 * 卡片一律正立（rot 恒为 0），矩形不会被转成歪斜的菱形。
 */
function compareDepth(p, q) {
  return p.depth - q.depth;
}

function ring(n, spin, top, tms) {
  if (!n || n <= 0) return [];
  var t = tms == null ? animation.now() : tms;
  var tPhase = t / 680;
  var baseSpin = spin || 0;
  var cy = top + RING.cyOff;
  var stepA = (Math.PI * 2) / n; // 每张牌占的角度
  var kNear = RING.camK / (RING.camK - 1); // 正前方那张的透视放大率
  var out = [];

  for (var i = 0; i < n; i++) {
    var a = i * stepA + baseSpin;
    var sa = Math.sin(a);
    var ca = Math.cos(a); // 1 = 正前方，-1 = 正后方

    // 近大远小：把卡片投到相机前方，按距离缩小
    var k = RING.camK / (RING.camK - ca);
    var scale = k / kNear; // 1 .. (camK-1)/(camK+1)

    // 侧着看就压扁；给个下限，免得在 90° 处彻底消失成一条线
    var wscale = Math.max(RING.wMin, Math.abs(ca));

    // 漂浮：一圈刚好一个波，相位按环的角度步进（stepA），波峰依次经过每张牌，
    // 看着就是一波一波有序地传过去；之前用 1.9 错开，相位绕一圈对不上，忽上忽下像乱抖。
    var front = (ca + 1) / 2; // 0 = 最后面，1 = 正前方
    var bob = Math.sin(tPhase + i * stepA) * RING.bob * (0.35 + 0.65 * front);

    out.push({
      i: i,
      a: a,
      x: RING.cx + sa * RING.rx,
      y: cy + ca * RING.ry + bob,
      scale: scale,
      wscale: wscale,
      alpha: 0.52 + 0.48 * front,
      depth: front,
      rot: 0,
      bob: bob,
      w: RING.cardW,
      h: RING.cardH,
    });
  }

  // 远的先画，正前方那张最后画、盖在最上面
  out.sort(compareDepth);
  return out;
}

/** 点是否落在某张（可能旋转、缩放的）卡上 */
function hitCard(card, px, py) {
  var dx = px - card.x;
  var dy = py - card.y;
  var lx, ly;
  if (card.rot === 0) {
    lx = dx;
    ly = dy;
  } else {
    var c = Math.cos(-card.rot);
    var s = Math.sin(-card.rot);
    lx = dx * c - dy * s;
    ly = dx * s + dy * c;
  }
  var ws = card.wscale == null ? 1 : card.wscale;
  return Math.abs(lx) <= (card.w * card.scale * ws) / 2 && Math.abs(ly) <= (card.h * card.scale) / 2;
}

/* ---------------- 缓动 ---------------- */

// 保留几何模块原有调用名，统一实现来自动画工具。
var clamp01 = animation.clamp01;
var easeOut = animation.easing.outCubic;
var easeBack = animation.easing.outBack;

/* ---------------- 共享 3D 拖翻状态机（卡包选包页 & 图鉴详情大卡共用） ---------------- */

var DRAG_FLIP_THRESHOLD = 6; // 横/纵方向判定死区（设计稿单位，与选包页一致）

/**
 * 方向判定：横向为主（|dx| >= |dy| 且 |dx| > threshold）接管 3D 拖翻；
 * 纵向为主（|dy| > |dx| 且 |dy| > threshold）放行页面/弹层滚动；
 * 未越过死区返回 ""，保持点击与长按互不冲突。
 */
function classifyDragAxis(dx, dy, threshold) {
  var th = threshold != null ? threshold : DRAG_FLIP_THRESHOLD;
  var ax = Math.abs(dx || 0);
  var ay = Math.abs(dy || 0);
  if (ax <= th && ay <= th) return "";
  return ax >= ay ? "x" : "y";
}

function createFlipState() {
  return {
    flipP: null,
    flipDragFrom: null,
    flipBase: 0,
    flipDir: 1,
    flipFrom: 0,
    flipTo: 0,
    flipAt: 0,
    flipMs: PACK_FLIP_MS,
    flipAnimating: false,
  };
}

function resetFlipState(f) {
  if (!f) return;
  f.flipP = null;
  f.flipDragFrom = null;
  f.flipBase = 0;
  f.flipDir = 1;
  f.flipFrom = 0;
  f.flipTo = 0;
  f.flipAt = 0;
  f.flipMs = PACK_FLIP_MS;
  f.flipAnimating = false;
}

function flipHasAnim(f) {
  if (!f) return false;
  if (typeof f.flipAnimating === "boolean") return f.flipAnimating;
  return Boolean(f.flipAt);
}

function sampleFlip(f, now, durationMs, reduced) {
  if (!f) return 0;
  if (f.flipP != null) return f.flipP;
  if (!flipHasAnim(f)) return f.flipTo || 0;
  if (reduced) return f.flipTo || 0;
  var ms = (durationMs != null ? durationMs : f.flipMs) || PACK_FLIP_MS;
  if (!(ms > 0)) return f.flipTo || 0;
  return animation.tween(f.flipFrom || 0, f.flipTo || 0, f.flipAt, ms, "outCubic", now);
}

function isFlipAnimating(f, now, durationMs, reduced) {
  if (!f || !flipHasAnim(f) || reduced) return false;
  var ms = (durationMs != null ? durationMs : f.flipMs) || PACK_FLIP_MS;
  if (!(ms > 0)) return false;
  var t = now == null ? animation.now() : now;
  return t - f.flipAt < ms;
}

function beginDragFlip(f, now, durationMs, reduced) {
  if (!f) return false;
  var t = now == null ? animation.now() : now;
  var cur = sampleFlip(f, t, durationMs, reduced);
  var from = cur >= 0.5 ? 1 : 0;
  f.flipDragFrom = from;
  f.flipBase = from;
  f.flipDir = 1;
  f.flipP = from;
  f.flipAt = 0;
  if (typeof f.flipAnimating === "boolean") f.flipAnimating = false;
  return true;
}

function updateDragFlip(f, dx, spanW) {
  if (!f || f.flipDragFrom == null || !(spanW > 0) || !isFinite(dx)) return false;
  var t = Math.abs(dx) / spanW;
  if (dx < 0) f.flipDir = -1;
  else if (dx > 0) f.flipDir = 1;
  f.flipP = f.flipDragFrom === 0 ? clamp01(t) : clamp01(1 - t);
  return true;
}

function endDragFlip(f, now, opts) {
  if (!f || f.flipP == null || f.flipDragFrom == null) {
    return { active: false, flipped: false, from: 0, to: 0 };
  }
  var o = opts || {};
  var from = f.flipDragFrom;
  var p = f.flipP;
  var to = o.cancel ? from : (from === 0 ? (p > 0.5 ? 1 : 0) : (p < 0.5 ? 0 : 1));
  var t = now == null ? animation.now() : now;
  var ms = o.durationMs != null ? o.durationMs : PACK_FLIP_MS;
  var needsAnim = ms > 0 && Math.abs(p - to) > 0.0005;
  f.flipBase = from;
  f.flipFrom = p;
  f.flipTo = to;
  f.flipMs = ms;
  f.flipAt = needsAnim ? t : 0;
  if (typeof f.flipAnimating === "boolean") f.flipAnimating = needsAnim;
  f.flipP = null;
  f.flipDragFrom = null;
  return { active: true, flipped: to !== from, from: from, to: to };
}

/** 将翻面进度 p ∈ [0, 1] 映射为带拖动方向的 3D yaw（弧度），cos(yaw) 与 cos(p * π) 严格一致且在 0/π 连续无跳变 */
function flipYawOf(f, p) {
  var clamped = clamp01(p);
  var base = f && f.flipBase === 1 ? 1 : 0;
  var dir = f && f.flipDir === -1 ? -1 : 1;
  var travel = base === 0 ? clamped : (1 - clamped);
  return (base === 0 ? 0 : Math.PI) + dir * travel * Math.PI;
}

function tearRect(top, vp) {
  if (vp && vp.width >= env.WIDE_LAYOUT_MIN_WIDTH) {
    var wideTop = layout.packContentTop(vp) + 16;
    var wideH = Math.max(64, layout.contentBottom(vp) - wideTop - 44);
    var wideW = wideH * packetSurface.WIDTH / packetSurface.HEIGHT;
    return {x:(vp.width-wideW)/2,y:wideTop,w:wideW,h:wideH};
  }
  var h=vp?Math.min(packetSurface.DISPLAY_H||packetSurface.HEIGHT,Math.max(64,layout.contentH(vp)-80)):packetSurface.HEIGHT;
  var w=h*packetSurface.WIDTH/packetSurface.HEIGHT;
  return {x:187.5-w/2,y:top+48,w:w,h:h};
}

module.exports = {
  OPEN_MS: OPEN_MS,
  tearRect: tearRect,
  SERIES: SERIES,
  seriesOf: seriesOf,
  TEAR_SWIPE: TEAR_SWIPE,
  TEAR_FINISH_MS: TEAR_FINISH_MS,
  TOP_MS: TOP_MS,
  FLIP_MS: FLIP_MS,
  PACK_FLIP_MS: PACK_FLIP_MS,
  DRAG_FLIP_THRESHOLD: DRAG_FLIP_THRESHOLD,
  REVEAL_MS: REVEAL_MS,
  REVEAL_FOCUS_MS: REVEAL_FOCUS_MS,
  RING: RING,
  ring: ring,
  hitCard: hitCard,
  clamp01: clamp01,
  easeOut: easeOut,
  easeBack: easeBack,
  classifyDragAxis: classifyDragAxis,
  createFlipState: createFlipState,
  resetFlipState: resetFlipState,
  sampleFlip: sampleFlip,
  isFlipAnimating: isFlipAnimating,
  beginDragFlip: beginDragFlip,
  updateDragFlip: updateDragFlip,
  endDragFlip: endDragFlip,
  flipYawOf: flipYawOf,
};
