/** Slender foil pouch shared by selection, touch tearing and editable PAG textures. */
var WIDTH=139, HEIGHT=278, SEAM=46.5; // Tear seam below the upper seal.
// Max on-screen pack height: the sealed pack shows up to 210x420 (the
// surface stays 139x278, which is also the baked PAG tear size).
var DISPLAY_H=420;
// Self-contained: the builders serialize this painter into a browser canvas.
function paint(c,image,rect,series,options) {
  options=options||{};var width=139,height=278;
  function gradient(x0,y0,x1,y1,stops) {var g=c.createLinearGradient(x0,y0,x1,y1);for(var i=0;i<stops.length;i++)g.addColorStop(stops[i][0],stops[i][1]);return g;}
  function face() {
    // Clean straight outline with softly rounded corners and no cut on the right side.
    // No serration: the reference pack seals with a straight edge and a blue line, not zigzag teeth.
    var r=5;
    c.beginPath();
    c.moveTo(0,r);
    c.lineTo(0,height-r);
    c.quadraticCurveTo(0,height,r,height);
    c.lineTo(width-r,height);
    c.quadraticCurveTo(width,height,width,height-r);
    c.lineTo(width,52);
    c.lineTo(width,41);
    c.lineTo(width,r);
    c.quadraticCurveTo(width,0,width-r,0);
    c.lineTo(r,0);
    c.quadraticCurveTo(0,0,0,r);
    c.closePath();
  }
  function seal(top) {
    // Indigo seal bands matched to the adventurer cover: top uses the cover's
    // top-band indigos, bottom uses the cover's bottom-band near-blacks;
    // foil edge line is the castle gold. 8% top (0–22.24), 10% bottom (250.2–278).
    var h=height*(top?.08:.10),y=top?0:height-h;
    var stops=top
      ?[[0,'rgba(74,72,124,.75)'],[.35,'rgba(133,135,167,.75)'],[.5,'rgba(74,72,124,.75)'],[1,'rgba(45,42,86,.75)']]
      :[[0,'rgba(37,34,47,.75)'],[.35,'rgba(59,56,82,.75)'],[.5,'rgba(37,34,47,.75)'],[1,'rgba(16,14,17,.75)']];
    c.fillStyle=gradient(0,y,0,y+h,stops);c.fillRect(0,y,width,h);
    c.fillStyle=top?'rgba(202,165,127,.95)':'rgba(202,165,127,.85)';
    c.fillRect(0,top?y+h-1:y,width,1);
  }
  function star4(cx,cy,r) {
    // Four-pointed gold star: two thin diamonds crossed.
    c.beginPath();
    c.moveTo(cx,cy-r);c.lineTo(cx+r*.28,cy-r*.28);c.lineTo(cx+r,cy);
    c.lineTo(cx+r*.28,cy+r*.28);c.lineTo(cx,cy+r);c.lineTo(cx-r*.28,cy+r*.28);
    c.lineTo(cx-r,cy);c.lineTo(cx-r*.28,cy-r*.28);c.closePath();c.fill();
  }
  function plate() {
    // Unified peanut seal: cy=264.1, radius=10, edges=254.1–274.1; bottom band=250.2–278.
    var cx=width/2,cy=height-height*.05,r=10;
    c.save();c.fillStyle='#2a1e08';
    c.strokeStyle='rgba(216,178,90,.9)';c.lineWidth=1;
    c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);c.fill();c.stroke();
    // Two larger golden lobes (r=3.6 and r=4.0), pinched sides and a thicker curved waist suggest a peanut.
    c.fillStyle='rgba(232,196,106,.95)';
    var diagonal=Math.SQRT1_2;
    c.beginPath();
    c.moveTo(cx+3.6*diagonal,cy-3+3.6*diagonal);
    c.quadraticCurveTo(cx+1.4,cy+.2,cx+4*diagonal,cy+3-4*diagonal);
    c.arc(cx,cy+3,4,-Math.PI/4,Math.PI*1.25);
    c.quadraticCurveTo(cx-1.4,cy+.2,cx-3.6*diagonal,cy-3+3.6*diagonal);
    c.arc(cx,cy-3,3.6,Math.PI*.75,Math.PI*2.25);
    c.closePath();c.fill();
    c.strokeStyle='rgba(130,86,30,.9)';c.lineWidth=1.2;
    c.beginPath();
    c.moveTo(cx-1.8,cy+.1);
    c.quadraticCurveTo(cx,cy+1.2,cx+1.8,cy+.1);
    c.stroke();
    c.restore();
  }
  function material() {
    // Soft side falloff: the inflated pouch curves away at the edges.
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(0,0,0,.30)'],[.08,'rgba(0,0,0,.08)'],[.2,'rgba(0,0,0,0)'],[.8,'rgba(0,0,0,0)'],[.92,'rgba(0,0,0,.08)'],[1,'rgba(0,0,0,.30)']]);c.fillRect(0,0,width,height);
    // The air-filled bulge: one big soft highlight, centred a little above the middle.
    var belly=c.createRadialGradient(width*.5,height*.42,0,width*.5,height*.42,height*.62);belly.addColorStop(0,'rgba(255,255,255,.20)');belly.addColorStop(.6,'rgba(255,255,255,.05)');belly.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=belly;c.fillRect(0,0,width,height);
    // Soft shadow under the top seal and over the bottom seal: the pouch puffs out between them.
    c.fillStyle=gradient(0,height*.08,0,height*.13,[[0,'rgba(0,0,0,.30)'],[1,'rgba(0,0,0,0)']]);c.fillRect(0,height*.08,width,height*.05);
    c.fillStyle=gradient(0,height*.90,0,height*.95,[[0,'rgba(0,0,0,0)'],[1,'rgba(0,0,0,.26)']]);c.fillRect(0,height*.90,width,height*.05);
    // Side curvature, no dashed lines.
    for(var side=0;side<2;side++){c.save();if(side){c.translate(width,0);c.scale(-1,1);}var sw=width*.05;
      c.fillStyle=gradient(0,0,sw,0,[[0,'rgba(0,0,0,.30)'],[.5,'rgba(255,255,255,.10)'],[1,'rgba(0,0,0,.30)']]);c.fillRect(0,height*.08,sw,height*.84);c.restore();}
    // One broad soft vertical sheen, not hard diagonal streaks.
    c.fillStyle=gradient(width*.30,0,width*.56,0,[[0,'rgba(255,255,255,0)'],[.5,'rgba(255,255,255,.06)'],[1,'rgba(255,255,255,0)']]);c.fillRect(width*.30,0,width*.26,height);
    seal(true);seal(false);plate();
  }
  c.save();c.translate(rect.x,rect.y);c.scale(rect.w/width,rect.h/height);
  if(options.shadow!==false){c.save();c.translate(width/2,height*.56+6);c.scale(.70,1.05);var shadow=c.createRadialGradient(0,0,0,0,0,height*.57);shadow.addColorStop(0,'rgba(0,0,0,.24)');shadow.addColorStop(.58,'rgba(0,0,0,.10)');shadow.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=shadow;c.fillRect(-height*.57,-height*.57,height*1.14,height*1.14);c.restore();}
  if(options.shadowOnly){c.restore();return;}c.save();face();c.clip();
  if(options.back){
    // 背面：深靛底 + 一道横过撕口的纸封条（封条）+ 中央蜡封。
    c.fillStyle=gradient(0,0,width,height,[[0,'#2d2a56'],[.5,'#1e1c38'],[1,'#100e11']]);c.fillRect(0,0,width,height);
    c.fillStyle='rgba(255,255,255,0.03)';
    for(var i=0;i<7;i++)c.fillRect(width*(i+.5)/7-.5,0,1,height);
    c.fillStyle=gradient(0,height*.90,0,height,[[0,'rgba(16,14,17,0)'],[1,'rgba(16,14,17,.75)']]);c.fillRect(0,height*.90,width,height*.10);
    var bandH=height*.075,bandY=height*.167-bandH/2;
    c.fillStyle='rgba(0,0,0,0.35)';c.fillRect(0,bandY+2,width,bandH);
    c.fillStyle=gradient(0,bandY,0,bandY+bandH,[[0,'#f2ead8'],[.5,'#e8dcc8'],[1,'#d8c9a8']]);c.fillRect(0,bandY,width,bandH);
    c.fillStyle='rgba(202,165,127,.9)';c.fillRect(0,bandY,width,1);c.fillRect(0,bandY+bandH-1,width,1);
    var sealR=bandH*.62,sealX=width/2,sealY=bandY+bandH/2;
    c.save();c.fillStyle='#c9a86a';c.beginPath();c.arc(sealX,sealY,sealR,0,Math.PI*2);c.fill();
    c.strokeStyle='rgba(120,80,20,.55)';c.lineWidth=1;c.beginPath();c.arc(sealX,sealY,sealR-1.5,0,Math.PI*2);c.stroke();
    c.fillStyle='rgba(90,60,10,.8)';star4(sealX,sealY,sealR*.42);c.restore();
    c.fillStyle='rgba(0,0,0,0.18)';c.beginPath();c.moveTo(0,bandY);c.lineTo(6,bandY+bandH/2);c.lineTo(0,bandY+bandH);c.closePath();c.fill();
    c.restore();c.restore();return;
  }
  if(!options.materialOnly){c.fillStyle=gradient(0,0,width,height,[[0,series.top],[.48,series.mid],[1,series.bottom]]);c.fillRect(0,0,width,height);
    var iw=image&&(image.width||image.naturalWidth),ih=image&&(image.height||image.naturalHeight);
    if(iw&&ih){var sh=Math.min(ih*.86,iw*.70*height/width),sw=sh*width/height;c.drawImage(image,(iw-sw)/2,(ih-sh)/2,sw,sh,0,0,width,height);}
    c.fillStyle=gradient(0,height*.68,0,height*.94,[[0,'rgba(0,0,0,0)'],[1,'rgba(0,0,0,.60)']]);c.fillRect(0,height*.68,width,height*.26);}
  material(); // Translucent indigo seal bands, pouch shading and golden peanut seal.
  // No text on the pack: the single RPG cover carries the design; keep only the sheen.
  if(!options.materialOnly){
    if(options.sheen!==false){var sheen=c.createRadialGradient(width*.5,height*.5,0,width*.5,height*.5,width*.46);sheen.addColorStop(0,'rgba(255,255,255,.084)');sheen.addColorStop(.52,'rgba(255,255,255,.024)');sheen.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=sheen;c.fillRect(0,0,width,height);}}
  c.restore();c.restore();
}
function interior(c, rect, series, opacity) {
  c.save(); c.globalAlpha *= opacity == null ? 1 : opacity;
  c.translate(rect.x, rect.y); c.scale(rect.w / 160, rect.h / 40);
  var lining = c.createLinearGradient(0, 17, 0, 25);
  lining.addColorStop(0, '#b9c6dd'); lining.addColorStop(.48, 'rgba(0,4,8,.96)');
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
var envMod=null,assetsMod=null;
var EMPTY_OPTS={},DEFAULT_POSE={rx:0,ry:0,mx:.5,my:.5,glow:0};
var lightCaches=typeof WeakMap==='function'?new WeakMap():null;
function lightGradient(c,glow){
  if(!lightCaches)return null;
  var cache=lightCaches.get(c);
  if(!cache){cache={rest:null,glow:-1,active:null};lightCaches.set(c,cache);}
  if(glow===0){
    if(!cache.rest){
      var rg=c.createRadialGradient(0,0,0,0,0,1);
      rg.addColorStop(0,'rgba(255,255,255,.10)');rg.addColorStop(.52,'rgba(255,255,255,.03)');rg.addColorStop(1,'rgba(255,255,255,0)');
      cache.rest=rg;
    }
    return cache.rest;
  }
  if(cache.glow===glow&&cache.active)return cache.active;
  var ag=c.createRadialGradient(0,0,0,0,0,1);
  ag.addColorStop(0,'rgba(255,255,255,'+(.10+glow*.22)+')');ag.addColorStop(.52,'rgba(255,255,255,'+(.03+glow*.06)+')');ag.addColorStop(1,'rgba(255,255,255,0)');
  cache.glow=glow;cache.active=ag;
  return ag;
}
function bitmap(width, height) {
  var canvas = null;
  try {
    var w = (envMod || (envMod = require('./env.js'))).getWx();
    if (!w) return null;
    if (typeof w.createOffscreenCanvas === 'function') canvas = w.createOffscreenCanvas({type:'2d', width:width, height:height});
    else if (typeof w.createCanvas === 'function') { canvas = w.createCanvas(); if (canvas) { canvas.width = width; canvas.height = height; } }
  } catch (error) { return null; }
  return canvas && typeof canvas.getContext === 'function' ? canvas : null;
}
// Cache printing and material; movement only changes the pose and a faint white light.
var surfaceCache={},backCache={},shadowCanvas=null;
function draw(c,image,rect,series,options){
  options=options||EMPTY_OPTS;var pose=options.pose||DEFAULT_POSE;
  if(options.shadow!==false){
    if(!shadowCanvas){var shadow=bitmap(400,660),sc=shadow&&shadow.getContext('2d');
      if(sc&&typeof sc.setTransform==='function'){sc.setTransform(2,0,0,2,61,30);paint(sc,null,{x:0,y:0,w:WIDTH,h:HEIGHT},series,{shadowOnly:true});shadowCanvas=shadow;}}
    var shx=-pose.ry*1.4*rect.w/WIDTH,shy=pose.rx*1.4*rect.h/HEIGHT;
    if(shadowCanvas)c.drawImage(shadowCanvas,rect.x-rect.w*30.5/WIDTH+shx,rect.y-rect.h*15/HEIGHT+shy,rect.w*200/WIDTH,rect.h*330/HEIGHT);
    else paint(c,null,{x:rect.x+shx,y:rect.y+shy,w:rect.w,h:rect.h},series,{shadowOnly:true});
  }
  if(options.shadowOnly)return;
  var back=Boolean(options.back);
  var foil=back?null:(options.foil||(assetsMod||(assetsMod=require('./assets.js'))).foil(series.id));
  var imgKey=back?null:image;
  var cache=back?backCache:surfaceCache,entry=cache[series.id];
  if(!entry||entry.image!==imgKey||entry.foil!==foil){var canvas=bitmap(WIDTH*3,HEIGHT*3),context=canvas&&canvas.getContext('2d');
    if(context&&typeof context.setTransform==='function'){context.setTransform(3,0,0,3,0,0);paint(context,image,{x:0,y:0,w:WIDTH,h:HEIGHT},series,{shadow:false,foil:foil,sheen:false,back:back});entry={image:imgKey,foil:foil,canvas:canvas};cache[series.id]=entry;}}
  c.save();var soft=options.softTilt!==false&&!pose.reduced,rx=soft?pose.rx*Math.PI/180:0,ry=soft?pose.ry*Math.PI/180:0;
  if(rx!==0||ry!==0){var cx=rect.x+rect.w/2,cy=rect.y+rect.h/2,bend=1-Math.min(.06,Math.abs(pose.ry)*.002);
    c.translate(cx,cy);c.transform(Math.cos(ry)*bend,Math.sin(rx)*Math.sin(ry),0,Math.cos(rx),0,0);c.translate(-cx,-cy);}
  if(entry&&entry.image===imgKey&&entry.foil===foil)c.drawImage(entry.canvas,rect.x,rect.y,rect.w,rect.h);
  else paint(c,image,rect,series,{shadow:false,foil:foil,sheen:false,back:back});
  // An inset light mask cannot fill the bag's rounded edge.
  var radius=Math.min(rect.w*.46,rect.h*.24);
  if(radius>0){
    c.save();c.beginPath();c.rect(rect.x+rect.w*.035,rect.y+rect.h*.018,rect.w*.93,rect.h*.964);c.clip();
    var lx=rect.x+rect.w*(.08+pose.mx*.84),ly=rect.y+rect.h*(.08+pose.my*.84);
    var unitLight=typeof c.scale==='function'?lightGradient(c,pose.glow):null;
    if(unitLight){c.translate(lx,ly);c.scale(radius,radius);c.fillStyle=unitLight;c.fillRect(-1,-1,2,2);}
    else{var light=c.createRadialGradient(lx,ly,0,lx,ly,radius);
      light.addColorStop(0,'rgba(255,255,255,'+(.10+pose.glow*.22)+')');light.addColorStop(.52,'rgba(255,255,255,'+(.03+pose.glow*.06)+')');light.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=light;c.fillRect(rect.x,rect.y,rect.w,rect.h);}
    c.restore();
  }
  c.restore();
}
module.exports={paint:paint,draw:draw,interior:interior,WIDTH:WIDTH,HEIGHT:HEIGHT,SEAM:SEAM,DISPLAY_H:DISPLAY_H};
