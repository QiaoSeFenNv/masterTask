/**
 * 背景层：只有一个主题——明亮（Apple 浅色），铺满整个画布（所有 UI 之前）。
 *
 *   明亮：白底 + 极淡的浅灰云，干净，没有星星。
 *
 * 云团用固定种子生成，坐标存 0..1 比例：
 * 每次启动、每个屏幕尺寸看到的都一样，不会自己跳动。
 *
 * 底色、淡云和背景图合成为离屏快照；主画布每帧只 blit 一次。
 */

var draw = require("./draw.js");
var theme = require("./theme.js");
var env = require("./env.js");
var animation = require("./animation.js");

var DESIGN_W = env.DESIGN_WIDTH;
var FADE_MS = 1200;

/* ---------------- 浅色金青仪式光云点缀 ---------------- */

var LIGHT_CLOUDS = [
  { xr: 0.18, yr: 0.10, r: 0.64, stops: [[0, "rgba(224,178,72,0.17)"], [0.52, "rgba(235,198,108,0.06)"], [1, "rgba(224,178,72,0)"]] },
  { xr: 0.88, yr: 0.56, r: 0.68, stops: [[0, "rgba(14,124,123,0.13)"], [0.52, "rgba(32,162,158,0.05)"], [1, "rgba(14,124,123,0)"]] },
  { xr: 0.24, yr: 0.90, r: 0.58, stops: [[0, "rgba(197,148,54,0.11)"], [0.58, "rgba(14,124,123,0.04)"], [1, "rgba(197,148,54,0)"]] },
];

/** #58 锐利金青矢量 motif（画在离屏缓存水彩纹理之上，零 shadowBlur、零每帧开销，加强金青仪式感且不糊不抢卡面） */
function paintGoldTealMotif(ctx, w, h) {
  if (!ctx || typeof ctx.beginPath !== "function") return;
  var goldLine = theme.goldMotifLine || "rgba(197,148,54,0.22)";
  var goldAccent = theme.goldMotifAccent || "rgba(197,148,54,0.38)";
  var tealLine = theme.tealMotifLine || "rgba(14,124,123,0.17)";
  ctx.save();
  // 1. 右上/左下极细同心金青仪式圆弧（退在边角留白带，不干扰中央卡面）
  if (typeof ctx.arc === "function") {
    ctx.strokeStyle = goldLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(w * 0.94, h * 0.08, Math.min(w, h) * 0.34, Math.PI * 0.52, Math.PI * 1.06);
    ctx.stroke();

    ctx.strokeStyle = tealLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(w * 0.94, h * 0.08, Math.min(w, h) * 0.42, Math.PI * 0.56, Math.PI * 1.04);
    ctx.stroke();

    ctx.strokeStyle = tealLine;
    ctx.beginPath();
    ctx.arc(w * 0.06, h * 0.92, Math.min(w, h) * 0.36, -Math.PI * 0.48, Math.PI * 0.04);
    ctx.stroke();

    ctx.strokeStyle = goldLine;
    ctx.beginPath();
    ctx.arc(w * 0.06, h * 0.92, Math.min(w, h) * 0.28, -Math.PI * 0.46, Math.PI * 0.02);
    ctx.stroke();
  }
  // 2. 四角克制细金折线纹 + 锐利四角金菱星（不模糊、不堆叠）
  var m = 10;
  var arm = 18;
  ctx.strokeStyle = goldLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(m, m + arm); ctx.lineTo(m, m); ctx.lineTo(m + arm, m);
  ctx.moveTo(w - m - arm, m); ctx.lineTo(w - m, m); ctx.lineTo(w - m, m + arm);
  ctx.moveTo(m, h - m - arm); ctx.lineTo(m, h - m); ctx.lineTo(m + arm, h - m);
  ctx.moveTo(w - m - arm, h - m); ctx.lineTo(w - m, h - m); ctx.lineTo(w - m, h - m - arm);
  ctx.stroke();

  var stars = [
    [w * 0.11, h * 0.13, 3.2, goldAccent],
    [w * 0.89, h * 0.19, 2.8, tealLine],
    [w * 0.88, h * 0.82, 3.2, goldAccent],
    [w * 0.12, h * 0.78, 2.6, tealLine],
  ];
  for (var i = 0; i < stars.length; i++) {
    var st = stars[i];
    var sx = st[0], sy = st[1], sr = st[2];
    ctx.fillStyle = st[3];
    ctx.beginPath();
    ctx.moveTo(sx, sy - sr);
    ctx.lineTo(sx + sr * 0.62, sy);
    ctx.lineTo(sx, sy + sr);
    ctx.lineTo(sx - sr * 0.62, sy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/* ---------------- 画法 ---------------- */

function cloudsOf(ctx, list, w, h) {
  if (typeof ctx.createRadialGradient !== "function") return;
  for (var k = 0; k < list.length; k++) {
    var cl = list[k];
    var cx = cl.xr * w;
    var cy = cl.yr * h;
    var rad = cl.r * Math.max(w, h * 0.7);
    ctx.save();
    ctx.fillStyle = draw.radialGradient(cx, cy, 0, cx, cy, rad, cl.stops);
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

function paintLight(ctx, w, h) {
  draw.fillRect(0, 0, w, h, theme.bg);
  draw.fillGradientRect(0, 0, w, h, [theme.bgTop, theme.bgMid, theme.bgBottom], 90, 0);
  cloudsOf(ctx, LIGHT_CLOUDS, w, h);
}


/* ---------------- 缓存与交叉淡入 ---------------- */

var fading = null; // Frozen, background-only composite; never snapshots the cleared UI canvas.
var current = "";
var base = null;
var scene = null;

function releaseIfUnused(img) {
  if (!img) return;
  if ((base && base.img === img) || (scene && scene.img === img) || (fading && fading.img === img)) return;
  try { img.width = 1; img.height = 1; } catch (e) {}
}

function surface(canvas) {
  if (!canvas || !canvas.width || !canvas.height) return null;
  try {
    var api = env.getWx();
    if (!api || typeof api.createOffscreenCanvas !== "function") return null;
    var off = api.createOffscreenCanvas({ type: "2d", width: canvas.width, height: canvas.height });
    return off && off !== canvas && off.getContext("2d") ? off : null;
  } catch (e) { return null; }
}

function activePhase() {
  return "light";
}

/** Prepare only; backdrop.paint commits after app.js has applied pin/unpin for this frame. */
function paint(vp) {
  var canvas = draw.getCanvas();
  var w = vp.width || DESIGN_W, h = vp.height;
  var want = activePhase();
  var cw = canvas && canvas.width, ch = canvas && canvas.height;
  if (base && base.owner === canvas && base.phase === want && base.w === w && base.h === h &&
      base.width === cw && base.height === ch && base.bg === theme.bg &&
      base.bgTop === theme.bgTop && base.bgMid === theme.bgMid && base.bgBottom === theme.bgBottom) {
    return base.img;
  }
  var oldBase = base && base.img;
  var oldScene = scene && scene.img;
  var oldFade = fading && fading.img;
  var resized = base && (base.owner !== canvas || base.width !== cw || base.height !== ch || base.w !== w || base.h !== h);
  if (resized) { fading = null; scene = null; }
  if (current && current !== want) {
    var old = scene ? scene.img : base && base.img;
    if (old) fading = { img: old, start: animation.now() };
    scene = null;
  }
  current = want;
  var off = surface(canvas);
  base = null;
  if (off) {
    draw.withCanvas(off, function (c) {
      c.setTransform(canvas.width / DESIGN_W, 0, 0, canvas.width / DESIGN_W, 0, 0);
      paintLight(c, w, h);
    });
    base = {
      phase: want, img: off, owner: canvas, width: cw, height: ch, w: w, h: h,
      bg: theme.bg, bgTop: theme.bgTop, bgMid: theme.bgMid, bgBottom: theme.bgBottom,
    };
  }
  releaseIfUnused(oldFade);
  releaseIfUnused(oldScene);
  releaseIfUnused(oldBase);
  return off;
}

function paintFade(c, w, h) {
  if (!fading) return;
  c.save();
  c.globalAlpha = animation.tween(1, 0, fading.start, FADE_MS, "inOutCubic");
  c.drawImage(fading.img, 0, 0, w, h);
  c.restore();
}

/** Combine base, wallpaper and transient fades offscreen; one main-canvas blit even during fades. */
function compose(vp, layer) {
  paint(vp);
  var canvas = draw.getCanvas(), c = draw.getCtx();
  var w = vp.width || DESIGN_W, h = vp.height;
  var image = layer && layer.image, alpha = layer && layer.alpha || 0;
  var layerKey = layer && layer.key || "";
  if (fading && animation.progress(fading.start, FADE_MS) >= 1) {
    var doneFade = fading.img;
    fading = null;
    releaseIfUnused(doneFade);
  }
  if (!base) {
    // Old runtimes without offscreen canvases retain the complete, uncached background.
    paintLight(c, w, h);
    if (image && alpha > 0) draw.image(image, 0, 0, w, h, 0, alpha, "stretch");
    paintGoldTealMotif(c, w, h);
    paintFade(c, w, h);
    return Boolean(image);
  }
  if (!scene) {
    var off = surface(canvas);
    if (off) scene = { img: off };
  }
  if (!scene) {
    c.drawImage(base.img, 0, 0, w, h);
    var drawn = image && alpha > 0 ? draw.image(image, 0, 0, w, h, 0, alpha, "stretch") : Boolean(image);
    paintFade(c, w, h);
    return drawn;
  }
  if (scene.base !== base.img || scene.image !== image || scene.alpha !== alpha ||
      scene.key !== layerKey || scene.fade || fading) {
    draw.withCanvas(scene.img, function (offCtx) {
      offCtx.setTransform(1, 0, 0, 1, 0, 0);
      offCtx.clearRect(0, 0, canvas.width, canvas.height);
      offCtx.setTransform(canvas.width / DESIGN_W, 0, 0, canvas.width / DESIGN_W, 0, 0);
      offCtx.drawImage(base.img, 0, 0, w, h);
      if (image && alpha > 0) draw.image(image, 0, 0, w, h, 0, alpha, "stretch");
      paintGoldTealMotif(offCtx, w, h);
      paintFade(offCtx, w, h);
    });
    scene.base = base.img; scene.image = image; scene.alpha = alpha;
    scene.key = layerKey; scene.fade = Boolean(fading);
  }
  c.drawImage(scene.img, 0, 0, w, h);
  return Boolean(image);
}

function forcePhase() {
  theme.apply();
  var oldFade = fading && fading.img;
  var oldScene = scene && scene.img;
  var oldBase = base && base.img;
  current = ""; fading = null; base = null; scene = null;
  releaseIfUnused(oldFade);
  releaseIfUnused(oldScene);
  releaseIfUnused(oldBase);
}

function isFading() {
  return Boolean(fading);
}

module.exports = {
  paint: paint,
  compose: compose,
  forcePhase: forcePhase,
  isFading: isFading,
  FADE_MS: FADE_MS,
};
