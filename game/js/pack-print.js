/** Twenty sleeve designs, one per physical slot. Cosmetic only. */
var VARIANTS = [
  {name: '苍蓝', color: '#245c92', light: '#9adcf3', mark: 'I'},
  {name: '绯红', color: '#943c4d', light: '#f0b3a0', mark: 'II'},
  {name: '翡翠', color: '#256f60', light: '#a6dec5', mark: 'III'},
  {name: '紫晶', color: '#684b8b', light: '#d0b7ef', mark: 'IV'},
  {name: '鎏金', color: '#96702c', light: '#f4dfa0', mark: 'V'},
  {name: '潮汐', color: '#166e89', light: '#b5eaf0'},
  {name: '霜雪', color: '#527c96', light: '#e2f6ff'},
  {name: '星眸', color: '#343c70', light: '#c8d4ff'},
  {name: '琴音', color: '#81554a', light: '#f8d5b4'},
  {name: '蔷心', color: '#ab536d', light: '#ffceda'},
  {name: '雷霆', color: '#696329', light: '#f6edaa'},
  {name: '银弓', color: '#41685b', light: '#d4f0dc'},
  {name: '玫瑰', color: '#733951', light: '#f9bad4'},
  {name: '蝶梦', color: '#846293', light: '#f2d6fa'},
  {name: '琥珀', color: '#a25d28', light: '#ffe0ad'},
  {name: '羽风', color: '#317c78', light: '#c7efdf'},
  {name: '暮星', color: '#4e4d93', light: '#e1d8ff'},
  {name: '迷宫', color: '#6d7364', light: '#e6e6c8'},
  {name: '秘钥', color: '#7a623f', light: '#f4e0bb'},
  {name: '珠贝', color: '#b36758', light: '#ffe1cf'},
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
  } else if (kind === 4) { // eight-point sun
    for(var i=0;i<8;i++){var a=i*Math.PI/4;c.moveTo(Math.cos(a)*.4,Math.sin(a)*.4);c.lineTo(Math.cos(a),Math.sin(a));}
    c.moveTo(.35,0);c.arc(0,0,.35,0,Math.PI*2);
  } else if (kind === 5) { // two rolling waves
    for(var w=0;w<2;w++){var wy=w*.8-.4;c.moveTo(-1,wy);c.bezierCurveTo(-.4,wy-1,.1,wy+1,.6,wy);c.bezierCurveTo(.8,wy-.3,1,wy-.3,1,wy);}
  } else if (kind === 6) { // six-armed snowflake
    for(var s=0;s<6;s++){var sa=s*Math.PI/3,cs=Math.cos(sa),sn=Math.sin(sa);c.moveTo(0,0);c.lineTo(cs,sn);c.moveTo(cs*.55-sn*.24,sn*.55+cs*.24);c.lineTo(cs*.75,sn*.75);c.lineTo(cs*.55+sn*.24,sn*.55-cs*.24);}
  } else if (kind === 7) { // eye
    c.moveTo(-1,0);c.quadraticCurveTo(0,-1.2,1,0);c.quadraticCurveTo(0,1.2,-1,0);c.moveTo(.3,0);c.arc(0,0,.3,0,Math.PI*2);
  } else if (kind === 8) { // lyre
    c.moveTo(-.8,-1);c.bezierCurveTo(-1.2,.8,-.5,1,0,1);c.bezierCurveTo(.5,1,1.2,.8,.8,-1);c.moveTo(-.7,-.65);c.lineTo(.7,-.65);
    for(var l=-1;l<=1;l++){c.moveTo(l*.3,-.65);c.lineTo(l*.3,.65);}
  } else if (kind === 9) { // heart
    c.moveTo(0,1);c.bezierCurveTo(-1.8,-.1,-.8,-1.7,0,-.6);c.bezierCurveTo(.8,-1.7,1.8,-.1,0,1);
  } else if (kind === 10) { // lightning
    c.moveTo(.15,-1);c.lineTo(-.8,.2);c.lineTo(-.05,.2);c.lineTo(-.25,1);c.lineTo(.8,-.3);c.lineTo(.1,-.3);c.closePath();
  } else if (kind === 11) { // bow and arrow
    c.moveTo(-.6,-1);c.quadraticCurveTo(1.4,0,-.6,1);c.lineTo(-.6,-1);c.moveTo(-1,0);c.lineTo(1,0);c.lineTo(.6,-.3);c.moveTo(1,0);c.lineTo(.6,.3);
  } else if (kind === 12) { // five-petal rose
    for(var p=0;p<5;p++){var pa=p*Math.PI*2/5,px=Math.cos(pa),py=Math.sin(pa);c.moveTo(0,0);c.bezierCurveTo(px-py*.8,py+px*.8,px+py*.8,py-px*.8,0,0);}
    c.moveTo(0,.4);c.lineTo(0,1.2);
  } else if (kind === 13) { // butterfly
    c.moveTo(0,1);c.lineTo(0,-.8);
    for(var b=-1;b<=1;b+=2){c.moveTo(0,-.4);c.bezierCurveTo(b*1.6,-1.9,b*1.4,.4,0,.1);c.bezierCurveTo(b*1.2,-.1,b*1.1,1.6,0,.7);}
  } else if (kind === 14) { // hourglass
    c.moveTo(-.8,-1);c.lineTo(.8,-1);c.lineTo(-.6,1);c.lineTo(.6,1);c.lineTo(-.8,-1);c.moveTo(-.9,1);c.lineTo(.9,1);
  } else if (kind === 15) { // feather
    c.moveTo(-.7,1);c.lineTo(.8,-1);c.bezierCurveTo(-1.2,-1.4,-1.4,.4,-.4,.7);c.bezierCurveTo(.9,.8,1.2,-.6,.8,-1);
    c.moveTo(-.4,.6);c.lineTo(-.5,-.2);c.moveTo(.1,0);c.lineTo(.7,.05);
  } else if (kind === 16) { // five-point star
    for(var t=0;t<10;t++){var ta=t*Math.PI/5-Math.PI/2,tr=t%2?.4:1;if(t)c.lineTo(Math.cos(ta)*tr,Math.sin(ta)*tr);else c.moveTo(Math.cos(ta)*tr,Math.sin(ta)*tr);}c.closePath();
  } else if (kind === 17) { // square labyrinth
    c.moveTo(0,1);c.lineTo(-1,1);c.lineTo(-1,-1);c.lineTo(1,-1);c.lineTo(1,1);c.lineTo(.5,1);c.lineTo(.5,-.5);c.lineTo(-.5,-.5);c.lineTo(-.5,.5);c.lineTo(0,.5);c.lineTo(0,0);
  } else if (kind === 18) { // key
    c.moveTo(.5,-.5);c.arc(0,-.5,.5,0,Math.PI*2);c.moveTo(0,0);c.lineTo(0,1);c.lineTo(.55,1);c.moveTo(0,.6);c.lineTo(.4,.6);
  } else { // scallop shell
    c.moveTo(0,1);c.bezierCurveTo(-2,-.6,-.5,-1.6,0,-.8);c.bezierCurveTo(.5,-1.6,2,-.6,0,1);
    for(var f=-1;f<=1;f++){c.moveTo(0,1);c.lineTo(f*.55,-.55);}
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
  c.strokeStyle = v.light; c.lineWidth = .15;
  emblem(c,114.5,28,12,kind);
  for(var n=0;n<4;n++)emblem(c,13.5,88+n*36,7,kind);
  // Slot numbers supplement the twenty silhouettes and colorways.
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
