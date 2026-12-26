/** 实体卡包选取与逐张滑出；只计算几何，不分配动画帧数组。 */
var PACK_COUNT = 6;
function clamp(n) { return Math.max(0, Math.min(1, n)); }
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
module.exports = { PACK_COUNT: PACK_COUNT, pickerRect: pickerRect, sampleSlide: sampleSlide };
