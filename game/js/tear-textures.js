/** Static PAG textures derived from the existing packet artwork; no new illustration. */
function paint(ctx, name, width, height, series, image, packetPainter, interiorPainter, foil, packet, packetBitmap, cardBackImage) {
  var c = ctx;
  var seam = packet ? packet.seam : 46.5;
  var packetWidth = packet ? packet.width : 139;
  var packetHeight = packet ? packet.height : 278;
  var accent = series.accent;
  function round(x, y, w, h, r) {
    c.beginPath(); c.moveTo(x+r,y); c.lineTo(x+w-r,y); c.quadraticCurveTo(x+w,y,x+w,y+r);
    c.lineTo(x+w,y+h-r); c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
    c.lineTo(x+r,y+h); c.quadraticCurveTo(x,y+h,x,y+h-r);
    c.lineTo(x,y+r); c.quadraticCurveTo(x,y,x+r,y); c.closePath();
  }
  function cropFor(img, w, h) {
    if (!img) return null;
    var iw=img.width||img.naturalWidth, ih=img.height||img.naturalHeight;
    if (!iw || !ih) return null;
    var sw=iw, sh=ih;
    if (iw/ih>w/h) sw=ih*w/h; else sh=iw*h/w;
    return {x:(iw-sw)/2,y:(ih-sh)/2,w:sw,h:sh};
  }
  function crop(w, h) {
    return cropFor(image, w, h);
  }
  function artwork(w, h) {
    var source=crop(w,h);
    if (source) c.drawImage(image,source.x,source.y,source.w,source.h,0,0,w,h);
    else { var g=c.createLinearGradient(0,0,w,h); g.addColorStop(0,series.top);g.addColorStop(.5,series.mid);g.addColorStop(1,series.bottom);c.fillStyle=g;c.fillRect(0,0,w,h); }
  }
  function cardBackArt(w, h) {
    var source=cropFor(cardBackImage,w,h);
    if (source) {
      c.drawImage(cardBackImage,source.x,source.y,source.w,source.h,0,0,w,h);
      return;
    }
    var g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'#4e8cc9');g.addColorStop(.48,'#7eb4df');g.addColorStop(1,'#cce4f5');
    c.fillStyle=g;c.fillRect(0,0,w,h);
    var inset=Math.max(3,Math.min(5,w*.045));
    round(inset,inset,w-inset*2,h-inset*2,6);
    c.strokeStyle='rgba(232,200,126,.76)';c.lineWidth=.85;c.stroke();
    var bandH=h*.145,bandY=h*.615-bandH*.5,bandPad=w*.085,bandW=w-bandPad*2;
    round(bandPad,bandY,bandW,bandH,3);
    var bg=c.createLinearGradient(bandPad,bandY,bandPad+bandW,bandY+bandH);
    bg.addColorStop(0,'#f4e0bc');bg.addColorStop(.5,'#fdf5e6');bg.addColorStop(1,'#efd8af');
    c.fillStyle=bg;c.fill();
    c.strokeStyle='rgba(198,156,78,.88)';c.lineWidth=.85;c.stroke();
    if (typeof c.fillText==='function') {
      c.textAlign='center';c.textBaseline='middle';
      c.font='600 '+Math.max(7.5,h*.072).toFixed(1)+'px "Songti SC", "STSong", serif';
      c.fillStyle='rgba(35,71,104,.96)';
      c.fillText('童话弹',w*.5,bandY+bandH*.5+.4);
    }
  }
  function packetArtwork() {
    if(packetBitmap) {
      // All three strips and the body crop the same sealed packet, including its foil/folds.
      var cropHeight=Math.min(height,packetHeight);
      c.drawImage(packetBitmap,0,0,packetBitmap.width,packetBitmap.height*cropHeight/packetHeight,
        0,0,packetWidth,cropHeight);
    } else if(packetPainter)packetPainter(c,image,{x:0,y:0,w:packetWidth,h:packetHeight},series,{shadow:false,foil:foil});
    else artwork(packetWidth,packetHeight);
  }
  c.clearRect(0,0,width,height);
  if (name === 'packet-body') {
    // Non-uniform irregular foil tear fracture aligned 1:1 with packet-surface.interior & packview.
    var frontFracture = [
      [0.000,  0.00], [0.028,  0.22], [0.056,  0.64], [0.074,  0.14],
      [0.128, -0.42], [0.151, -0.88], [0.172, -0.22], [0.226,  0.10],
      [0.258,  0.76], [0.281,  0.92], [0.304,  0.08], [0.376, -0.34],
      [0.402, -0.90], [0.428, -0.18], [0.494,  0.46], [0.522,  0.86],
      [0.548,  0.20], [0.586, -0.52], [0.648, -0.16], [0.674, -0.94],
      [0.706, -0.24], [0.764,  0.58], [0.790,  0.80], [0.818,  0.12],
      [0.882, -0.68], [0.910, -0.38], [0.946,  0.34], [0.974,  0.14],
      [1.000,  0.00]
    ];
    var fLen = frontFracture.length;
    function jagY(i) {
      var u = frontFracture[i][0];
      var pinch = Math.min(1, u * 7, (1 - u) * 7);
      return seam + frontFracture[i][1] * 2.40 * pinch;
    }
    c.save(); c.beginPath(); c.moveTo(0, seam);
    for (var ji = 1; ji < fLen - 1; ji++) c.lineTo(packetWidth * frontFracture[ji][0], jagY(ji));
    c.lineTo(packetWidth, seam);
    c.lineTo(packetWidth, packetHeight); c.lineTo(0, packetHeight); c.closePath(); c.clip(); packetArtwork();
    // Tight dark laminate contact shadow tucked right under the jagged aluminum teeth (generously feathered inward so PAG never double-stacks a blunt left/right edge beneath main-Canvas interior).
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    var shPad = 6.4;
    c.beginPath(); c.moveTo(shPad, seam + 1.0);
    for (var si = 1; si < fLen - 1; si++) {
      var sx = packetWidth * frontFracture[si][0];
      if (sx > shPad + 0.4 && sx < packetWidth - shPad - 0.4) c.lineTo(sx, jagY(si) + 1.20);
    }
    c.lineTo(packetWidth - shPad, seam + 1.0);
    c.strokeStyle = 'rgba(10,11,16,0.34)'; c.lineWidth = 0.85; c.stroke();
    c.restore();
    // Razor-thin opaque neutral-silver metallic cut edge strictly inset to match packet-surface.interior (uMin/uMax) and tapered to 0px well inside both ends.
    c.save();
    var cutPad = 2.0;
    c.beginPath(); c.moveTo(cutPad, seam);
    for (var ei = 1; ei < fLen - 1; ei++) {
      var ex = packetWidth * frontFracture[ei][0];
      if (ex > cutPad + 0.3 && ex < packetWidth - cutPad - 0.3) c.lineTo(ex, jagY(ei) - 0.05);
    }
    c.lineTo(packetWidth - cutPad, seam);
    for (var bi = fLen - 2; bi >= 1; bi--) {
      var bu = frontFracture[bi][0];
      var bx = packetWidth * bu;
      if (bx <= cutPad + 0.3 || bx >= packetWidth - cutPad - 0.3) continue;
      var bTip = Math.min(1, Math.max(0, (bu - cutPad / packetWidth) * 5.0), Math.max(0, (1 - cutPad / packetWidth - bu) * 5.0));
      var bEase = bTip * bTip * (3 - 2 * bTip);
      var edgeTh = (0.58 + 0.20 * Math.abs(frontFracture[bi][1])) * bEase;
      c.lineTo(bx, jagY(bi) + edgeTh);
    }
    c.closePath();
    if (typeof c.createLinearGradient === 'function') {
      var cutEdge = c.createLinearGradient(0, 0, packetWidth, 0);
      cutEdge.addColorStop(0.00, '#55585e');
      cutEdge.addColorStop(0.18, '#90949b');
      cutEdge.addColorStop(0.39, '#b2b6bc');
      cutEdge.addColorStop(0.61, '#84888f');
      cutEdge.addColorStop(0.83, '#a4a8ae');
      cutEdge.addColorStop(1.00, '#505359');
      c.fillStyle = cutEdge;
    } else {
      c.fillStyle = '#8e9299';
    }
    c.fill(); c.clip();
    // Irregular oblique micro-crinkle ticks clustered near torn snags (zero equally-spaced vertical lines).
    var cutLines = [
      [8, -1.2, 14, 0.5, 19, 2.2],
      [21, 0.6, 26, -0.4, 30, 1.8],
      [35, -1.0, 41, 0.4, 48, 1.9],
      [62, -0.8, 56, 0.7, 51, 2.1],
      [74, -1.1, 82, 0.3, 88, 2.0],
      [105, -0.9, 98, 0.6, 93, 2.2],
      [117, -1.0, 123, 0.5, 130, 2.1]
    ];
    for (var cfi = 0; cfi < cutLines.length; cfi++) {
      var cl = cutLines[cfi];
      c.beginPath();
      c.moveTo(cl[0], seam + cl[1]);
      if (typeof c.quadraticCurveTo === 'function') c.quadraticCurveTo(cl[2], seam + cl[3], cl[4], seam + cl[5]);
      else c.lineTo(cl[4], seam + cl[5]);
      c.strokeStyle = 'rgba(26,28,33,0.22)';
      c.lineWidth = 0.58;
      c.stroke();
      c.beginPath();
      c.moveTo(cl[0] + 0.5, seam + cl[1] - 0.35);
      if (typeof c.quadraticCurveTo === 'function') c.quadraticCurveTo(cl[2] + 0.5, seam + cl[3] - 0.35, cl[4] + 0.5, seam + cl[5] - 0.35);
      else c.lineTo(cl[4] + 0.5, seam + cl[5] - 0.35);
      c.strokeStyle = 'rgba(246,248,252,0.28)';
      c.lineWidth = 0.42;
      c.stroke();
    }
    c.restore();
    // Delicate metallic hairline catch-light tracing the jagged cut rim (feathered inward from edges so PAG never stacks blunt ends).
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    var hlPad = 4.4;
    c.beginPath(); c.moveTo(hlPad, seam + 0.10);
    for (var hi = 1; hi < fLen - 1; hi++) {
      var hx = packetWidth * frontFracture[hi][0];
      if (hx > hlPad + 0.4 && hx < packetWidth - hlPad - 0.4) c.lineTo(hx, jagY(hi) + 0.22);
    }
    c.lineTo(packetWidth - hlPad, seam + 0.10);
    c.strokeStyle = 'rgba(202,206,214,0.48)'; c.lineWidth = 0.46; c.stroke();
    c.restore();
    c.restore();
  } else if (name.indexOf('strip-') === 0) {
    var fold=name==='strip-flat'?0:name==='strip-curl'?.5:1;
    c.save();c.beginPath();c.moveTo(0,0);c.lineTo(packetWidth,0);
    for(var j=16;j>=0;j--){var t=j/16;c.lineTo(packetWidth*t,seam-Math.sin(t*Math.PI)*fold*9);}
    c.closePath();c.clip();
    packetArtwork();
    c.restore();
    if(fold){
      var g=c.createLinearGradient(0,seam-14,0,seam+12);g.addColorStop(0,'rgba(220,224,228,0)');g.addColorStop(.26,'rgba(168,172,178,.86)');g.addColorStop(.60,'rgba(116,120,126,.88)');g.addColorStop(1,'rgba(68,72,78,.72)');
      c.beginPath();c.moveTo(0,seam);c.quadraticCurveTo(72,seam-fold*16,packetWidth,seam);
      c.quadraticCurveTo(82,seam+9-fold*4,0,seam);c.fillStyle=g;c.fill();
      c.beginPath();c.moveTo(0,seam);c.quadraticCurveTo(72,seam-fold*16,packetWidth,seam);c.strokeStyle='rgba(240,242,245,.72)';c.lineWidth=.85;c.stroke();
    }
  } else if(name==='series-glow') {
    c.save();c.translate(width/2,height/2);c.scale(1,height/width);
    var glow=c.createRadialGradient(0,0,0,0,0,width/2);glow.addColorStop(0,'rgba(255,255,255,.42)');glow.addColorStop(.22,accent);glow.addColorStop(.58,accent);glow.addColorStop(1,'rgba(0,0,0,0)');
    c.fillStyle=glow;c.fillRect(-width/2,-width/2,width,width);c.restore();
  } else if(name==='packet-mouth') {
    if(interiorPainter)interiorPainter(c,{x:0,y:0,w:width,h:height},series,1,{part:'front'});
    else { c.fillStyle='rgba(154,158,165,.92)';round(6,height/2-1,width-12,5,2);c.fill(); }
  } else if(name==='card-back') {
    c.save();round(1,1,width-2,height-2,9);c.clip();cardBackArt(width,height);c.restore();
    round(1,1,width-2,height-2,9);c.strokeStyle='rgba(196,162,92,.52)';c.lineWidth=1;c.stroke();

  } else if(name==='fiber') {
    c.strokeStyle='rgba(208,214,224,.28)';c.lineWidth=.7;c.beginPath();c.moveTo(2,8);c.quadraticCurveTo(8,2,16,5);c.stroke();
  } else throw new Error('Unknown PAG tear texture: '+name);
}
module.exports = {paint:paint};
