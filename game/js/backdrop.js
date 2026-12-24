/**
 * 整页氛围底：把浅色水彩背景图淡铺满整个画布。
 *
 * - 铺满整屏，四边不留缝；
 * - 固定 alpha（平时 0.5，过场钉住 0.5），图只当一层淡淡的纸纹，不改变主题色相；
 * - 明亮主题下恒用 light，pin()/unpin() 保留接口兼容。
 *
 * 生成图都是正方形，cover 到竖屏会把主体挤到一边，
 * 所以这里用 stretch 铺满。图本身的暗角已经烘进像素里，
 * 拉伸后四边正好落回底色里；alpha 又低，看不出变形。
 */

var starfield = require("./starfield.js");
var assets = require("./assets.js");
var animation = require("./animation.js");

/** 只有一个主题（明亮）：背景图固定用 light（浅色水彩），低不透明度只衬托卡面不抢视觉 */
var SERIES = "light";
var ALPHA = 0.40;
var PINNED_ALPHA = 0.40;
var FADE_MS = 900;

var pinned = ""; // 过场里钉住的系列
var lastKey = "";
var fadeAt = 0;
var layer = { image: null, alpha: 0, key: "" };

function seriesFor() {
  // 明亮主题下氛围图恒为浅色；过场钉住的系列也不改底色。
  return SERIES;
}

function baseAlpha() {
  if (pinned) return PINNED_ALPHA;
  return ALPHA;
}

/** 换系列时做一次短淡入，免得整页色温突兀地一跳 */
function fadeFactor() {
  if (!fadeAt) return 1;
  var t = animation.progress(fadeAt, FADE_MS);
  if (t >= 1) {
    fadeAt = 0;
    return 1;
  }
  return animation.tween(0, 1, fadeAt, FADE_MS, "inOutCubic");
}

/**
 * 铺满整屏。拿不到图（Node 测试、图还没加载完）就什么都不画，返回 false。
 */
function paint(vp) {
  var series = seriesFor();
  var img = assets.bg(series);


  if (img && series !== lastKey) {
    if (lastKey) fadeAt = animation.now();
    lastKey = series;
  }

  var a = baseAlpha() * fadeFactor();
  // Commit after pin/unpin, rather than drawing the wallpaper over a separate starfield blit.
  // Key by resolved series (not pinned), since starfield.compose also checks image & alpha.
  layer.image = img;
  layer.alpha = a;
  layer.key = series;
  return starfield.compose(vp, layer);
}

/** 过场里钉住某个系列的外景 */
function pin(seriesId) {
  pinned = seriesId || "";
}

/** 放开，回到按时段自动选 */
function unpin() {
  pinned = "";
}

module.exports = {
  ALPHA: ALPHA,
  PINNED_ALPHA: PINNED_ALPHA,
  paint: paint,
  pin: pin,
  unpin: unpin,
  isFading: function () { return Boolean(fadeAt) && animation.progress(fadeAt, FADE_MS) < 1; },
};
