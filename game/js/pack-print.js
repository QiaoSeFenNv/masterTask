/** Five sleeve designs for the twenty physical slots. Cosmetic only. */
var VARIANTS = [
  {name: '苍蓝', color: '#245c92', light: '#9adcf3', mark: 'I'},
  {name: '绯红', color: '#943c4d', light: '#f0b3a0', mark: 'II'},
  {name: '翡翠', color: '#256f60', light: '#a6dec5', mark: 'III'},
  {name: '紫晶', color: '#684b8b', light: '#d0b7ef', mark: 'IV'},
  {name: '鎏金', color: '#96702c', light: '#f4dfa0', mark: 'V'},
];
function variantOf(index) {
  var i = Math.floor(Number(index) || 0);
  return VARIANTS[((i % 20 + 20) % 20) % VARIANTS.length];
}
function paint(c, rect, index) {
  var v = variantOf(index);
  c.save();
  c.translate(rect.x, rect.y); c.scale(rect.w / 139, rect.h / 278);
  // A broad colored sleeve, top pennant and engraved seal are visible on side packs too.
  c.fillStyle = v.color;
  c.fillRect(3, 6, 15, 266); c.fillRect(3, 240, 133, 32);
  c.beginPath(); c.moveTo(99, 6); c.lineTo(132, 6); c.lineTo(132, 61); c.lineTo(115.5, 52); c.lineTo(99, 61); c.closePath(); c.fill();
  c.fillStyle = v.light; c.fillRect(18, 6, 1, 266); c.fillRect(3, 240, 133, 1);
  c.strokeStyle = v.light; c.lineWidth = .6;
  c.beginPath(); c.arc(115.5, 29, 10, 0, Math.PI * 2); c.stroke();
  c.font = '600 9px serif'; c.textAlign = 'center'; c.fillText(v.mark, 115.5, 32);
  for (var i = 0; i < VARIANTS.indexOf(v) + 1; i++) {
    var y = 88 + i * 22;
    c.beginPath(); c.moveTo(10.5, y - 4); c.lineTo(13.5, y); c.lineTo(10.5, y + 4); c.lineTo(7.5, y); c.closePath(); c.stroke();
  }
  c.fillStyle = '#fff2d1'; c.font = '600 10px serif';
  c.fillText(v.name + ' · 每日角色', 76, 254);
  c.font = '5px sans-serif'; c.fillText('GREEK MYTHOLOGY · VOL. 1', 76, 265);
  c.restore();
}
module.exports = {variantOf: variantOf, paint: paint, count: VARIANTS.length};
