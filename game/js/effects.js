/** 有上限、可按时间直接采样的光效，不分配逐帧粒子对象或加载图片。 */
var draw = require("./draw.js");
var animation = require("./animation.js");
var MAX_PARTICLES = 24;
var TAU = Math.PI * 2;
var SWEEP_STOPS = [[0, "rgba(255,255,255,0)"], [0.5, "rgba(255,255,255,0.52)"], [1, "rgba(255,255,255,0)"]];
var TEAR_TIP_STOPS = [
  [0, "rgba(255,255,255,0.98)"],
  [0.24, "rgba(122,208,255,0.84)"],
  [0.56, "rgba(0,122,255,0.34)"],
  [1, "rgba(0,122,255,0)"],
];
var TEAR_FLASH_FLARE_STOPS = [
  [0, "rgba(255,255,255,0.98)"],
  [0.20, "rgba(135,214,255,0.82)"],
  [0.52, "rgba(0,122,255,0.30)"],
  [1, "rgba(0,122,255,0)"],
];
var TEAR_FLASH_HALO_STOPS = [
  [0, "rgba(170,226,255,0.58)"],
  [0.34, "rgba(0,122,255,0.26)"],
  [0.68, "rgba(0,122,255,0.06)"],
  [1, "rgba(0,122,255,0)"],
];
// 沿撕口归一化的微小撕裂起伏（0..1，两端平滑归零，打破笔直激光感，零每帧分配）。
var TEAR_LINE_JAG = [
  0, 0.35, -0.55, 0.72, -0.40, 0.85, -0.68, 0.45,
  -0.80, 0.62, -0.48, 0.78, -0.60, 0.50, -0.32, 0.22, 0,
];
// 固定微粒表：[xNorm, distX, distY, radius]，聚焦在撕口附近，避免每帧分配对象。
var TEAR_FLASH_SPARKS = [
  [-0.32, -12, -16, 1.7],
  [-0.18, -7, -21, 2.0],
  [-0.07, -4, 13, 1.5],
  [0.05, 3, -22, 2.1],
  [0.17, 8, 12, 1.6],
  [0.30, 12, -17, 1.8],
  [-0.38, -14, 8, 1.3],
  [0.38, 14, 8, 1.3],
];
var TEAR_FLASH_PEAK = 0.14;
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

function burst(rect, p, color, seed, count) {
  if (!(p > 0 && p < 1)) return;
  var n = Math.min(MAX_PARTICLES, count == null ? 16 : Math.max(0, count));
  if (n <= 0) return;
  var c = draw.getCtx();
  var x = rect.x + rect.w / 2;
  var y = rect.y + rect.h / 2;
  var fall = p * p * 24;
  var sizeScale = 1 - p * 0.65;
  c.save();
  var fade = c.globalAlpha * Math.sin(p * Math.PI);
  c.fillStyle = color;
  c.strokeStyle = color;
  c.lineWidth = 1;
  for (var i = 0; i < n; i++) {
    var a = noise(i, seed) * TAU;
    var distance = rect.w * (0.38 + p * (0.3 + noise(i + 31, seed) * 0.45));
    var px = x + Math.cos(a) * distance;
    var py = y + Math.sin(a) * distance * 1.25 + fall;
    var size = (1 + noise(i + 67, seed) * 2) * sizeScale;
    c.globalAlpha = fade * (0.45 + noise(i + 101, seed) * 0.5);
    if (i % 3 === 0) {
      c.beginPath();
      c.moveTo(px - size * 2, py);
      c.lineTo(px + size * 2, py);
      c.moveTo(px, py - size * 2);
      c.lineTo(px, py + size * 2);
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
  var last = TEAR_LINE_JAG.length - 1;
  var pos = animation.clamp01(t) * last;
  var i = Math.floor(pos);
  if (i >= last) return TEAR_LINE_JAG[last];
  var frac = pos - i;
  return TEAR_LINE_JAG[i] + (TEAR_LINE_JAG[i + 1] - TEAR_LINE_JAG[i]) * frac;
}

/** 沿 [left, right] 描绘带轻微箔袋撕裂起伏的折线，端点精确落在 [left, right] 不越出包边。 */
function traceTearPath(c, seamX, seamW, left, right, y, amp) {
  var last = TEAR_LINE_JAG.length - 1;
  c.beginPath();
  c.moveTo(left, y + tearJagAt((left - seamX) / seamW) * amp);
  if (amp > 0.01) {
    for (var i = 1; i < last; i++) {
      var x = seamX + (i / last) * seamW;
      if (x > left + 0.5 && x < right - 0.5) {
        c.lineTo(x, y + TEAR_LINE_JAG[i] * amp);
      }
    }
  }
  c.lineTo(right, y + tearJagAt((right - seamX) / seamW) * amp);
}

/**
 * 撕包能量蓝线：贴合封口撕开几何、严格不越出包身边缘，带轻微箔纸撕裂起伏；
 * 多层描边代替 shadowBlur 以保证微信小游戏帧率。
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

  // 内缩少许像素 + 水平裁剪，彻底杜绝圆头描边与裂口光点探出卡包左右边缘。
  var edgePad = Math.min(2.2 * s, seam.w * 0.02);
  var minX = seam.x + edgePad;
  var maxX = seam.x + seam.w - edgePad;
  var spanW = Math.max(1, maxX - minX);
  var tearX = minX + spanW * (dir > 0 ? progress : 1 - progress);
  var left = dir > 0 ? minX : tearX;
  var right = dir > 0 ? tearX : maxX;
  var y = seam.y;
  var jagAmp = reduced ? 0 : 1.05 * s;

  var fadeIn = progress < 0.06 ? progress / 0.06 : 1;
  var energy = (0.48 + 0.52 * progress) * fadeIn;
  var baseAlpha = c.globalAlpha * alpha * energy;
  if (!(baseAlpha > 0.002)) return;

  c.save();
  // 严格限制在卡包宽度内（仅水平裁切，纵向留足光晕空间），不越出箔包轮廓。
  if (typeof c.rect === "function" && typeof c.clip === "function") {
    c.beginPath();
    c.rect(seam.x, y - 24 * s, seam.w, 48 * s);
    c.clip();
  }
  c.lineJoin = "round";
  // 1. 贴合撕口的柔和外辉光（butt 端帽避免探出边缘，无 shadowBlur）
  if (!reduced) {
    c.lineCap = "butt";
    c.globalAlpha = baseAlpha * (0.16 + 0.10 * progress);
    c.strokeStyle = "#007AFF";
    c.lineWidth = (6.6 + 2.4 * progress) * s;
    traceTearPath(c, seam.x, seam.w, left, right, y, jagAmp * 0.7);
    c.stroke();
  }
  // 2. 中层系统蓝霓虹光晕
  c.lineCap = "round";
  c.globalAlpha = baseAlpha * (reduced ? 0.34 : 0.42 + 0.16 * progress);
  c.strokeStyle = "#007AFF";
  c.lineWidth = (3.6 + 1.4 * progress) * s;
  traceTearPath(c, seam.x, seam.w, left, right, y, jagAmp * 0.9);
  c.stroke();
  // 3. 亮蓝撕裂主干
  c.globalAlpha = baseAlpha * (0.82 + 0.16 * progress);
  c.strokeStyle = "#4DA6FF";
  c.lineWidth = (1.75 + 0.65 * progress) * s;
  traceTearPath(c, seam.x, seam.w, left, right, y, jagAmp);
  c.stroke();
  // 4. 冰白蓝细裂芯
  c.globalAlpha = baseAlpha * (0.88 + 0.12 * progress);
  c.strokeStyle = "#EDF7FF";
  c.lineWidth = (0.85 + 0.35 * progress) * s;
  traceTearPath(c, seam.x, seam.w, left, right, y, jagAmp);
  c.stroke();

  // 5. 划动前沿撕裂火花（聚焦在正在撕开的裂口点，随撕开推进）
  if (showTip && !reduced) {
    var tipY = y + tearJagAt((tearX - seam.x) / seam.w) * jagAmp;
    c.globalAlpha = baseAlpha;
    fillRadialUnit(c, tearX, tipY, (10 + 5 * progress) * s, (6.5 + 3 * progress) * s, TEAR_TIP_STOPS, 0.92);
    var tipR = (3.6 + 2.2 * progress) * s;
    c.globalAlpha = baseAlpha * 0.96;
    c.fillStyle = "#FFFFFF";
    paintStar4(c, tearX, tipY, tipR * 1.15, tipR * 0.8, Math.max(0.6, tipR * 0.2));
  }
  c.restore();
}

/**
 * 撕开瞬间闪光：收敛在撕口处的短暂迸发（锋利光芒 + 紧凑光晕 + 少量星芒），
 * 不做整屏弥散洗白，扇开前彻底散净不留雾感。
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
    fillRadialUnit(c, cx, cy, w * 0.44, 11 * s, TEAR_FLASH_HALO_STOPS, calm * calm * 0.34);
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
    env = kd * kd * Math.sqrt(kd); // 短促收光，中后段干脆消散不留雾感
  }
  if (!(env > 0.002)) return;

  var expand = animation.easing.outCubic(p);
  var baseAlpha = c.globalAlpha;

  c.save();
  // 1. 聚焦在撕口附近的紧凑光晕（不再扩展到整屏）
  fillRadialUnit(c, cx, cy, w * (0.36 + 0.18 * expand), (16 + 14 * expand) * s, TEAR_FLASH_HALO_STOPS, env * 0.64);

  // 2. 沿封口裂开的锐利水平强光带
  fillRadialUnit(c, cx, cy, w * (0.40 + 0.12 * expand), (8.5 + 5.5 * env) * (1 - 0.45 * p) * s, TEAR_FLASH_FLARE_STOPS, env * 0.94);

  // 3. 撕口裂开的亮白横芒（严格收敛在包宽之内）
  var lineHalf = w * (0.40 + 0.06 * expand);
  c.globalAlpha = baseAlpha * env * 0.88;
  c.strokeStyle = "#FFFFFF";
  c.lineCap = "round";
  c.lineWidth = (2.0 * env + 0.5) * s;
  c.beginPath();
  c.moveTo(cx - lineHalf, cy);
  c.lineTo(cx + lineHalf, cy);
  c.stroke();

  // 4. 短促扩散的细蓝光环（前 62% 收完）
  if (p < 0.62) {
    var rp = p / 0.62;
    var rExpand = animation.easing.outCubic(rp);
    var ringR = w * (0.08 + 0.15 * rExpand);
    c.globalAlpha = baseAlpha * (1 - rp) * (1 - rp) * 0.42;
    c.strokeStyle = "#5AC8FA";
    c.lineWidth = (1.5 * (1 - rp * 0.55)) * s;
    c.beginPath();
    c.arc(cx, cy, ringR, 0, TAU);
    c.stroke();
  }

  // 5. 紧凑高对比主星芒与斜向微芒（聚焦撕口中心）
  var starRx = w * (0.24 + 0.15 * expand);
  var starRy = (15 + 13 * expand) * s;
  c.globalAlpha = baseAlpha * env * 0.78;
  c.fillStyle = "#3399FF";
  paintStar4(c, cx, cy, starRx, starRy, (2.6 * env + 0.6) * s);

  c.globalAlpha = baseAlpha * env * 0.98;
  c.fillStyle = "#FFFFFF";
  paintStar4(c, cx, cy, starRx * 0.72, starRy * 0.68, (1.45 * env + 0.35) * s);

  var diag = (12 + 10 * expand) * s * 0.7071;
  c.globalAlpha = baseAlpha * env * 0.60;
  c.strokeStyle = "#C4E8FF";
  c.lineWidth = (1.2 * env + 0.3) * s;
  c.beginPath();
  c.moveTo(cx - diag, cy - diag);
  c.lineTo(cx + diag, cy + diag);
  c.moveTo(cx + diag, cy - diag);
  c.lineTo(cx - diag, cy + diag);
  c.stroke();

  // 6. 撕口左右两点次星芒（落在包内）
  var subRx = w * (0.09 + 0.06 * expand);
  var subRy = (7.5 + 4.5 * expand) * s;
  var subOff = w * 0.25;
  var subWaist = (0.9 * env + 0.25) * s;
  c.globalAlpha = baseAlpha * env * 0.80;
  c.fillStyle = "#E8F6FF";
  paintStar4(c, cx - subOff, cy, subRx, subRy, subWaist);
  paintStar4(c, cx + subOff, cy, subRx, subRy, subWaist);

  // 7. 固定 8 颗蓝白细光点向撕口周围短距逸散（零分配）
  var sparkSizeScale = (1 - 0.55 * p) * s;
  for (var i = 0; i < TEAR_FLASH_SPARKS.length; i++) {
    var sp = TEAR_FLASH_SPARKS[i];
    var mx = cx + sp[0] * w + sp[1] * expand * s;
    var my = cy + sp[2] * expand * s;
    var mr = sp[3] * sparkSizeScale;
    if (!(mr > 0.1)) continue;
    c.globalAlpha = baseAlpha * env * (i % 2 === 0 ? 0.90 : 0.76);
    c.fillStyle = i % 2 === 0 ? "#FFFFFF" : "#5AC8FA";
    c.beginPath();
    c.arc(mx, my, mr, 0, TAU);
    c.fill();
  }
  c.restore();
}

module.exports = {
  halo: halo,
  burst: burst,
  sweep: sweep,
  tearLine: tearLine,
  tearFlash: tearFlash,
  MAX_PARTICLES: MAX_PARTICLES,
};
