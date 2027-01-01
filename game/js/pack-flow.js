/** 实体卡包选取与逐张滑出；只计算几何，不分配动画帧数组。 */
var PACK_COUNT = 20, PICKER_COUNT = 6;
var DRAG_SLOT_RATIO = .49, TEAR_RATIO = .78;
var CAROUSEL_STEP = 375 * DRAG_SLOT_RATIO; // 2D 触摸已经换算到 375 宽的设计坐标
var FLING_MIN_MS = 95, FLING_MAX_MS = 165;
var SLOW_SLOTS_PER_SEC = 1, FAST_SLOTS_PER_SEC = 4, MAX_COAST_SLOTS = .65;
var SNAP_MIN_MS = 260, SNAP_MAX_MS = 420;
var SNAP_DECAY = 6.12; // 原临界阻尼 18/s × 0.34s，按本次吸附时长归一化
var CAROUSEL_AUTO_MS = 3600; // Optional rotation used by the carousel preview.
var CAROUSEL_ANGLE = Math.PI * 2 / PACK_COUNT;
function clamp(n) { return Math.max(0, Math.min(1, n)); }
// 两条渲染路径都用连续槽位和槽/秒，外推只决定落点，不额外等待。
function carouselRelease(origin, position, velocity) {
  var speed = clamp((Math.abs(velocity) - SLOW_SLOTS_PER_SEC) / (FAST_SLOTS_PER_SEC - SLOW_SLOTS_PER_SEC));
  var ms = FLING_MIN_MS + speed * (FLING_MAX_MS - FLING_MIN_MS);
  var coast = Math.max(-MAX_COAST_SLOTS, Math.min(MAX_COAST_SLOTS, velocity * ms / 1000));
  var target = Math.round(position + coast);
  // 已经拖到相邻包时，短甩不能再多跳一包。长拖仍可跨多个槽位。
  var start = Math.round(origin);
  if (Math.abs(position - origin) <= 1) target = Math.max(start - 1, Math.min(start + 1, target));
  return { target: target, flingMs: ms };
}
function snapDuration(slots) {
  return Math.round(SNAP_MIN_MS + clamp(Math.abs(slots)) * (SNAP_MAX_MS - SNAP_MIN_MS));
}
function criticalResponse(t) { return 1 - (1 + t) * Math.exp(-t); }
var SNAP_END = criticalResponse(SNAP_DECAY);
function snapProgress(p) {
  return criticalResponse(SNAP_DECAY * clamp(p)) / SNAP_END;
}
function packIndex(slot) { return ((slot % PACK_COUNT) + PACK_COUNT) % PACK_COUNT; }
function createCarousel(index) {
  var slot = packIndex(Math.round(index || 0));
  return { index: slot, position: slot, dragging: false, snap: null,
    auto: null };
}
/** position 是连续的实体包槽位；不在拖动时取模，跨首尾仍连续。 */
function carouselPosition(carousel, time) {
  if (!carousel) return 0;
  if (carousel.auto) return carousel.auto.from + Math.max(0, time - carousel.auto.at) / CAROUSEL_AUTO_MS;
  var snap = carousel.snap;
  if (!snap) return carousel.position;
  var p = clamp((time - snap.at) / snap.ms);
  if (p === 1) return snap.to;
  return snap.from + (snap.to - snap.from) * snapProgress(p);
}
function carouselBusy(carousel, time) {
  return Boolean(carousel && (carousel.auto || carousel.dragging || (carousel.snap && time < carousel.snap.at + carousel.snap.ms)));
}
/** 二十槽转盘：完整中包、孤立间距、保留包面颜色的邻包。后半圈不抢画面。 */
function carouselPose(offsetFromCenter, out) {
  out = out || {};
  out.angle = Math.atan2(Math.sin(offsetFromCenter * CAROUSEL_ANGLE), Math.cos(offsetFromCenter * CAROUSEL_ANGLE));
  out.offset = out.angle / CAROUSEL_ANGLE;
  var distance = Math.abs(out.offset), near = clamp(distance);
  out.depth = Math.cos(out.angle);
  out.focus = carouselFocus(out.depth);
  out.turn = Math.sign(out.offset) * smooth(near);
  out.scale = 1 - .09 * near;
  out.yaw = 1.13 * out.turn;
  out.width = Math.cos(out.yaw) + .14 * Math.abs(Math.sin(out.yaw));
  out.skew = -.055 * out.turn;
  out.thickness = .008 + .032 * out.turn;
  out.sheen = .28 + .34 * out.turn;
  out.light = .66 + .34 * out.focus;
  out.opacity = 1 - smooth((distance - 1.05) / .40);
  out.visible = out.opacity > .001;
  return out;
}
// Use angular distance in slots so focus stays narrow as the ring gains packs.
function carouselFocus(depth) {
  var distance = Math.acos(Math.max(-1, Math.min(1, depth))) / CAROUSEL_ANGLE;
  return 1 - smooth(distance);
}
var rectPose = {};
function carouselRect(top, bottom, offsetFromCenter, out) {
  var pose = carouselPose(offsetFromCenter, rectPose);
  var stageH = bottom - top - 98;
  var h = Math.max(24, Math.min(324, stageH * .80));
  var frontY = top + 50 + (stageH - h) * .35;
  var w = h / 2 * pose.scale * pose.width;
  // Keep narrow neighbors inside the viewport, with air on both sides of the hero.
  var spread = Math.min(154 - h * .012, 187.5 - w / 2 - 2);
  var x = 187.5 + Math.sin(pose.angle) / Math.sin(CAROUSEL_ANGLE) * spread;
  out = out || {};
  out.x = x - w / 2;
  out.y = frontY + h * (1 - pose.scale) / 2;
  out.w = w; out.h = h * pose.scale;
  return out;
}
/** Keep six quantity choices while retaining high-numbered carousel selections. */
function pickerPacks(selected) {
  selected = selected || [];
  var packs = [0, 1, 2, 3, 4, 5];
  for (var i = 0; i < selected.length; i++) {
    var index = selected[i];
    if (index < PICKER_COUNT) continue;
    var cell = index % PICKER_COUNT, free = 0;
    while (free < PICKER_COUNT && selected.indexOf(packs[free]) >= 0) free++;
    if (selected.indexOf(packs[cell]) >= 0) {
      if (packs[cell] >= PICKER_COUNT) cell = free;
      else packs[free] = packs[cell];
    }
    packs[cell] = index;
  }
  return packs;
}
function pickerRect(top, bottom, index, quantity) {
  index = index % PICKER_COUNT;
  var gridTop = top + 60;
  var gridBottom = bottom - (quantity ? 146 : 48);
  var h = Math.max(32, Math.min(164, (gridBottom - gridTop - 12) / 2));
  var w = h / 2;
  var gap = 22;
  var left = (375 - w * 3 - gap * 2) / 2;
  return { x: left + (index % 3) * (w + gap), y: gridTop + Math.floor(index / 3) * (h + 12), w: w, h: h };
}
var SLIDE_START_MS = 125, SLIDE_MS = 820, SLIDE_STAGGER_MS = 60;
function sampleSlide(out, index, count, progress, packet, finishMs, minimumY) {
  var elapsed = clamp(progress) * (finishMs || 2200);
  var start = SLIDE_START_MS + index * SLIDE_STAGGER_MS;
  var p = clamp((elapsed - start) / SLIDE_MS);
  var eased = smooth(p);
  var w = packet.w * 0.84;
  out.w = w;
  out.h = w * 1.5;
  out.x = packet.x + (packet.w - w) / 2 + (index - (count - 1) / 2) * eased * 8;
  // Begin inside the pouch, then travel up through its mouth as its shell fades.
  var mouthY = packet.y + packet.h * (46.5 / 278);
  var startY = mouthY + Math.min(4, packet.h * .012);
  var endY = Math.max(minimumY == null ? 0 : minimumY, mouthY - out.h * .87);
  out.y = startY + (endY - startY) * eased + index * 4;
  out.opacity = elapsed > start ? 1 : 0;
  return out;
}
function smooth(p) { p = clamp(p); return p * p * (3 - 2 * p); }
var EXTRACTION_TURN_MS = 240;
/** Keep the same thin card edge when the visible face changes at 90°. */
function extractionTurn(elapsed, out, reduced) {
  var progress = clamp(elapsed / EXTRACTION_TURN_MS);
  out.stackAlpha = 1 - smooth(progress * 2);
  if (reduced) {
    out.front = true;
    out.width = 1;
    out.faceAlpha = smooth(progress);
    out.edgeAlpha = 0;
    out.celebrateAlpha = out.faceAlpha;
    return out;
  }
  var projected = Math.cos(Math.PI * smooth(progress));
  var width = Math.abs(projected);
  out.front = progress >= .5;
  out.width = progress === .5 ? 0 : width;
  out.faceAlpha = smooth(width / .045);
  out.edgeAlpha = 1 - smooth(width / .15);
  out.celebrateAlpha = smooth((progress - .5) * 2);
  return out;
}
/** Hold the open shell under the card through the slide, then lower it out of the way. */
function extractionPouch(progress, finishMs, out) {
  var elapsed = clamp(progress) * (finishMs || 2200);
  out.drop = 56 * smooth((elapsed - 760) / 1180);
  out.scale = 1 - .035 * smooth((elapsed - 760) / 1180);
  out.opacity = 1 - smooth((elapsed - 1370) / 750);
  return out;
}
module.exports = {
  PACK_COUNT: PACK_COUNT, PICKER_COUNT: PICKER_COUNT, pickerPacks: pickerPacks, pickerRect: pickerRect, sampleSlide: sampleSlide, extractionPouch: extractionPouch,
  EXTRACTION_TURN_MS: EXTRACTION_TURN_MS, extractionTurn: extractionTurn,
  CAROUSEL_STEP: CAROUSEL_STEP, CAROUSEL_AUTO_MS: CAROUSEL_AUTO_MS,
  DRAG_SLOT_RATIO: DRAG_SLOT_RATIO, TEAR_RATIO: TEAR_RATIO,
  FLING_MIN_MS: FLING_MIN_MS, FLING_MAX_MS: FLING_MAX_MS,
  SNAP_MIN_MS: SNAP_MIN_MS, SNAP_MAX_MS: SNAP_MAX_MS,
  carouselRelease: carouselRelease, snapDuration: snapDuration, snapProgress: snapProgress,
  packIndex: packIndex, createCarousel: createCarousel,
  carouselPosition: carouselPosition, carouselBusy: carouselBusy, carouselRect: carouselRect, carouselPose: carouselPose,
  carouselFocus: carouselFocus,
};
