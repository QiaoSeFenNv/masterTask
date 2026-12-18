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
    // Straight horizontal tear line, no jagged edge.
    c.save(); c.beginPath(); c.moveTo(0,seam);
    c.lineTo(packetWidth,seam);
    c.lineTo(packetWidth,packetHeight);c.lineTo(0,packetHeight);c.closePath();c.clip();packetArtwork();
    // Exposed laminated silver aluminum foil inner-layer thickness edge along the tear cut.
    if (typeof c.createLinearGradient === 'function') {
      var cutEdge = c.createLinearGradient(0, 0, packetWidth, 0);
      cutEdge.addColorStop(0.00, '#78849a');
      cutEdge.addColorStop(0.15, '#dbe3f0');
      cutEdge.addColorStop(0.34, '#aab6ca');
      cutEdge.addColorStop(0.52, '#f6f9ff');
      cutEdge.addColorStop(0.70, '#b6c2d5');
      cutEdge.addColorStop(0.86, '#e2eaf5');
      cutEdge.addColorStop(1.00, '#707b91');
      c.fillStyle = cutEdge;
    } else {
      c.fillStyle = '#cfd9e8';
    }
    c.fillRect(0, seam, packetWidth, 1.9);
    c.fillStyle = 'rgba(250,253,255,0.88)';
    c.fillRect(0, seam, packetWidth, 0.65);
    c.fillStyle = 'rgba(10,9,24,0.56)';
    c.fillRect(0, seam + 1.9, packetWidth, 1.0);
    c.restore();
  } else if (name.indexOf('strip-') === 0) {
    var fold=name==='strip-flat'?0:name==='strip-curl'?.5:1;
    c.save();c.beginPath();c.moveTo(0,0);c.lineTo(packetWidth,0);
    for(var j=16;j>=0;j--){var t=j/16;c.lineTo(packetWidth*t,seam-Math.sin(t*Math.PI)*fold*9);}
    c.closePath();c.clip();
    packetArtwork();
    c.restore();
    if(fold){
      var g=c.createLinearGradient(0,seam-10,0,seam+12);g.addColorStop(0,'rgba(248,252,255,0)');g.addColorStop(.28,'rgba(222,230,242,.74)');g.addColorStop(.64,'rgba(156,168,188,.68)');g.addColorStop(1,'rgba(88,98,118,.42)');
      c.beginPath();c.moveTo(0,seam);c.quadraticCurveTo(72,seam-fold*12,packetWidth,seam);
      c.quadraticCurveTo(82,seam+9-fold*4,0,seam);c.fillStyle=g;c.fill();
      c.beginPath();c.moveTo(0,seam);c.quadraticCurveTo(72,seam-fold*12,packetWidth,seam);c.strokeStyle='rgba(248,252,255,.52)';c.lineWidth=.8;c.stroke();
    }
  } else if(name==='series-glow') {
    c.save();c.translate(width/2,height/2);c.scale(1,height/width);
    var glow=c.createRadialGradient(0,0,0,0,0,width/2);glow.addColorStop(0,'rgba(255,255,255,.42)');glow.addColorStop(.22,accent);glow.addColorStop(.58,accent);glow.addColorStop(1,'rgba(0,0,0,0)');
    c.fillStyle=glow;c.fillRect(-width/2,-width/2,width,width);c.restore();
  } else if(name==='packet-mouth') {
    if(interiorPainter)interiorPainter(c,{x:0,y:0,w:width,h:height},series,1,{part:'front'});
    else { c.fillStyle='rgba(208,218,234,.92)';round(6,height/2-1,width-12,4,2);c.fill(); }
  } else if(name==='card-back') {
    c.save();round(1,1,width-2,height-2,9);c.clip();cardBackArt(width,height);c.restore();

  } else if(name==='fiber') {
    c.strokeStyle='rgba(232,240,252,.56)';c.lineWidth=.75;c.beginPath();c.moveTo(1,9);c.quadraticCurveTo(8,1,17,4);c.moveTo(5,11);c.lineTo(11,3);c.stroke();
  } else throw new Error('Unknown PAG tear texture: '+name);
}
module.exports = {paint:paint};
