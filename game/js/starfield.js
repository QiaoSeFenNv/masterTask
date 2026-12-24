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
  { xr: 0.18, yr: 0.12, r: 0.68, stops: [[0, "rgba(218,172,76,0.14)"], [0.55, "rgba(229,190,103,0.05)"], [1, "rgba(218,172,76,0)"]] },
  { xr: 0.86, yr: 0.54, r: 0.72, stops: [[0, "rgba(14,124,123,0.11)"], [0.55, "rgba(38,164,158,0.04)"], [1, "rgba(14,124,123,0)"]] },
  { xr: 0.34, yr: 0.92, r: 0.62, stops: [[0, "rgba(197,148,54,0.10)"], [0.6, "rgba(14,124,123,0.04)"], [1, "rgba(197,148,54,0)"]] },
];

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
