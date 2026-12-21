/**
 * 开卡包的过场。
 *
 * 现在只有一个「每日角色」卡包，一个槽位，
 * 纯粹是外观展示，不影响抽到谁。
 *
 * 这里只放几何、时序、命中这类纯计算，用户的选择存在 store 里。
 */

var animation = require("./animation.js");
var layout = require("./layout.js");
var packetSurface = require("./packet-surface.js");

var SERIES = [
  {
    id: "joy",
    name: "每日角色",
    desc: "希腊弹 · 测试 2 张，随机 9 张成环翻 1",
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
var TEAR_SWIPE = 150; // 把包口整条划开要横向拖多远（设计稿单位，约等于包宽）
var TEAR_FINISH_MS = 480; // 撕通之后，上半条飘走的时长
var TOP_MS = 620; // 翻开的卡飞到中央揭晓起点的时长
var FLIP_MS = 420; // 圆环中单张卡翻开
var PACK_FLIP_MS = 340; // 卡包翻面：硬挺的箔袋，翻得干脆，不拉伸不弹
var REVEAL_MS = 1000; // 落定后的聚焦揭晓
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

function tearRect(top, vp) {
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
  REVEAL_MS: REVEAL_MS,
  REVEAL_FOCUS_MS: REVEAL_FOCUS_MS,
  RING: RING,
  ring: ring,
  hitCard: hitCard,
  clamp01: clamp01,
  easeOut: easeOut,
  easeBack: easeBack,
};
