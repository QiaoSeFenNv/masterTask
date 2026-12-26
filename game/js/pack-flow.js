/** 实体卡包选取与逐张滑出；只计算几何，不分配动画帧数组。 */
var PACK_COUNT = 6;
var CAROUSEL_STEP = 375 / 2;
var CAROUSEL_SNAP_MS = 260;
var CAROUSEL_AUTO_MS = 1600; // 每包 1.6 秒，连续展示，不在首尾取模跳位
function clamp(n) { return Math.max(0, Math.min(1, n)); }
function packIndex(slot) { return ((slot % PACK_COUNT) + PACK_COUNT) % PACK_COUNT; }
function createCarousel(index, time) {
  var slot = packIndex(Math.round(index || 0));
  return { index: slot, position: slot, dragging: false, snap: null,
    auto: time == null ? null : { from: slot, at: time } };
}
/** position 是连续的实体包槽位；不在拖动时取模，跨首尾仍连续。 */
function carouselPosition(carousel, time) {
  if (!carousel) return 0;
  if (carousel.auto) return carousel.auto.from + Math.max(0, time - carousel.auto.at) / CAROUSEL_AUTO_MS;
  var snap = carousel.snap;
  if (!snap) return carousel.position;
  var p = clamp((time - snap.at) / snap.ms);
  if (p === 1) return snap.to;
  return snap.from + (snap.to - snap.from) * (1 - Math.pow(1 - p, 3));
}
function carouselBusy(carousel, time) {
  return Boolean(carousel && (carousel.auto || carousel.dragging || (carousel.snap && time < carousel.snap.at + carousel.snap.ms)));
}
/** 相邻包中心恰在屏幕边缘，静止时各露一半；远包只在进入视野时画。 */
function carouselRect(top, bottom, offsetFromCenter) {
  var distance = Math.min(1, Math.abs(offsetFromCenter));
  var h = Math.max(48, Math.min(336, bottom - top - 132));
  var scale = 1 - 0.22 * distance;
  var w = h / 2 * scale;
  var cy = (top + 60 + bottom - 72) / 2 + 12 * distance;
  return { x: 187.5 + offsetFromCenter * CAROUSEL_STEP - w / 2, y: cy - h * scale / 2, w: w, h: h * scale };
}
function pickerRect(top, bottom, index, quantity) {
  var gridTop = top + 60;
  var gridBottom = bottom - (quantity ? 146 : 48);
  var h = Math.max(32, Math.min(164, (gridBottom - gridTop - 12) / 2));
  var w = h / 2;
  var gap = 22;
  var left = (375 - w * 3 - gap * 2) / 2;
  return { x: left + (index % 3) * (w + gap), y: gridTop + Math.floor(index / 3) * (h + 12), w: w, h: h };
}
function sampleSlide(out, index, count, progress, packet) {
  var start = 0.10 + index * 0.12;
  var p = clamp((progress - start) / (0.82 - start));
  var eased = 1 - Math.pow(1 - p, 3);
  var w = packet.w * 0.84;
  out.w = w;
  out.h = w * 1.5;
  out.x = packet.x + (packet.w - w) / 2 + (index - (count - 1) / 2) * eased * 8;
  out.y = packet.y + packet.h * 0.24 - out.h * 0.76 * eased + index * 4;
  out.opacity = progress > start ? 1 : 0;
  return out;
}
module.exports = {
  PACK_COUNT: PACK_COUNT, pickerRect: pickerRect, sampleSlide: sampleSlide,
  CAROUSEL_STEP: CAROUSEL_STEP, CAROUSEL_SNAP_MS: CAROUSEL_SNAP_MS, CAROUSEL_AUTO_MS: CAROUSEL_AUTO_MS,
  packIndex: packIndex, createCarousel: createCarousel,
  carouselPosition: carouselPosition, carouselBusy: carouselBusy, carouselRect: carouselRect,
};
