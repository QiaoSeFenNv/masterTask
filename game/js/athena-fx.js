/**
 * 雅典娜特效档（tier 3）轻量 Canvas 2D 动态特效绘制模块。
 * 改编自希腊包样张 athena-fx.html：
 * - 头后旋转智慧金环 + 定期智慧波纹扩散
 * - 猫头鹰金瞳呼吸辉光
 * - 肩甲椭圆金纹呼吸光
 * - 胸前宝石星芒十字闪光
 * - 星空闪烁 + 金色尘光上浮 + 橄榄叶轻盈飘落
 *
 * 性能红线：
 * - 绝不使用 shadowBlur
 * - 零每帧梯度分配（单位径向渐变经 draw.radialGradient 缓存 + translate/scale 复用）
 * - 纯确定性时间函数，无内置定时器与每帧对象分配
 */

var draw = require("./draw.js");

var TAU = Math.PI * 2;
var EMPTY_OPTS = {};

// 归一化锚点（基于 greek18-v156/02-athena.jpg 的 2:3 原图适配卡面 rect，随分辨率自适应）
var ANCHORS = {
  head: [0.520, 0.345],
  owlL: [0.806, 0.574],
  owlR: [0.884, 0.564],
  armor: [0.790, 0.757],
  armorRx: 0.132,
  armorRy: 0.074,
  medallion: [0.730, 0.752],
  jewel: [0.607, 0.772],
};
var OWL_EYES = [ANCHORS.owlL, ANCHORS.owlR];

// 固定随机种子生成的轻量粒子表（每帧零分配）
var seed = 7919;
function rnd() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

var STARS = [];
for (var si = 0; si < 24; si++) {
  var sx = rnd();
  var sy = Math.pow(rnd(), 1.7) * 0.60;
  if (rnd() < 0.35) sx = rnd() < 0.5 ? rnd() * 0.16 : 0.84 + rnd() * 0.16;
  STARS.push({
    x: sx,
    y: sy,
    r: 0.7 + rnd() * 1.4,
    p: rnd() * TAU,
    s: 0.8 + rnd() * 1.6,
  });
}

var MOTES = [];
for (var mi = 0; mi < 12; mi++) {
  MOTES.push({
    x: rnd(),
    y: rnd(),
    r: 0.9 + rnd() * 1.6,
    vy: 0.014 + rnd() * 0.022,
    p: rnd() * TAU,
  });
}

var LEAVES = [];
for (var li = 0; li < 6; li++) {
  LEAVES.push({
    x: rnd(),
    y: rnd(),
    s: 3.4 + rnd() * 4.4,
    r: rnd() * TAU,
    vr: (rnd() - 0.5) * 1.4,
    vy: 0.022 + rnd() * 0.032,
    sw: 0.6 + rnd() * 1.2,
    p: rnd() * TAU,
    light: rnd() > 0.5,
  });
}

// 单位径向柔光缓存色标（零每帧 createRadialGradient）
var GOLD_GLOW_STOPS = [
  [0, "rgba(255,224,132,1)"],
  [0.45, "rgba(242,190,72,0.42)"],
  [1, "rgba(242,190,72,0)"],
];

var EYE_GLOW_STOPS = [
  [0, "rgba(255,232,150,1)"],
  [0.42, "rgba(255,196,64,0.52)"],
  [1, "rgba(255,196,64,0)"],
];

var MOTE_GLOW_STOPS = [
  [0, "rgba(255,232,162,1)"],
  [0.5, "rgba(246,205,105,0.35)"],
  [1, "rgba(246,205,105,0)"],
];

function unitGlowFill(c, stops, fallbackColor) {
  if (typeof draw.getCtx === "function" && c === draw.getCtx() && typeof draw.radialGradient === "function") {
    return draw.radialGradient(0, 0, 0, 0, 0, 1, stops);
  }
  return fallbackColor;
}

function paintGlow(c, x, y, radius, alpha, stops, fallbackColor) {
  if (!(radius > 0.2) || !(alpha > 0.005)) return;
  var prevAlpha = c.globalAlpha;
  c.save();
  c.globalAlpha = prevAlpha * Math.min(1, alpha);
  c.translate(x, y);
  c.scale(radius, radius);
  c.fillStyle = unitGlowFill(c, stops, fallbackColor);
  c.beginPath();
  c.arc(0, 0, 1, 0, TAU);
  c.fill();
  c.restore();
}

function paintSparkle(c, x, y, r, alpha, rot) {
  if (!(r > 0.4) || !(alpha > 0.01)) return;
  var prevAlpha = c.globalAlpha;
  var hasQuad = typeof c.quadraticCurveTo === "function";
  c.save();
  c.translate(x, y);
  if (rot) c.rotate(rot);
  c.globalAlpha = prevAlpha * Math.min(1, alpha);
  c.fillStyle = "#ffe9a8";
  c.beginPath();
  c.moveTo(0, -r);
  if (hasQuad) {
    c.quadraticCurveTo(r * 0.16, -r * 0.16, r, 0);
    c.quadraticCurveTo(r * 0.16, r * 0.16, 0, r);
    c.quadraticCurveTo(-r * 0.16, r * 0.16, -r, 0);
    c.quadraticCurveTo(-r * 0.16, -r * 0.16, 0, -r);
  } else {
    c.lineTo(r * 0.24, -r * 0.24);
    c.lineTo(r, 0);
    c.lineTo(r * 0.24, r * 0.24);
    c.lineTo(0, r);
    c.lineTo(-r * 0.24, r * 0.24);
    c.lineTo(-r, 0);
    c.lineTo(-r * 0.24, -r * 0.24);
  }
  c.closePath();
  c.fill();
  c.restore();
}

function paintLeaf(c, x, y, s, rot, light, alpha) {
  if (!(s > 0.5) || !(alpha > 0.01)) return;
  var prevAlpha = c.globalAlpha;
  var hasQuad = typeof c.quadraticCurveTo === "function";
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.globalAlpha = prevAlpha * Math.min(1, alpha);
  c.fillStyle = light ? "#9ec46a" : "#6b9c56";
  c.beginPath();
  c.moveTo(-s, 0);
  if (hasQuad) {
    c.quadraticCurveTo(0, -s * 0.48, s, 0);
    c.quadraticCurveTo(0, s * 0.48, -s, 0);
  } else {
    c.lineTo(0, -s * 0.36);
    c.lineTo(s, 0);
    c.lineTo(0, s * 0.36);
  }
  c.closePath();
  c.fill();
  c.strokeStyle = "rgba(233,217,138,0.65)";
  c.lineWidth = 0.65;
  c.beginPath();
  c.moveTo(-s * 0.85, 0);
  c.lineTo(s * 0.85, 0);
  c.stroke();
  c.restore();
}

function traceEllipse(c, cx, cy, rx, ry, rot) {
  if (typeof c.ellipse === "function") {
    c.beginPath();
    c.ellipse(cx, cy, rx, ry, rot || 0, 0, TAU);
    return;
  }
  // 兜底不支持 ctx.ellipse 的极简上下文
  c.save();
  c.translate(cx, cy);
  if (rot) c.rotate(rot);
  c.scale(rx, ry);
  c.beginPath();
  c.arc(0, 0, 1, 0, TAU);
  c.restore();
}

function traceClipRoundRect(c, x, y, w, h, r) {
  var rad = Math.max(0, Math.min(r || 0, w / 2, h / 2));
  var hasQuad = typeof c.quadraticCurveTo === "function";
  c.beginPath();
  c.moveTo(x + rad, y);
  c.lineTo(x + w - rad, y);
  if (hasQuad && rad > 0) c.quadraticCurveTo(x + w, y, x + w, y + rad);
  else c.lineTo(x + w, y + rad);
  c.lineTo(x + w, y + h - rad);
  if (hasQuad && rad > 0) c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  else c.lineTo(x + w - rad, y + h);
  c.lineTo(x + rad, y + h);
  if (hasQuad && rad > 0) c.quadraticCurveTo(x, y + h, x, y + h - rad);
  else c.lineTo(x, y + h - rad);
  c.lineTo(x, y + rad);
  if (hasQuad && rad > 0) c.quadraticCurveTo(x, y, x + rad, y);
  else c.lineTo(x + rad, y);
  c.closePath();
}

function wrap01(v) {
  var m = v % 1;
  return m < 0 ? m + 1 : m;
}

/**
 * 在指定卡面区域内绘制雅典娜特效档动态特效（纯函数，不改外部状态）。
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x:number,y:number,w:number,h:number,r?:number}} rect
 * @param {number} timeMs 当前时间戳（ms）
 * @param {{intensity?:number,radius?:number,reduced?:boolean,nx?:number,ny?:number,skipClip?:boolean}} [opts]
 * @returns {boolean} 是否完成绘制
 */
function paint(ctx, rect, timeMs, opts) {
  if (!ctx || !rect || !(rect.w > 8) || !(rect.h > 8)) return false;
  var o = opts || EMPTY_OPTS;
  var intensity = typeof o.intensity === "number" && isFinite(o.intensity)
    ? Math.max(0.1, Math.min(1.5, o.intensity))
    : 1;
  var reduced = Boolean(o.reduced);
  var t = reduced ? 0.85 : ((Number(timeMs) || 0) / 1000);
  var w = rect.w;
  var h = rect.h;
  var r = o.radius != null ? o.radius : (rect.r != null ? rect.r : 16);
  var baseAlpha = ctx.globalAlpha;
  var prevOp = ctx.globalCompositeOperation;
  var shiftX = (Number(o.nx) || 0) * w * 0.015;
  var shiftY = (Number(o.ny) || 0) * h * 0.012;

  ctx.save();
  if (!o.skipClip) {
    traceClipRoundRect(ctx, rect.x, rect.y, w, h, r);
    ctx.clip();
  }
  ctx.translate(rect.x, rect.y);

  try {
    ctx.globalCompositeOperation = "lighter";
  } catch (_) {}

  // 1. 智慧光环：头后三圈交错旋转金环
  var hx = ANCHORS.head[0] * w + shiftX * 0.6;
  var hy = ANCHORS.head[1] * h + shiftY * 0.6;
  var hasDash = typeof ctx.setLineDash === "function";
  for (var ri = 0; ri < 3; ri++) {
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(t * (ri % 2 ? -0.14 : 0.11) + ri);
    ctx.globalAlpha = baseAlpha * (0.24 - ri * 0.05) * intensity;
    ctx.strokeStyle = "#f2cf72";
    ctx.lineWidth = Math.max(0.9, 1.35 * (w / 280));
    if (hasDash) ctx.setLineDash([8 + ri * 4, 6 + ri * 2.5]);
    var rad = w * (0.145 + ri * 0.026);
    traceEllipse(ctx, 0, 0, rad, rad * 0.92, 0);
    ctx.stroke();
    ctx.restore();
  }
  if (hasDash) ctx.setLineDash([]);

  // 2. 定期智慧光环脉冲波纹（纯时间推导，零数组分配）
  if (!reduced) {
    var period = 3.8;
    var u = (t % period) / period;
    if (u < 0.72) {
      var k = u / 0.72;
      var maxR = Math.max(w, h) * 0.44;
      var curR = 6 + k * maxR;
      var ringA = (1 - k) * 0.48 * intensity;
      ctx.save();
      ctx.strokeStyle = "#f6d47c";
      ctx.globalAlpha = baseAlpha * ringA;
      ctx.lineWidth = Math.max(0.7, 1.8 * (1 - k * 0.55));
      ctx.beginPath();
      ctx.arc(hx, hy, curR, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = baseAlpha * ringA * 0.45;
      ctx.beginPath();
      ctx.arc(hx, hy, curR * 0.80, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3-4. 星空闪烁与金色尘光（特效档静置时也轻微流动；减弱动效时关闭）
  var scaleW = w / 280;
  if (!reduced) {
    for (var i = 0; i < STARS.length; i++) {
      var st = STARS[i];
      var sa = Math.max(0, Math.sin(t * st.s + st.p));
      if (sa > 0.08) {
        paintSparkle(ctx, st.x * w, st.y * h, st.r * (1.8 + sa * 2.1) * scaleW, sa * 0.72 * intensity, st.p);
      }
    }

    for (var j = 0; j < MOTES.length; j++) {
      var m = MOTES[j];
      var my = wrap01(m.y - t * m.vy);
      var mx = m.x + Math.sin(t * 0.7 + m.p) * 0.012;
      var ma = (0.28 + 0.52 * Math.abs(Math.sin(t * 1.1 + m.p))) * 0.34 * intensity;
      paintGlow(ctx, mx * w, my * h, m.r * 4.2 * scaleW, ma, MOTE_GLOW_STOPS, "rgba(246,205,105,0.45)");
    }
  }

  // 5. 肩甲呼吸光：椭圆金纹 + 中心辉光
  var shx = ANCHORS.armor[0] * w + shiftX * 0.3;
  var shy = ANCHORS.armor[1] * h + shiftY * 0.3;
  var breath = 0.5 + 0.5 * Math.sin(t * 1.55);
  paintGlow(ctx, shx, shy, w * 0.24, (0.12 + breath * 0.18) * intensity, GOLD_GLOW_STOPS, "rgba(242,190,72,0.35)");
  for (var bi = 0; bi < 3; bi++) {
    var bk = 0.72 + bi * 0.14 + breath * 0.02;
    ctx.save();
    ctx.globalAlpha = baseAlpha * (0.34 - bi * 0.08) * intensity * (0.55 + breath * 0.45);
    ctx.strokeStyle = "#ffd977";
    ctx.lineWidth = Math.max(0.75, (1.5 - bi * 0.28) * scaleW);
    traceEllipse(ctx, shx, shy, w * ANCHORS.armorRx * bk, h * ANCHORS.armorRy * bk, -0.04);
    ctx.stroke();
    ctx.restore();
  }
  paintGlow(
    ctx,
    ANCHORS.medallion[0] * w + shiftX * 0.3,
    ANCHORS.medallion[1] * h + shiftY * 0.3,
    w * 0.09,
    (0.18 + breath * 0.24) * intensity,
    GOLD_GLOW_STOPS,
    "rgba(255,224,138,0.4)"
  );

  // 6. 猫头鹰金瞳呼吸
  var owl = 0.55 + 0.45 * Math.sin(t * 2.1);
  for (var ei = 0; ei < OWL_EYES.length; ei++) {
    var ex = OWL_EYES[ei][0] * w + shiftX * 0.5;
    var ey = OWL_EYES[ei][1] * h + shiftY * 0.5;
    paintGlow(ctx, ex, ey, w * 0.048, owl * 0.85 * intensity, EYE_GLOW_STOPS, "rgba(255,196,64,0.75)");
    ctx.save();
    ctx.globalAlpha = baseAlpha * Math.min(1, owl * intensity);
    ctx.fillStyle = "#ffe8a0";
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(1.2, w * 0.0055), 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 7. 胸前宝石星芒十字闪光
  var px = ANCHORS.jewel[0] * w - shiftX * 0.4;
  var py = ANCHORS.jewel[1] * h - shiftY * 0.4;
  var flare = 0.55 + 0.45 * Math.sin(t * 2.7);
  paintGlow(ctx, px, py, w * 0.082, flare * 0.58 * intensity, GOLD_GLOW_STOPS, "rgba(255,220,130,0.5)");
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(t * 0.35);
  ctx.globalAlpha = baseAlpha * Math.min(1, flare * intensity);
  ctx.strokeStyle = "#ffe9a8";
  ctx.lineWidth = Math.max(0.9, 1.35 * scaleW);
  for (var ki = 0; ki < 4; ki++) {
    var armL = w * (ki % 2 ? 0.045 : 0.078) * (0.75 + flare * 0.45);
    ctx.beginPath();
    ctx.moveTo(-armL, 0);
    ctx.lineTo(armL, 0);
    ctx.moveTo(0, -armL);
    ctx.lineTo(0, armL);
    ctx.stroke();
    ctx.rotate(Math.PI / 4);
  }
  ctx.restore();
  paintSparkle(ctx, px, py, w * 0.04 * (0.72 + flare * 0.55), flare * intensity, t * 0.2);

  // 8. 橄榄叶轻盈飘落（减弱动效时关闭）
  ctx.globalCompositeOperation = "source-over";
  if (!reduced) {
    for (var k = 0; k < LEAVES.length; k++) {
      var lf = LEAVES[k];
      var ly = wrap01(lf.y + t * lf.vy) * 1.08 - 0.04;
      var lx = lf.x + Math.sin(t * lf.sw + lf.p) * 0.02;
      paintLeaf(ctx, lx * w, ly * h, lf.s * scaleW, lf.r + t * lf.vr, lf.light, 0.58 * intensity);
    }
  }

  ctx.globalCompositeOperation = prevOp || "source-over";
  ctx.globalAlpha = baseAlpha;
  ctx.restore();
  return true;
}

/** Compose before projection so eyes, armor and particles follow the same 3D mesh as the art. */
function createRenderer() {
  var canvas = null;
  function release() {
    if (canvas) { canvas.width = 1; canvas.height = 1; }
    canvas = null;
  }
  return {
    release: release,
    surface: function (image, timeMs, opts) {
      if (!image || !image.width || !image.height) return null;
      if (canvas && (canvas.width !== image.width || canvas.height !== image.height)) release();
      if (!canvas) canvas = draw.createOffscreen(image.width, image.height);
      if (!canvas) return null;
      try {
        draw.withCanvas(canvas, function (c) {
          c.setTransform(1, 0, 0, 1, 0, 0);
          c.clearRect(0, 0, canvas.width, canvas.height);
          c.drawImage(image, 0, 0);
          paint(c, {x: 0, y: 0, w: canvas.width, h: canvas.height, r: canvas.width * 18 / 280}, timeMs, opts);
        });
        return canvas;
      } catch (_) { release(); return null; }
    },
  };
}

module.exports = {
  ANCHORS: ANCHORS,
  paint: paint,
  createRenderer: createRenderer,
};
