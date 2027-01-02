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
/** Distinct cutout emblems survive grayscale and small side-pack projection. */
function emblem(c, x, y, size, kind) {
  c.save(); c.translate(x,y); c.scale(size,size); c.beginPath();
  if (kind === 0) { // three-pronged spear
    c.moveTo(0,1);c.lineTo(0,-1);c.moveTo(-.7,-1);c.lineTo(-.7,-.1);c.lineTo(.7,-.1);c.lineTo(.7,-1);
  } else if (kind === 1) { // flame
    c.moveTo(0,-1);c.lineTo(.8,.1);c.lineTo(.45,.9);c.lineTo(-.45,.9);c.lineTo(-.8,.1);c.lineTo(0,-1);c.moveTo(0,-.25);c.lineTo(0,.65);
  } else if (kind === 2) { // laurel branch
    c.moveTo(0,1);c.lineTo(0,-1);
    for (var j=0;j<3;j++) {var yy=.6-j*.65;c.moveTo(0,yy);c.lineTo(-.7,yy-.35);c.lineTo(-.5,yy+.05);c.moveTo(0,yy);c.lineTo(.7,yy-.35);c.lineTo(.5,yy+.05);}
  } else if (kind === 3) { // crescent
    c.moveTo(.5,-1);c.bezierCurveTo(-1.3,-1,-1.3,1,.5,1);c.bezierCurveTo(-.35,.5,-.35,-.5,.5,-1);
  } else { // eight-point sun
    for(var i=0;i<8;i++){var a=i*Math.PI/4;c.moveTo(Math.cos(a)*.4,Math.sin(a)*.4);c.lineTo(Math.cos(a),Math.sin(a));}
    c.moveTo(.35,0);c.arc(0,0,.35,0,Math.PI*2);
  }
  c.stroke();c.restore();
}
function paint(c, rect, index, options) {
  var v = variantOf(index), kind = VARIANTS.indexOf(v), slot = ((Math.floor(Number(index)||0)%20+20)%20);
  c.save();
  c.translate(rect.x, rect.y); c.scale(rect.w / 139, rect.h / 278);
  c.fillStyle = v.color;
  c.fillRect(3, 6, 21, 266); c.fillRect(3, 240, 133, 32);
  c.beginPath(); c.moveTo(96, 6); c.lineTo(133, 6); c.lineTo(133, 73); c.lineTo(114.5, 62); c.lineTo(96, 73); c.closePath(); c.fill();
  c.fillStyle = v.light; c.fillRect(24, 6, 1, 266); c.fillRect(3, 240, 133, 1);
  c.strokeStyle = v.light; c.lineWidth = .12;
  emblem(c,114.5,28,12,kind);
  for(var n=0;n<4;n++)emblem(c,13.5,88+n*36,7,kind);
  // Four sleeve stitch patterns and a large physical slot number distinguish all twenty.
  c.lineWidth = .9; c.beginPath();
  var row=Math.floor(slot/5);
  for(var k=0;k<=row;k++){var yy=219+k*4;c.moveTo(31,yy);c.lineTo(51+row*8,yy);}
  c.stroke();c.fillStyle = '#fff2d1';c.textAlign = 'center';
  if (!options || options.identity !== false) {
    c.font = '700 14px sans-serif';c.fillText(String(slot+1).padStart(2,'0'),114.5,54);
  }
  c.font = '600 10px serif';c.fillText(v.name + ' · 每日角色', 76, 254);
  c.font = '5px sans-serif'; c.fillText('GREEK MYTHOLOGY · VOL. 1', 76, 265);
  c.restore();
}
module.exports = {variantOf: variantOf, paint: paint, count: VARIANTS.length};
