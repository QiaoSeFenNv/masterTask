/** 实体卡包选取与逐张滑出；只计算几何，不分配动画帧数组。 */
var PACK_COUNT = 6;
var CAROUSEL_STEP = 375 / 2;
var CAROUSEL_SNAP_MS = 260;
var CAROUSEL_AUTO_MS = 3600; // 每包 3.6 秒，连续展示，不在首尾取模跳位
var CAROUSEL_ANGLE = Math.PI * 2 / PACK_COUNT;
var CAROUSEL_PERSPECTIVE = 0.32;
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
/** 六个实体槽位绕圆柱连续投影；正面包保留原来的尺寸与精确中心。 */
function carouselRect(top, bottom, offsetFromCenter, out) {
  var angle = offsetFromCenter * CAROUSEL_ANGLE;
  var depth = Math.cos(angle), scale = 1 / (1 + CAROUSEL_PERSPECTIVE * (1 - depth));
  var h = Math.max(48, Math.min(336, bottom - top - 132));
  var frontY = (top + 60 + bottom - 72) / 2 - h / 2;
  // 在整槽处，相邻包的中心落在正面包边沿，由前包遮住约一半。
  var radius = h / 4 * (1 + CAROUSEL_PERSPECTIVE * 0.5) / Math.sin(CAROUSEL_ANGLE);
  var lift = Math.max(0, Math.min(h * 0.18, frontY - top - 52));
  var w = h / 2 * scale * (0.46 + 0.54 * Math.abs(depth));
  out = out || {};
  out.x = 187.5 + Math.sin(angle) * radius * scale - w / 2;
  out.y = frontY - lift * (1 - depth) / 2;
  out.w = w; out.h = h * scale;
  return out;
}
/** 与 rect 分开，opening/quantity/PAG 继续只接收 x/y/w/h。 */
function carouselPose(offsetFromCenter, out) {
  out = out || {};
  out.angle = offsetFromCenter * CAROUSEL_ANGLE;
  out.depth = Math.cos(out.angle);
  out.turn = Math.sin(out.angle);
  out.scale = 1 / (1 + CAROUSEL_PERSPECTIVE * (1 - out.depth));
  out.skew = -0.12 * out.turn;
  out.thickness = 0.004 + 0.015 * out.turn;
  out.sheen = 0.28 + 0.34 * out.turn;
  out.light = 0.62 + 0.38 * Math.max(0, Math.cos(out.angle - 0.35));
  return out;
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
var SLIDE_START_MS = 125, SLIDE_MS = 820, SLIDE_STAGGER_MS = 60;
function sampleSlide(out, index, count, progress, packet, finishMs) {
  var elapsed = clamp(progress) * (finishMs || 2200);
  var start = SLIDE_START_MS + index * SLIDE_STAGGER_MS;
  var p = clamp((elapsed - start) / SLIDE_MS);
  var eased = 1 - Math.pow(1 - p, 3);
  var w = packet.w * 0.84;
  out.w = w;
  out.h = w * 1.5;
  out.x = packet.x + (packet.w - w) / 2 + (index - (count - 1) / 2) * eased * 8;
  out.y = packet.y + packet.h * (46.5 / 278) - 1 - out.h * 0.76 * eased + index * 4;
  out.opacity = elapsed > start ? 1 : 0;
  return out;
}
module.exports = {
  PACK_COUNT: PACK_COUNT, pickerRect: pickerRect, sampleSlide: sampleSlide,
  CAROUSEL_STEP: CAROUSEL_STEP, CAROUSEL_SNAP_MS: CAROUSEL_SNAP_MS, CAROUSEL_AUTO_MS: CAROUSEL_AUTO_MS,
  packIndex: packIndex, createCarousel: createCarousel,
  carouselPosition: carouselPosition, carouselBusy: carouselBusy, carouselRect: carouselRect, carouselPose: carouselPose,
};
