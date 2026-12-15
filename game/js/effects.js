/** 有上限、可按时间直接采样的光效，不分配逐帧粒子对象或加载图片。 */
var draw = require("./draw.js");
var animation = require("./animation.js");
var MAX_PARTICLES = 24;
var TAU = Math.PI * 2;
var SWEEP_STOPS = [[0, "rgba(255,255,255,0)"], [0.5, "rgba(255,255,255,0.52)"], [1, "rgba(255,255,255,0)"]];
var TEAR_TIP_STOPS = [
  [0, "rgba(255,255,255,0.98)"],
  [0.24, "rgba(122,208,255,0.82)"],
  [0.56, "rgba(0,122,255,0.34)"],
  [1, "rgba(0,122,255,0)"],
];
var TEAR_FLASH_FLARE_STOPS = [
  [0, "rgba(255,255,255,0.96)"],
  [0.22, "rgba(130,210,255,0.78)"],
  [0.55, "rgba(0,122,255,0.32)"],
  [1, "rgba(0,122,255,0)"],
];
var TEAR_FLASH_HALO_STOPS = [
  [0, "rgba(148,218,255,0.52)"],
  [0.36, "rgba(0,122,255,0.28)"],
  [0.72, "rgba(0,122,255,0.08)"],
  [1, "rgba(0,122,255,0)"],
];
// 固定微粒表：[xNorm, distX, distY, radius]，避免每帧分配对象。
var TEAR_FLASH_SPARKS = [
  [-0.36, -18, -24, 1.9],
  [-0.22, -10, -32, 2.3],
  [-0.08, -5, 20, 1.7],
  [0.06, 4, -34, 2.4],
  [0.20, 11, 18, 1.8],
  [0.34, 17, -26, 2.1],
  [-0.44, -22, 11, 1.5],
  [0.44, 22, 11, 1.5],
];
var TEAR_FLASH_PEAK = 0.18;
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

/**
 * 撕包能量蓝线：沿封口撕开线随划动进度延伸增强，多层描边代替 shadowBlur 以保证微信小游戏帧率。
 * seam = { x, y, w }（卡包撕口左端 x、撕口纵坐标 y、卡包宽 w）。
 */
function tearLine(seam, p, direction, options) {
  var progress = animation.clamp01(p || 0);
  var alpha = options && options.alpha != null ? animation.clamp01(options.alpha) : 1;
  if (!(progress > 0.005) || !(alpha > 0.005) || !seam || !(seam.w > 0)) return;
  var c = draw.getCtx();
  var dir = direction === -1 ? -1 : 1;
  var tearX = seam.x + seam.w * (dir > 0 ? progress : 1 - progress);
  var left = dir > 0 ? seam.x : tearX;
  var right = dir > 0 ? tearX : seam.x + seam.w;
  var y = seam.y;
  var s = Math.max(0.65, Math.min(1.25, (options && options.scale) || (seam.w / 139)));
  var reduced = Boolean(options && options.reduced);
  var showTip = options && options.showTip != null ? Boolean(options.showTip) : progress < 1;

  var fadeIn = progress < 0.06 ? progress / 0.06 : 1;
  var energy = (0.45 + 0.55 * progress) * fadeIn;
  var baseAlpha = c.globalAlpha * alpha * energy;
  if (!(baseAlpha > 0.002)) return;

  c.save();
  c.lineCap = "round";
  // 1. 柔和外辉光（多层描边，避免 shadowBlur 触发离屏模糊）
  if (!reduced) {
    c.globalAlpha = baseAlpha * (0.18 + 0.10 * progress);
    c.strokeStyle = "#007AFF";
    c.lineWidth = (10 + 4 * progress) * s;
    c.beginPath();
    c.moveTo(left, y);
    c.lineTo(right, y);
    c.stroke();
  }
  // 2. 中层系统蓝霓虹光晕
  c.globalAlpha = baseAlpha * (reduced ? 0.36 : 0.42 + 0.18 * progress);
  c.strokeStyle = "#007AFF";
  c.lineWidth = (5.2 + 2.0 * progress) * s;
  c.beginPath();
  c.moveTo(left, y);
  c.lineTo(right, y);
  c.stroke();
  // 3. 亮蓝能量主干
  c.globalAlpha = baseAlpha * (0.82 + 0.16 * progress);
  c.strokeStyle = "#4DA6FF";
  c.lineWidth = (2.3 + 0.9 * progress) * s;
  c.beginPath();
  c.moveTo(left, y);
  c.lineTo(right, y);
  c.stroke();
  // 4. 冰白蓝核心高光
  c.globalAlpha = baseAlpha * (0.86 + 0.14 * progress);
  c.strokeStyle = "#EDF7FF";
  c.lineWidth = (1.0 + 0.45 * progress) * s;
  c.beginPath();
  c.moveTo(left, y);
  c.lineTo(right, y);
  c.stroke();

  // 5. 划动前沿裂口光点（随撕开点推进）
  if (showTip && !reduced) {
    c.globalAlpha = baseAlpha;
    fillRadialUnit(c, tearX, y, (13 + 7 * progress) * s, (8 + 4 * progress) * s, TEAR_TIP_STOPS, 0.92);
    var tipR = (4.2 + 2.8 * progress) * s;
    c.globalAlpha = baseAlpha * 0.95;
    c.fillStyle = "#FFFFFF";
    paintStar4(c, tearX, y, tipR * 1.25, tipR * 0.85, Math.max(0.7, tipR * 0.22));
  }
  c.restore();
}

/**
 * 撕开瞬间闪光：沿撕口水平光芒爆发 + 柔和光晕扩散 + 紧凑星芒，300-500ms 消退，不遮挡卡牌主体。
 * reduced-motion 下仅保留极轻柔和静态微光并提前结束。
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
    if (p >= 0.55) return;
    var calm = 1 - p / 0.55;
    fillRadialUnit(c, cx, cy, w * 0.56, 14 * s, TEAR_FLASH_HALO_STOPS, calm * calm * 0.34);
    return;
  }

  var env;
  if (p < TEAR_FLASH_PEAK) {
    var u = p / TEAR_FLASH_PEAK;
    var ku = 1 - u;
    env = 1 - ku * ku * ku;
  } else {
    var d = (p - TEAR_FLASH_PEAK) / (1 - TEAR_FLASH_PEAK);
    env = (1 - d) * (1 - d);
  }
  if (!(env > 0.002)) return;

  var expand = animation.easing.outCubic(p);
  var baseAlpha = c.globalAlpha;

  c.save();
  // 1. 撕口扁平光晕扩散（横向舒展、纵向收紧，不遮挡上方冒出的卡牌主体）
  fillRadialUnit(c, cx, cy, w * (0.46 + 0.44 * expand), w * (0.22 + 0.22 * expand), TEAR_FLASH_HALO_STOPS, env * 0.62);

  // 2. 沿封口裂开的水平强光带
  fillRadialUnit(c, cx, cy, w * (0.56 + 0.34 * expand), (10 + 8 * env) * (1 - 0.35 * p) * s, TEAR_FLASH_FLARE_STOPS, env * 0.90);

  // 3. 爆发瞬间的高亮横芒
  var lineHalf = w * (0.48 + 0.18 * expand);
  c.globalAlpha = baseAlpha * env * 0.80;
  c.strokeStyle = "#FFFFFF";
  c.lineCap = "round";
  c.lineWidth = (2.1 * env + 0.55) * s;
  c.beginPath();
  c.moveTo(cx - lineHalf, cy);
  c.lineTo(cx + lineHalf, cy);
  c.stroke();

  // 4. 克制的扩散光环（前 72% 快速扩散并消散）
  if (p < 0.72) {
    var rp = p / 0.72;
    var rExpand = animation.easing.outCubic(rp);
    var ringR = w * (0.12 + 0.26 * rExpand);
    c.globalAlpha = baseAlpha * (1 - rp) * (1 - rp) * 0.34;
    c.strokeStyle = "#5AC8FA";
    c.lineWidth = (1.6 * (1 - rp * 0.55)) * s;
    c.beginPath();
    c.arc(cx, cy, ringR, 0, TAU);
    c.stroke();
  }

  // 5. 主星芒与斜向微芒（纵向克制，聚焦在撕口中心）
  var starRx = w * (0.42 + 0.32 * expand);
  var starRy = w * (0.14 + 0.13 * expand);
  c.globalAlpha = baseAlpha * env * 0.72;
  c.fillStyle = "#3399FF";
  paintStar4(c, cx, cy, starRx, starRy, (3.1 * env + 0.75) * s);

  c.globalAlpha = baseAlpha * env * 0.95;
  c.fillStyle = "#FFFFFF";
  paintStar4(c, cx, cy, starRx * 0.72, starRy * 0.68, (1.7 * env + 0.4) * s);

  var diag = w * (0.10 + 0.09 * expand) * 0.7071;
  c.globalAlpha = baseAlpha * env * 0.54;
  c.strokeStyle = "#B8E2FF";
  c.lineWidth = (1.25 * env + 0.35) * s;
  c.beginPath();
  c.moveTo(cx - diag, cy - diag);
  c.lineTo(cx + diag, cy + diag);
  c.moveTo(cx + diag, cy - diag);
  c.lineTo(cx - diag, cy + diag);
  c.stroke();

  // 6. 撕口左右两点次星芒，呼应整条裂口宽度
  var subRx = w * (0.13 + 0.09 * expand);
  var subRy = w * (0.07 + 0.05 * expand);
  var subOff = w * 0.28;
  var subWaist = (1.05 * env + 0.3) * s;
  c.globalAlpha = baseAlpha * env * 0.76;
  c.fillStyle = "#DFF2FF";
  paintStar4(c, cx - subOff, cy, subRx, subRy, subWaist);
  paintStar4(c, cx + subOff, cy, subRx, subRy, subWaist);

  // 7. 固定 8 颗蓝白细光点向四周逸散（零分配）
  var sparkSizeScale = (1 - 0.55 * p) * s;
  for (var i = 0; i < TEAR_FLASH_SPARKS.length; i++) {
    var sp = TEAR_FLASH_SPARKS[i];
    var mx = cx + sp[0] * w + sp[1] * expand * s;
    var my = cy + sp[2] * expand * s;
    var mr = sp[3] * sparkSizeScale;
    if (!(mr > 0.1)) continue;
    c.globalAlpha = baseAlpha * env * (i % 2 === 0 ? 0.86 : 0.72);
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
