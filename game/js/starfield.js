/**
 * 背景层：只有一个主题——静谧深空，铺满整个画布（所有 UI 之前）。
 *
 *   静谧深空：深蓝近黑 + 三团极淡星云 + 冷白星点（含十字星芒）
 *
 * 星点/雾点/碎光全部用固定种子生成，坐标存 0..1 比例：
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

var STAR_COUNT = 104;
var STARS = buildDots(STAR_COUNT, 0x5f3a17, function (rnd) {
  var s = rnd();
  return {
    xr: rnd(),
    yr: Math.pow(rnd(), 1.18),
    r: 0.45 + s * s * 1.25,
    a: 0.3 + rnd() * 0.62,
    bright: rnd() > 0.88,
  };
});

var NIGHT_CLOUDS = [
  { xr: 0.16, yr: 0.14, r: 0.66, color: "rgba(98,86,184,0.055)" },
  { xr: 0.84, yr: 0.6, r: 0.72, color: "rgba(62,116,178,0.045)" },
  { xr: 0.4, yr: 0.9, r: 0.56, color: "rgba(126,90,164,0.038)" },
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

function paintNight(ctx, w, h) {
  draw.fillRect(0, 0, w, h, theme.bg);
  draw.fillGradientRect(0, 0, w, h, [theme.bgTop, theme.bgMid, theme.bgBottom], 90, 0);
  cloudsOf(ctx, NIGHT_CLOUDS, w, h);

  for (var i = 0; i < STARS.length; i++) {
    var st = STARS[i];
    var x = st.xr * w;
    var y = st.yr * h;
    ctx.beginPath();
    ctx.arc(x, y, st.r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(223,232,255," + st.a.toFixed(2) + ")";
    ctx.fill();

    // 最亮的那几颗加一点十字星芒，免得整片太平均
    if (st.bright) {
      ctx.fillStyle = "rgba(210,224,255," + (st.a * 0.45).toFixed(2) + ")";
      ctx.fillRect(x - 0.6, y - 4.5, 1.2, 9);
      ctx.fillRect(x - 4.5, y - 0.6, 9, 1.2);
    }
  }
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
  return "night";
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
      paintNight(c, w, h);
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
    paintNight(c, w, h);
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
  STAR_COUNT: STAR_COUNT,
  FADE_MS: FADE_MS,
};
