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
    // Crisp irregular 33-point jagged foil tear contour aligned with interior() front lip.
    var frontJag = [
      0, -0.42, 0.86, -0.94, 0.34, 0.78, -0.82, 0.52,
      -0.96, 0.70, -0.28, -0.84, 0.98, -0.46, 0.62, -0.92,
      0.44, 0.84, -0.76, 0.38, -0.90, 0.88, -0.54, 0.66,
      -0.86, 0.48, -0.34, 0.92, -0.74, 0.58, -0.62, 0.36, 0
    ];
    var jagSteps = frontJag.length - 1;
    function jagY(i) {
      var t = i / jagSteps;
      var pinch = Math.min(1, t * 7, (1 - t) * 7);
      return seam + frontJag[i] * 2.35 * pinch;
    }
    c.save(); c.beginPath(); c.moveTo(0, seam);
    for (var ji = 1; ji < jagSteps; ji++) c.lineTo(packetWidth * (ji / jagSteps), jagY(ji));
    c.lineTo(packetWidth, seam);
    c.lineTo(packetWidth, packetHeight); c.lineTo(0, packetHeight); c.closePath(); c.clip(); packetArtwork();
    // Tight dark laminate contact shadow tucked right under the jagged aluminum teeth.
    c.beginPath(); c.moveTo(0, seam + 2.0);
    for (var si = 1; si < jagSteps; si++) c.lineTo(packetWidth * (si / jagSteps), jagY(si) + 2.1);
    c.lineTo(packetWidth, seam + 2.0);
    c.strokeStyle = 'rgba(10,11,16,0.74)'; c.lineWidth = 1.5; c.stroke();
    // Thin opaque neutral-silver metallic cut edge hugging every jagged tooth (no wide smooth gray band).
    c.save();
    c.beginPath(); c.moveTo(0, seam - 0.2);
    for (var ei = 1; ei < jagSteps; ei++) c.lineTo(packetWidth * (ei / jagSteps), jagY(ei) - 0.15);
    c.lineTo(packetWidth, seam - 0.2);
    c.lineTo(packetWidth, seam + 1.5);
    for (var bi = jagSteps - 1; bi >= 1; bi--) {
      var edgeTh = 1.35 + 0.55 * Math.abs(frontJag[bi]);
      c.lineTo(packetWidth * (bi / jagSteps), jagY(bi) + edgeTh);
    }
    c.lineTo(0, seam + 1.5); c.closePath();
    if (typeof c.createLinearGradient === 'function') {
      var cutEdge = c.createLinearGradient(0, 0, packetWidth, 0);
      cutEdge.addColorStop(0.00, '#46494f');
      cutEdge.addColorStop(0.11, '#9ca0a7');
      cutEdge.addColorStop(0.23, '#62666d');
      cutEdge.addColorStop(0.41, '#cfd3d8');
      cutEdge.addColorStop(0.55, '#6e7279');
      cutEdge.addColorStop(0.70, '#bec2c8');
      cutEdge.addColorStop(0.84, '#5e6269');
      cutEdge.addColorStop(0.93, '#9599a0');
      cutEdge.addColorStop(1.00, '#42454b');
      c.fillStyle = cutEdge;
    } else {
      c.fillStyle = '#9a9ea5';
    }
    c.fill(); c.clip();
    // Irregular non-uniform polygonal crinkle facets (no evenly-spaced rectangles).
    var cutFacets = [
      [[14, -3, 25, -3, 21, 5, 11, 5], 'rgba(24,26,30,0.44)'],
      [[27, -3, 33, -3, 30, 5, 24, 5], 'rgba(255,255,255,0.68)'],
      [[43, -3, 56, -3, 51, 5, 39, 5], 'rgba(24,26,30,0.46)'],
      [[61, -3, 66, -3, 64, 5, 58, 5], 'rgba(255,255,255,0.74)'],
      [[75, -3, 86, -3, 82, 5, 72, 5], 'rgba(24,26,30,0.44)'],
      [[90, -3, 98, -3, 95, 5, 88, 5], 'rgba(255,255,255,0.68)'],
      [[109, -3, 121, -3, 117, 5, 106, 5], 'rgba(24,26,30,0.42)'],
      [[123, -3, 129, -3, 127, 5, 120, 5], 'rgba(255,255,255,0.66)'],
    ];
    for (var cfi = 0; cfi < cutFacets.length; cfi++) {
      var pts = cutFacets[cfi][0];
      c.beginPath();
      c.moveTo(pts[0], seam + pts[1]);
      c.lineTo(pts[2], seam + pts[3]);
      c.lineTo(pts[4], seam + pts[5]);
      c.lineTo(pts[6], seam + pts[7]);
      c.closePath();
      c.fillStyle = cutFacets[cfi][1];
      c.fill();
    }
    c.restore();
    // Crisp bright neutral-silver jagged cut-edge glint.
    c.beginPath(); c.moveTo(0, seam + 0.25);
    for (var hi = 1; hi < jagSteps; hi++) c.lineTo(packetWidth * (hi / jagSteps), jagY(hi) + 0.40);
    c.lineTo(packetWidth, seam + 0.25);
    c.strokeStyle = 'rgba(244,246,248,0.90)'; c.lineWidth = 0.80; c.stroke();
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
