/** Slender foil pouch shared by selection, touch tearing and editable PAG textures. */
var WIDTH=139, HEIGHT=278, SEAM=46.5; // Right-side notch below the upper seal.
// Self-contained: the builders serialize this painter into a browser canvas.
function paint(c,image,rect,series,options) {
  options=options||{};var width=139,height=278;
  function gradient(x0,y0,x1,y1,stops) {var g=c.createLinearGradient(x0,y0,x1,y1);for(var i=0;i<stops.length;i++)g.addColorStop(stops[i][0],stops[i][1]);return g;}
  function face() {
    c.beginPath();
    for(var i=0;i<=80;i++) {var x=width*i/80,y=height*(i%2?.001:.0135);if(!i)c.moveTo(x,y);else c.lineTo(x,y);}
    [[1,.07],[.993,.132],[.993,.152],[.974,46.5/height],[.993,.18],[.995,.45],[.995,.60],[.993,.87],[1,.93],[1,.9865]].forEach(function(p){c.lineTo(width*p[0],height*p[1]);});
    for(var j=79;j>=0;j--)c.lineTo(width*j/80,height*(j%2?.999:.9865));
    [[0,.93],[.007,.87],[.005,.60],[.005,.45],[.007,.18],[.007,.132],[0,.07]].forEach(function(p){c.lineTo(width*p[0],height*p[1]);});c.closePath();
  }
  function seal(top) {
    var y=top?0:height*.94,h=height*(top?.105:.06);c.save();c.beginPath();
    if(top){c.moveTo(0,0);c.lineTo(width,0);for(var i=40;i>=0;i--)c.lineTo(width*i/40,h*(i%2?1:.84));}
    else{c.moveTo(0,y+h);for(var j=0;j<=40;j++)c.lineTo(width*j/40,y+h*(j%2?0:.16));c.lineTo(width,y+h);}
    c.closePath();c.clip();c.fillStyle=gradient(0,y,0,y+h,[[0,'#f4faf7'],[.38,'#c3d9d2'],[.55,'#93b8ae'],[.78,'#cfe2da'],[1,'#a9c6bc']]);c.fillRect(0,y,width,h);
    for(var ridge=0;ridge<width;ridge+=4){c.fillStyle='rgba(255,255,255,.4)';c.fillRect(ridge,y,1,h);c.fillStyle='rgba(70,110,105,.18)';c.fillRect(ridge+1,y,1,h);}
    c.fillStyle='rgba(6,40,46,.20)';c.fillRect(0,top?h-1:y,width,1);c.restore();
  }
  function material() {
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(3,26,34,.42)'],[.06,'rgba(3,26,34,.12)'],[.16,'rgba(3,26,34,0)'],[.84,'rgba(3,26,34,0)'],[.94,'rgba(3,26,34,.12)'],[1,'rgba(3,26,34,.42)']]);c.fillRect(0,0,width,height);
    var belly=c.createRadialGradient(width*.5,height*.34,0,width*.5,height*.34,height*.53);belly.addColorStop(0,'rgba(255,255,255,.14)');belly.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=belly;c.fillRect(0,0,width,height);
    c.fillStyle=gradient(0,height*.098,0,height*.135,[[0,'rgba(2,20,27,.38)'],[1,'rgba(2,20,27,0)']]);c.fillRect(0,height*.098,width,height*.037);
    c.fillStyle=gradient(0,height*.91,0,height*.945,[[0,'rgba(2,20,27,0)'],[1,'rgba(2,20,27,.34)']]);c.fillRect(0,height*.91,width,height*.035);
    for(var side=0;side<2;side++){c.save();if(side){c.translate(width,0);c.scale(-1,1);}var sw=width*.034;
      c.fillStyle=gradient(0,0,sw,0,[[0,'rgba(3,25,33,.38)'],[.45,'rgba(255,255,255,.13)'],[.78,'rgba(3,25,33,.30)'],[1,'rgba(3,25,33,.48)']]);c.fillRect(0,height*.105,sw,height*.835);
      c.fillStyle='rgba(255,255,255,.05)';for(var sy=height*.105;sy<height*.94;sy+=6)c.fillRect(0,sy,sw,2);c.restore();}
    [[3,42,60,92],[78,196,137,246],[102,49,137,87]].forEach(function(p){c.fillStyle=gradient(p[0],p[1],p[2],p[3],[[0,'rgba(255,255,255,0)'],[.5,'rgba(255,255,255,.065)'],[1,'rgba(255,255,255,0)']]);c.beginPath();c.moveTo(p[0],p[1]);c.lineTo(p[2],p[3]);c.lineTo(p[2]-12,p[3]);c.closePath();c.fill();});
    c.strokeStyle='rgba(255,255,255,.024)';c.lineWidth=1;c.beginPath();for(var gx=0;gx<width;gx+=9){c.moveTo(gx,0);c.lineTo(gx-14,height);}c.stroke();seal(true);seal(false);
  }
  c.save();c.translate(rect.x,rect.y);c.scale(rect.w/width,rect.h/height);
  if(options.shadow!==false){c.save();c.translate(width/2,height*.56+6);c.scale(.70,1.05);var shadow=c.createRadialGradient(0,0,0,0,0,height*.57);shadow.addColorStop(0,'rgba(6,35,42,.24)');shadow.addColorStop(.58,'rgba(6,35,42,.10)');shadow.addColorStop(1,'rgba(6,35,42,0)');c.fillStyle=shadow;c.fillRect(-height*.57,-height*.57,height*1.14,height*1.14);c.restore();}
  if(options.shadowOnly){c.restore();return;}c.save();face();c.clip();
  if(!options.materialOnly){c.fillStyle=gradient(0,0,width,height,[[0,series.top],[.48,series.mid],[1,series.bottom]]);c.fillRect(0,0,width,height);
    var iw=image&&(image.width||image.naturalWidth),ih=image&&(image.height||image.naturalHeight);
    if(iw&&ih){var sh=Math.min(ih*.86,iw*.70*height/width),sw=sh*width/height;c.drawImage(image,(iw-sw)/2,(ih-sh)/2,sw,sh,0,0,width,height);}
    c.fillStyle=gradient(0,height*.68,0,height*.94,[[0,'rgba(3,34,44,0)'],[1,'rgba(3,34,44,.60)']]);c.fillRect(0,height*.68,width,height*.26);}
  if(options.foil&&!options.materialOnly)c.drawImage(options.foil,0,0,width,height);else material();
  if(!options.materialOnly){c.textAlign='center';c.textBaseline='alphabetic';c.fillStyle='#0b4550';c.font='900 14.6px "PingFang SC", "Microsoft YaHei", sans-serif';c.fillText('每日角色',width/2,18);
    c.font='700 5.2px "Bahnschrift", "PingFang SC", sans-serif';c.fillStyle='#38666b';c.fillText('DAILY ROLES · CARD PACK',width/2,25.2);
    var colors=series.id==='dawn'?['#ffffff','#fff1d0','#efbd7e','#c47740']:series.id==='dusk'?['#ffffff','#f4ddff','#cc91e8','#8153ac']:['#ffffff','#c9f4ec','#5fd6c8','#0b6d84'];
    c.save();c.translate(width/2,height*.847);c.transform(1,0,-.0524,1,0,0);c.font='900 41.7px "PingFang SC", "Microsoft YaHei", sans-serif';
    if(typeof c.strokeText==='function'){c.strokeStyle='rgba(4,42,52,.82)';c.lineWidth=2.1;c.strokeText(series.name,0,0);}c.fillStyle=gradient(0,-42,0,0,[[0,colors[0]],[.34,colors[1]],[.58,colors[2]],[1,colors[3]]]);c.fillText(series.name,0,0);c.restore();
    c.font='700 5.8px "Bahnschrift", "PingFang SC", sans-serif';c.fillStyle='#eafcf7';c.fillText(series.name+'系列 ◆ DAILY ROLES',width/2,height*.895);
    c.fillStyle='#17454e';c.font='900 6px "Bahnschrift", "PingFang SC", sans-serif';c.fillText('MASTERTASK',width/2,height*.980);
    if(options.sheen!==false){var sheen=c.createRadialGradient(width*.5,height*.5,0,width*.5,height*.5,width*.46);sheen.addColorStop(0,'rgba(255,255,255,.084)');sheen.addColorStop(.52,'rgba(255,255,255,.024)');sheen.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=sheen;c.fillRect(0,0,width,height);}}
  c.restore();c.restore();
}
function interior(c, rect, series, opacity) {
  c.save(); c.globalAlpha *= opacity == null ? 1 : opacity;
  c.translate(rect.x, rect.y); c.scale(rect.w / 160, rect.h / 40);
  var lining = c.createLinearGradient(0, 17, 0, 25);
  lining.addColorStop(0, '#c5d1dc'); lining.addColorStop(.48, 'rgba(0,4,8,.96)');
  lining.addColorStop(1, series.mid);
  c.beginPath(); c.moveTo(9, 21); c.quadraticCurveTo(80, 18, 151, 21);
  c.quadraticCurveTo(80, 25, 9, 21); c.closePath(); c.fillStyle = lining; c.fill();
  for (var i = 3; i >= 0; i--) {
    var y = 18.5 + i * 1.1;
    c.beginPath(); c.moveTo(26 + i * .8, y); c.lineTo(134 - i * .8, y);
    c.lineTo(134 - i * .8, y + .7); c.lineTo(26 + i * .8, y + .7); c.closePath();
    c.fillStyle = i === 0 ? 'rgba(240,241,235,.48)' : 'rgba(207,218,226,.28)'; c.fill();
  }
  c.beginPath(); c.moveTo(9, 21); c.quadraticCurveTo(80, 18, 151, 21);
  c.strokeStyle = 'rgba(255,255,255,.44)'; c.lineWidth = .65; c.stroke();
  c.restore();
}
function bitmap(width, height) {
  var canvas = null;
  try {
    var w = require('./env.js').getWx();
    if (typeof w.createOffscreenCanvas === 'function') canvas = w.createOffscreenCanvas({type:'2d', width:width, height:height});
    else if (typeof w.createCanvas === 'function') { canvas = w.createCanvas(); canvas.width = width; canvas.height = height; }
  } catch (error) { return null; }
  return canvas && typeof canvas.getContext === 'function' ? canvas : null;
}
// Cache printing and material; movement only changes the pose and a faint white light.
var surfaceCache={},shadowCanvas=null;
function draw(c,image,rect,series,options){
  options=options||{};var pose=options.pose||{rx:0,ry:0,mx:.5,my:.5,glow:0};
  if(options.shadow!==false){
    if(!shadowCanvas){var shadow=bitmap(400,660),sc=shadow&&shadow.getContext('2d');
      if(sc&&typeof sc.setTransform==='function'){sc.setTransform(2,0,0,2,61,30);paint(sc,null,{x:0,y:0,w:WIDTH,h:HEIGHT},series,{shadowOnly:true});shadowCanvas=shadow;}}
    var shx=-pose.ry*1.4*rect.w/WIDTH,shy=pose.rx*1.4*rect.h/HEIGHT;
    if(shadowCanvas)c.drawImage(shadowCanvas,rect.x-rect.w*30.5/WIDTH+shx,rect.y-rect.h*15/HEIGHT+shy,rect.w*200/WIDTH,rect.h*330/HEIGHT);
    else paint(c,null,{x:rect.x+shx,y:rect.y+shy,w:rect.w,h:rect.h},series,{shadowOnly:true});
  }
  if(options.shadowOnly)return;
  var foil=options.foil||require('./assets.js').foil(series.id),entry=surfaceCache[series.id];
  if(!entry||entry.image!==image||entry.foil!==foil){var canvas=bitmap(WIDTH*2,HEIGHT*2),context=canvas&&canvas.getContext('2d');
    if(context&&typeof context.setTransform==='function'){context.setTransform(2,0,0,2,0,0);paint(context,image,{x:0,y:0,w:WIDTH,h:HEIGHT},series,{shadow:false,foil:foil,sheen:false});entry={image:image,foil:foil,canvas:canvas};surfaceCache[series.id]=entry;}}
  c.save();var cx=rect.x+rect.w/2,cy=rect.y+rect.h/2,rx=options.softTilt===false?0:pose.rx*Math.PI/180,ry=options.softTilt===false?0:pose.ry*Math.PI/180,bend=options.softTilt===false?1:1-Math.min(.03,Math.abs(pose.ry)*.0012);
  c.translate(cx,cy);c.transform(Math.cos(ry)*bend,Math.sin(rx)*Math.sin(ry),0,Math.cos(rx),0,0);c.translate(-cx,-cy);
  if(entry&&entry.image===image&&entry.foil===foil)c.drawImage(entry.canvas,rect.x,rect.y,rect.w,rect.h);
  else paint(c,image,rect,series,{shadow:false,foil:foil,sheen:false});
  // An inset light mask cannot fill the bag's serrated edge or its side notch.
  c.save();c.beginPath();c.rect(rect.x+rect.w*.035,rect.y+rect.h*.018,rect.w*.93,rect.h*.964);c.clip();
  var radius=Math.min(rect.w*.46,rect.h*.24),lx=rect.x+rect.w*(.08+pose.mx*.84),ly=rect.y+rect.h*(.08+pose.my*.84);
  var light=c.createRadialGradient(lx,ly,0,lx,ly,radius);
  light.addColorStop(0,'rgba(255,255,255,'+(.084+pose.glow*.12)+')');light.addColorStop(.52,'rgba(255,255,255,'+(.024+pose.glow*.032)+')');light.addColorStop(1,'rgba(255,255,255,0)');
  c.fillStyle=light;c.fillRect(rect.x,rect.y,rect.w,rect.h);c.restore();c.restore();
}
module.exports={paint:paint,draw:draw,interior:interior,WIDTH:WIDTH,HEIGHT:HEIGHT,SEAM:SEAM};
