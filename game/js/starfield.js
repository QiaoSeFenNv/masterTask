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

/* ---------------- 浅色金青仪式光云点缀（#82 丝绸象牙瓷白+香槟金玉雾质感，明亮不暗黑、不抢卡面） ---------------- */

var LIGHT_CLOUDS = [
  { xr: 0.16, yr: 0.08, r: 0.66, stops: [[0, "rgba(228,184,78,0.20)"], [0.48, "rgba(238,202,116,0.075)"], [1, "rgba(228,184,78,0)"]] },
  { xr: 0.90, yr: 0.54, r: 0.70, stops: [[0, "rgba(14,124,123,0.145)"], [0.50, "rgba(32,162,158,0.055)"], [1, "rgba(14,124,123,0)"]] },
  { xr: 0.20, yr: 0.92, r: 0.60, stops: [[0, "rgba(197,148,54,0.13)"], [0.55, "rgba(14,124,123,0.045)"], [1, "rgba(197,148,54,0)"]] },
  // 中心画廊柔光底座：提亮主卡区象牙光泽，使前景主体更立体通透
  { xr: 0.50, yr: 0.44, r: 0.56, stops: [[0, "rgba(255,253,246,0.44)"], [0.62, "rgba(255,253,246,0.16)"], [1, "rgba(255,253,246,0)"]] },
];

var LIGHT_EDGE_FRAME_STOPS = [
  [0, "rgba(14,76,78,0)"],
  [0.72, "rgba(14,76,78,0)"],
  [1, "rgba(14,76,78,0.055)"],
];

/** #58/#66 锐利金青矢量 motif（各屏一致的希腊仪式双角框、同心金青弧与菱星；零 shadowBlur，不糊不抢卡面） */
function paintMotif(ctx, w, h, opts) {
  if (!ctx || typeof ctx.beginPath !== "function") return;
  var o = opts || {};
  var ox = o.offsetX || 0;
  var oy = o.offsetY || 0;
  var goldLine = o.goldLine || theme.goldMotifLine || "rgba(181,132,38,0.44)";
  var goldAccent = o.goldAccent || theme.goldMotifAccent || "rgba(181,132,38,0.72)";
  var tealLine = o.tealLine || theme.tealMotifLine || "rgba(14,124,123,0.34)";
  ctx.save();
  if (ox || oy) ctx.translate(ox, oy);
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";

  // 1. 右上/左下锐利同心金青仪式圆弧（退在边角留白带，不干扰中央卡面）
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

  // 2. 四角双层金青折线框（外金内青 + 侧边克制仪式细线 + 角点金菱星，锐利清晰）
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

  // 左右边栏极细仪式中轴金青线（仅占边缘留白，强化整屏统一框架感）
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

  // 顶/底外缘居中金青仪式细线与星点（仅驻留外缘安全带，不干扰中央卡面主体）
  if (w > 220 && h > 160) {
    var topBarY = m;
    var botBarY = h - m;
    var segHalf = Math.min(34, w * 0.1);
    ctx.strokeStyle = goldLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w / 2 - segHalf, topBarY); ctx.lineTo(w / 2 - 7, topBarY);
    ctx.moveTo(w / 2 + 7, topBarY); ctx.lineTo(w / 2 + segHalf, topBarY);
    ctx.moveTo(w / 2 - segHalf, botBarY); ctx.lineTo(w / 2 - 7, botBarY);
    ctx.moveTo(w / 2 + 7, botBarY); ctx.lineTo(w / 2 + segHalf, botBarY);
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
  if (w > 220 && h > 160) {
    stars.push([w / 2, m, 2.5, goldAccent], [w / 2, h - m, 2.5, goldAccent]);
  }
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

function paintGoldTealMotif(ctx, w, h) {
  return paintMotif(ctx, w, h);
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
  // #82 极克制外缘青玉微框晕（保持明亮洁净不暗黑，提升整屏纸纹与层次质感）
  if (typeof ctx.createRadialGradient === "function") {
    var rad = Math.max(w, h) * 0.78;
    ctx.save();
    ctx.fillStyle = draw.radialGradient(w * 0.5, h * 0.46, Math.min(w, h) * 0.24, w * 0.5, h * 0.46, rad, LIGHT_EDGE_FRAME_STOPS);
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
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
    paintGoldTealMotif(c, w, h);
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
  paintMotif: paintMotif,
  forcePhase: forcePhase,
  isFading: isFading,
  FADE_MS: FADE_MS,
};
