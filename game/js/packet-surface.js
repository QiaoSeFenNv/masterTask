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
    var r=5;
    c.beginPath();
    c.moveTo(0,r);
    c.lineTo(0,height-r);
    c.quadraticCurveTo(0,height,r,height);
    c.lineTo(width-r,height);
    c.quadraticCurveTo(width,height,width,height-r);
    c.lineTo(width,r);
    c.quadraticCurveTo(width,0,width-r,0);
    c.lineTo(r,0);
    c.quadraticCurveTo(0,0,0,r);
    c.closePath();
  }
  function seal(top) {
    var bandH=height*(top?.08:.10),bandY=top?0:height-bandH;
    var innerY=top?bandH-1:bandY;
    // Directional studio lighting: top seal catches overhead-left key light; bottom seal sits in cool pewter shadow with subtle bounce.
    c.fillStyle=gradient(0,bandY,0,bandY+bandH,top
      ?[[0,'#5d6268'],[.14,'#45494f'],[.62,'#31343a'],[1,'#222529']]
      :[[0,'#1e2024'],[.22,'#2f3238'],[.78,'#23262b'],[1,'#181a1e']]);
    c.fillRect(0,bandY,width,bandH);
    // Horizontal key-to-shadow modulation across the seal plane (left brighter on top, right deeper cool pewter on bottom).
    c.fillStyle=gradient(0,bandY,width,bandY+bandH,top
      ?[[0,'rgba(228,233,239,.19)'],[.34,'rgba(218,224,230,.08)'],[.70,'rgba(18,20,25,.05)'],[1,'rgba(12,14,18,.20)']]
      :[[0,'rgba(206,212,220,.07)'],[.42,'rgba(16,18,22,.04)'],[.76,'rgba(12,14,18,.14)'],[1,'rgba(174,182,192,.055)']]);
    c.fillRect(0,bandY,width,bandH);
    var ribY=bandY+(top?2:3.5),ribH=bandH-5.5;
    for(var pass=0;pass<2;pass++){
      c.beginPath();
      for(var rib=1.6;rib<width-1;rib+=2.65)c.rect(rib+pass*.85,ribY,pass?.58:.85,ribH);
      c.fillStyle=pass
        ?gradient(0,ribY,width*.35,ribY+ribH,top
          ?[[0,'rgba(232,237,242,.12)'],[.32,'rgba(235,240,245,.30)'],[1,'rgba(220,226,232,.08)']]
          :[[0,'rgba(214,220,226,.06)'],[.68,'rgba(220,226,234,.20)'],[1,'rgba(208,214,222,.06)']])
        :(top?'rgba(10,12,15,.36)':'rgba(8,10,13,.40)');
      c.fill();
    }
    c.fillStyle=gradient(0,bandY,width,bandY+bandH*1.8,top
      ?[[0,'rgba(228,233,238,.04)'],[.22,'rgba(236,240,245,.20)'],[.48,'rgba(222,227,232,.02)'],[.82,'rgba(218,224,230,.06)'],[1,'rgba(218,224,230,0)']]
      :[[0,'rgba(216,222,228,0)'],[.46,'rgba(216,222,228,.015)'],[.74,'rgba(220,226,234,.12)'],[1,'rgba(216,222,228,.02)']]);
    c.fillRect(0,bandY,width,bandH);
    if(top){
      // Crisp overhead-left catch-light along the top cut foil edge.
      c.fillStyle=gradient(0,0,width,0,[[0,'rgba(240,244,248,.40)'],[.32,'rgba(234,239,244,.28)'],[.78,'rgba(210,216,222,.12)'],[1,'rgba(200,206,214,.08)']]);
      c.fillRect(4,.35,width-8,.75);
    }else{
      // Subtle cool pewter bounce along bottom cut edge so it never dies into flat black.
      c.fillStyle=gradient(0,0,width,0,[[0,'rgba(200,206,214,.12)'],[.64,'rgba(216,222,230,.20)'],[1,'rgba(196,202,210,.14)']]);
      c.fillRect(4,height-1.1,width-8,.75);
    }
    c.fillStyle='rgba(8,10,14,.56)';c.fillRect(0,innerY+(top?-1.2:1),width,1.2);
    c.fillStyle=gradient(0,0,width,0,top
      ?[[0,'#666b72'],[.24,'#b2b8c0'],[.62,'#72777e'],[1,'#484c52']]
      :[[0,'#464a50'],[.38,'#5e636a'],[.72,'#8d939c'],[1,'#43474d']]);
    c.fillRect(0,innerY,width,1);
  }
  function sideSeals() {
    var topY=height*.08,botY=height*.90,spanH=botY-topY,flangeW=3.4;
    var step=2.55,y;
    for(var side=0;side<2;side++){
      var left=side===0,fx=left?0:width-flangeW;
      // 1. Narrow matte-pewter aluminum foil heat-seal flange (left catches top-left key light; right sits deeper with cool tin rim bounce; no wide gray band).
      c.fillStyle=gradient(left?0:width,0,left?flangeW:width-flangeW,0,left
        ?[[0,'#52575e'],[.18,'#3b3f45'],[.52,'#2c2f35'],[.84,'#383c42'],[1,'#14161a']]
        :[[0,'#3f434a'],[.18,'#2a2d33'],[.52,'#1f2227'],[.84,'#2a2d33'],[1,'#121418']]);
      c.fillRect(fx,topY,flangeW,spanH);
      // Directional matte foil vertical light-to-shadow modulation along each flange.
      c.fillStyle=gradient(0,topY,0,botY,left
        ?[[0,'rgba(234,239,244,.18)'],[.20,'rgba(226,231,238,.22)'],[.48,'rgba(218,224,230,.08)'],[.76,'rgba(214,220,228,.11)'],[1,'rgba(12,14,18,.16)']]
        :[[0,'rgba(14,16,21,.14)'],[.28,'rgba(214,220,228,.07)'],[.58,'rgba(220,226,234,.13)'],[.84,'rgba(218,224,232,.11)'],[1,'rgba(12,14,18,.18)']]);
      c.fillRect(fx,topY,flangeW,spanH);
      // 2. Crisp fine vertical pressed crimp flutes parallel to the outer edge (3 tight flutes across 3.4u flange).
      var vs=left?[.55,1.55,2.50]:[width-.93,width-1.93,width-2.88];
      c.beginPath();
      for(var vi=0;vi<vs.length;vi++)c.rect(vs[vi],topY+.8,.38,spanH-1.6);
      c.fillStyle='rgba(8,10,14,.48)';c.fill();
      c.beginPath();
      for(var vj=0;vj<vs.length;vj++)c.rect(vs[vj]+(left?.38:-.34),topY+.8,.34,spanH-1.6);
      c.fillStyle=gradient(0,topY,0,botY,left
        ?[[0,'rgba(230,235,241,.14)'],[.18,'rgba(238,242,248,.36)'],[.50,'rgba(222,227,234,.15)'],[.78,'rgba(228,233,240,.24)'],[1,'rgba(216,222,230,.10)']]
        :[[0,'rgba(220,225,232,.08)'],[.32,'rgba(226,231,238,.24)'],[.62,'rgba(218,224,232,.11)'],[.84,'rgba(228,233,240,.22)'],[1,'rgba(214,220,228,.08)']]);
      c.fill();
      // 3. Subtle cross-knurled / micro-serrated heat-seal teeth intersecting the vertical flutes (tactile foil crimp, never zipper-harsh).
      c.beginPath();
      for(y=topY+1.4;y<botY-1.8;y+=step){
        c.rect(left?.18:width-flangeW+.35,y,flangeW-.53,.72);
        // Micro-serration notch right on the outer cut foil edge.
        c.rect(left?0:width-.48,y+.10,.48,.62);
      }
      c.fillStyle='rgba(8,10,14,.34)';c.fill();
      c.beginPath();
      for(y=topY+1.4;y<botY-1.8;y+=step){
        c.rect(left?.35:width-flangeW+.55,y+.72,flangeW-.90,.48);
      }
      c.fillStyle=gradient(0,topY,0,botY,left
        ?[[0,'rgba(228,233,240,.09)'],[.18,'rgba(236,241,246,.23)'],[.48,'rgba(220,226,232,.10)'],[.76,'rgba(226,231,238,.18)'],[1,'rgba(216,222,228,.07)']]
        :[[0,'rgba(218,224,230,.06)'],[.32,'rgba(224,230,236,.17)'],[.60,'rgba(216,222,230,.08)'],[.84,'rgba(224,230,236,.16)'],[1,'rgba(212,218,226,.06)']]);
      c.fill();
      // 4. Explicit pressed seam / fold crease line with lifted specular rim highlight and narrow chiaroscuro transition into the artwork.
      var grooveX=left?flangeW-.22:width-flangeW-.56;
      c.fillStyle='rgba(8,10,14,.70)';
      c.fillRect(grooveX,topY,.78,spanH);
      var ridgeX=left?flangeW+.56:width-flangeW-1.08;
      c.fillStyle=gradient(0,topY,0,botY,left
        ?[[0,'rgba(220,226,232,.16)'],[.16,'rgba(240,244,248,.46)'],[.42,'rgba(218,224,232,.22)'],[.68,'rgba(230,235,242,.34)'],[1,'rgba(208,214,222,.14)']]
        :[[0,'rgba(204,210,218,.10)'],[.28,'rgba(224,230,236,.28)'],[.58,'rgba(206,212,220,.15)'],[.82,'rgba(228,233,240,.30)'],[1,'rgba(200,206,214,.12)']]);
      c.fillRect(ridgeX,topY,.52,spanH);
      var fadeX=left?flangeW+1.08:width-flangeW-4.28;
      c.fillStyle=gradient(left?fadeX:fadeX+3.2,0,left?fadeX+3.2:fadeX,0,left
        ?[[0,'rgba(12,14,18,.24)'],[.42,'rgba(12,14,18,.08)'],[1,'rgba(12,14,18,0)']]
        :[[0,'rgba(10,12,16,.34)'],[.44,'rgba(10,12,16,.12)'],[1,'rgba(10,12,16,0)']]);
      c.fillRect(fadeX,topY,3.2,spanH);
    }
    // 5. Soft matte aluminum foil micro-wrinkles & tension dimples at the 4 seal corners and side shoulders (no wire-like scratch lines).
    function wrinkle(cx,cy,rx,ry,angle,lightA,darkA) {
      c.save();c.translate(cx,cy);c.rotate(angle);
      c.save();c.translate(0,.55);c.scale(rx,ry);
      var dg=c.createRadialGradient(0,0,0,0,0,1);
      dg.addColorStop(0,'rgba(10,12,16,'+darkA+')');dg.addColorStop(.55,'rgba(10,12,16,'+(darkA*.35)+')');dg.addColorStop(1,'rgba(10,12,16,0)');
      c.fillStyle=dg;c.fillRect(-1,-1,2,2);c.restore();
      c.scale(rx,ry*.82);
      var lg=c.createRadialGradient(0,0,0,0,0,1);
      lg.addColorStop(0,'rgba(228,233,240,'+lightA+')');lg.addColorStop(.48,'rgba(228,233,240,'+(lightA*.40)+')');lg.addColorStop(1,'rgba(228,233,240,0)');
      c.fillStyle=lg;c.fillRect(-1,-1,2,2);c.restore();
    }
    // Corner tension folds below top seal & above bottom seal (staying clear of corner labels & 049 art)
    wrinkle(10.5,25.4,8.2,1.35,.28,.11,.22);
    wrinkle(8.0,29.4,5.4,1.10,.46,.075,.17);
    wrinkle(width-10.2,25.6,7.8,1.30,-.30,.085,.20);
    wrinkle(width-7.8,29.6,5.0,1.05,-.44,.062,.16);
    wrinkle(10.6,246.4,8.4,1.35,-.28,.085,.20);
    wrinkle(8.0,242.6,5.2,1.05,-.44,.060,.15);
    wrinkle(width-10.4,246.2,8.0,1.30,.28,.072,.19);
    wrinkle(width-7.8,242.4,5.0,1.05,.44,.052,.15);
    // Subtle organic foil flex dimples tucked tight along left & right fold shoulders
    wrinkle(5.8,84,4.2,1.15,.68,.078,.17);
    wrinkle(5.6,144,4.6,1.20,.58,.082,.18);
    wrinkle(5.8,202,4.0,1.10,-.64,.066,.16);
    wrinkle(width-5.8,94,4.2,1.15,-.66,.064,.17);
    wrinkle(width-5.6,158,4.6,1.20,-.56,.070,.18);
    wrinkle(width-5.8,212,4.0,1.10,.62,.060,.16);
  }
  function star4(cx,cy,r) {
    c.beginPath();
    c.moveTo(cx,cy-r);c.lineTo(cx+r*.28,cy-r*.28);c.lineTo(cx+r,cy);
    c.lineTo(cx+r*.28,cy+r*.28);c.lineTo(cx,cy+r);c.lineTo(cx-r*.28,cy+r*.28);
    c.lineTo(cx-r,cy);c.lineTo(cx-r*.28,cy-r*.28);c.closePath();c.fill();
  }
  function reflection(centerX,centerY,radiusX,radiusY,strength,angle) {
    c.save();c.translate(centerX,centerY);
    if(angle)c.rotate(angle);
    c.scale(radiusX,radiusY);
    var light=c.createRadialGradient(0,0,0,0,0,1);
    light.addColorStop(0,'rgba(224,230,236,'+strength+')');
    light.addColorStop(.48,'rgba(220,226,234,'+(strength*.44)+')');
    light.addColorStop(1,'rgba(216,222,230,0)');
    c.fillStyle=light;c.fillRect(-1,-1,2,2);c.restore();
  }
  function material() {
    // Restrained directional matte-satin foil lighting across the inner body (lit top-left -> untouched crisp center -> cool pewter shadow with bounce at bottom-right; never washes out 049, never plastic gloss, never wide vertical gray side bands).
    var topY=height*.08,botY=height*.90;
    c.fillStyle=gradient(3,topY,width-3,botY,[
      [0,'rgba(220,226,234,.155)'],
      [.22,'rgba(208,215,224,.076)'],
      [.46,'rgba(188,195,204,.014)'],
      [.72,'rgba(22,25,31,.095)'],
      [.89,'rgba(44,48,56,.125)'],
      [1,'rgba(170,178,188,.076)']
    ]);
    c.fillRect(3,topY-.5,width-6,botY-topY+1);
    // Broad, continuous matte-foil pillow contour lift (top-left key) & cool tin-silver ambient bounce (bottom-right shadow).
    reflection(36,64,52,28,.054,-.38);
    reflection(62,110,44,24,.024,-.32);
    reflection(width-30,220,44,24,.044,-.34);
    sideSeals();
    seal(true);seal(false);
    // Diagonal beveled perimeter rim catch-light (top-left bright cool silver, bottom-right subtle pewter bounce).
    face();c.strokeStyle=gradient(0,0,width,height,[
      [0,'rgba(238,242,248,.48)'],
      [.28,'rgba(220,226,234,.24)'],
      [.58,'rgba(180,188,198,.13)'],
      [.84,'rgba(192,200,210,.22)'],
      [1,'rgba(210,216,224,.30)']
    ]);
    c.lineWidth=.95;c.stroke();
  }
  function cover() {
    var iw=image&&(image.naturalWidth||image.width),ih=image&&(image.naturalHeight||image.height);
    if(!iw||!ih){
      c.fillStyle=gradient(0,0,width,height,[[0,'#353940'],[.46,'#202328'],[.84,'#181b20'],[1,'#15181d']]);
      c.fillRect(0,0,width,height);return;
    }
    if(iw*2!==ih){
      var scale=Math.max(width/iw,height/ih),sw=width/scale,sh=height/scale;
      c.drawImage(image,(iw-sw)/2,(ih-sh)/2,sw,sh,0,0,width,height);
      return;
    }
    var unit=width/900,sourceScale=iw/900;
    // Shift clean 049 artwork up toward the top seal (excluding baked header/footer so they never double-print),
    // keeping exact 1:1 unstretched ratio with hat, mask and hand uncropped.
    var bodyTop=112,bodyRows=1528,shiftUp=12;
    var bodyY=bodyTop*unit-shiftUp,bodyH=bodyRows*unit,bodyBot=bodyY+bodyH;
    c.drawImage(image,0,bodyTop*sourceScale,iw,bodyRows*sourceScale,0,bodyY,width,bodyH);
    // Seamlessly blend the lower edge of the shifted artwork into the footer ground above the bottom seal.
    var fadeTop=bodyBot-8;
    c.fillStyle=gradient(0,fadeTop,0,bodyBot,[[0,'rgba(9,8,10,0)'],[1,'#09080a']]);
    c.fillRect(0,fadeTop,width,8.5);
    c.fillStyle='#09080a';
    c.fillRect(0,bodyBot-.5,width,height*.90-bodyBot+1.5);
    function imprint(left,top,span,rows,destX,destY){
      c.drawImage(image,left*sourceScale,top*sourceScale,span*sourceScale,rows*sourceScale,
        destX,destY,span*unit,rows*unit);
    }
    c.save();c.globalCompositeOperation='lighten';
    if(c.globalCompositeOperation!=='lighten')c.globalCompositeOperation='lighter';
    // Header marks sit snug below the top seal (y=22.24) and well clear above the tear seam (SEAM=46.5),
    // eliminating the top black empty band with symmetric breathing room inside both narrow side flanges.
    imprint(24,40,160,68,24*unit+1.7,25.5);
    imprint(728,40,150,62,728*unit-2.1,25.5);
    // Footer logo and series caption align with the header margin and stay well clear above the bottom seal (y=250.2).
    imprint(28,1644,204,62,28*unit+1.4,226.5);
    imprint(112,1728,684,38,112*unit,239.5);
    c.restore();
  }
  c.save();c.translate(rect.x,rect.y);c.scale(rect.w/width,rect.h/height);
  if(options.shadow!==false){c.save();c.translate(width/2+2.2,height*.56+6.5);c.scale(.72,1.06);var shadow=c.createRadialGradient(0,0,0,0,0,height*.57);shadow.addColorStop(0,'rgba(16,20,28,.24)');shadow.addColorStop(.58,'rgba(22,26,36,.10)');shadow.addColorStop(1,'rgba(22,26,36,0)');c.fillStyle=shadow;c.fillRect(-height*.57,-height*.57,height*1.14,height*1.14);c.restore();}
  if(options.shadowOnly){c.restore();return;}c.save();face();c.clip();
  if(options.back){
    var topH=height*.08,botY=height*.90,bodyH=botY-topH,cx=width/2;
    var sans='-apple-system, "PingFang SC", "Helvetica Neue", sans-serif';
    var serif='"Songti SC", "STSong", "Noto Serif CJK SC", serif';
    // Directional matte gunmetal-pewter back foil (top-left lit -> bottom-right cool pewter shadow, never dead black).
    c.fillStyle=gradient(0,0,width,height,[[0,'#454a50'],[.28,'#31353b'],[.62,'#23262b'],[.88,'#1b1e23'],[1,'#191c21']]);c.fillRect(0,0,width,height);
    // Subtle center-back folded foil fin seam: left-facing fold crest catches key light, tucked right side casts cool shadow.
    c.fillStyle=gradient(cx-5.5,0,cx+9.5,0,[[0,'rgba(10,12,16,0)'],[.12,'rgba(10,12,16,.22)'],[.28,'rgba(228,233,240,.07)'],[.44,'rgba(236,240,245,.16)'],[.50,'rgba(10,12,16,.34)'],[.76,'rgba(10,12,16,.11)'],[1,'rgba(10,12,16,0)']]);
    c.fillRect(cx-5.5,topH,15,bodyH);
    c.beginPath();c.rect(cx+.35,topH,.8,bodyH);c.fillStyle=gradient(0,topH,0,botY,[[0,'rgba(238,242,248,.24)'],[.34,'rgba(232,237,242,.18)'],[.72,'rgba(220,226,232,.12)'],[1,'rgba(212,218,226,.14)']]);c.fill();
    // Editorial collector back panel: real series info, human copy and blind-bag specs (no wireframe placeholders).
    c.save();
    c.strokeStyle='rgba(192,200,210,.26)';c.lineWidth=.8;
    c.strokeRect(12.5,64.5,width-25,175);
    c.strokeStyle='rgba(186,194,204,.13)';c.lineWidth=.6;
    c.strokeRect(15.5,67.5,width-31,169);
    c.fillStyle='rgba(202,210,220,.40)';
    star4(18.5,70.5,2.2);star4(width-18.5,70.5,2.2);star4(18.5,233.5,2.2);star4(width-18.5,233.5,2.2);
    c.textAlign='center';c.textBaseline='middle';
    // Series header inside the back panel.
    c.font='400 5.6px '+sans;c.fillStyle='rgba(198,204,212,.76)';
    c.fillText('收容弹 · SCP-049',cx,81);
    c.font='600 12px '+serif;c.fillStyle='rgba(226,230,236,.94)';
    c.fillText('每日角色',cx,96.5);
    // Compact embossed diamond emblem dividing header and body copy.
    var my=114,mr=6.8;
    c.strokeStyle='rgba(192,200,210,.32)';c.lineWidth=.7;
    c.beginPath();c.moveTo(cx,my-mr);c.lineTo(cx+mr*.72,my);c.lineTo(cx,my+mr);c.lineTo(cx-mr*.72,my);c.closePath();c.stroke();
    c.fillStyle='rgba(208,214,222,.48)';star4(cx,my,2.6);
    c.beginPath();c.moveTo(24,my);c.lineTo(cx-mr*1.2,my);c.moveTo(cx+mr*1.2,my);c.lineTo(width-24,my);c.stroke();
    // Human-voiced back blurb filling the central visual zone.
    c.font='500 7.8px '+sans;c.fillStyle='rgba(232,236,242,.92)';
    c.fillText('今天先不当自己了',cx,135);
    c.font='400 6.2px '+sans;c.fillStyle='rgba(204,210,218,.80)';
    c.fillText('一共 9 个人，今天借一个过',cx,150);
    c.font='400 5.8px '+sans;c.fillStyle='rgba(186,192,200,.68)';
    c.fillText('划一下拆开，看今天轮到谁',cx,163);
    // Lower structured specification block (replaces wireframe bars & fake barcode).
    c.strokeStyle='rgba(192,200,210,.26)';c.lineWidth=.65;
    c.beginPath();c.moveTo(22,178);c.lineTo(width-22,178);c.stroke();
    c.textAlign='left';c.font='400 5.6px '+sans;c.fillStyle='rgba(182,188,196,.66)';
    c.fillText('系列',23,191);c.fillText('拆封',23,204);
    c.textAlign='right';c.font='400 5.6px '+sans;c.fillStyle='rgba(218,224,230,.88)';
    c.fillText('收容弹 · 9 位角色',width-23,191);c.fillText('划一下把包撕开',width-23,204);
    c.strokeStyle='rgba(192,200,210,.22)';c.lineWidth=.6;
    c.beginPath();c.moveTo(22,214.5);c.lineTo(width-22,214.5);c.stroke();
    c.textAlign='center';c.font='500 6px '+sans;c.fillStyle='rgba(212,218,226,.90)';
    c.fillText('随机抽 1 张 · 当天有效',cx,226.5);
    c.restore();
    material();
    var bandH=height*.075,bandY=height*.167-bandH/2;
    c.fillStyle=gradient(0,bandY+bandH,0,bandY+bandH+4.8,[[0,'rgba(8,10,16,.44)'],[1,'rgba(8,10,16,0)']]);c.fillRect(0,bandY+bandH,width,4.8);
    c.fillStyle=gradient(0,bandY-2.2,0,bandY,[[0,'rgba(8,10,16,0)'],[1,'rgba(8,10,16,.20)']]);c.fillRect(0,bandY-2.2,width,2.2);
    c.fillStyle=gradient(0,bandY,0,bandY+bandH,[[0,'#545b65'],[.46,'#3a4048'],[1,'#272b32']]);c.fillRect(0,bandY,width,bandH);
    c.fillStyle=gradient(0,bandY,width,bandY+bandH*1.6,[[0,'rgba(226,234,244,.16)'],[.24,'rgba(232,240,248,.19)'],[.52,'rgba(216,224,234,.02)'],[.82,'rgba(12,15,22,.16)'],[1,'rgba(12,15,22,.28)']]);c.fillRect(0,bandY,width,bandH);
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(222,230,238,.92)'],[.32,'rgba(236,242,248,.96)'],[1,'rgba(162,170,180,.78)']]);c.fillRect(0,bandY,width,1);
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(176,184,194,.80)'],[.68,'rgba(196,204,214,.86)'],[1,'rgba(136,144,154,.72)']]);c.fillRect(0,bandY+bandH-1,width,1);
    c.beginPath();c.rect(0,bandY+2.4,width,.6);c.rect(0,bandY+bandH-3.0,width,.6);c.fillStyle='rgba(164,172,182,.44)';c.fill();
    var notchY=bandY+bandH/2;
    c.save();
    c.textAlign='center';c.textBaseline='middle';
    c.font='500 5.8px '+sans;c.fillStyle='rgba(232,236,242,.94)';
    c.fillText('收容弹',29,notchY+.3);
    c.fillText('18 张/包',width-29,notchY+.3);
    c.restore();
    // Subtle symmetric easy-tear edge pips at left and right ends of the paper band.
    c.fillStyle='rgba(22,26,34,.34)';
    c.beginPath();c.moveTo(0,notchY-1.4);c.lineTo(2.6,notchY);c.lineTo(0,notchY+1.4);c.closePath();c.fill();
    c.beginPath();c.moveTo(width,notchY-1.4);c.lineTo(width-2.6,notchY);c.lineTo(width,notchY+1.4);c.closePath();c.fill();
    var sealR=bandH*.56,sealX=cx,sealY=notchY;
    c.save();
    c.fillStyle='rgba(10,12,18,.38)';c.beginPath();c.arc(sealX+1.1,sealY+1.8,sealR+.6,0,Math.PI*2);c.fill();
    var wax=c.createRadialGradient(sealX-sealR*.34,sealY-sealR*.38,sealR*.08,sealX,sealY,sealR*1.08);
    wax.addColorStop(0,'#e8ecf0');wax.addColorStop(.46,'#a8b0b8');wax.addColorStop(.82,'#6c737c');wax.addColorStop(1,'#40464e');
    c.fillStyle=wax;c.beginPath();c.arc(sealX,sealY,sealR,0,Math.PI*2);c.fill();
    var dish=c.createRadialGradient(sealX+sealR*.22,sealY+sealR*.24,0,sealX,sealY,sealR*.82);
    dish.addColorStop(0,'#b8c0c8');dish.addColorStop(.68,'#7d848e');dish.addColorStop(1,'#4b515a');
    c.fillStyle=dish;c.beginPath();c.arc(sealX,sealY,sealR-2.2,0,Math.PI*2);c.fill();
    c.strokeStyle='rgba(240,245,250,.46)';c.lineWidth=.75;c.beginPath();c.arc(sealX,sealY,sealR-.7,0,Math.PI*2);c.stroke();
    c.strokeStyle='rgba(66,68,70,.58)';c.lineWidth=.9;c.beginPath();c.arc(sealX,sealY,sealR-2.2,0,Math.PI*2);c.stroke();
    c.fillStyle='rgba(226,228,230,.35)';star4(sealX-.35,sealY-.35,sealR*.42);
    c.fillStyle='rgba(54,56,58,.84)';star4(sealX,sealY,sealR*.42);
    c.restore();
  } else {
    if(!options.materialOnly)cover();
    material();
  }
  c.restore();c.restore();
}
function interior(c, rect, series, opacity, options) {
  options = options || {};
  var part = options.part || 'full'; // 'full' | 'back' | 'front'
  var tearP = options.tearP == null ? 1 : Math.max(0, Math.min(1, options.tearP));
  if (tearP <= 0.004) return;
  var dir = options.dir === -1 ? -1 : 1;
  var open = options.open == null ? 1 : Math.max(0.15, Math.min(1, options.open));
  var frontCurl = options.frontCurl == null ? 0 : Math.max(0, Math.min(1, options.frontCurl));
  var showCardEdge = options.showCardEdge !== false;

  var hasLin = typeof c.createLinearGradient === 'function';
  var hasQuad = typeof c.quadraticCurveTo === 'function';
  function linGrad(x0, y0, x1, y1, stops, fallback) {
    if (!hasLin) return fallback;
    var g = c.createLinearGradient(x0, y0, x1, y1);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    return g;
  }
  function quadTo(cx, cy, x, y) {
    if (hasQuad) c.quadraticCurveTo(cx, cy, x, y);
    else c.lineTo(x, y);
  }

  c.save();
  c.globalAlpha *= opacity == null ? 1 : opacity;
  c.translate(rect.x, rect.y);
  c.scale(rect.w / 160, rect.h / 40);

  // Pouch body occupies [5, 144] inside the 149px mouth rect -> [5.369, 154.631] in 160-unit space.
  // Keep every rear wall edge, front torn foil burr, and shadow stroke strictly inset inside the pouch width
  // (and tucked inside the lifted strip's free edge during mid-tear) so no stacked blunt edges ever protrude.
  var bodyLeft = 5 / 149 * 160;
  var bodyRight = 144 / 149 * 160;
  var bodySpan = bodyRight - bodyLeft;
  var uMin = 6.80, uMax = 153.20, fullSpan = uMax - uMin;
  var freeInsetFrac = options.freeInset == null ? 0 : Math.max(0, Math.min(0.45, options.freeInset));
  var rawL = dir > 0 ? uMin : uMax - fullSpan * tearP;
  var rawR = dir > 0 ? uMin + fullSpan * tearP : uMax;
  var targetFreeL = bodyLeft + freeInsetFrac * bodySpan;
  var targetFreeR = bodyRight - freeInsetFrac * bodySpan;
  var uL = dir > 0 ? Math.min(rawR - 1.5, Math.max(rawL, targetFreeL)) : rawL;
  var uR = dir > 0 ? rawR : Math.max(rawL + 1.5, Math.min(rawR, targetFreeR));
  var span = uR - uL;
  if (span <= 0.5) { c.restore(); return; }
  if (typeof c.rect === 'function' && typeof c.clip === 'function') {
    var clipL = dir > 0 && freeInsetFrac > 0 ? Math.max(bodyLeft + 0.65, uL - 0.25) : (bodyLeft + 0.65);
    var clipR = dir < 0 && freeInsetFrac > 0 ? Math.min(bodyRight - 0.65, uR + 0.25) : (bodyRight - 0.65);
    c.beginPath();
    c.rect(clipL, -4, Math.max(0.5, clipR - clipL), 48);
    c.clip();
  }

  // Non-uniform irregular foil tear fracture ([u, dy]): varied horizontal runs,
  // slanted diagonal rips, brief plateaus & asymmetric snags (never uniform sine/lace).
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
  // Complementary opposite-phase upper/rear torn edge: where front juts up, rear recesses & vice versa
  // (eliminates artificial in-phase parallel double-wave ribbon across the opened mouth).
  var rearFracture = [
    [0.000,  0.00], [0.032, -0.18], [0.062, -0.58], [0.089, -0.12],
    [0.136,  0.46], [0.162,  0.80], [0.194,  0.18], [0.242, -0.28],
    [0.276, -0.86], [0.312, -0.14], [0.368,  0.32], [0.408,  0.84],
    [0.442,  0.20], [0.506, -0.54], [0.538, -0.78], [0.574, -0.10],
    [0.632,  0.36], [0.668,  0.88], [0.702,  0.16], [0.758, -0.44],
    [0.796, -0.74], [0.834, -0.16], [0.878,  0.56], [0.916,  0.34],
    [0.952, -0.26], [0.978, -0.10], [1.000,  0.00]
  ];
  function samplePoly(pts, normU) {
    var clamped = normU <= 0 ? 0 : normU >= 1 ? 1 : normU;
    var lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) {
      var mid = (lo + hi) >> 1;
      if (pts[mid][0] <= clamped) lo = mid; else hi = mid;
    }
    var a = pts[lo], b = pts[hi];
    var du = b[0] - a[0];
    if (du <= 1e-6) return a[1];
    return a[1] + (b[1] - a[1]) * ((clamped - a[0]) / du);
  }
  function frontJagAt(bodyU) {
    return samplePoly(frontFracture, bodyU);
  }
  function rearJagAt(bodyU) {
    return samplePoly(rearFracture, bodyU);
  }

  // Collect exact non-uniform knot u values in body coordinates inside (uL, uR) so sharp tear snags match body 1:1.
  function collectKnots(pts) {
    var out = [uL];
    for (var ki = 1; ki < pts.length - 1; ki++) {
      var ku = bodyLeft + pts[ki][0] * bodySpan;
      if (ku > uL + 0.4 && ku < uR - 0.4) out.push(ku);
    }
    out.push(uR);
    return out;
  }
  var frontKnotUs = collectKnots(frontFracture);
  var rearKnotUs = collectKnots(rearFracture);

  var centerBlend = tearP * tearP;
  var peakT = dir > 0 ? (0.36 + 0.20 * centerBlend) : (0.64 - 0.20 * centerBlend);
  var uPeak = uL + span * peakT;
  var lift = open * (0.62 + 0.38 * Math.min(1, tearP / 0.50));
  var seamY = 20.0;
  var maxBackRise = part === 'back' ? 6.5 : 5.4;
  var rearJagScale = 1.65;
  var frontJagScale = 2.40;

  function bodyNormU(u) {
    return Math.max(0, Math.min(1, (u - bodyLeft) / bodySpan));
  }

  function rearTopY(u) {
    var segT = Math.max(0, Math.min(1, (u - uL) / span));
    var bU = bodyNormU(u);
    // Gentle bell arch (pow 1.55) with wider organic free-end ramp emerges smoothly from behind frontTopY without a blunt wedge.
    var arch = Math.pow(Math.sin(segT * Math.PI), 1.55);
    var freeT = dir > 0 ? segT : (1 - segT);
    var freeBias = 1 - freeT;
    var freeRamp = Math.min(1, freeT * (freeInsetFrac > 0 ? 2.6 : 3.6));
    var freeEase = freeRamp * freeRamp * (3 - 2 * freeRamp);
    var tipRamp = Math.min(1, (1 - freeT) * 5);
    var shoulder = (1 - centerBlend * 0.78) * 0.20 * Math.sin(Math.min(1, freeBias * 1.25) * Math.PI * 0.5) * freeEase * tipRamp;
    var rise = maxBackRise * lift * Math.min(1.02, arch * 0.92 + shoulder) * freeEase;
    var endPinch = Math.min(1, freeT * 4.5, (1 - freeT) * 6, bU * 7, (1 - bU) * 7);
    var baseY = frontTopY(u) * (1 - freeEase) + seamY * freeEase;
    return baseY - rise + rearJagAt(bU) * rearJagScale * endPinch;
  }

  // Restrained central pouch-mouth sag when cards push through; aligned 1:1 with packview.frontWallEdgeY
  // so there is only ONE torn foil mouth edge (never a smooth rolling wave or double lip).
  function frontCurlProfile(segT) {
    var t = segT <= 0 ? 0 : segT >= 1 ? 1 : segT;
    var s = dir > 0 ? t : (1 - t);
    var sine = Math.sin(s * Math.PI);
    var arch = Math.pow(sine, 1.45);
    var asym = 0.84 + 0.32 * (s * s * (3 - 2 * s));
    return Math.max(0, arch * asym);
  }

  function frontBowY(u) {
    if (frontCurl <= 0.001) return 0;
    var segT = Math.max(0, Math.min(1, (u - uL) / span));
    return frontCurl * 1.15 * frontCurlProfile(segT);
  }

  function frontTopY(u) {
    var segT = Math.max(0, Math.min(1, (u - uL) / span));
    var bU = bodyNormU(u);
    // Lock 1:1 to pouch-body fracture at the tucked free end (no flattened double-edge step), pinching cleanly at body edges & advancing tip.
    var tipPinch = dir > 0 ? (1 - segT) * 7 : segT * 7;
    var endPinch = Math.min(1, tipPinch, bU * 7, (1 - bU) * 7);
    // Keep full crisp torn-foil jagged amplitude even when open (zero smooth-wave softening).
    return seamY + frontBowY(u) + frontJagAt(bU) * frontJagScale * endPinch;
  }

  function frontBotY(u) {
    var segT = Math.max(0, Math.min(1, (u - uL) / span));
    var bU = bodyNormU(u);
    var sCurve = Math.sin(segT * Math.PI);
    var freeT = dir > 0 ? segT : (1 - segT);
    var advT = 1 - freeT;
    var endPinch = Math.min(1, freeT * 7, advT * 7, bU * 7, (1 - bU) * 7);
    // Taper burr thickness smoothly from 0 at both endpoints (extra-long feather at free end) so torn foil melts organically without blunt caps.
    var tipPinch = Math.min(1, freeT * (freeInsetFrac > 0 ? 2.5 : 3.4), advT * 5.6);
    var tipEase = tipPinch * tipPinch * (3 - 2 * tipPinch);
    // Irregular thin torn-foil burr thickness (varies organically per snag instead of a thick smooth ribbon).
    var burr = rearJagAt((bU * 1.73 + 0.19) % 1);
    var snagBoost = Math.abs(frontJagAt(bU));
    var baseBurr = (0.58 + 0.28 * sCurve + 0.42 * snagBoost + 0.26 * Math.max(0, burr)) * (0.82 + 0.18 * lift);
    var openBurr = frontCurl * (0.38 + 0.62 * frontCurlProfile(segT)) * (0.62 + 0.48 * snagBoost + 0.22 * Math.max(0, -burr));
    return frontTopY(u) + (baseBurr + openBurr) * tipEase * (0.45 + 0.55 * endPinch);
  }

  // Broad continuous asymmetric neutral-silver foil stops (smooth rolling surface, zero evenly-spaced vertical stripes).
  var silverWallStops = [
    [0.00, '#505359'],
    [0.13, '#888c93'],
    [0.31, '#adb1b7'],
    [0.49, '#7f838a'],
    [0.69, '#b5b9bf'],
    [0.86, '#84888f'],
    [1.00, '#4d5056']
  ];
  var silverRimStops = [
    [0.00, '#54575d'],
    [0.17, '#90949b'],
    [0.38, '#b3b7bd'],
    [0.59, '#84888f'],
    [0.81, '#a6aab0'],
    [1.00, '#505359']
  ];

  // Continuous supple foil surface undulations & irregular random oblique fine crinkles (ZERO equally-spaced vertical lines).
  function paintFlexibleFoilTexture(wrinkles, grainLines, yShift, yScale, alphaScale) {
    var aScale = alphaScale == null ? 1 : alphaScale;
    // 1. Broad continuous soft rolling surface undulations (sweeping satin highlight & soft shadow ribbons).
    c.save();
    c.lineCap = 'round';
    var texPadL = dir > 0 ? Math.min(4.8, span * 0.11) : Math.min(2.0, span * 0.06);
    var texPadR = dir > 0 ? Math.min(2.0, span * 0.06) : Math.min(4.8, span * 0.11);
    var texL = uL + texPadL;
    var texR = uR - texPadR;
    for (var bi = 0; bi < grainLines.length; bi++) {
      var b = grainLines[bi];
      if (b[4] < texL || b[0] > texR) continue;
      var sx0 = b[0], scx = b[2], sx1 = b[4];
      var by0 = yShift + b[1] * yScale;
      var bcy = yShift + b[3] * yScale;
      var by1 = yShift + b[5] * yScale;
      // Clip segment start/end to tapered [texL, texR] so strokes stay cleanly inside the opened span without bunching at tips.
      if (sx0 < texL) {
        var t0 = Math.min(1, (texL - sx0) / Math.max(1e-3, sx1 - sx0));
        by0 = (1 - t0) * (1 - t0) * by0 + 2 * (1 - t0) * t0 * bcy + t0 * t0 * by1;
        bcy = (1 - t0) * bcy + t0 * by1;
        scx = (1 - t0) * scx + t0 * sx1;
        sx0 = texL;
      }
      if (sx1 > texR) {
        var t1 = Math.max(0, (texR - sx0) / Math.max(1e-3, sx1 - sx0));
        by1 = (1 - t1) * (1 - t1) * by0 + 2 * (1 - t1) * t1 * bcy + t1 * t1 * by1;
        bcy = (1 - t1) * by0 + t1 * bcy;
        scx = (1 - t1) * sx0 + t1 * scx;
        sx1 = texR;
      }
      if (sx1 - sx0 < 1) continue;
      c.beginPath();
      c.moveTo(sx0, by0);
      quadTo(scx, bcy, sx1, by1);
      c.strokeStyle = b[6] > 0
        ? 'rgba(246,248,252,' + (b[7] * aScale).toFixed(3) + ')'
        : 'rgba(24,26,31,' + (b[7] * aScale).toFixed(3) + ')';
      c.lineWidth = b[8];
      c.stroke();
    }
    // 2. Irregular clustered fine oblique foil micro-wrinkles (organic multi-angle crinkles, zero vertical fence posts).
    for (var wi = 0; wi < wrinkles.length; wi++) {
      var w = wrinkles[wi];
      if (Math.max(w[0], w[4]) < texL || Math.min(w[0], w[4]) > texR) continue;
      var y0 = yShift + w[1] * yScale;
      var cy = yShift + w[3] * yScale;
      var y1 = yShift + w[5] * yScale;
      var wa = (w[6] || 0.16) * aScale;
      c.beginPath();
      c.moveTo(w[0], y0);
      quadTo(w[2], cy, w[4], y1);
      c.strokeStyle = 'rgba(28,30,35,' + wa.toFixed(3) + ')';
      c.lineWidth = 0.52;
      c.stroke();

      c.beginPath();
      c.moveTo(w[0] + 0.45, y0 - 0.42);
      quadTo(w[2] + 0.45, cy - 0.42, w[4] + 0.45, y1 - 0.42);
      c.strokeStyle = 'rgba(250,252,255,' + (wa * 1.25).toFixed(3) + ')';
      c.lineWidth = 0.40;
      c.stroke();
    }
    c.restore();
  }

  // Broad continuous undulating satin foil waves: [x0, y0, cx, cy, x1, y1, light(1)/dark(0), alpha, width]
  var rearBendWaves = [
    [6, 15, 36, 10, 74, 16, 1, 0.17, 4.6],
    [32, 18, 68, 12, 106, 17, 0, 0.11, 4.4],
    [58, 13, 94, 9, 136, 15, 1, 0.18, 4.4],
    [102, 17, 128, 13, 154, 18, 0, 0.10, 4.0],
    [14, 24, 54, 28, 96, 22, 1, 0.12, 5.0],
    [72, 26, 112, 21, 148, 27, 1, 0.13, 4.6],
    [18, 19, 58, 22, 98, 18, 0, 0.08, 3.6],
    [88, 20, 120, 17, 150, 22, 0, 0.08, 3.4]
  ];
  // Irregular random-clustered oblique/curved micro-crinkles: [x0, y0, cx, cy, x1, y1, alpha] (zero vertical columns)
  var rearWrinkles = [
    [10, 13, 18, 15, 24, 19, 0.15],
    [17, 20, 23, 17, 29, 16, 0.13],
    [28, 12, 35, 15, 39, 19, 0.16],
    [41, 18, 48, 14, 56, 15, 0.14],
    [45, 22, 53, 25, 60, 23, 0.12],
    [61, 11, 67, 15, 75, 18, 0.15],
    [69, 21, 77, 18, 83, 15, 0.13],
    [84, 13, 91, 17, 98, 20, 0.16],
    [95, 23, 103, 20, 111, 18, 0.13],
    [108, 11, 115, 15, 121, 19, 0.15],
    [122, 17, 130, 14, 137, 16, 0.14],
    [134, 21, 141, 18, 149, 16, 0.13],
    [26, 27, 36, 30, 44, 28, 0.11],
    [74, 28, 84, 25, 92, 29, 0.11],
    [114, 26, 124, 29, 133, 27, 0.11]
  ];

  var deepCtrlY = seamY + (13.5 + 11.5 * frontCurl) * lift;

  function fadeStrokeGrad(xStart, xEnd, rgb, alpha) {
    var solid = 'rgba(' + rgb + ',' + alpha + ')';
    if (!hasLin || freeInsetFrac <= 0 || !(xEnd - xStart > 4)) return solid;
    var fadeFrac = Math.min(0.28, 12 / Math.max(12, xEnd - xStart));
    var stops = dir > 0
      ? [[0, 'rgba(' + rgb + ',0)'], [fadeFrac, solid], [1, solid]]
      : [[0, solid], [1 - fadeFrac, solid], [1, 'rgba(' + rgb + ',0)']];
    return linGrad(xStart, 0, xEnd, 0, stops, solid);
  }
  function featheredFillGrad(xStart, xEnd, baseStops, fallback) {
    if (!hasLin) return fallback;
    if (freeInsetFrac <= 0 || !(xEnd - xStart > 4)) return linGrad(uMin, 0, uMax, 0, baseStops, fallback);
    var fadeFrac = Math.min(0.18, 9 / Math.max(12, xEnd - xStart));
    var stops = dir > 0
      ? [
          [0.00, 'rgba(84,87,93,0)'],
          [fadeFrac, '#7f838a'],
          [Math.min(0.45, fadeFrac + 0.20), '#adb1b7'],
          [0.68, '#84888f'],
          [0.86, '#a6aab0'],
          [1.00, '#505359']
        ]
      : [
          [0.00, '#505359'],
          [0.14, '#a6aab0'],
          [0.32, '#84888f'],
          [Math.max(0.55, 1 - fadeFrac - 0.20), '#adb1b7'],
          [1 - fadeFrac, '#7f838a'],
          [1.00, 'rgba(84,87,93,0)']
        ];
    return linGrad(xStart, 0, xEnd, 0, stops, fallback);
  }

  // 1. Supple finely-crinkled silver rear inner wall tucked cleanly inside pouch width (pinched endpoints, no blunt side flaps)
  if (part === 'back' || part === 'full') {
    var topMinY = seamY - maxBackRise * lift - 2.2;
    var fillBotY = part === 'back' ? deepCtrlY + 4 : seamY + 7.5 * lift;
    var backFreeInset = freeInsetFrac > 0 ? Math.min(span * 0.09, 4.2) : Math.min(span * 0.035, 1.8);
    var backLeft = dir > 0 ? Math.min(uR - 1.0, uL + backFreeInset) : uL;
    var backRight = dir > 0 ? uR : Math.max(uL + 1.0, uR - backFreeInset);
    var backSpan = Math.max(0.5, backRight - backLeft);
    var backLeftY = frontTopY(backLeft);
    var backRightY = frontTopY(backRight);
    c.save();
    c.beginPath();
    c.moveTo(backLeft, backLeftY);
    for (var ri = 1; ri < rearKnotUs.length - 1; ri++) {
      var ru = rearKnotUs[ri];
      if (ru > backLeft + 0.3 && ru < backRight - 0.3) c.lineTo(ru, rearTopY(ru));
    }
    c.lineTo(backRight, backRightY);
    if (part === 'back') {
      // Pinch both corners cleanly to a single point so no stacked blunt edges hang at the ends.
      quadTo(uPeak, deepCtrlY, backLeft, backLeftY);
    } else {
      quadTo(uPeak, seamY + 5.2 * lift, backLeft, backLeftY);
    }
    c.closePath();
    c.fillStyle = featheredFillGrad(backLeft, backRight, silverWallStops, '#888c93');
    c.fill();
    c.clip();

    // Soft cylindrical pouch depth gradient: supple lit silver inner wall descending softly into hollow sleeve.
    c.fillStyle = linGrad(0, topMinY, 0, fillBotY, [
      [0.00, 'rgba(242,244,248,0.12)'],
      [0.24, 'rgba(138,142,149,0.06)'],
      [0.52, 'rgba(34,36,41,0.22)'],
      [0.80, 'rgba(18,20,24,0.50)'],
      [1.00, 'rgba(10,11,15,0.78)']
    ], 'rgba(24,26,30,0.34)');
    c.fillRect(uMin - 2, topMinY - 2, fullSpan + 4, fillBotY - topMinY + 6);

    // Continuous supple silver foil surface waves & irregular fine oblique micro-wrinkles.
    paintFlexibleFoilTexture(rearWrinkles, rearBendWaves, 0, 1, 1);

    // Restrained inner gusset shadows kept narrow so pouch sides never read as thick dark wings.
    c.fillStyle = linGrad(uMin, 0, uMin + 12, 0, [
      [0.00, 'rgba(16,18,22,0.34)'],
      [0.55, 'rgba(22,24,28,0.12)'],
      [1.00, 'rgba(22,24,28,0)']
    ], 'rgba(18,20,24,0.20)');
    c.fillRect(uMin - 1, topMinY - 2, 13, fillBotY - topMinY + 6);
    c.fillStyle = linGrad(uMax - 12, 0, uMax, 0, [
      [0.00, 'rgba(22,24,28,0)'],
      [0.45, 'rgba(22,24,28,0.12)'],
      [1.00, 'rgba(16,18,22,0.34)']
    ], 'rgba(18,20,24,0.20)');
    c.fillRect(uMax - 12, topMinY - 2, 13, fillBotY - topMinY + 6);

    // Subtle stacked card edges recessed inside the center throat (kept well away from torn endpoints).
    if (showCardEdge) {
      var cardL = Math.max(uL + 10, 28);
      var cardR = Math.min(uR - 10, 132);
      if (cardR > cardL + 14) {
        for (var k = 2; k >= 0; k--) {
          var cy = 18.6 + k * 1.05;
          var inset = k * 1.1;
          c.fillStyle = k === 0 ? 'rgba(226,224,218,0.40)' : k === 1 ? 'rgba(182,180,176,0.24)' : 'rgba(146,144,142,0.14)';
          c.fillRect(cardL + inset, cy, Math.max(0, cardR - cardL - inset * 2), 0.65);
        }
      }
    }
    c.restore();

    // Delicate pliable rear foil torn edge (soft micro-shadow + fine metallic catch-light, staggered & feathered so lines never stack blunt).
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    var rearFreeDarkPad = Math.min(backSpan * 0.14, freeInsetFrac > 0 ? 6.4 : 4.2);
    var rearFreeLightPad = Math.min(backSpan * 0.18, freeInsetFrac > 0 ? 8.8 : 6.2);
    var rearAdvPad = Math.min(backSpan * 0.05, 1.8);
    var rDarkL = backLeft + (dir > 0 ? rearFreeDarkPad : rearAdvPad);
    var rDarkR = backRight - (dir > 0 ? rearAdvPad : rearFreeDarkPad);
    var rLightL = backLeft + (dir > 0 ? rearFreeLightPad : rearAdvPad);
    var rLightR = backRight - (dir > 0 ? rearAdvPad : rearFreeLightPad);
    if (rDarkR > rDarkL + 0.8) {
      c.beginPath();
      c.moveTo(rDarkL, rearTopY(rDarkL) - 0.15);
      for (var bi2 = 1; bi2 < rearKnotUs.length - 1; bi2++) {
        var bu = rearKnotUs[bi2];
        if (bu > rDarkL + 0.3 && bu < rDarkR - 0.3) c.lineTo(bu, rearTopY(bu) - 0.25);
      }
      c.lineTo(rDarkR, rearTopY(rDarkR) - 0.15);
      c.strokeStyle = fadeStrokeGrad(rDarkL, rDarkR, '42,45,50', '0.44');
      c.lineWidth = 0.68;
      c.stroke();
    }

    if (rLightR > rLightL + 0.8) {
      c.beginPath();
      c.moveTo(rLightL, rearTopY(rLightL) + 0.14);
      for (var bi3 = 1; bi3 < rearKnotUs.length - 1; bi3++) {
        var bu3 = rearKnotUs[bi3];
        if (bu3 > rLightL + 0.3 && bu3 < rLightR - 0.3) c.lineTo(bu3, rearTopY(bu3) + 0.22);
      }
      c.lineTo(rLightR, rearTopY(rLightR) + 0.14);
      c.strokeStyle = fadeStrokeGrad(rLightL, rLightR, '228,232,238', '0.68');
      c.lineWidth = 0.52;
      c.stroke();
    }
    c.restore();
  }

  // 2. Front torn-foil burr rim: single crisp jagged foil edge strictly inside pouch width with naturally tapered tips
  if (part === 'front' || part === 'full') {
    var fLeft = uL, fRight = uR;
    // Stagger each front stroke generously at the free end & alpha-feather in mid-tear so contact shadow, dark rim, and metallic hairline melt cleanly without stacking flush.
    var fAdvPad = Math.min(span * 0.05, 1.8);
    var fFreeShadowPad = Math.min(span * 0.20, freeInsetFrac > 0 ? 9.2 : 6.4);
    var fFreeDarkPad = Math.min(span * 0.15, freeInsetFrac > 0 ? 6.6 : 4.2);
    var fFreeLightPad = Math.min(span * 0.10, freeInsetFrac > 0 ? 4.0 : 2.2);
    var fShadowL = fLeft + (dir > 0 ? fFreeShadowPad : fAdvPad);
    var fShadowR = fRight - (dir > 0 ? fAdvPad : fFreeShadowPad);
    var fDarkL = fLeft + (dir > 0 ? fFreeDarkPad : fAdvPad * 0.6);
    var fDarkR = fRight - (dir > 0 ? fAdvPad * 0.6 : fFreeDarkPad);
    var fLightL = fLeft + (dir > 0 ? fFreeLightPad : fAdvPad * 0.45);
    var fLightR = fRight - (dir > 0 ? fAdvPad * 0.45 : fFreeLightPad);

    // Tight dark contact shadow directly tucked under the jagged torn foil burr (feathered in from tips so layers never stack blunt).
    if (fShadowR > fShadowL + 0.8) {
      c.save();
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(fShadowL, frontBotY(fShadowL) + 0.25);
      for (var si = 1; si < frontKnotUs.length - 1; si++) {
        var su = frontKnotUs[si];
        if (su > fShadowL + 0.3 && su < fShadowR - 0.3) {
          c.lineTo(su, frontBotY(su) + (0.35 + 0.30 * frontCurl));
        }
      }
      c.lineTo(fShadowR, frontBotY(fShadowR) + 0.25);
      c.strokeStyle = frontCurl > 0.05
        ? fadeStrokeGrad(fShadowL, fShadowR, '8,10,16', '0.52')
        : fadeStrokeGrad(fShadowL, fShadowR, '10,11,16', '0.66');
      c.lineWidth = frontCurl > 0.02 ? (0.95 + 0.45 * frontCurl) : 0.95;
      c.stroke();
      c.restore();
    }

    // Crisp torn aluminum foil burr hugging the exact front-wall fracture, tapering to a razor-thin tip at both ends.
    c.save();
    c.beginPath();
    c.moveTo(fLeft, frontTopY(fLeft));
    for (var fi = 1; fi < frontKnotUs.length - 1; fi++) {
      var fu = frontKnotUs[fi];
      c.lineTo(fu, frontTopY(fu));
    }
    c.lineTo(fRight, frontTopY(fRight));
    for (var fi2 = frontKnotUs.length - 2; fi2 >= 1; fi2--) {
      var fu2 = frontKnotUs[fi2];
      c.lineTo(fu2, frontBotY(fu2));
    }
    c.closePath();
    c.fillStyle = featheredFillGrad(fLeft, fRight, silverRimStops, '#8e9299');
    c.fill();
    c.clip();

    var lipMinY = seamY - 3.2;
    var lipMaxY = seamY + 2.6 * frontCurl + 4.2;
    if (frontCurl > 0.04) {
      // Matte brushed foil fracture shading (no glossy smooth wave highlight).
      c.fillStyle = linGrad(0, seamY, 0, lipMaxY, [
        [0.00, 'rgba(20,22,28,0.34)'],
        [0.36, 'rgba(220,224,230,0.18)'],
        [0.72, 'rgba(98,102,110,0.16)'],
        [1.00, 'rgba(16,18,24,0.36)']
      ], 'rgba(156,160,166,0.18)');
      c.fillRect(uMin - 1, lipMinY, fullSpan + 2, lipMaxY - lipMinY + 2);
    }

    // Fine irregular torn-foil crinkles along the rough metallic burr.
    var lipBendWaves = [
      [10, 1.4, 46, 2.5, 86, 1.5, 1, 0.14, 1.8],
      [56, 2.3, 98, 1.2, 142, 2.4, 1, 0.13, 1.8],
      [20, 2.8, 62, 1.7, 102, 2.8, 0, 0.11, 1.6],
      [84, 2.6, 118, 1.7, 150, 2.7, 0, 0.10, 1.5]
    ];
    var lipWrinkles = [
      [18, 1.1, 28, 2.0, 36, 2.8, 0.16],
      [44, 2.7, 54, 1.8, 63, 1.2, 0.15],
      [74, 1.2, 86, 2.2, 95, 2.9, 0.16],
      [106, 2.6, 117, 1.7, 126, 1.1, 0.15],
      [129, 1.3, 138, 2.1, 146, 2.8, 0.16]
    ];
    var facetScale = 0.36 + 0.50 * frontCurl;
    var facetBaseY = seamY - 0.5 + frontCurl * 0.9;
    paintFlexibleFoilTexture(lipWrinkles, lipBendWaves, facetBaseY, facetScale, frontCurl > 0.05 ? 0.85 : 0.68);
    c.restore();

    // Sharp torn-foil inner rim shadow & fragmented metallic burr catch-lights (staggered feathered tips, zero blunt square cliff).
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (fDarkR > fDarkL + 0.8) {
      c.beginPath();
      c.moveTo(fDarkL, frontTopY(fDarkL) - 0.10);
      for (var ti = 1; ti < frontKnotUs.length - 1; ti++) {
        var tu = frontKnotUs[ti];
        if (tu > fDarkL + 0.3 && tu < fDarkR - 0.3) c.lineTo(tu, frontTopY(tu) - 0.16);
      }
      c.lineTo(fDarkR, frontTopY(fDarkR) - 0.10);
      c.strokeStyle = fadeStrokeGrad(fDarkL, fDarkR, '18,20,24', '0.46');
      c.lineWidth = 0.58;
      c.stroke();
    }

    // Crisp jagged metallic hairline tracing the upper torn foil teeth.
    if (fLightR > fLightL + 0.8) {
      c.beginPath();
      c.moveTo(fLightL, frontTopY(fLightL) + 0.14);
      for (var hi = 1; hi < frontKnotUs.length - 1; hi++) {
        var hu = frontKnotUs[hi];
        if (hu > fLightL + 0.3 && hu < fLightR - 0.3) c.lineTo(hu, frontTopY(hu) + 0.22);
      }
      c.lineTo(fLightR, frontTopY(fLightR) + 0.14);
      c.strokeStyle = fadeStrokeGrad(fLightL, fLightR, '202,206,214', '0.62');
      c.lineWidth = 0.50;
      c.stroke();
    }

    // Tiny discontinuous silver foil micro-burr glints on upward tear snags (reads as torn laminate, not smooth wave).
    c.strokeStyle = 'rgba(240,243,248,0.58)';
    c.lineWidth = 0.42;
    c.beginPath();
    for (var gi = 1; gi < frontKnotUs.length - 1; gi++) {
      var gu = frontKnotUs[gi];
      if (gu <= fShadowL + 0.5 || gu >= fShadowR - 0.5) continue;
      var jv = frontJagAt(bodyNormU(gu));
      if (jv < -0.35 || jv > 0.45) {
        var gy = frontTopY(gu);
        c.moveTo(gu - 1.1, gy + (jv < 0 ? 0.35 : -0.15));
        c.lineTo(gu + 0.9, gy + (jv < 0 ? -0.10 : 0.45));
      }
    }
    c.stroke();
    c.restore();
  }

  c.restore();
}
var envMod=null,assetsMod=null;
var EMPTY_OPTS={},DEFAULT_POSE={rx:0,ry:0,mx:.5,my:.5,glow:0};
var lightCaches=typeof WeakMap==='function'?new WeakMap():null;
function lightGradient(c,glow){
  if(!lightCaches)return null;
  var cache=lightCaches.get(c);
  if(!cache){cache={glow:-1,active:null};lightCaches.set(c,cache);}
  if(cache.glow===glow&&cache.active)return cache.active;
  var ag=c.createRadialGradient(0,0,0,0,0,1);
  ag.addColorStop(0,'rgba(234,239,245,'+(glow*.058)+')');ag.addColorStop(.52,'rgba(222,228,236,'+(glow*.020)+')');ag.addColorStop(1,'rgba(222,228,236,0)');
  cache.glow=glow;cache.active=ag;
  return ag;
}
function traceRoundedFace(c,x,y,w,h){
  var r=Math.min(5*w/WIDTH,w/2,h/2);
  c.beginPath();
  if(typeof c.quadraticCurveTo==='function'){
    c.moveTo(x+r,y);c.lineTo(x+w-r,y);c.quadraticCurveTo(x+w,y,x+w,y+r);
    c.lineTo(x+w,y+h-r);c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
    c.lineTo(x+r,y+h);c.quadraticCurveTo(x,y+h,x,y+h-r);
    c.lineTo(x,y+r);c.quadraticCurveTo(x,y,x+r,y);c.closePath();
  }else{
    c.rect(x+w*.035,y+h*.018,w*.93,h*.964);
  }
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
// Cache printing and material; movement only changes the pose and angle-responsive matte foil lighting.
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
  var radius=Math.min(rect.w*.46,rect.h*.24);
  if(radius>0&&pose.glow>0){
    var g=pose.glow;
    var lx=rect.x+rect.w*(.08+pose.mx*.84),ly=rect.y+rect.h*(.08+pose.my*.84);
    var mcx=rect.x+rect.w*.5,mcy=rect.y+rect.h*.5;
    c.save();
    traceRoundedFace(c,rect.x,rect.y,rect.w,rect.h);
    c.clip();
    if(typeof c.createLinearGradient==='function'){
      // 1. Directional tilt light-to-shadow modulation following pointer / tilt angle.
      var dx=(pose.mx-.5)*2,dy=(pose.my-.5)*2;
      var tiltSpan=Math.hypot(dx,dy);
      if(tiltSpan>.04){
        var nx=dx/tiltSpan,ny=dy/tiltSpan,amp=Math.min(1,tiltSpan);
        var tg=c.createLinearGradient(mcx+nx*rect.w*.55,mcy+ny*rect.h*.55,mcx-nx*rect.w*.55,mcy-ny*rect.h*.55);
        tg.addColorStop(0,'rgba(230,235,242,'+(g*amp*.068).toFixed(4)+')');
        tg.addColorStop(.46,'rgba(220,226,234,0)');
        tg.addColorStop(1,'rgba(12,14,19,'+(g*amp*.105).toFixed(4)+')');
        c.fillStyle=tg;c.fillRect(rect.x,rect.y,rect.w,rect.h);
      }
      // 2. Broad, soft matte-satin foil sheen band sweeping diagonally across the tilted plane (no glossy plastic streak).
      var bandT=Math.max(.22,Math.min(.78,.20+pose.mx*.36+pose.my*.24));
      var sg=c.createLinearGradient(rect.x,rect.y,rect.x+rect.w,rect.y+rect.h*.85);
      sg.addColorStop(0,'rgba(222,228,236,0)');
      sg.addColorStop(Math.max(0,bandT-.22),'rgba(222,228,236,0)');
      sg.addColorStop(Math.max(0,bandT-.08),'rgba(226,232,240,'+(g*.036).toFixed(4)+')');
      sg.addColorStop(bandT,'rgba(238,243,248,'+(g*.090).toFixed(4)+')');
      sg.addColorStop(Math.min(1,bandT+.10),'rgba(220,226,234,'+(g*.032).toFixed(4)+')');
      sg.addColorStop(Math.min(1,bandT+.24),'rgba(222,228,236,0)');
      sg.addColorStop(1,'rgba(222,228,236,0)');
      c.fillStyle=sg;c.fillRect(rect.x,rect.y,rect.w,rect.h);
    }
    // 3. Soft localized cool-silver hover specular lift.
    c.save();
    var unitLight=typeof c.scale==='function'?lightGradient(c,g):null;
    if(unitLight){c.translate(lx,ly);c.scale(radius*.72,radius*1.05);c.fillStyle=unitLight;c.fillRect(-1,-1,2,2);}
    else{var light=c.createRadialGradient(lx,ly,0,lx,ly,radius);
      light.addColorStop(0,'rgba(234,239,245,'+(g*.058)+')');light.addColorStop(.52,'rgba(222,228,236,'+(g*.020)+')');light.addColorStop(1,'rgba(222,228,236,0)');c.fillStyle=light;c.fillRect(rect.x,rect.y,rect.w,rect.h);}
    c.restore();
    // 4. Subtle tilted-edge rim gleam facing the light source.
    if(typeof c.createLinearGradient==='function'&&typeof c.stroke==='function'){
      var rx0=lx,ry0=ly,rx1=mcx*2-lx,ry1=mcy*2-ly;
      var rg=c.createLinearGradient(rx0,ry0,rx1,ry1);
      rg.addColorStop(0,'rgba(240,246,252,'+(g*.34).toFixed(4)+')');
      rg.addColorStop(.45,'rgba(218,228,240,'+(g*.10).toFixed(4)+')');
      rg.addColorStop(1,'rgba(200,210,224,0)');
      traceRoundedFace(c,rect.x+.5,rect.y+.5,rect.w-1,rect.h-1);
      c.strokeStyle=rg;c.lineWidth=1;c.stroke();
    }
    c.restore();
  }
  c.restore();
}
module.exports={paint:paint,draw:draw,interior:interior,WIDTH:WIDTH,HEIGHT:HEIGHT,SEAM:SEAM,DISPLAY_H:DISPLAY_H};
