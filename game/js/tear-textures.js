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
    var source=cropFor(cardBackImage, w, h);
    if (source) c.drawImage(cardBackImage,source.x,source.y,source.w,source.h,0,0,w,h);
    else { var g=c.createLinearGradient(0,0,w,h); g.addColorStop(0,series.top);g.addColorStop(.5,series.mid);g.addColorStop(1,series.bottom);c.fillStyle=g;c.fillRect(0,0,w,h); }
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
      [0.000,  0.00], [0.024,  0.14], [0.052,  0.48], [0.068,  0.20],
      [0.118, -0.60], [0.146, -0.32], [0.165, -0.82], [0.212,  0.18],
      [0.268,  0.34], [0.294,  0.94], [0.316,  0.12], [0.362, -0.20],
      [0.398, -0.86], [0.422, -0.24], [0.478, -0.44], [0.515,  0.66],
      [0.542,  0.90], [0.568,  0.22], [0.628, -0.14], [0.654, -0.70],
      [0.682, -0.96], [0.714, -0.20], [0.768,  0.50], [0.796,  0.78],
      [0.822,  0.16], [0.874, -0.48], [0.908, -0.74], [0.934, -0.16],
      [0.968,  0.28], [1.000,  0.00]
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
    // Tight dark laminate contact shadow tucked right under the jagged aluminum teeth.
    c.beginPath(); c.moveTo(0, seam + 1.5);
    for (var si = 1; si < fLen - 1; si++) c.lineTo(packetWidth * frontFracture[si][0], jagY(si) + 1.55);
    c.lineTo(packetWidth, seam + 1.5);
    c.strokeStyle = 'rgba(10,11,16,0.68)'; c.lineWidth = 1.2; c.stroke();
    // Razor-thin opaque neutral-silver metallic cut edge hugging every jagged snag (no whitish gap band).
    c.save();
    c.beginPath(); c.moveTo(0, seam - 0.05);
    for (var ei = 1; ei < fLen - 1; ei++) c.lineTo(packetWidth * frontFracture[ei][0], jagY(ei) - 0.05);
    c.lineTo(packetWidth, seam - 0.05);
    c.lineTo(packetWidth, seam + 0.72);
    for (var bi = fLen - 2; bi >= 1; bi--) {
      var edgeTh = 0.62 + 0.22 * Math.abs(frontFracture[bi][1]);
      c.lineTo(packetWidth * frontFracture[bi][0], jagY(bi) + edgeTh);
    }
    c.lineTo(0, seam + 0.72); c.closePath();
    if (typeof c.createLinearGradient === 'function') {
      var cutEdge = c.createLinearGradient(0, 0, packetWidth, 0);
      cutEdge.addColorStop(0.00, '#505359');
      cutEdge.addColorStop(0.14, '#8c9097');
      cutEdge.addColorStop(0.28, '#73777e');
      cutEdge.addColorStop(0.44, '#b5b9bf');
      cutEdge.addColorStop(0.58, '#81858c');
      cutEdge.addColorStop(0.74, '#a8acb2');
      cutEdge.addColorStop(0.88, '#777b82');
      cutEdge.addColorStop(1.00, '#4c4f55');
      c.fillStyle = cutEdge;
    } else {
      c.fillStyle = '#8e9299';
    }
    c.fill(); c.clip();
    // Delicate curved flexible-foil micro-wrinkle ticks along the jagged cut rim (zero sharp crystal triangles).
    var cutLines = [
      [11, -1.6, 13, 0.8, 10, 3.0],
      [24, -1.4, 22, 0.9, 25, 3.0],
      [38, -1.6, 40, 0.8, 37, 3.0],
      [53, -1.5, 51, 0.9, 54, 3.0],
      [68, -1.6, 70, 0.8, 67, 3.0],
      [84, -1.4, 82, 0.9, 85, 3.0],
      [100, -1.6, 102, 0.8, 99, 3.0],
      [116, -1.5, 114, 0.9, 117, 3.0],
      [128, -1.5, 130, 0.8, 127, 3.0]
    ];
    for (var cfi = 0; cfi < cutLines.length; cfi++) {
      var cl = cutLines[cfi];
      c.beginPath();
      c.moveTo(cl[0], seam + cl[1]);
      if (typeof c.quadraticCurveTo === 'function') c.quadraticCurveTo(cl[2], seam + cl[3], cl[4], seam + cl[5]);
      else c.lineTo(cl[4], seam + cl[5]);
      c.strokeStyle = 'rgba(26,28,33,0.30)';
      c.lineWidth = 0.65;
      c.stroke();
      c.beginPath();
      c.moveTo(cl[0] + 0.6, seam + cl[1] - 0.15);
      if (typeof c.quadraticCurveTo === 'function') c.quadraticCurveTo(cl[2] + 0.6, seam + cl[3] - 0.15, cl[4] + 0.6, seam + cl[5] - 0.15);
      else c.lineTo(cl[4] + 0.6, seam + cl[5] - 0.15);
      c.strokeStyle = 'rgba(246,248,252,0.36)';
      c.lineWidth = 0.45;
      c.stroke();
    }
    c.restore();
    // Delicate metallic hairline catch-light tracing the jagged cut rim (no glaring white band).
    c.beginPath(); c.moveTo(0, seam + 0.10);
    for (var hi = 1; hi < fLen - 1; hi++) c.lineTo(packetWidth * frontFracture[hi][0], jagY(hi) + 0.22);
    c.lineTo(packetWidth, seam + 0.10);
    c.strokeStyle = 'rgba(202,206,214,0.62)'; c.lineWidth = 0.50; c.stroke();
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

  } else if(name==='fiber') {
    c.strokeStyle='rgba(184,188,194,.62)';c.lineWidth=.8;c.beginPath();c.moveTo(1,9);c.quadraticCurveTo(8,1,17,4);c.moveTo(5,11);c.lineTo(11,3);c.stroke();
  } else throw new Error('Unknown PAG tear texture: '+name);
}
module.exports = {paint:paint};
