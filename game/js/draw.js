/**
 * 极简 2D 画布封装。
 * 小游戏里拿到的是 wx.createCanvas();Node 里需要一个 canvas 实现(见 test 用的 mock)。
 * 这里做三件事:设计稿坐标缩放、文字排版、圆角矩形。
 */

var env = require("./env.js");

var ctx = null;
var canvas = null;
var offscreenDepth = 0;

// Contexts own gradients/metrics; WeakMap does not retain retired offscreen surfaces.
var gradientCaches = new WeakMap();
var lineCaches = new WeakMap();
var GRADIENT_LIMIT = 128;
var LINE_LIMIT = 256;
var EMPTY_OPTS = {};
var DEFAULT_GRADIENT_COLORS = ["#2a2135", "#1a1522"];

function cacheFor(store) {
  var c = getCtx();
  var cache = store.get(c);
  var w = canvas && canvas.width, h = canvas && canvas.height;
  if (!cache || cache.width !== w || cache.height !== h) {
    cache = { width: w, height: h, entries: new Map() };
    store.set(c, cache);
  }
  return cache.entries;
}

function remember(cache, key, value, limit) {
  if (cache.size >= limit) cache.delete(cache.keys().next().value);
  cache.set(key, value);
  return value;
}

function stopsKey(stops) {
  var key = "";
  for (var i = 0; i < stops.length; i++) {
    key += "|" + stops[i][0] + "," + stops[i][1];
  }
  return key;
}

/** Coordinates stay local: Canvas applies the current transform when filling. */
function gradient(x0, y0, x1, y1, stops) {
  var cache = cacheFor(gradientCaches);
  var key = "L:" + x0 + "," + y0 + "," + x1 + "," + y1 + stopsKey(stops);
  var value = cache.get(key);
  if (value) return value;
  var c = getCtx();
  var g = c.createLinearGradient(x0, y0, x1, y1);
  for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
  return remember(cache, key, g, GRADIENT_LIMIT);
}

function radialGradient(x0, y0, r0, x1, y1, r1, stops) {
  var cache = cacheFor(gradientCaches);
  var key = "R:" + x0 + "," + y0 + "," + r0 + "," + x1 + "," + y1 + "," + r1 + stopsKey(stops);
  var value = cache.get(key);
  if (value) return value;
  var c = getCtx();
  var g = c.createRadialGradient(x0, y0, r0, x1, y1, r1);
  for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
  return remember(cache, key, g, GRADIENT_LIMIT);
}

function init(c) {
  canvas = c;
  ctx = canvas.getContext("2d");
  return ctx;
}

function getCtx() {
  if (!ctx) throw new Error("canvas not initialized");
  return ctx;
}

function getCanvas() {
  return canvas;
}

/** Scope the shared drawing helpers to a bitmap canvas. The callback must be synchronous. */
function withCanvas(target, callback) {
  var previousCanvas = canvas;
  var previousContext = ctx;
  offscreenDepth++;
  try {
    init(target);
    return callback(ctx);
  } finally {
    offscreenDepth--;
    canvas = previousCanvas;
    ctx = previousContext;
  }
}

function createOffscreen(w, h) {
  if (offscreenDepth > 0 || !(w > 0 && h > 0)) return null;
  try {
    var api = env.getWx();
    if (!api || typeof api.createOffscreenCanvas !== "function") return null;
    var off = api.createOffscreenCanvas({ type: "2d", width: w, height: h });
    return off && off !== canvas && typeof off.getContext === "function" && off.getContext("2d") ? off : null;
  } catch (_) {
    return null;
  }
}

/** Design units -> device pixels. */
function unit(n) {
  var s = env.scale();
  return n * s;
}

function clear() {
  var c = getCtx();
  if (!canvas) return;
  // 绘制与触摸共用视口宽度，宽屏图鉴增加空间而不是放大手机画面。
  var s = canvas.width / env.viewport().width;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  // 底色交给背景层(starfield)铺满;这里只清屏,避免多刷一遍大面积渐变的开销
  c.setTransform(s, 0, 0, s, 0, 0);
}

/* ---------- basic shapes ---------- */

function roundRect(x, y, w, h, r) {
  var c = getCtx();
  var k = Math.max(0, Math.min(r || 0, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + k, y);
  c.lineTo(x + w - k, y);
  c.quadraticCurveTo(x + w, y, x + w, y + k);
  c.lineTo(x + w, y + h - k);
  c.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  c.lineTo(x + k, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - k);
  c.lineTo(x, y + k);
  c.quadraticCurveTo(x, y, x + k, y);
  c.closePath();
}

function linearGradient(x, y, w, h, colors, angle) {
  var deg = angle == null ? 135 : angle;
  var rad = (deg * Math.PI) / 180;
  var cos = Math.cos(rad);
  var sin = Math.sin(rad);
  var cx = x + w / 2;
  var cy = y + h / 2;
  var len = (Math.abs(w * cos) + Math.abs(h * sin)) / 2;
  var x0 = cx - cos * len;
  var y0 = cy - sin * len;
  var x1 = cx + cos * len;
  var y1 = cy + sin * len;
  var colorsOf = colors && colors.length ? colors : DEFAULT_GRADIENT_COLORS;
  var cache = cacheFor(gradientCaches);
  var key = "L:" + x0 + "," + y0 + "," + x1 + "," + y1;
  var last = colorsOf.length - 1;
  for (var i = 0; i < colorsOf.length; i++) {
    key += "|" + (last === 0 ? 0 : i / last) + "," + colorsOf[i];
  }
  var value = cache.get(key);
  if (value) return value;
  var c = getCtx();
  var g = c.createLinearGradient(x0, y0, x1, y1);
  for (var j = 0; j < colorsOf.length; j++) {
    g.addColorStop(last === 0 ? 0 : j / last, colorsOf[j]);
  }
  return remember(cache, key, g, GRADIENT_LIMIT);
}

function fillRect(x, y, w, h, color) {
  var c = getCtx();
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

function fillGradientRect(x, y, w, h, colors, angle, radius) {
  var c = getCtx();
  c.save();
  c.translate(x, y);
  c.fillStyle = linearGradient(0, 0, w, h, colors, angle);
  if (radius) {
    roundRect(0, 0, w, h, radius);
    c.fill();
  } else {
    c.fillRect(0, 0, w, h);
  }
  c.restore();
}

function strokeRoundRect(x, y, w, h, r, color, lineWidth) {
  var c = getCtx();
  roundRect(x, y, w, h, r);
  c.strokeStyle = color;
  c.lineWidth = lineWidth || 1;
  c.stroke();
}

function clipRoundRect(x, y, w, h, r) {
  var c = getCtx();
  c.save();
  roundRect(x, y, w, h, r);
  c.clip();
}

/**
 * Clip drawing to an axis-aligned rect until restore() is called.
 */
function clipRect(x, y, w, h) {
  var c = getCtx();
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
}

function restore() {
  getCtx().restore();
}

/**
 * 把一张图片铺进给定矩形（可圆角、可半透明、可按 cover / cover-top 裁切）。
 * 默认 cover：等比放大到刚好填满，居中裁掉多出来的边，永不变形。
 * cover-top / top：顶对齐裁切（竖图裁底不裁顶，适合头盔/人物顶部紧贴上沿的立绘）。
 * img 拿不到或绘不出来就返回 false，调用方据此补一层渐变兜底。
 */
function image(img, x, y, w, h, radius, alpha, fit) {
  var c = getCtx();
  if (!img || !(w > 0 && h > 0)) return false;
  var iw = img.width || img.naturalWidth || 0;
  var ih = img.height || img.naturalHeight || 0;
  var needSave = Boolean(radius) || alpha != null;
  if (needSave) {
    c.save();
    if (radius) {
      roundRect(x, y, w, h, radius);
      c.clip();
    }
    if (alpha != null) c.globalAlpha = alpha;
  }
  try {
    if (fit !== "stretch" && iw > 0 && ih > 0) {
      var crop = fit && typeof fit === "object" && fit.crop;
      var cx = crop ? crop[0] * iw : 0, cy = crop ? crop[1] * ih : 0;
      var cw = crop ? crop[2] * iw : iw, ch = crop ? crop[3] * ih : ih;
      var k = Math.max(w / cw, h / ch);
      var sw = w / k, sh = h / k;
      var top = fit === "cover-top" || fit === "top" || (crop && fit.align === 'top');
      var sy = top ? 0 : (ch - sh) / 2;
      c.drawImage(img, cx + (cw - sw) / 2, cy + sy, sw, sh, x, y, w, h);
    } else {
      c.drawImage(img, x, y, w, h);
    }
  } catch (e) {
    if (needSave) c.restore();
    return false;
  }
  if (needSave) c.restore();
  return true;
}

function circle(cx, cy, r, fillStyle, strokeStyle, lineWidth) {
  var c = getCtx();
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  if (fillStyle) {
    c.fillStyle = fillStyle;
    c.fill();
  }
  if (strokeStyle) {
    c.strokeStyle = strokeStyle;
    c.lineWidth = lineWidth || 1;
    c.stroke();
  }
}

/* ---------- text ---------- */

function font(size, weight, serif) {
  var w = weight || "400";
  var family = serif
    ? '"Songti SC", "STSong", "Noto Serif CJK SC", serif'
    : '-apple-system, "PingFang SC", "Helvetica Neue", sans-serif';
  return w + " " + size + "px " + family;
}

function text(str, x, y, opts) {
  var c = getCtx();
  var o = opts || EMPTY_OPTS;
  c.save();
  c.font = font(o.size || 14, o.weight, o.serif);
  c.fillStyle = o.color || "#efe9df";
  c.textAlign = o.align || "left";
  c.textBaseline = o.baseline || "alphabetic";
  if (o.alpha != null) c.globalAlpha = o.alpha;
  var textStr = String(str);
  if (o.shadow) {
    // A second glyph pass, not a blurred intermediate surface.
    c.shadowColor = "rgba(0,0,0,0)";
    c.fillStyle = o.shadow.color || "rgba(0,0,0,0.35)";
    c.fillText(textStr, x + (o.shadow.x || 0), y + (o.shadow.y || 0));
    c.fillStyle = o.color || "#efe9df";
  }
  c.fillText(textStr, x, y);
  c.restore();
}

function measure(str, size, weight, serif) {
  var c = getCtx();
  c.save();
  c.font = font(size, weight, serif);
  var w = c.measureText(String(str)).width;
  c.restore();
  return w;
}

/**
 * Wrap text; returns number of lines. Lines beyond maxLines end with an ellipsis.
 */
function wrapText(str, x, y, maxWidth, lineHeight, opts) {
  var c = getCtx();
  var o = opts || EMPTY_OPTS;
  var maxLines = o.maxLines || 99;
  var f = font(o.size || 14, o.weight, o.serif);
  var textStr = String(str);
  c.save();
  c.font = f;
  c.fillStyle = o.color || "#e6dfd5";
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  if (o.alpha != null) c.globalAlpha = o.alpha;

  var cache = cacheFor(lineCaches);
  var key = f + "\0" + maxWidth + "\0" + maxLines + "\0" + textStr;
  var lines = cache.get(key);
  if (!lines) {
    var chars = Array.from(textStr);
    lines = [];
    var line = "";
    for (var i = 0; i < chars.length; i++) {
      var test = line + chars[i];
      if (c.measureText(test).width > maxWidth && line.length > 0) {
        lines.push(line);
        line = chars[i];
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);

    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var lastChars = Array.from(lines[maxLines - 1]);
      while (lastChars.length && c.measureText(lastChars.join("") + "…").width > maxWidth) {
        lastChars.pop();
      }
      lines[maxLines - 1] = lastChars.join("") + "…";
    }

    remember(cache, key, lines, LINE_LIMIT);
  }

  for (var j = 0; j < lines.length; j++) {
    c.fillText(lines[j], x, y + j * lineHeight);
  }
  c.restore();
  return lines.length;
}

/**
 * #107/#110 统一浅色 surface 绘制器（零 shadowBlur）：
 * 柔和双层接触阴影 + 暖瓷青渐变底 + 内沿高光细边 + 金青外描边，保证全站浅色面板/卡片/按钮底质感统一。
 */
var DEFAULT_LIGHT_SURFACE_COLORS = ["#fffdf7", "#f6faf9", "#ebf4f2"];

function paintLightSurface(x, y, w, h, r, opts) {
  var c = getCtx();
  var o = opts || EMPTY_OPTS;
  var rad = Math.max(0, Math.min(r == null ? 14 : r, w / 2, h / 2));
  var colors = Array.isArray(o.colors) && o.colors.length ? o.colors : DEFAULT_LIGHT_SURFACE_COLORS;
  var angle = o.angle == null ? 155 : o.angle;
  var borderColor = o.borderColor !== undefined ? o.borderColor : "rgba(197,148,54,0.34)";
  var borderWidth = o.borderWidth || 1;
  var innerGlow = o.innerGlow !== undefined ? o.innerGlow : "rgba(255,254,248,0.88)";
  var withShadow = o.shadow !== false;

  c.save();
  if (withShadow && w > 4 && h > 4) {
    roundRect(x - 0.5, y + 2.5, w + 1, h, Math.min(rad + 0.5, (w + 1) / 2, h / 2));
    c.fillStyle = o.shadowAmbient || "rgba(14,52,58,0.028)";
    if (typeof c.fill === "function") c.fill();
    roundRect(x, y + 1.2, w, h, rad);
    c.fillStyle = o.shadowSoft || "rgba(14,52,58,0.055)";
    if (typeof c.fill === "function") c.fill();
  }
  if (o.baseFill) {
    roundRect(x, y, w, h, rad);
    c.fillStyle = o.baseFill;
    if (typeof c.fill === "function") c.fill();
  }
  if (colors.length > 1 && typeof c.createLinearGradient === "function") {
    fillGradientRect(x, y, w, h, colors, angle, rad);
  } else {
    roundRect(x, y, w, h, rad);
    c.fillStyle = colors[0] || "#fffdf7";
    if (typeof c.fill === "function") c.fill();
  }
  if (innerGlow && w >= 16 && h >= 16) {
    strokeRoundRect(x + 1.5, y + 1.5, w - 3, h - 3, Math.max(0, rad - 1.5), innerGlow, 0.9);
  }
  if (borderColor && borderWidth > 0) {
    strokeRoundRect(x + 0.5, y + 0.5, w - 1, h - 1, Math.max(0, rad - 0.5), borderColor, borderWidth);
  }
  c.restore();
}

module.exports = {
  init: init,
  getCtx: getCtx,
  getCanvas: getCanvas,
  withCanvas: withCanvas,
  createOffscreen: createOffscreen,
  unit: unit,
  clear: clear,
  roundRect: roundRect,
  linearGradient: linearGradient,
  gradient: gradient,
  radialGradient: radialGradient,
  fillRect: fillRect,
  fillGradientRect: fillGradientRect,
  strokeRoundRect: strokeRoundRect,
  paintLightSurface: paintLightSurface,
  clipRoundRect: clipRoundRect,
  clipRect: clipRect,
  restore: restore,
  image: image,
  circle: circle,
  font: font,
  text: text,
  measure: measure,
  wrapText: wrapText
};
