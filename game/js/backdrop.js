/**
 * 整页氛围底：把生成的那三张背景图淡铺满整个画布。
 *
 * 之前（packview.seriesAura）只在卡包后面垫了一块矩形，
 * 于是画面上下割裂、图片只占上半屏、下面全是硬边。
 *
 * 现在改成：
 * - 铺满整屏，四边不留缝；
 * - 固定 alpha（深空：平时 0.55，过场钉住 0.5），图只当一层胶片颗粒，不改变主题色相；
 * - 过场里钉住玩家挑中的那个系列（pin），出了过场再放开（unpin），回到按时段走。
 *
 * 生成图都是正方形，cover 到竖屏会把主体挤到一边，
 * 所以这里用 stretch 铺满。图本身的暗角已经烘进像素里，
 * 拉伸后四边正好落回底色里；alpha 又低，看不出变形。
 */

var starfield = require("./starfield.js");
var assets = require("./assets.js");
var theme = require("./theme.js");
var animation = require("./animation.js");

/** 只有一个主题（深空）：背景图固定用 change，alpha 固定用夜里的值 */
var SERIES = "change";
var ALPHA = 0.55;
var PINNED_ALPHA = 0.5;
var FADE_MS = 900;

var pinned = ""; // 过场里钉住的系列，空 = 按时段
var lastKey = "";
var fadeAt = 0;

function seriesFor() {
  if (pinned) return pinned;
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
  return starfield.compose(vp, { image: img, alpha: a, key: series + ":" + pinned });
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
  paint: paint,
  pin: pin,
  unpin: unpin,
  isFading: function () { return Boolean(fadeAt) && animation.progress(fadeAt, FADE_MS) < 1; },
};
