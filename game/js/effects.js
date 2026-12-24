/** 有上限、可按时间直接采样的光效，不分配逐帧粒子对象或加载图片。 */
var draw = require("./draw.js");
var animation = require("./animation.js");
var MAX_PARTICLES = 24;
var TAU = Math.PI * 2;
var SWEEP_STOPS = [[0, "rgba(255,250,236,0)"], [0.5, "rgba(255,250,236,0.52)"], [1, "rgba(255,250,236,0)"]];
var TEAR_TIP_STOPS = [
  [0, "rgba(255,246,220,0.44)"],
  [0.34, "rgba(218,186,112,0.24)"],
  [0.68, "rgba(28,163,158,0.12)"],
  [1, "rgba(14,124,123,0)"],
];
var TEAR_FLASH_FLARE_STOPS = [
  [0, "rgba(255,252,240,0.74)"],
  [0.28, "rgba(240,214,148,0.42)"],
  [0.58, "rgba(42,168,162,0.16)"],
  [1, "rgba(14,124,123,0)"],
];
var TEAR_FLASH_HALO_STOPS = [
  [0, "rgba(252,246,230,0.44)"],
  [0.28, "rgba(186,222,218,0.24)"],
  [0.58, "rgba(24,148,144,0.09)"],
  [0.82, "rgba(14,124,123,0.025)"],
  [1, "rgba(14,124,123,0)"],
];
// 沿撕口归一化的非均匀不规则撕裂折线（[u, dy]，与 packet-surface / packview 撕裂锯齿同步，零每帧分配）。
var TEAR_LINE_JAG = [
  [0.000,  0.00], [0.028,  0.22], [0.056,  0.64], [0.074,  0.14],
  [0.128, -0.42], [0.151, -0.88], [0.172, -0.22], [0.226,  0.10],
  [0.258,  0.76], [0.281,  0.92], [0.304,  0.08], [0.376, -0.34],
  [0.402, -0.90], [0.428, -0.18], [0.494,  0.46], [0.522,  0.86],
  [0.548,  0.20], [0.586, -0.52], [0.648, -0.16], [0.674, -0.94],
  [0.706, -0.24], [0.764,  0.58], [0.790,  0.80], [0.818,  0.12],
  [0.882, -0.68], [0.910, -0.38], [0.946,  0.34], [0.974,  0.14],
  [1.000,  0.00],
];
// 撕裂前沿飞溅微粒（只向撕口上方/沿缝散开，不落到下方拱门产生灰尘噪点）：[backPx, offY, radius, colorKind]
var TEAR_TIP_SPARKS = [
  [7, -7, 1.5, 0],
  [12, -3, 1.3, 1],
  [17, -6, 1.2, 0],
  [5, -2, 1.1, 1],
];
// 固定飞散星光表（只沿撕口向上/两侧散开，绝不在下方拱门散落尘点）：[xNorm, distX, distY, radius, colorKind]，零每帧分配。
var TEAR_FLASH_SPARKS = [
  [-0.42, -26, -32, 2.3, 0],
  [-0.32, -20, -46, 2.6, 1],
  [-0.22, -16, -12, 2.0, 2],
  [-0.14, -10, -56, 2.9, 0],
  [-0.06, -6, -18, 2.1, 3],
  [0.04, 6, -60, 3.0, 0],
  [0.12, 12, -14, 2.2, 1],
  [0.22, 18, -48, 2.7, 2],
  [0.32, 24, -16, 2.1, 0],
  [0.42, 28, -34, 2.4, 1],
  [-0.46, -34, -8, 1.8, 2],
  [0.46, 34, -8, 1.8, 2],
  [-0.26, -24, -22, 1.8, 3],
  [0.26, 24, -24, 1.8, 3],
  [-0.10, -14, -34, 1.9, 1],
  [0.10, 14, -32, 1.9, 1],
];
// 固定碎光/光刃飞散表（只沿撕口向上与左右水平飞散，不向下划脏拱门）：[xNorm, vx, vy, len, width, colorKind]
var TEAR_FLASH_SHARDS = [
  [-0.36, -32, -38, 12, 2.0, 0],
  [-0.20, -18, -54, 14, 2.2, 1],
  [-0.08, -8, -22, 10, 1.7, 0],
  [0.02, 4, -58, 15, 2.3, 0],
  [0.16, 16, -50, 13, 2.0, 1],
  [0.34, 30, -36, 12, 1.9, 0],
  [-0.44, -40, -10, 11, 1.6, 1],
  [0.44, 40, -10, 11, 1.6, 1],
  [-0.28, -22, -14, 10, 1.6, 2],
  [0.28, 22, -14, 10, 1.6, 2],
];
var TEAR_FLASH_PEAK = 0.12;

// 虹光累积特效常量与固定表（零每帧分配，无 shadowBlur）
var RAINBOW_COLORS = [
  "#FF6893",
  "#FFB369",
  "#F4E895",
  "#7FE1BC",
  "#73C9F1",
  "#9698EE",
  "#CF9EED",
];
var RAINBOW_CORE_STOPS = [
  [0, "rgba(255,255,255,0.96)"],
  [0.26, "rgba(255,244,218,0.72)"],
  [0.56, "rgba(138,210,255,0.34)"],
  [0.82, "rgba(207,158,237,0.14)"],
  [1, "rgba(207,158,237,0)"],
];
var RAINBOW_HALO_STOPS = [
  [0, "rgba(255,214,234,0.68)"],
  [0.34, "rgba(136,216,255,0.44)"],
  [0.68, "rgba(182,158,246,0.20)"],
  [1, "rgba(182,158,246,0)"],
];
var RAINBOW_BURST_STOPS = [
  [0, "rgba(255,255,255,1)"],
  [0.24, "rgba(255,246,214,0.92)"],
  [0.50, "rgba(128,214,255,0.62)"],
  [0.76, "rgba(214,142,246,0.26)"],
  [1, "rgba(214,142,246,0)"],
];
// 24 颗卡边向内汇聚虹光粒子：[edgeT, phase, speed, colorIdx, radius, swirlSign]
var RAINBOW_PARTICLES = (function () {
  var list = [];
  for (var i = 0; i < 24; i++) {
    var edgeT = (i * 0.6180339887 + 0.07) % 1;
    var phase = (i * 0.371 + 0.13) % 1;
    var speed = 0.72 + ((i * 5 + 2) % 7) * 0.11;
    var colorIdx = i % RAINBOW_COLORS.length;
    var radius = 1.6 + ((i * 3) % 5) * 0.42;
    var swirl = i % 2 === 0 ? 1 : -1;
    list.push([edgeT, phase, speed, colorIdx, radius, swirl]);
  }
  return list;
})();
// 18 颗满 3 秒爆发碎光粒子：[angleNorm, distFactor, len, radius, colorIdx]
var RAINBOW_BURST_SPARKS = (function () {
  var list = [];
  for (var i = 0; i < 18; i++) {
    var angle = (i / 18) * TAU + ((i % 3) - 1) * 0.08;
    var dist = 0.56 + ((i * 7) % 5) * 0.12;
    var len = 10 + (i % 4) * 3.5;
    var radius = 2.0 + (i % 3) * 0.7;
    var colorIdx = i % RAINBOW_COLORS.length;
    list.push([angle, dist, len, radius, colorIdx]);
  }
  return list;
})();
var perimPtA = { x: 0, y: 0 };
var perimPtB = { x: 0, y: 0 };
var haloStopsCache = {};
var haloStopsCount = 0;

function haloStops(color) {
  if (!haloStopsCache[color]) {
    if (haloStopsCount >= 32) { haloStopsCache = {}; haloStopsCount = 0; }
    haloStopsCache[color] = [[0, color], [1, "rgba(0,0,0,0)"]];
    haloStopsCount++;
  }
  return haloStopsCache[color];
}

function noise(i, seed) {
  var n = Math.sin(i * 127.1 + (seed || 1) * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function halo(rect, color, strength) {
  var c = draw.getCtx();
  if (!(strength > 0) || typeof c.createRadialGradient !== "function") return;
  var radius = Math.max(rect.w, rect.h) * 0.85;
  if (!(radius > 0)) return;
  var x = rect.x + rect.w / 2;
  var y = rect.y + rect.h / 2;
  var local = typeof c.translate === "function" && typeof c.scale === "function";
  var stops = haloStops(color);
  var g = local ? draw.radialGradient(0, 0, 0, 0, 0, 1, stops) :
    draw.radialGradient(x, y, 0, x, y, radius, stops);
  c.save();
  c.globalAlpha *= animation.clamp01(strength) * 0.42;
  if (local) { c.translate(x, y); c.scale(radius, radius); }
  c.fillStyle = g;
  if (local) c.fillRect(-1, -1, 2, 2);
  else c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  c.restore();
}

var BURST_CELEBRATE_COLORS = ["#e67c9a", "#d89c2e", "#f0a0b8", "#1ca09c"];

function burst(rect, p, color, seed, count) {
  if (!(p > 0 && p < 1)) return;
  var n = Math.min(MAX_PARTICLES, count == null ? 18 : Math.max(0, count));
  if (n <= 0) return;
  var c = draw.getCtx();
  var x = rect.x + rect.w / 2;
  var y = rect.y + rect.h / 2;
  var fall = p * p * 22;
  var sizeScale = 1 - p * 0.55;
  c.save();
  var fade = c.globalAlpha * Math.sin(p * Math.PI);
  c.lineWidth = 1.3;
  c.lineCap = "round";
  for (var i = 0; i < n; i++) {
    var a = noise(i, seed) * TAU;
    var distance = rect.w * (0.40 + p * (0.34 + noise(i + 31, seed) * 0.46));
    var px = x + Math.cos(a) * distance;
    var py = y + Math.sin(a) * distance * 1.24 + fall;
    var size = (1.6 + noise(i + 67, seed) * 2.4) * sizeScale;
    var col = i % 3 === 0 ? (color || BURST_CELEBRATE_COLORS[0]) : BURST_CELEBRATE_COLORS[i % BURST_CELEBRATE_COLORS.length];
    c.fillStyle = col;
    c.strokeStyle = col;
    c.globalAlpha = fade * (0.58 + noise(i + 101, seed) * 0.42);
    if (i % 3 === 0) {
      c.beginPath();
      c.moveTo(px - size * 2.1, py);
      c.lineTo(px + size * 2.1, py);
      c.moveTo(px, py - size * 2.1);
      c.lineTo(px, py + size * 2.1);
      c.moveTo(px - size * 1.1, py - size * 1.1);
      c.lineTo(px + size * 1.1, py + size * 1.1);
      c.moveTo(px + size * 1.1, py - size * 1.1);
      c.lineTo(px - size * 1.1, py + size * 1.1);
      c.stroke();
    } else {
      c.beginPath();
      c.arc(px, py, size, 0, TAU);
      c.fill();
    }
  }
  c.restore();
}

function sweep(rect, p) {
  if (!(p > 0 && p < 1)) return;
  var band = rect.w * 0.45;
  if (!(band > 0)) return;
  var c = draw.getCtx();
  var x = rect.x - rect.h * 0.35 - band + p * (rect.w + rect.h * 0.35 + band * 2);
  var local = typeof c.translate === "function" && typeof c.scale === "function";
  var g = local ? draw.gradient(0, 0, 1, 0, SWEEP_STOPS) : draw.gradient(x, rect.y, x + band, rect.y, SWEEP_STOPS);
  c.save();
  draw.roundRect(rect.x, rect.y, rect.w, rect.h, rect.r || 12);
  c.clip();
  c.fillStyle = g;
  c.beginPath();
  if (local) {
    c.translate(x, rect.y); c.scale(band, 1);
    c.moveTo(0, 0); c.lineTo(1, 0);
    c.lineTo(1 + rect.h * 0.35 / band, rect.h);
    c.lineTo(rect.h * 0.35 / band, rect.h);
  } else {
    c.moveTo(x, rect.y); c.lineTo(x + band, rect.y);
    c.lineTo(x + band + rect.h * 0.35, rect.y + rect.h);
    c.lineTo(x + rect.h * 0.35, rect.y + rect.h);
  }
  c.closePath();
  c.fill();
  c.restore();
}

function paintStar4(c, x, y, rx, ry, waist) {
  c.beginPath();
  c.moveTo(x, y - ry);
  c.lineTo(x + waist, y - waist);
  c.lineTo(x + rx, y);
  c.lineTo(x + waist, y + waist);
  c.lineTo(x, y + ry);
  c.lineTo(x - waist, y + waist);
  c.lineTo(x - rx, y);
  c.lineTo(x - waist, y - waist);
  c.closePath();
  c.fill();
}

function fillRadialUnit(c, x, y, rx, ry, stops, alpha) {
  if (!(rx > 0) || !(ry > 0) || !(alpha > 0) || typeof c.createRadialGradient !== "function") return;
  var local = typeof c.translate === "function" && typeof c.scale === "function";
  c.save();
  c.globalAlpha *= alpha;
  if (local) {
    c.translate(x, y);
    c.scale(rx, ry);
    c.fillStyle = draw.radialGradient(0, 0, 0, 0, 0, 1, stops);
    c.fillRect(-1, -1, 2, 2);
  } else {
    var rad = Math.max(rx, ry);
    c.fillStyle = draw.radialGradient(x, y, 0, x, y, rad, stops);
    c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  c.restore();
}

function tearJagAt(t) {
  var u = animation.clamp01(t);
  var lo = 0, hi = TEAR_LINE_JAG.length - 1;
  while (hi - lo > 1) {
    var mid = (lo + hi) >> 1;
    if (TEAR_LINE_JAG[mid][0] <= u) lo = mid; else hi = mid;
  }
  var a = TEAR_LINE_JAG[lo], b = TEAR_LINE_JAG[hi];
  var du = b[0] - a[0];
  if (du <= 1e-6) return a[1];
  return a[1] + (b[1] - a[1]) * ((u - a[0]) / du);
}

/** 沿 [left, right] 描绘与撕边同步的非均匀折线，端点精确落在 [left, right] 不越出包边。 */
function traceTearPath(c, seamX, seamW, left, right, y, amp) {
  var uL = (left - seamX) / seamW;
  var uR = (right - seamX) / seamW;
  var pL = Math.min(1, uL * 7, (1 - uL) * 7);
  var pR = Math.min(1, uR * 7, (1 - uR) * 7);
  c.beginPath();
  c.moveTo(left, y + tearJagAt(uL) * amp * Math.max(0, pL));
  if (amp > 0.01) {
    for (var i = 1; i < TEAR_LINE_JAG.length - 1; i++) {
      var u = TEAR_LINE_JAG[i][0];
      var x = seamX + u * seamW;
      if (x > left + 0.5 && x < right - 0.5) {
        var pinch = Math.min(1, u * 7, (1 - u) * 7);
        c.lineTo(x, y + TEAR_LINE_JAG[i][1] * amp * pinch);
      }
    }
  }
  c.lineTo(right, y + tearJagAt(uR) * amp * Math.max(0, pR));
}

/**
 * 撕包能量蓝线：贴合封口撕开几何、严格不越出包身边缘，带轻微箔纸撕裂起伏；
 * 强化 5 层辉光到炽白裂芯 + 撕裂前沿强火花与飞溅微粒，多层描边代替 shadowBlur 保证小游戏帧率。
 * seam = { x, y, w }（卡包撕口左端 x、撕口纵坐标 y、卡包宽 w）。
 */
function tearLine(seam, p, direction, options) {
  var progress = animation.clamp01(p || 0);
  var alpha = options && options.alpha != null ? animation.clamp01(options.alpha) : 1;
  if (!(progress > 0.005) || !(alpha > 0.005) || !seam || !(seam.w > 0)) return;
  var c = draw.getCtx();
  var dir = direction === -1 ? -1 : 1;
  var s = Math.max(0.65, Math.min(1.25, (options && options.scale) || (seam.w / 139)));
  var reduced = Boolean(options && options.reduced);
  var showTip = options && options.showTip != null ? Boolean(options.showTip) : progress < 1;
  var freeInset = options && options.freeInset > 0 ? Math.min(0.45, options.freeInset) : 0;

  // 内缩像素并按方向收紧起始端（划动中同步收进掀起片自由端以内），彻底杜绝叠层蓝银线向左探进掀起片与包身缺口。
  var edgePad = Math.min(3.0 * s, seam.w * 0.025);
  var minX = seam.x + edgePad;
  var maxX = seam.x + seam.w - edgePad;
  var spanW = Math.max(1, maxX - minX);
  var tearX = minX + spanW * (dir > 0 ? progress : 1 - progress);
  var freeEdgeL = freeInset > 0 ? Math.max(minX, seam.x + seam.w * freeInset) : minX;
  var freeEdgeR = freeInset > 0 ? Math.min(maxX, seam.x + seam.w * (1 - freeInset)) : maxX;
  var left = dir > 0 ? Math.min(tearX, freeEdgeL) : tearX;
  var right = dir > 0 ? tearX : Math.max(tearX, freeEdgeR);
  var lineSpan = right - left;
  var y = seam.y;
  var jagAmp = reduced ? 0 : 1.85 * s;

  var fadeIn = progress < 0.05 ? progress / 0.05 : 1;
  var energy = (0.72 + 0.28 * progress) * fadeIn;
  var baseAlpha = c.globalAlpha * alpha * energy;
  if (!(baseAlpha > 0.002)) return;

  c.save();
  // 严格限制在卡包内缘（划动中同时裁齐到掀起片自由端以内），彻底消除端帽/外辉光探进掀起片外侧缺口。
  if (typeof c.rect === "function" && typeof c.clip === "function") {
    var clipPad = Math.min(1.5 * s, seam.w * 0.015);
    var clipL = dir > 0 && freeInset > 0 ? Math.max(seam.x + clipPad, freeEdgeL - 0.5) : seam.x + clipPad;
    var clipR = dir < 0 && freeInset > 0 ? Math.min(seam.x + seam.w - clipPad, freeEdgeR + 0.5) : seam.x + seam.w - clipPad;
    c.beginPath();
    c.rect(clipL, y - 28 * s, Math.max(1, clipR - clipL), 56 * s);
    c.clip();
  }
  c.lineJoin = "round";
  c.lineCap = "round";
  if (lineSpan > 1.2) {
    // 各层辉光起始端按线宽与圆帽半径逐级大间距错开，并在自由端做 0→1 渐隐羽化，彻底杜绝多层蓝白线在左/右端叠成钝头。
    var hasLin = typeof c.createLinearGradient === "function";
    function featheredLineStyle(x0, x1, hex, rgb) {
      if (!hasLin || !(x1 - x0 > 3)) return hex;
      var fadeFrac = Math.min(0.28, (freeInset > 0 ? 14 : 9) * s / Math.max(8, x1 - x0));
      var g = c.createLinearGradient(x0, y, x1, y);
      if (dir > 0) {
        g.addColorStop(0, "rgba(" + rgb + ",0)");
        g.addColorStop(fadeFrac, hex);
        g.addColorStop(1, hex);
      } else {
        g.addColorStop(0, hex);
        g.addColorStop(1 - fadeFrac, hex);
        g.addColorStop(1, "rgba(" + rgb + ",0)");
      }
      return g;
    }
    var outerInset = Math.min((freeInset > 0 ? 11.6 : 5.8) * s, Math.max(0, lineSpan * (freeInset > 0 ? 0.25 : 0.16)));
    var midInset = Math.min((freeInset > 0 ? 8.4 : 4.0) * s, Math.max(0, lineSpan * (freeInset > 0 ? 0.19 : 0.11)));
    var subInset = reduced ? 0 : Math.min((freeInset > 0 ? 5.6 : 2.3) * s, Math.max(0, lineSpan * (freeInset > 0 ? 0.13 : 0.065)));
    var silverInset = reduced ? 0 : Math.min((freeInset > 0 ? 3.2 : 1.1) * s, Math.max(0, lineSpan * (freeInset > 0 ? 0.08 : 0.03)));
    var coreInset = freeInset > 0 && !reduced ? Math.min(1.2 * s, Math.max(0, lineSpan * 0.03)) : 0;
    var outerLeft = dir > 0 ? left + outerInset : left;
    var outerRight = dir > 0 ? right : right - outerInset;
    var midLeft = dir > 0 ? left + midInset : left;
    var midRight = dir > 0 ? right : right - midInset;
    var subLeft = dir > 0 ? left + subInset : left;
    var subRight = dir > 0 ? right : right - subInset;
    var silverLeft = dir > 0 ? left + silverInset : left;
    var silverRight = dir > 0 ? right : right - silverInset;
    var coreLeft = dir > 0 ? left + coreInset : left;
    var coreRight = dir > 0 ? right : right - coreInset;

    // 1. 极克制黛青大气外晕（退居次要辅助光，不抢银箔主体）
    if (!reduced) {
      c.globalAlpha = Math.min(1, baseAlpha * (0.04 + 0.025 * progress));
      c.strokeStyle = featheredLineStyle(outerLeft, outerRight, "#0A5F5E", "10,95,94");
      c.lineWidth = (3.8 + 1.2 * progress) * s;
      traceTearPath(c, seam.x, seam.w, outerLeft, outerRight, y, jagAmp * 0.55);
      c.stroke();

      // 2. 次外层克制青光边线
      c.globalAlpha = Math.min(1, baseAlpha * (0.08 + 0.04 * progress));
      c.strokeStyle = featheredLineStyle(midLeft, midRight, "#0E7C7B", "14,124,123");
      c.lineWidth = (2.2 + 0.8 * progress) * s;
      traceTearPath(c, seam.x, seam.w, midLeft, midRight, y, jagAmp * 0.78);
      c.stroke();
    }
    // 3. 中层青金微光细线
    c.globalAlpha = Math.min(1, baseAlpha * (reduced ? 0.22 : 0.16 + 0.07 * progress));
    c.strokeStyle = reduced
      ? featheredLineStyle(subLeft, subRight, "#0E7C7B", "14,124,123")
      : featheredLineStyle(subLeft, subRight, "#5BB5B0", "91,181,176");
    c.lineWidth = (1.35 + 0.45 * progress) * s;
    traceTearPath(c, seam.x, seam.w, subLeft, subRight, y, jagAmp * 0.92);
    c.stroke();
    // 4. 暖金箔反光内丝（紧贴齿位，杜绝撕口形成发白空隙带）
    c.globalAlpha = Math.min(1, baseAlpha * (0.12 + 0.05 * progress));
    c.strokeStyle = featheredLineStyle(silverLeft, silverRight, "#D9B870", "217,184,112");
    c.lineWidth = (0.58 + 0.14 * progress) * s;
    traceTearPath(c, seam.x, seam.w, silverLeft, silverRight, y, jagAmp);
    c.stroke();
    // 5. 极细裂芯微芒（克制不发白，避免撕裂点亮白缺口）
    c.globalAlpha = Math.min(1, baseAlpha * (0.11 + 0.05 * progress));
    c.strokeStyle = featheredLineStyle(coreLeft, coreRight, "#FFFFFF", "255,255,255");
    c.lineWidth = (0.32 + 0.10 * progress) * s;
    traceTearPath(c, seam.x, seam.w, coreLeft, coreRight, y, jagAmp);
    c.stroke();
  }

  // 6. 划动前沿克制金青微光与细碎微粒（无亮白大缺口光斑，不遮盖咬合撕边）
  if (showTip && !reduced) {
    var tipY = y + tearJagAt((tearX - seam.x) / seam.w) * jagAmp;
    c.globalAlpha = baseAlpha * 0.44;
    fillRadialUnit(c, tearX, tipY, (5.5 + 2.5 * progress) * s, (4.0 + 1.8 * progress) * s, TEAR_TIP_STOPS, 1);
    var tipR = (2.2 + 1.1 * progress) * s;
    c.globalAlpha = Math.min(1, baseAlpha * 0.30);
    c.fillStyle = "#5BC0B8";
    paintStar4(c, tearX, tipY, tipR * 1.25, tipR * 0.85, Math.max(0.5, tipR * 0.22));
    c.globalAlpha = Math.min(1, baseAlpha * 0.40);
    c.fillStyle = "#F5DF9C";
    paintStar4(c, tearX, tipY, tipR * 0.82, tipR * 0.60, Math.max(0.4, tipR * 0.18));
    for (var ti = 0; ti < TEAR_TIP_SPARKS.length; ti++) {
      var tsp = TEAR_TIP_SPARKS[ti];
      var jitter = Math.sin(progress * 26 + ti * 2.1);
      var sx = tearX - dir * (tsp[0] + jitter * 3) * s;
      if (sx < freeEdgeL || sx > freeEdgeR) continue;
      var sy = tipY + (tsp[1] + Math.cos(progress * 22 + ti * 1.7) * 2.5) * s;
      var sr = tsp[2] * (0.48 + 0.18 * progress) * s;
      c.globalAlpha = Math.min(1, baseAlpha * (tsp[3] === 0 ? 0.46 : 0.34));
      c.fillStyle = tsp[3] === 0 ? "#F7E6B4" : "#8ED0CA";
      c.beginPath();
      c.arc(sx, sy, sr, 0, TAU);
      c.fill();
    }
  }
  c.restore();
}

/**
 * 撕开瞬间闪光：强化中心爆发 + 光晕扩散 + 双层冲击环 + 光粒/碎光飞散，
 * 干脆收光（由调用方控制在 400ms 内），抽卡扇开前彻底散净不遮挡卡片。
 */
function tearFlash(seam, p, options) {
  if (!(p > 0 && p < 1) || !seam || !(seam.w > 0)) return;
  var c = draw.getCtx();
  var cx = seam.x + seam.w / 2;
  var cy = seam.y;
  var w = seam.w;
  var s = Math.max(0.65, Math.min(1.25, (options && options.scale) || (w / 139)));
  var reduced = Boolean(options && options.reduced);

  if (reduced) {
    if (p >= 0.5) return;
    var calm = 1 - p / 0.5;
    fillRadialUnit(c, cx, cy, w * 0.56, 18 * s, TEAR_FLASH_HALO_STOPS, calm * calm * 0.52);
    return;
  }

  var env;
  if (p < TEAR_FLASH_PEAK) {
    var u = p / TEAR_FLASH_PEAK;
    var ku = 1 - u;
    env = 1 - ku * ku * ku;
  } else {
    var d = (p - TEAR_FLASH_PEAK) / (1 - TEAR_FLASH_PEAK);
    var kd = 1 - d;
    env = kd * kd; // 明亮干脆收光，前中段饱满、尾段干净归零
  }
  if (!(env > 0.002)) return;

  var expand = animation.easing.outCubic(p);
  var baseAlpha = c.globalAlpha;

  c.save();
  // 1. 克制银白中心光晕（弱化蓝色光感，确保撕开后的银箔开口与封口条背面清晰可读）
  fillRadialUnit(c, cx, cy, w * (0.36 + 0.34 * expand), w * (0.18 + 0.22 * expand), TEAR_FLASH_HALO_STOPS, Math.min(1, env * 0.48));
  fillRadialUnit(c, cx, cy, w * (0.26 + 0.16 * expand), (18 + 14 * expand) * s, TEAR_FLASH_FLARE_STOPS, Math.min(1, env * 0.54));

  // 2. 沿封口裂开的克制水平银白光带
  fillRadialUnit(c, cx, cy, w * (0.44 + 0.16 * expand), (8 + 5 * env) * (1 - 0.35 * p) * s, TEAR_FLASH_FLARE_STOPS, Math.min(1, env * 0.56));

  // 3. 撕口裂开的青金微光 + 锐利白芒（严格收敛在包宽之内）
  var lineHalf = w * (0.44 + 0.055 * expand);
  c.lineCap = "round";
  c.globalAlpha = baseAlpha * env * 0.38;
  c.strokeStyle = "#48B5AE";
  c.lineWidth = (3.6 * env + 1.0) * s;
  c.beginPath();
  c.moveTo(cx - lineHalf, cy);
  c.lineTo(cx + lineHalf, cy);
  c.stroke();

  c.globalAlpha = baseAlpha * env * 0.74;
  c.strokeStyle = "#FFF9E8";
  c.lineWidth = (1.9 * env + 0.6) * s;
  c.beginPath();
  c.moveTo(cx - lineHalf, cy);
  c.lineTo(cx + lineHalf, cy);
  c.stroke();

  // 4. 双层轻盈扩散金青光环（前 72% 与前 54% 收完）
  if (p < 0.72) {
    var rp = p / 0.72;
    var rExpand = animation.easing.outCubic(rp);
    var ringR = w * (0.10 + 0.32 * rExpand);
    c.globalAlpha = baseAlpha * (1 - rp) * (1 - rp) * 0.36;
    c.strokeStyle = "#3BA8A2";
    c.lineWidth = (1.8 * (1 - rp * 0.55)) * s;
    c.beginPath();
    c.arc(cx, cy, ringR, 0, TAU);
    c.stroke();
  }
  if (p < 0.54) {
    var rp2 = p / 0.54;
    var rExpand2 = animation.easing.outCubic(rp2);
    var ringR2 = w * (0.05 + 0.20 * rExpand2);
    c.globalAlpha = baseAlpha * (1 - rp2) * (1 - rp2) * 0.46;
    c.strokeStyle = "#ECCB76";
    c.lineWidth = (1.3 * (1 - rp2 * 0.5)) * s;
    c.beginPath();
    c.arc(cx, cy, ringR2, 0, TAU);
    c.stroke();
  }

  // 5. 克制金青中心星芒与放射斜芒
  var starRx = w * (0.28 + 0.20 * expand);
  var starRy = (18 + 16 * expand) * s;
  c.globalAlpha = baseAlpha * env * 0.34;
  c.fillStyle = "#3FA6A0";
  paintStar4(c, cx, cy, starRx, starRy, (3.0 * env + 0.8) * s);

  c.globalAlpha = baseAlpha * env * 0.54;
  c.fillStyle = "#F0D388";
  paintStar4(c, cx, cy, starRx * 0.80, starRy * 0.78, (2.0 * env + 0.5) * s);

  c.globalAlpha = baseAlpha * env * 0.78;
  c.fillStyle = "#FFFFFF";
  paintStar4(c, cx, cy, starRx * 0.58, starRy * 0.56, (1.3 * env + 0.35) * s);

  var diag = (16 + 16 * expand) * s * 0.7071;
  c.globalAlpha = baseAlpha * env * 0.46;
  c.strokeStyle = "#F5E2AC";
  c.lineWidth = (1.4 * env + 0.4) * s;
  c.beginPath();
  c.moveTo(cx - diag, cy - diag);
  c.lineTo(cx + diag, cy + diag);
  c.moveTo(cx + diag, cy - diag);
  c.lineTo(cx - diag, cy + diag);
  c.stroke();

  // 6. 撕口左右两点轻盈次星芒（落在包内）
  var subRx = w * (0.10 + 0.08 * expand);
  var subRy = (8 + 6 * expand) * s;
  var subOff = w * 0.28;
  var subWaist = (1.1 * env + 0.28) * s;
  c.globalAlpha = baseAlpha * env * 0.56;
  c.fillStyle = "#F7E7BC";
  paintStar4(c, cx - subOff, cy, subRx, subRy, subWaist);
  paintStar4(c, cx + subOff, cy, subRx, subRy, subWaist);

  // 7. 10 道飞散金青碎光（沿速度方向拉伸，后半段迅速收窄淡出）
  var shardScale = (1 - 0.50 * p) * s;
  var shardFade = (1 - p) * Math.min(1, p * 9);
  if (shardFade > 0.01) {
    c.lineCap = "round";
    for (var si = 0; si < TEAR_FLASH_SHARDS.length; si++) {
      var sh = TEAR_FLASH_SHARDS[si];
      var sx = cx + sh[0] * w + sh[1] * expand * s;
      var sy = cy + sh[2] * expand * s;
      var vLen = Math.sqrt(sh[1] * sh[1] + sh[2] * sh[2]) || 1;
      var ux = sh[1] / vLen;
      var uy = sh[2] / vLen;
      var segLen = sh[3] * 0.82 * shardScale;
      c.globalAlpha = baseAlpha * shardFade * (sh[5] === 0 ? 0.64 : sh[5] === 1 ? 0.48 : 0.52);
      c.strokeStyle = sh[5] === 0 ? "#FFF8E4" : sh[5] === 1 ? "#6CC4BE" : "#E8C46A";
      c.lineWidth = Math.max(0.5, sh[4] * 0.78 * shardScale);
      c.beginPath();
      c.moveTo(sx - ux * segLen, sy - uy * segLen);
      c.lineTo(sx + ux * segLen * 0.35, sy + uy * segLen * 0.35);
      c.stroke();
    }
  }

  // 8. 16 颗暖金/青玉细光粒向撕口四周飞散（零分配）
  var sparkSizeScale = (1 - 0.45 * p) * s;
  var sparkAlpha = (1 - p * p) * Math.min(1, env * 0.82);
  for (var i = 0; i < TEAR_FLASH_SPARKS.length; i++) {
    var sp = TEAR_FLASH_SPARKS[i];
    var mx = cx + sp[0] * w + sp[1] * expand * s;
    var my = cy + sp[2] * expand * s;
    var mr = sp[3] * 0.80 * sparkSizeScale;
    if (!(mr > 0.1)) continue;
    var ck = sp[4];
    c.globalAlpha = baseAlpha * sparkAlpha * (ck === 0 ? 0.72 : ck === 3 ? 0.68 : 0.52);
    c.fillStyle = ck === 0 ? "#FFFFFF" : ck === 1 ? "#E9CB7D" : ck === 2 ? "#5ABAB4" : "#FFF1C4";
    if (i % 4 === 0) {
      paintStar4(c, mx, my, mr * 1.9, mr * 1.9, Math.max(0.45, mr * 0.45));
    } else {
      c.beginPath();
      c.arc(mx, my, mr, 0, TAU);
      c.fill();
    }
  }
  c.restore();
}

/* ---------------- 长按 3 秒虹光累积 / 满格爆发 / 提前消散 ---------------- */

/**
 * 沿圆角矩形周长按归一化参数 t ∈ [0, 1] 采样点位（从顶部正中顺时针出发）。
 * 写入 out.{x, y}，零每帧对象分配。
 */
function sampleRoundRectPerimeter(x, y, w, h, r, t, out) {
  var cr = Math.max(0, Math.min(r || 0, w / 2, h / 2));
  var topHalf = Math.max(0, w / 2 - cr);
  var sideH = Math.max(0, h - 2 * cr);
  var sideW = Math.max(0, w - 2 * cr);
  var arcLen = (Math.PI / 2) * cr;
  var total = 2 * topHalf + sideH * 2 + sideW + arcLen * 4;
  if (!(total > 0)) { out.x = x + w / 2; out.y = y; return out; }
  var norm = t % 1;
  if (norm < 0) norm += 1;
  var d = norm * total;
  var a;
  if (d <= topHalf) {
    out.x = x + w / 2 + d;
    out.y = y;
    return out;
  }
  d -= topHalf;
  if (d <= arcLen && cr > 0) {
    a = -Math.PI / 2 + (d / arcLen) * (Math.PI / 2);
    out.x = x + w - cr + Math.cos(a) * cr;
    out.y = y + cr + Math.sin(a) * cr;
    return out;
  }
  d -= arcLen;
  if (d <= sideH) {
    out.x = x + w;
    out.y = y + cr + d;
    return out;
  }
  d -= sideH;
  if (d <= arcLen && cr > 0) {
    a = (d / arcLen) * (Math.PI / 2);
    out.x = x + w - cr + Math.cos(a) * cr;
    out.y = y + h - cr + Math.sin(a) * cr;
    return out;
  }
  d -= arcLen;
  if (d <= sideW) {
    out.x = x + w - cr - d;
    out.y = y + h;
    return out;
  }
  d -= sideW;
  if (d <= arcLen && cr > 0) {
    a = Math.PI / 2 + (d / arcLen) * (Math.PI / 2);
    out.x = x + cr + Math.cos(a) * cr;
    out.y = y + h - cr + Math.sin(a) * cr;
    return out;
  }
  d -= arcLen;
  if (d <= sideH) {
    out.x = x;
    out.y = y + h - cr - d;
    return out;
  }
  d -= sideH;
  if (d <= arcLen && cr > 0) {
    a = Math.PI + (d / arcLen) * (Math.PI / 2);
    out.x = x + cr + Math.cos(a) * cr;
    out.y = y + cr + Math.sin(a) * cr;
    return out;
  }
  d -= arcLen;
  out.x = x + cr + Math.min(topHalf, Math.max(0, d));
  out.y = y;
  return out;
}

/** 沿圆角卡边分段绘制 [0, endP] 的彩虹进度光带（每段一色，顺滑衔接）。 */
function paintRainbowPerimeterArc(c, x, y, w, h, r, endP, lineWidth, alpha, hueShift, coreWhite) {
  var clamped = animation.clamp01(endP);
  if (!(clamped > 0.002) || !(alpha > 0.002)) return;
  var bands = coreWhite ? 1 : 14;
  var stepsPerBand = coreWhite ? Math.max(8, Math.ceil(clamped * 56)) : 4;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.lineWidth = lineWidth;
  c.globalAlpha = alpha;
  for (var b = 0; b < bands; b++) {
    var t0 = (b / bands) * clamped;
    var t1 = ((b + 1) / bands) * clamped;
    if (t1 <= t0) continue;
    if (coreWhite) {
      c.strokeStyle = "#FFFFFF";
    } else {
      var ci = Math.floor(((b / bands) * RAINBOW_COLORS.length + hueShift) % RAINBOW_COLORS.length);
      if (ci < 0) ci += RAINBOW_COLORS.length;
      c.strokeStyle = RAINBOW_COLORS[ci];
    }
    c.beginPath();
    for (var st = 0; st <= stepsPerBand; st++) {
      var t = t0 + (t1 - t0) * (st / stepsPerBand);
      sampleRoundRectPerimeter(x, y, w, h, r, t, perimPtA);
      if (st === 0) c.moveTo(perimPtA.x, perimPtA.y);
      else c.lineTo(perimPtA.x, perimPtA.y);
    }
    c.stroke();
  }
}

/**
 * 长按 3 秒虹光累积特效：
 * - 卡边彩虹光晕向内渗透并越来越亮
 * - 明确的圆角卡边 0→100% 彩虹能量进度环 + 前沿星芒引导头
 * - 彩虹光粒从卡边沿柔和旋线向中心汇聚并带拖尾
 * - 中心汇聚光核随进度增强，临近 3 秒脉冲蓄力
 */
function rainbowCharge(rect, p, options) {
  var progress = animation.clamp01(p || 0);
  if (!(progress > 0.005) || !rect || !(rect.w > 0) || !(rect.h > 0)) return;
  var c = draw.getCtx();
  var reduced = Boolean(options && options.reduced);
  var r = rect.r != null ? rect.r : Math.round(18 * rect.w / 280);
  var s = Math.max(0.65, Math.min(1.25, rect.w / 240));
  var cx = rect.x + rect.w / 2;
  var cy = rect.y + rect.h / 2;
  var baseAlpha = c.globalAlpha;

  // 前 ~150ms 平滑淡入，让普通轻点翻面没有突兀闪烁，长按立刻有明确反馈。
  var onset = progress < 0.05 ? progress / 0.05 : 1;
  var intensity = (0.30 + 0.70 * progress * progress) * onset;
  var hueShift = progress * 4.5;

  c.save();
  // 1. 卡内向内渗透的彩虹边晕与收缩能量波（裁切在圆角卡面内）
  if (typeof draw.roundRect === "function" && typeof c.clip === "function") {
    c.save();
    draw.roundRect(rect.x, rect.y, rect.w, rect.h, r);
    c.clip();

    // 柔和向内渗透的多层彩虹内边晕（随 progress 加宽提亮）
    var auraLayers = reduced ? 1 : 3;
    for (var li = 0; li < auraLayers; li++) {
      var inset = (2 + li * (5.5 + 4.5 * progress)) * s;
      if (rect.w - inset * 2 <= 4 || rect.h - inset * 2 <= 4) break;
      var layerColor = RAINBOW_COLORS[Math.floor((li * 2 + hueShift) % RAINBOW_COLORS.length)];
      c.globalAlpha = baseAlpha * intensity * (0.28 - li * 0.075);
      draw.strokeRoundRect(
        rect.x + inset * 0.5,
        rect.y + inset * 0.5,
        rect.w - inset,
        rect.h - inset,
        Math.max(2, r - inset * 0.5),
        layerColor,
        (7.5 + 10 * progress - li * 2) * s
      );
    }

    // 周期向内收缩的彩虹汇聚波纹（物理强化「从卡边向内汇聚」的感觉）
    if (!reduced) {
      for (var wi = 0; wi < 2; wi++) {
        var wave = (progress * 3.0 + wi * 0.5) % 1;
        var waveScale = 1.0 - 0.74 * animation.easing.outCubic(wave);
        var ww = rect.w * waveScale;
        var wh = rect.h * waveScale;
        var wr = Math.max(4, r * waveScale);
        var wAlpha = Math.sin(wave * Math.PI) * (0.14 + 0.34 * progress) * onset;
        if (wAlpha > 0.005) {
          var wColor = RAINBOW_COLORS[Math.floor((wi * 3 + hueShift) % RAINBOW_COLORS.length)];
          c.globalAlpha = baseAlpha * wAlpha;
          draw.strokeRoundRect(cx - ww / 2, cy - wh / 2, ww, wh, wr, wColor, (2.2 + 2.4 * progress) * s);
        }
      }
    }

    // 2. 中心汇聚光核（随着光粒不断汇入越来越亮，临近满 3 秒脉冲加速）
    var pulse = reduced ? 1 : 0.90 + 0.10 * Math.sin(progress * Math.PI * (8 + 8 * progress));
    var coreRx = rect.w * (0.14 + 0.38 * progress);
    var coreRy = rect.h * (0.12 + 0.32 * progress);
    c.globalAlpha = baseAlpha;
    fillRadialUnit(c, cx, cy, coreRx * 1.35, coreRy * 1.25, RAINBOW_HALO_STOPS, (0.10 + 0.44 * progress * progress) * onset * pulse);
    fillRadialUnit(c, cx, cy, coreRx * 0.78, coreRy * 0.68, RAINBOW_CORE_STOPS, (0.08 + 0.62 * progress * progress * progress) * onset * pulse);

    // 临近 3 秒（p > 0.72）中心亮起汇聚星芒，预示即将爆发
    if (!reduced && progress > 0.72) {
      var climax = (progress - 0.72) / 0.28;
      var cStar = (8 + 18 * climax * climax) * s * pulse;
      c.globalAlpha = baseAlpha * climax * 0.88;
      c.fillStyle = "#FFFFFF";
      paintStar4(c, cx, cy, cStar, cStar * 0.92, Math.max(0.8, cStar * 0.22));
    }

    // 3. 彩虹光粒从卡边向中心汇聚（带向内拖尾）
    if (!reduced) {
      var activeCount = Math.min(RAINBOW_PARTICLES.length, Math.max(6, Math.round(6 + progress * 18)));
      c.lineCap = "round";
      for (var i = 0; i < activeCount; i++) {
        var sp = RAINBOW_PARTICLES[i];
        var cycle = (progress * (2.2 + sp[2] * 1.6) + sp[1]) % 1;
        var pull = cycle * cycle * (0.42 + 0.58 * cycle);
        var prevCycle = Math.max(0, cycle - 0.085);
        var prevPull = prevCycle * prevCycle * (0.42 + 0.58 * prevCycle);

        sampleRoundRectPerimeter(rect.x, rect.y, rect.w, rect.h, r, sp[0], perimPtA);
        var dx = cx - perimPtA.x;
        var dy = cy - perimPtA.y;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        var tx = -dy / len;
        var ty = dx / len;
        var swirlAmp = sp[5] * 14 * s * Math.sin(cycle * Math.PI) * (1 - 0.45 * cycle);
        var prevSwirlAmp = sp[5] * 14 * s * Math.sin(prevCycle * Math.PI) * (1 - 0.45 * prevCycle);

        var px = perimPtA.x + dx * pull + tx * swirlAmp;
        var py = perimPtA.y + dy * pull + ty * swirlAmp;
        var qx = perimPtA.x + dx * prevPull + tx * prevSwirlAmp;
        var qy = perimPtA.y + dy * prevPull + ty * prevSwirlAmp;

        var pAlpha = Math.sin(cycle * Math.PI) * (0.48 + 0.52 * progress) * onset;
        if (pAlpha <= 0.01) continue;
        var color = RAINBOW_COLORS[(sp[3] + Math.floor(hueShift)) % RAINBOW_COLORS.length];
        var pr = sp[4] * (0.72 + 0.55 * progress) * (1 - 0.25 * cycle) * s;

        // 汇聚光尾
        c.globalAlpha = baseAlpha * pAlpha * 0.58;
        c.strokeStyle = color;
        c.lineWidth = Math.max(0.8, pr * 0.85);
        c.beginPath();
        c.moveTo(qx, qy);
        c.lineTo(px, py);
        c.stroke();

        // 虹光主粒 / 四角星
        c.globalAlpha = baseAlpha * pAlpha * 0.94;
        c.fillStyle = color;
        if (i % 3 === 0) {
          paintStar4(c, px, py, pr * 2.1, pr * 2.1, Math.max(0.45, pr * 0.5));
        } else {
          c.beginPath();
          c.arc(px, py, pr, 0, TAU);
          c.fill();
        }
        if (progress > 0.42) {
          c.globalAlpha = baseAlpha * pAlpha * 0.85;
          c.fillStyle = "#FFFFFF";
          c.beginPath();
          c.arc(px, py, Math.max(0.6, pr * 0.45), 0, TAU);
          c.fill();
        }
      }
    }
    c.restore();
  }

  // 4. 卡边底轨（提示整圈 3 秒总长度）+ 0→100% 彩虹进度能量光带 + 前沿星芒引导头
  c.globalAlpha = baseAlpha * 0.22 * onset;
  draw.strokeRoundRect(rect.x, rect.y, rect.w, rect.h, r, "rgba(255,255,255,0.85)", 1.4 * s);

  if (!reduced) {
    paintRainbowPerimeterArc(c, rect.x, rect.y, rect.w, rect.h, r, progress, (10.0 + 6.0 * progress) * s, baseAlpha * (0.24 + 0.28 * progress) * onset, hueShift, false);
  }
  paintRainbowPerimeterArc(c, rect.x, rect.y, rect.w, rect.h, r, progress, (4.0 + 2.4 * progress) * s, baseAlpha * (0.72 + 0.28 * progress) * onset, hueShift, false);
  paintRainbowPerimeterArc(c, rect.x, rect.y, rect.w, rect.h, r, progress, (1.4 + 0.9 * progress) * s, baseAlpha * (0.76 + 0.24 * progress) * onset, hueShift, true);

  // 进度前沿引导星芒
  sampleRoundRectPerimeter(rect.x, rect.y, rect.w, rect.h, r, progress, perimPtB);
  c.globalAlpha = baseAlpha;
  fillRadialUnit(c, perimPtB.x, perimPtB.y, (13 + 9 * progress) * s, (13 + 9 * progress) * s, RAINBOW_CORE_STOPS, (0.72 + 0.28 * progress) * onset);
  var headR = (5.0 + 4.5 * progress) * s;
  c.globalAlpha = baseAlpha * onset;
  c.fillStyle = "#FFFFFF";
  paintStar4(c, perimPtB.x, perimPtB.y, headR, headR, Math.max(0.7, headR * 0.24));

  c.restore();
}

/**
 * 满 3 秒虹光爆发特效（进入视频前短促绽放）：
 * 中心虹白强爆 + 扩张光环 + 卡边全亮闪框 + 18 道彩虹碎光迸散。
 */
function rainbowBurst(rect, p, options) {
  if (!(p > 0 && p < 1) || !rect || !(rect.w > 0) || !(rect.h > 0)) return;
  var c = draw.getCtx();
  var reduced = Boolean(options && options.reduced);
  var r = rect.r != null ? rect.r : Math.round(18 * rect.w / 280);
  var s = Math.max(0.65, Math.min(1.25, rect.w / 240));
  var cx = rect.x + rect.w / 2;
  var cy = rect.y + rect.h / 2;
  var baseAlpha = c.globalAlpha;

  var peak = 0.22;
  var env;
  if (p < peak) {
    var u = p / peak;
    env = 1 - (1 - u) * (1 - u) * (1 - u);
  } else {
    var d = (p - peak) / (1 - peak);
    env = (1 - d) * (1 - d);
  }
  if (!(env > 0.002)) return;

  var expand = animation.easing.outCubic(p);

  c.save();
  if (reduced) {
    fillRadialUnit(c, cx, cy, rect.w * 0.65, rect.h * 0.55, RAINBOW_BURST_STOPS, env * 0.68);
    c.globalAlpha = baseAlpha * env * 0.85;
    draw.strokeRoundRect(rect.x, rect.y, rect.w, rect.h, r, "#FFFFFF", 3 * s);
    c.restore();
    return;
  }

  // 1. 中心全卡彩虹光核强爆发
  fillRadialUnit(c, cx, cy, rect.w * (0.48 + 0.56 * expand), rect.h * (0.42 + 0.46 * expand), RAINBOW_HALO_STOPS, Math.min(1, env * 0.92));
  fillRadialUnit(c, cx, cy, rect.w * (0.36 + 0.40 * expand), rect.h * (0.30 + 0.34 * expand), RAINBOW_BURST_STOPS, Math.min(1, env));

  // 2. 卡边全亮彩虹闪框向外微微膨胀消散
  var pad = 10 * expand * s;
  paintRainbowPerimeterArc(c, rect.x - pad, rect.y - pad, rect.w + pad * 2, rect.h + pad * 2, r + pad * 0.6, 1, (8.5 * env + 1.5) * s, baseAlpha * env * 0.78, p * 6, false);
  c.globalAlpha = baseAlpha * env * 0.95;
  draw.strokeRoundRect(rect.x - pad * 0.4, rect.y - pad * 0.4, rect.w + pad * 0.8, rect.h + pad * 0.8, r + pad * 0.25, "#FFFFFF", (3.2 * env + 0.6) * s);

  // 3. 双层扩散虹光冲击环
  var ringR = Math.max(rect.w, rect.h) * (0.14 + 0.52 * expand);
  c.globalAlpha = baseAlpha * (1 - p) * (1 - p) * 0.82;
  c.strokeStyle = RAINBOW_COLORS[Math.floor((p * 12) % RAINBOW_COLORS.length)];
  c.lineWidth = (3.4 * (1 - p * 0.55)) * s;
  c.beginPath();
  c.arc(cx, cy, ringR, 0, TAU);
  c.stroke();

  if (p < 0.7) {
    var rp = p / 0.7;
    c.globalAlpha = baseAlpha * (1 - rp) * (1 - rp) * 0.88;
    c.strokeStyle = "#FFFFFF";
    c.lineWidth = (2.2 * (1 - rp * 0.5)) * s;
    c.beginPath();
    c.arc(cx, cy, Math.max(rect.w, rect.h) * (0.08 + 0.34 * animation.easing.outCubic(rp)), 0, TAU);
    c.stroke();
  }

  // 4. 中心炫目四角星芒 + 斜向棱镜射线
  var starRx = rect.w * (0.34 + 0.32 * expand);
  var starRy = rect.h * (0.28 + 0.26 * expand);
  c.globalAlpha = baseAlpha * env * 0.84;
  c.fillStyle = "#73C9F1";
  paintStar4(c, cx, cy, starRx, starRy, (6.0 * env + 1.2) * s);
  c.globalAlpha = baseAlpha * env;
  c.fillStyle = "#FFFFFF";
  paintStar4(c, cx, cy, starRx * 0.74, starRy * 0.74, (3.2 * env + 0.7) * s);

  var diag = rect.w * (0.24 + 0.26 * expand) * 0.7071;
  c.globalAlpha = baseAlpha * env * 0.80;
  c.strokeStyle = "#FFF8E8";
  c.lineWidth = (2.2 * env + 0.4) * s;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(cx - diag, cy - diag);
  c.lineTo(cx + diag, cy + diag);
  c.moveTo(cx + diag, cy - diag);
  c.lineTo(cx - diag, cy + diag);
  c.stroke();

  // 5. 18 道彩虹光粒与碎光从中心向外迸散
  var sparkFade = (1 - p) * Math.min(1, p * 8);
  if (sparkFade > 0.01) {
    var reach = Math.max(rect.w, rect.h) * 0.58;
    for (var i = 0; i < RAINBOW_BURST_SPARKS.length; i++) {
      var sp = RAINBOW_BURST_SPARKS[i];
      var a = sp[0];
      var dist = reach * sp[1] * (0.18 + 0.92 * expand);
      var ux = Math.cos(a);
      var uy = Math.sin(a);
      var px = cx + ux * dist;
      var py = cy + uy * dist;
      var color = RAINBOW_COLORS[sp[4]];
      var segLen = sp[2] * (1 - 0.5 * p) * s;
      c.globalAlpha = baseAlpha * sparkFade * 0.86;
      c.strokeStyle = color;
      c.lineWidth = Math.max(0.7, sp[3] * 0.78 * (1 - 0.4 * p) * s);
      c.beginPath();
      c.moveTo(px - ux * segLen, py - uy * segLen);
      c.lineTo(px, py);
      c.stroke();

      c.globalAlpha = baseAlpha * sparkFade * 0.96;
      c.fillStyle = i % 2 === 0 ? "#FFFFFF" : color;
      var sr = sp[3] * (1 - 0.45 * p) * s;
      if (i % 3 === 0) {
        paintStar4(c, px, py, sr * 2.0, sr * 2.0, Math.max(0.45, sr * 0.45));
      } else {
        c.beginPath();
        c.arc(px, py, sr, 0, TAU);
        c.fill();
      }
    }
  }
  c.restore();
}

/**
 * 提前松手或划动超阈值时的虹光消散特效：
 * 已累积的卡边虹光与光粒柔和向外散开并淡出归零，不触发视频。
 */
function rainbowDissipate(rect, fromP, p, options) {
  var prev = animation.clamp01(fromP || 0);
  if (!(prev > 0.01) || !(p > 0 && p < 1) || !rect || !(rect.w > 0) || !(rect.h > 0)) return;
  var c = draw.getCtx();
  var reduced = Boolean(options && options.reduced);
  var r = rect.r != null ? rect.r : Math.round(18 * rect.w / 280);
  var s = Math.max(0.65, Math.min(1.25, rect.w / 240));
  var cx = rect.x + rect.w / 2;
  var cy = rect.y + rect.h / 2;
  var baseAlpha = c.globalAlpha;

  var ease = animation.easing.outCubic(p);
  var fade = (1 - ease) * (1 - p * 0.25);
  var strength = prev * fade;
  if (!(strength > 0.005)) return;

  var drift = 7 * ease * s;
  c.save();
  // 1. 残留进度光带轻微外扩并消散
  paintRainbowPerimeterArc(
    c,
    rect.x - drift,
    rect.y - drift,
    rect.w + drift * 2,
    rect.h + drift * 2,
    r + drift * 0.5,
    prev,
    (4.0 + 2.0 * prev) * (1 - 0.45 * ease) * s,
    baseAlpha * fade * (0.45 + 0.45 * prev),
    prev * 4.5,
    false
  );

  // 2. 中心残光柔和散去
  c.globalAlpha = baseAlpha;
  fillRadialUnit(
    c,
    cx,
    cy,
    rect.w * (0.18 + 0.34 * prev) * (1 + 0.22 * ease),
    rect.h * (0.16 + 0.28 * prev) * (1 + 0.22 * ease),
    RAINBOW_HALO_STOPS,
    strength * 0.36
  );

  // 3. 已汇入的光粒反向柔和外飘并缩小消失
  if (!reduced) {
    var count = Math.min(RAINBOW_PARTICLES.length, Math.max(6, Math.round(6 + prev * 18)));
    for (var i = 0; i < count; i++) {
      var sp = RAINBOW_PARTICLES[i];
      var cycle = (prev * (2.2 + sp[2] * 1.6) + sp[1]) % 1;
      var pull = cycle * cycle * (0.42 + 0.58 * cycle);
      sampleRoundRectPerimeter(rect.x, rect.y, rect.w, rect.h, r, sp[0], perimPtA);
      var dx = cx - perimPtA.x;
      var dy = cy - perimPtA.y;
      var px = perimPtA.x + dx * pull;
      var py = perimPtA.y + dy * pull;
      // 向外漂散并微微上浮
      var outX = px - cx;
      var outY = py - cy;
      var outLen = Math.sqrt(outX * outX + outY * outY) || 1;
      var mx = px + (outX / outLen) * (14 + sp[2] * 10) * ease * s;
      var my = py + (outY / outLen) * (14 + sp[2] * 10) * ease * s - 8 * ease * s;
      var mr = sp[4] * (1 - 0.65 * ease) * s;
      if (!(mr > 0.15)) continue;
      c.globalAlpha = baseAlpha * fade * (0.40 + 0.45 * prev);
      c.fillStyle = RAINBOW_COLORS[sp[3]];
      c.beginPath();
      c.arc(mx, my, mr, 0, TAU);
      c.fill();
    }
  }
  c.restore();
}

var REVEAL_RAY_ANGLES = [
  0, 0.5236, 1.0472, 1.5708, 2.0944, 2.618,
  3.1416, 3.6652, 4.1888, 4.7124, 5.236, 5.7596,
];
// #56 局部深青绒舞台底光（严格局限在卡图背后，外围保留明亮主题不推翻，让舞台光线与卡图强对比 pop 出来）
var REVEAL_STAGE_DEEP_STOPS = [
  [0, "rgba(11,31,42,0.88)"],
  [0.46, "rgba(15,46,58,0.72)"],
  [0.74, "rgba(14,92,96,0.24)"],
  [1, "rgba(14,92,96,0)"],
];
var REVEAL_BLOOM_PINK_STOPS = [
  [0, "rgba(232,126,158,0.48)"],
  [0.36, "rgba(232,148,168,0.28)"],
  [0.68, "rgba(218,172,76,0.14)"],
  [1, "rgba(232,148,168,0)"],
];
var REVEAL_BLOOM_GOLD_STOPS = [
  [0, "rgba(255,244,210,0.72)"],
  [0.34, "rgba(236,192,92,0.42)"],
  [0.68, "rgba(232,148,168,0.18)"],
  [1, "rgba(218,172,76,0)"],
];
// 16 颗揭晓粉色+金青庆祝星光/花瓣微粒（固定表，零每帧分配）：[angle, distFactor, size, colorKind]
var REVEAL_CELEBRATE_SPARKS = [
  [0.18, 0.62, 3.8, 0], [0.58, 0.74, 3.2, 1], [0.96, 0.66, 4.0, 0], [1.38, 0.80, 3.0, 2],
  [1.76, 0.64, 3.6, 1], [2.18, 0.76, 3.4, 0], [2.56, 0.68, 4.1, 0], [2.98, 0.82, 3.0, 1],
  [3.36, 0.64, 3.8, 0], [3.78, 0.75, 3.3, 2], [4.16, 0.66, 4.0, 1], [4.58, 0.78, 3.2, 0],
  [4.96, 0.65, 3.7, 0], [5.38, 0.77, 3.1, 1], [5.76, 0.68, 3.9, 0], [6.08, 0.74, 3.0, 2],
];

/**
 * 揭晓与合成时刻统一庆祝光效（绘在卡面后方，与卡面共用同一居中变换逐帧同步缩放，零 shadowBlur）：
 * 首次与后续、普卡/彩光/特效、Canvas 与 PAG 路径全部执行同一套庆祝：
 * 1. 暖金 + 柔粉放射光晕（浅色明亮底上清晰可见、无暗黑压抑感）
 * 2. 12 道金/粉交替仪式放射光线（缓慢旋转）
 * 3. 三层同心扩张庆祝光环（暖金 + 柔粉 + 青/角色色）
 * 4. 16 颗粉色与暖金庆祝星芒/花瓣粒子
 */
function revealCelebrate(rect, p, color, reduced) {
  if (!(p >= 0 && p < 1) || !rect || !(rect.w > 0) || !(rect.h > 0)) return;
  var c = draw.getCtx();
  var cx = rect.x + rect.w / 2;
  var cy = rect.y + rect.h / 2;
  var baseAlpha = c.globalAlpha;
  var ritualGold = "#d89c2e";
  var celebratePink = "#e67c9a";
  var outerTone = color || "#0e7c7b";
  var expand = animation.easing.outCubic(p);
  // 快速起光 + 饱满停留平台 + 柔和收光，避免中后段突然掉回纯白无光
  var env;
  if (p < 0.14) {
    env = 0.48 + 0.52 * (p / 0.14);
  } else if (p < 0.66) {
    env = 1 - 0.16 * ((p - 0.14) / 0.52);
  } else {
    var tail = (p - 0.66) / 0.34;
    env = 0.84 * (1 - tail * tail);
  }
  if (!(env > 0.005)) return;

  var maxDim = Math.max(rect.w, rect.h);
  c.save();

  // 0. #56 局部深背景舞台绒光（严格收束在卡周局部，外围明亮底色不推翻）+ 顶部舞台斜向聚光束
  fillRadialUnit(c, cx, cy, maxDim * (0.64 + 0.08 * expand), maxDim * (0.58 + 0.08 * expand), REVEAL_STAGE_DEEP_STOPS, env * (reduced ? 0.86 : 0.96));
  if (!reduced && typeof c.beginPath === "function") {
    var beamTopY = cy - maxDim * 0.76;
    var beamBotY = cy + maxDim * 0.44;
    var beamSpread = maxDim * (0.34 + 0.08 * expand);
    // 左上暖金主舞台光束 + 右上柔粉补光束（零 shadowBlur）
    c.fillStyle = "#ffe8a6";
    c.globalAlpha = baseAlpha * env * 0.20;
    c.beginPath();
    c.moveTo(cx - maxDim * 0.30, beamTopY);
    c.lineTo(cx - maxDim * 0.12, beamTopY);
    c.lineTo(cx + beamSpread * 0.85, beamBotY);
    c.lineTo(cx - beamSpread * 0.45, beamBotY);
    c.closePath();
    c.fill();

    c.fillStyle = "#f4b0c7";
    c.globalAlpha = baseAlpha * env * 0.16;
    c.beginPath();
    c.moveTo(cx + maxDim * 0.12, beamTopY);
    c.lineTo(cx + maxDim * 0.30, beamTopY);
    c.lineTo(cx + beamSpread * 0.45, beamBotY);
    c.lineTo(cx - beamSpread * 0.85, beamBotY);
    c.closePath();
    c.fill();
  }

  // 1. 柔粉 + 暖金双层庆祝光晕（衬于局部深舞台之上，光线与卡图层次鲜明、零残影）
  fillRadialUnit(c, cx, cy, maxDim * (0.72 + 0.22 * expand), maxDim * (0.66 + 0.20 * expand), REVEAL_BLOOM_PINK_STOPS, env * (reduced ? 0.68 : 0.96));
  fillRadialUnit(c, cx, cy, maxDim * (0.52 + 0.16 * expand), maxDim * (0.48 + 0.14 * expand), REVEAL_BLOOM_GOLD_STOPS, env * (reduced ? 0.74 : 1));

  // 2. 12 道金/粉交替放射庆祝光线（与卡面同居中变换缩放，减弱动效时保留静态柔和光晕）
  if (!reduced && typeof c.beginPath === "function") {
    var rayLen = maxDim * (0.72 + 0.30 * expand);
    var rot = p * 0.22;
    for (var i = 0; i < REVEAL_RAY_ANGLES.length; i++) {
      var isPinkRay = i % 2 === 1;
      var a = REVEAL_RAY_ANGLES[i] + rot;
      var spread = isPinkRay ? 0.064 : 0.082;
      var len = isPinkRay ? rayLen * 0.92 : rayLen;
      c.fillStyle = isPinkRay ? celebratePink : ritualGold;
      c.globalAlpha = baseAlpha * env * (isPinkRay ? 0.40 : 0.44);
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(cx + Math.cos(a - spread) * len, cy + Math.sin(a - spread) * len);
      c.lineTo(cx + Math.cos(a + spread) * len, cy + Math.sin(a + spread) * len);
      c.closePath();
      c.fill();
    }
  }

  // 3. 三层扩张庆祝光环（柔粉外环 + 暖金中环 + 青/角色色内环，与卡面同步缩放零错位）
  if (p < 0.88 && typeof c.arc === "function") {
    var rp = p / 0.88;
    var rEase = animation.easing.outCubic(rp);
    var ringR = maxDim * (0.36 + 0.44 * rEase);
    c.globalAlpha = baseAlpha * (1 - rp * rp) * (reduced ? 0.34 : 0.58);
    c.strokeStyle = celebratePink;
    c.lineWidth = Math.max(1.2, 2.8 * (1 - rp * 0.52));
    c.beginPath();
    c.arc(cx, cy, ringR, 0, TAU);
    c.stroke();
  }
  if (!reduced && p < 0.74 && typeof c.arc === "function") {
    var rp2 = p / 0.74;
    var rEase2 = animation.easing.outCubic(rp2);
    var ringR2 = maxDim * (0.28 + 0.34 * rEase2);
    c.globalAlpha = baseAlpha * (1 - rp2 * rp2) * 0.62;
    c.strokeStyle = ritualGold;
    c.lineWidth = Math.max(1.0, 2.2 * (1 - rp2 * 0.45));
    c.beginPath();
    c.arc(cx, cy, ringR2, 0, TAU);
    c.stroke();
  }
  if (!reduced && p < 0.60 && typeof c.arc === "function") {
    var rp3 = p / 0.60;
    var rEase3 = animation.easing.outCubic(rp3);
    var ringR3 = maxDim * (0.22 + 0.26 * rEase3);
    c.globalAlpha = baseAlpha * (1 - rp3 * rp3) * 0.46;
    c.strokeStyle = outerTone;
    c.lineWidth = Math.max(0.9, 1.6 * (1 - rp3 * 0.45));
    c.beginPath();
    c.arc(cx, cy, ringR3, 0, TAU);
    c.stroke();
  }

  // 4. 16 颗粉色与暖金庆祝星芒/花瓣微粒（环绕卡面外扩，零每帧分配）
  if (!reduced) {
    var spFade = env * Math.min(1, p * 7 + 0.25);
    var spScale = 1 - p * 0.32;
    for (var si = 0; si < REVEAL_CELEBRATE_SPARKS.length; si++) {
      var sp = REVEAL_CELEBRATE_SPARKS[si];
      var sa = sp[0] + p * 0.16;
      var dist = maxDim * (0.34 + sp[1] * 0.44 * expand);
      var sx = cx + Math.cos(sa) * dist * 0.88;
      var sy = cy + Math.sin(sa) * dist;
      var sr = sp[2] * spScale;
      var ck = sp[3];
      c.fillStyle = ck === 0 ? celebratePink : (ck === 1 ? ritualGold : "#1ca09c");
      c.globalAlpha = baseAlpha * spFade * (ck === 0 ? 0.78 : (ck === 1 ? 0.74 : 0.56));
      if (si % 2 === 0) {
        paintStar4(c, sx, sy, sr * 1.9, sr * 1.9, Math.max(0.55, sr * 0.45));
      } else {
        c.beginPath();
        c.arc(sx, sy, sr * 0.85, 0, TAU);
        c.fill();
      }
    }
  }
  // 5. #56 卡图立体 pop 托底（多层柔边暗影与金边贴合卡框，零 shadowBlur，随卡面同步缩放无残影）
  if (typeof draw.roundRect === "function") {
    var cr = typeof rect.r === "number" ? rect.r : 16;
    c.fillStyle = "#06141b";
    c.globalAlpha = baseAlpha * env * 0.22;
    draw.roundRect(rect.x - 5, rect.y + 8, rect.w + 10, rect.h + 10, cr + 4);
    c.fill();
    c.globalAlpha = baseAlpha * env * 0.34;
    draw.roundRect(rect.x - 2, rect.y + 4, rect.w + 4, rect.h + 4, cr + 2);
    c.fill();
    if (typeof draw.strokeRoundRect === "function") {
      c.globalAlpha = baseAlpha * env * 0.52;
      draw.strokeRoundRect(rect.x - 1.5, rect.y - 1.5, rect.w + 3, rect.h + 3, cr + 1.5, "#f4d27e", 1.5);
    }
  }
  c.restore();
}

/** #58/#66 锐利金青矢量 motif（各屏一致的希腊仪式双角框、同心金青弧与菱星；零 shadowBlur，不糊不抢卡面） */
function paintMotif(ctx, w, h, opts) {
  if (!ctx || typeof ctx.beginPath !== "function") return;
  var o = opts || {};
  var ox = o.offsetX || 0;
  var oy = o.offsetY || 0;
  var goldLine = o.goldLine || "rgba(181,132,38,0.44)";
  var goldAccent = o.goldAccent || "rgba(181,132,38,0.72)";
  var tealLine = o.tealLine || "rgba(14,124,123,0.34)";
  ctx.save();
  if (ox || oy) ctx.translate(ox, oy);
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";

  if (typeof ctx.arc === "function") {
    var minDim = Math.min(w, h);
    ctx.strokeStyle = goldLine;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.arc(w * 0.94, h * 0.08, minDim * 0.34, Math.PI * 0.52, Math.PI * 1.06);
    ctx.stroke();

    ctx.strokeStyle = tealLine;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(w * 0.94, h * 0.08, minDim * 0.42, Math.PI * 0.56, Math.PI * 1.04);
    ctx.stroke();

    ctx.strokeStyle = tealLine;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(w * 0.06, h * 0.92, minDim * 0.36, -Math.PI * 0.48, Math.PI * 0.04);
    ctx.stroke();

    ctx.strokeStyle = goldLine;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.arc(w * 0.06, h * 0.92, minDim * 0.28, -Math.PI * 0.46, Math.PI * 0.02);
    ctx.stroke();
  }

  var m = 10.5;
  var arm = 22;
  ctx.strokeStyle = goldLine;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(m, m + arm); ctx.lineTo(m, m); ctx.lineTo(m + arm, m);
  ctx.moveTo(w - m - arm, m); ctx.lineTo(w - m, m); ctx.lineTo(w - m, m + arm);
  ctx.moveTo(m, h - m - arm); ctx.lineTo(m, h - m); ctx.lineTo(m + arm, h - m);
  ctx.moveTo(w - m - arm, h - m); ctx.lineTo(w - m, h - m); ctx.lineTo(w - m, h - m - arm);
  ctx.stroke();

  var m2 = 15.5;
  var arm2 = 13;
  ctx.strokeStyle = tealLine;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(m2, m2 + arm2); ctx.lineTo(m2, m2); ctx.lineTo(m2 + arm2, m2);
  ctx.moveTo(w - m2 - arm2, m2); ctx.lineTo(w - m2, m2); ctx.lineTo(w - m2, m2 + arm2);
  ctx.moveTo(m2, h - m2 - arm2); ctx.lineTo(m2, h - m2); ctx.lineTo(m2 + arm2, h - m2);
  ctx.moveTo(w - m2 - arm2, h - m2); ctx.lineTo(w - m2, h - m2); ctx.lineTo(w - m2, h - m2 - arm2);
  ctx.stroke();

  if (h > 220) {
    var segY0 = Math.round(h * 0.34) + 0.5;
    var segY1 = Math.round(h * 0.66) + 0.5;
    ctx.strokeStyle = goldLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(m, segY0); ctx.lineTo(m, segY1);
    ctx.moveTo(w - m, segY0); ctx.lineTo(w - m, segY1);
    ctx.stroke();
  }

  var stars = [
    [m + 6, m + 6, 3.0, goldAccent],
    [w - m - 6, m + 6, 3.0, goldAccent],
    [m + 6, h - m - 6, 3.0, goldAccent],
    [w - m - 6, h - m - 6, 3.0, goldAccent],
    [w * 0.11, h * 0.13, 3.6, goldAccent],
    [w * 0.89, h * 0.19, 3.2, tealLine],
    [w * 0.88, h * 0.82, 3.6, goldAccent],
    [w * 0.12, h * 0.78, 3.2, tealLine],
  ];
  for (var i = 0; i < stars.length; i++) {
    var st = stars[i];
    var sx = st[0], sy = st[1], sr = st[2];
    ctx.fillStyle = st[3];
    ctx.beginPath();
    ctx.moveTo(sx, sy - sr);
    ctx.lineTo(sx + sr * 0.68, sy);
    ctx.lineTo(sx, sy + sr);
    ctx.lineTo(sx - sr * 0.68, sy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

module.exports = {
  halo: halo,
  burst: burst,
  sweep: sweep,
  revealCelebrate: revealCelebrate,
  paintMotif: paintMotif,
  tearLine: tearLine,
  tearFlash: tearFlash,
  rainbowCharge: rainbowCharge,
  rainbowBurst: rainbowBurst,
  rainbowDissipate: rainbowDissipate,
  MAX_PARTICLES: MAX_PARTICLES,
};
