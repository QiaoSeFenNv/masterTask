/**
 * 背景层：只有一个主题——明亮（Apple 浅色），铺满整个画布（所有 UI 之前）。
 *
 *   明亮：白底 + 极淡的浅灰云，干净，没有星星。
 *
 * 云团用固定种子生成，坐标存 0..1 比例：
 * 每次启动、每个屏幕尺寸看到的都一样，不会自己跳动。
 *
 * 星空和背景图合成为离屏快照；主画布每帧只 blit 一次。
 */

var draw = require("./draw.js");
var theme = require("./theme.js");
var env = require("./env.js");
var animation = require("./animation.js");

var DESIGN_W = 375;
var FADE_MS = 1200;

/* ---------------- 确定性随机 ---------------- */

function xorshift(seed0) {
  var seed = seed0 >>> 0 || 1;
  return function () {
    seed ^= (seed << 13) >>> 0;
    seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= (seed << 5) >>> 0;
    seed >>>= 0;
    return (seed % 65536) / 65536;
  };
}

function buildDots(count, seed, make) {
  var rnd = xorshift(seed);
  var list = [];
  for (var i = 0; i < count; i++) list.push(make(rnd));
  return list;
}

/* ---------------- 各时段用的点缀 ---------------- */

var LIGHT_CLOUDS = [
  { xr: 0.16, yr: 0.14, r: 0.66, color: "rgba(148,163,184,0.05)" },
  { xr: 0.84, yr: 0.6, r: 0.72, color: "rgba(0,122,255,0.035)" },
  { xr: 0.4, yr: 0.9, r: 0.56, color: "rgba(148,163,184,0.04)" },
];

/* ---------------- 画法 ---------------- */

function cloudsOf(ctx, list, w, h) {
  if (typeof ctx.createRadialGradient !== "function") return;
  for (var k = 0; k < list.length; k++) {
    var cl = list[k];
    var cx = cl.xr * w;
    var cy = cl.yr * h;
    var rad = cl.r * Math.max(w, h * 0.7);
    var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, cl.color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.save();
    ctx.fillStyle = g;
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
  var key = JSON.stringify([want, w, h, canvas && canvas.width, canvas && canvas.height,
    theme.bg, theme.bgTop, theme.bgMid, theme.bgBottom]);
  if (base && base.key === key && base.owner === canvas) return base.img;
  var resized = base && (base.owner !== canvas || base.width !== canvas.width || base.height !== canvas.height || base.w !== w || base.h !== h);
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
    base = { key: key, img: off, owner: canvas, width: canvas.width, height: canvas.height, w: w, h: h };
  }
  return off;
}

function paintFade(c, w, h) {
  if (!fading) return;
  c.save();
  c.globalAlpha = animation.tween(1, 0, fading.start, FADE_MS, "inOutCubic");
  c.drawImage(fading.img, 0, 0, w, h);
  c.restore();
}

/** Combine stars, wallpaper and transient fades offscreen; one main-canvas blit even during fades. */
function compose(vp, layer) {
  paint(vp);
  var canvas = draw.getCanvas(), c = draw.getCtx();
  var w = vp.width || DESIGN_W, h = vp.height;
  var image = layer && layer.image, alpha = layer && layer.alpha || 0;
  var layerKey = layer && layer.key || "";
  if (fading && animation.progress(fading.start, FADE_MS) >= 1) fading = null;
  if (!base) {
    // Old runtimes without offscreen canvases retain the complete, uncached background.
    paintLight(c, w, h);
    draw.image(image, 0, 0, w, h, 0, alpha, "stretch");
    paintFade(c, w, h);
    return Boolean(image);
  }
  if (!scene) {
    var off = surface(canvas);
    if (off) scene = { img: off };
  }
  if (!scene) {
    c.drawImage(base.img, 0, 0, w, h);
    return draw.image(image, 0, 0, w, h, 0, alpha, "stretch");
  }
  if (scene.base !== base.img || scene.image !== image || scene.alpha !== alpha ||
      scene.key !== layerKey || scene.fade || fading) {
    draw.withCanvas(scene.img, function (offCtx) {
      offCtx.setTransform(1, 0, 0, 1, 0, 0);
      offCtx.clearRect(0, 0, canvas.width, canvas.height);
      offCtx.setTransform(canvas.width / DESIGN_W, 0, 0, canvas.width / DESIGN_W, 0, 0);
      offCtx.drawImage(base.img, 0, 0, w, h);
      draw.image(image, 0, 0, w, h, 0, alpha, "stretch");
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
  current = ""; fading = null; base = null; scene = null;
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
