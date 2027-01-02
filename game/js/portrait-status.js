function paint(rect, role, status) {
  var draw = require('./draw.js');
  var x = rect.x, y = rect.y, w = rect.w, h = rect.h;
  draw.fillGradientRect(x, y, w, h, ['#e7eeec', '#f6f8f6'], 150, rect.r || 12);
  var c = draw.getCtx(); c.save();
  draw.roundRect(x, y, w, h, rect.r || 12); c.clip();
  c.fillStyle = '#d6e2de'; c.beginPath(); c.arc(x + w / 2, y + h * .32, w * .14, 0, Math.PI * 2); c.fill();
  draw.fillRect(x + w * .2, y + h * .5, w * .6, h * .14, '#d6e2de');
  draw.fillRect(x + w * .25, y + h * .78, w * .5, 3, '#cbd9d5');
  if (w >= 65) draw.text(status === 'failed' ? '卡图加载失败' : '卡图加载中…', x + w / 2, y + h * .9, {size: Math.min(12, w / 8), color: '#425b54', align: 'center'});
  c.restore();
}
module.exports = {paint: paint};
