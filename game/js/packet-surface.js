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
    c.lineTo(width,r);
    c.quadraticCurveTo(width,0,width-r,0);
    c.lineTo(r,0);
    c.quadraticCurveTo(0,0,0,r);
    c.closePath();
  }
  function seal(top) {
    // Flat heat-crimped indigo foil seal bands aligned with the side profile:
    // 8% top (0–22.24), 10% bottom (250.2–278), with fine vertical crimp ribs,
    // soft diagonal foil glint, inner press groove and a clean 1px gold seal edge.
    var h=height*(top?.08:.10),y=top?0:height-h;
    var stops=top
      ?[[0,'rgba(92,90,144,.92)'],[.12,'rgba(68,66,118,.90)'],[.58,'rgba(56,54,102,.91)'],[.86,'rgba(40,38,76,.93)'],[1,'rgba(32,30,64,.95)']]
      :[[0,'rgba(42,39,62,.94)'],[.14,'rgba(48,45,70,.92)'],[.55,'rgba(32,30,48,.93)'],[.90,'rgba(20,18,30,.95)'],[1,'rgba(14,12,20,.97)']];
    c.fillStyle=gradient(0,y,0,y+h,stops);c.fillRect(0,y,width,h);
    // Fine vertical heat-crimp embossing (batched into two paths, zero 1px-high fillRects).
    var cy0=top?y+2.2:y+3.6,ch=h-5.8,x;
    c.beginPath();
    for(x=2.5;x<width-2.5;x+=3.5)c.rect(x,cy0,1.1,ch);
    c.fillStyle=top?'rgba(10,8,24,.18)':'rgba(4,3,10,.20)';c.fill();
    c.beginPath();
    for(x=3.6;x<width-2.5;x+=3.5)c.rect(x,cy0,1.0,ch);
    c.fillStyle=top?'rgba(232,236,255,.135)':'rgba(196,200,232,.10)';c.fill();
    // Diagonal satin metallic foil reflection across the flat crimp flange.
    c.beginPath();c.rect(0,y,width,h);
    c.fillStyle=gradient(0,y,width*.72,y+h*2.4,top
      ?[[0,'rgba(255,255,255,0)'],[.20,'rgba(238,242,255,.22)'],[.34,'rgba(255,255,255,.06)'],[.52,'rgba(12,10,28,.08)'],[.72,'rgba(226,232,255,.11)'],[1,'rgba(255,255,255,0)']]
      :[[0,'rgba(255,255,255,0)'],[.42,'rgba(255,255,255,0)'],[.60,'rgba(226,230,255,.14)'],[.78,'rgba(255,255,255,0)'],[1,'rgba(255,255,255,0)']]);
    c.fill();
    // Side edge falloff on the seal band to match the pouch wrap.
    c.beginPath();c.rect(0,y,width,h);
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(6,5,14,.28)'],[.07,'rgba(6,5,14,.06)'],[.15,'rgba(6,5,14,0)'],[.85,'rgba(6,5,14,0)'],[.93,'rgba(6,5,14,.06)'],[1,'rgba(6,5,14,.28)']]);
    c.fill();
    // Outer cut-edge bevel and inner heat-press recess groove.
    c.beginPath();c.rect(0,top?0:height-1.4,width,1.4);
    c.fillStyle=top?'rgba(232,236,255,.22)':'rgba(4,3,10,.45)';c.fill();
    c.beginPath();c.rect(0,top?y+h-2.4:y+1,width,1.4);
    c.fillStyle=top?'rgba(12,10,26,.42)':'rgba(8,6,16,.44)';c.fill();
    // Clean 1px castle-gold foil line at the inner edge of each seal.
    c.fillStyle=top?'rgba(216,180,136,.95)':'rgba(210,174,130,.88)';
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
    // Embossed gold peanut medallion seated inside the bottom crimp band (250.2–278).
    var cx=width/2,cy=height-height*.05,r=8.6,s=r/10;
    c.save();
    c.fillStyle='rgba(4,3,10,.38)';
    c.beginPath();c.arc(cx,cy+1.1,r+.5,0,Math.PI*2);c.fill();
    var bg=c.createRadialGradient(cx-r*.28,cy-r*.32,0,cx,cy,r*1.1);
    bg.addColorStop(0,'#423012');bg.addColorStop(.55,'#2a1e09');bg.addColorStop(1,'#181004');
    c.fillStyle=bg;
    c.strokeStyle='rgba(224,188,108,.92)';c.lineWidth=1;
    c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);c.fill();c.stroke();
    c.strokeStyle='rgba(250,232,182,.26)';c.lineWidth=.6;
    c.beginPath();c.arc(cx,cy,r-1.5,0,Math.PI*2);c.stroke();
    // Two golden lobes with pinched curved waist.
    c.fillStyle=gradient(cx-4*s,cy-7*s,cx+4*s,cy+7*s,[[0,'#f4d993'],[.5,'#e3bc62'],[1,'#b58632']]);
    var diagonal=Math.SQRT1_2;
    c.beginPath();
    c.moveTo(cx+3.6*s*diagonal,cy-3*s+3.6*s*diagonal);
    c.quadraticCurveTo(cx+1.4*s,cy+.2*s,cx+4*s*diagonal,cy+3*s-4*s*diagonal);
    c.arc(cx,cy+3*s,4*s,-Math.PI/4,Math.PI*1.25);
    c.quadraticCurveTo(cx-1.4*s,cy+.2*s,cx-3.6*s*diagonal,cy-3*s+3.6*s*diagonal);
    c.arc(cx,cy-3*s,3.6*s,Math.PI*.75,Math.PI*2.25);
    c.closePath();c.fill();
    c.strokeStyle='rgba(116,74,24,.9)';c.lineWidth=1.1;
    c.beginPath();
    c.moveTo(cx-1.8*s,cy+.1*s);
    c.quadraticCurveTo(cx,cy+1.2*s,cx+1.8*s,cy+.1*s);
    c.stroke();
    c.restore();
  }
  function pouchRim() {
    // Delicate inner edge bevel so the foil outline reads crisp and finished.
    c.save();face();
    c.strokeStyle=gradient(0,0,0,height,[[0,'rgba(234,236,255,.18)'],[.5,'rgba(220,224,250,.08)'],[1,'rgba(196,200,228,.05)']]);
    c.lineWidth=1.2;c.stroke();c.restore();
  }
  function material() {
    var topH=height*.08,botY=height*.90,bodyH=botY-topH;
    // Clean cylindrical edge vignette only (zero bright side brush streaks or grey-purple edge patches).
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(6,5,14,.34)'],[.045,'rgba(6,5,14,.10)'],[.11,'rgba(6,5,14,0)'],[.89,'rgba(6,5,14,0)'],[.955,'rgba(6,5,14,.10)'],[1,'rgba(6,5,14,.34)']]);c.fillRect(0,0,width,height);
    // Whisper-subtle satin diagonal foil sheen that preserves crisp deep-indigo artwork clarity.
    c.fillStyle=gradient(0,topH,width,topH+bodyH*.76,[[0,'rgba(255,255,255,0)'],[.28,'rgba(255,255,255,0)'],[.42,'rgba(236,240,255,.055)'],[.54,'rgba(255,255,255,0)'],[1,'rgba(255,255,255,0)']]);c.fillRect(0,topH,width,bodyH);
    // Tight contact shadows where pouch body meets the flat top and bottom heat seals (no hazy white blobs or corner scratch marks).
    c.fillStyle=gradient(0,topH,0,topH+8,[[0,'rgba(6,5,16,.30)'],[.42,'rgba(6,5,16,.08)'],[1,'rgba(6,5,16,0)']]);c.fillRect(0,topH,width,8);
    c.fillStyle=gradient(0,botY-9,0,botY,[[0,'rgba(6,5,16,0)'],[.58,'rgba(6,5,16,.08)'],[1,'rgba(6,5,16,.32)']]);c.fillRect(0,botY-9,width,9);
    seal(true);seal(false);plate();pouchRim();
  }
  c.save();c.translate(rect.x,rect.y);c.scale(rect.w/width,rect.h/height);
  if(options.shadow!==false){c.save();c.translate(width/2,height*.56+6);c.scale(.70,1.05);var shadow=c.createRadialGradient(0,0,0,0,0,height*.57);shadow.addColorStop(0,'rgba(0,0,0,.24)');shadow.addColorStop(.58,'rgba(0,0,0,.10)');shadow.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=shadow;c.fillRect(-height*.57,-height*.57,height*1.14,height*1.14);c.restore();}
  if(options.shadowOnly){c.restore();return;}c.save();face();c.clip();
  if(options.back){
    // 背面：与正面同结构的深靛箔包（上下热压封口 + 背面竖向折边中缝 + 真实盲袋排版信息区 + 弧面奶油封条 + 浮雕金蜡封）。
    var topH=height*.08,botY=height*.90,bodyH=botY-topH,cx=width/2;
    var sans='-apple-system, "PingFang SC", "Helvetica Neue", sans-serif';
    var serif='"Songti SC", "STSong", "Noto Serif CJK SC", serif';
    c.fillStyle=gradient(0,0,width,height,[[0,'#2b2852'],[.46,'#1e1c3b'],[.82,'#141226'],[1,'#100e17']]);c.fillRect(0,0,width,height);
    // Subtle center-back folded foil fin seam (characteristic real booster pack back construction).
    c.fillStyle=gradient(cx-5.5,0,cx+8.5,0,[[0,'rgba(6,5,16,0)'],[.10,'rgba(6,5,16,.20)'],[.26,'rgba(220,224,250,.035)'],[.44,'rgba(226,230,255,.075)'],[.50,'rgba(6,5,16,.26)'],[.76,'rgba(6,5,16,.09)'],[1,'rgba(6,5,16,0)']]);
    c.fillRect(cx-5.5,topH,14,bodyH);
    c.beginPath();c.rect(cx+.4,topH,.8,bodyH);c.fillStyle='rgba(224,228,255,.085)';c.fill();
    // Editorial collector back panel: real series info, human copy and blind-bag specs (no wireframe placeholders).
    c.save();
    c.strokeStyle='rgba(206,174,128,.20)';c.lineWidth=.8;
    c.strokeRect(12.5,64.5,width-25,175);
    c.strokeStyle='rgba(206,174,128,.10)';c.lineWidth=.6;
    c.strokeRect(15.5,67.5,width-31,169);
    // Corner gold micro-stars echo the tarot card back language.
    c.fillStyle='rgba(214,182,126,.34)';
    star4(18.5,70.5,2.2);star4(width-18.5,70.5,2.2);star4(18.5,233.5,2.2);star4(width-18.5,233.5,2.2);
    c.textAlign='center';c.textBaseline='middle';
    // Series header inside the back panel.
    c.font='400 5.6px '+sans;c.fillStyle='rgba(212,182,130,.70)';
    c.fillText('第一弹 · 9 张角色卡',cx,81);
    c.font='600 12px '+serif;c.fillStyle='rgba(238,214,166,.92)';
    c.fillText('每日角色',cx,96.5);
    // Compact embossed diamond emblem dividing header and body copy.
    var my=114,mr=6.8;
    c.strokeStyle='rgba(206,174,128,.28)';c.lineWidth=.7;
    c.beginPath();c.moveTo(cx,my-mr);c.lineTo(cx+mr*.72,my);c.lineTo(cx,my+mr);c.lineTo(cx-mr*.72,my);c.closePath();c.stroke();
    c.fillStyle='rgba(224,192,136,.42)';star4(cx,my,2.6);
    c.beginPath();c.moveTo(24,my);c.lineTo(cx-mr*1.2,my);c.moveTo(cx+mr*1.2,my);c.lineTo(width-24,my);c.stroke();
    // Human-voiced back blurb filling the central visual zone.
    c.font='500 7.8px '+sans;c.fillStyle='rgba(242,226,194,.90)';
    c.fillText('今天先不当自己了',cx,135);
    c.font='400 6.2px '+sans;c.fillStyle='rgba(214,192,154,.76)';
    c.fillText('一共 9 个人，今天借一个过',cx,150);
    c.font='400 5.8px '+sans;c.fillStyle='rgba(196,174,136,.64)';
    c.fillText('划一下拆开，看今天轮到谁',cx,163);
    // Lower structured specification block (replaces wireframe bars & fake barcode).
    c.strokeStyle='rgba(206,174,128,.22)';c.lineWidth=.65;
    c.beginPath();c.moveTo(22,178);c.lineTo(width-22,178);c.stroke();
    c.textAlign='left';c.font='400 5.6px '+sans;c.fillStyle='rgba(196,170,128,.60)';
    c.fillText('系列',23,191);c.fillText('拆封',23,204);
    c.textAlign='right';c.font='400 5.6px '+sans;c.fillStyle='rgba(230,208,168,.84)';
    c.fillText('第一弹 · 9 位角色',width-23,191);c.fillText('划一下把包撕开',width-23,204);
    c.strokeStyle='rgba(206,174,128,.18)';c.lineWidth=.6;
    c.beginPath();c.moveTo(22,214.5);c.lineTo(width-22,214.5);c.stroke();
    c.textAlign='center';c.font='500 6px '+sans;c.fillStyle='rgba(226,200,152,.86)';
    c.fillText('随机抽 1 张 · 当天有效',cx,226.5);
    c.restore();
    // Pouch 3D curvature shading + soft diagonal sheen + shoulder creases (matching front volume).
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(6,5,14,.42)'],[.035,'rgba(10,9,20,.16)'],[.075,'rgba(220,224,255,.09)'],[.14,'rgba(255,255,255,0)'],[.86,'rgba(255,255,255,0)'],[.925,'rgba(220,224,255,.09)'],[.965,'rgba(10,9,20,.16)'],[1,'rgba(6,5,14,.42)']]);c.fillRect(0,0,width,height);
    c.fillStyle=gradient(0,topH,width,topH+bodyH*.72,[[0,'rgba(255,255,255,0)'],[.24,'rgba(255,255,255,0)'],[.38,'rgba(220,226,255,.07)'],[.50,'rgba(255,255,255,0)'],[.76,'rgba(220,226,255,.04)'],[1,'rgba(255,255,255,0)']]);c.fillRect(0,topH,width,bodyH);
    c.fillStyle=gradient(0,topH,0,topH+13,[[0,'rgba(6,5,16,.38)'],[.35,'rgba(6,5,16,.12)'],[1,'rgba(6,5,16,0)']]);c.fillRect(0,topH,width,13);
    c.fillStyle=gradient(0,botY-14,0,botY,[[0,'rgba(6,5,16,0)'],[.65,'rgba(6,5,16,.12)'],[1,'rgba(6,5,16,.40)']]);c.fillRect(0,botY-14,width,14);
    // Matching top and bottom heat-crimped foil seals.
    seal(true);seal(false);
    // Cream parchment seal strip across the tear seam (y≈36, h≈20.85), curved to hug the pouch.
    var bandH=height*.075,bandY=height*.167-bandH/2;
    c.fillStyle=gradient(0,bandY+bandH,0,bandY+bandH+4.5,[[0,'rgba(4,3,12,.42)'],[1,'rgba(4,3,12,0)']]);c.fillRect(0,bandY+bandH,width,4.5);
    c.fillStyle=gradient(0,bandY-2.2,0,bandY,[[0,'rgba(4,3,12,0)'],[1,'rgba(4,3,12,.22)']]);c.fillRect(0,bandY-2.2,width,2.2);
    c.fillStyle=gradient(0,bandY,0,bandY+bandH,[[0,'#f5efe0'],[.5,'#ebe0cb'],[1,'#dacba9']]);c.fillRect(0,bandY,width,bandH);
    // Cylindrical wrap shading across the cream strip so it bends naturally into the edges.
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(22,16,28,.34)'],[.07,'rgba(22,16,28,.08)'],[.16,'rgba(255,255,255,.06)'],[.5,'rgba(255,255,255,.08)'],[.84,'rgba(255,255,255,.06)'],[.93,'rgba(22,16,28,.08)'],[1,'rgba(22,16,28,.34)']]);c.fillRect(0,bandY,width,bandH);
    c.fillStyle='rgba(202,165,127,.92)';c.fillRect(0,bandY,width,1);c.fillRect(0,bandY+bandH-1,width,1);
    c.beginPath();c.rect(0,bandY+2.4,width,.6);c.rect(0,bandY+bandH-3.0,width,.6);c.fillStyle='rgba(176,138,88,.40)';c.fill();
    // Subtle letterpress seal labels flanking the wax seal on the cream paper band.
    var notchY=bandY+bandH/2;
    c.save();
    c.textAlign='center';c.textBaseline='middle';
    c.font='500 5.8px '+sans;c.fillStyle='rgba(92,66,34,.82)';
    c.fillText('第一弹',29,notchY+.3);
    c.fillText('9 张角色卡',width-29,notchY+.3);
    c.restore();
    // Subtle symmetric easy-tear edge pips at left and right ends of the paper band.
    c.fillStyle='rgba(44,32,20,.30)';
    c.beginPath();c.moveTo(0,notchY-1.4);c.lineTo(2.6,notchY);c.lineTo(0,notchY+1.4);c.closePath();c.fill();
    c.beginPath();c.moveTo(width,notchY-1.4);c.lineTo(width-2.6,notchY);c.lineTo(width,notchY+1.4);c.closePath();c.fill();
    // Embossed 3D gold wax seal centered on the cream band.
    var sealR=bandH*.56,sealX=cx,sealY=notchY;
    c.save();
    c.fillStyle='rgba(24,14,4,.34)';c.beginPath();c.arc(sealX+.6,sealY+1.5,sealR+.6,0,Math.PI*2);c.fill();
    var wax=c.createRadialGradient(sealX-sealR*.32,sealY-sealR*.36,sealR*.08,sealX,sealY,sealR*1.08);
    wax.addColorStop(0,'#eed59a');wax.addColorStop(.48,'#cfa85e');wax.addColorStop(.84,'#a87f39');wax.addColorStop(1,'#845d22');
    c.fillStyle=wax;c.beginPath();c.arc(sealX,sealY,sealR,0,Math.PI*2);c.fill();
    var dish=c.createRadialGradient(sealX+sealR*.22,sealY+sealR*.24,0,sealX,sealY,sealR*.82);
    dish.addColorStop(0,'#d8b66f');dish.addColorStop(.68,'#b68d43');dish.addColorStop(1,'#946b29');
    c.fillStyle=dish;c.beginPath();c.arc(sealX,sealY,sealR-2.2,0,Math.PI*2);c.fill();
    c.strokeStyle='rgba(252,236,192,.38)';c.lineWidth=.75;c.beginPath();c.arc(sealX,sealY,sealR-.7,0,Math.PI*2);c.stroke();
    c.strokeStyle='rgba(104,68,18,.58)';c.lineWidth=.9;c.beginPath();c.arc(sealX,sealY,sealR-2.2,0,Math.PI*2);c.stroke();
    c.fillStyle='rgba(248,228,176,.35)';star4(sealX-.35,sealY-.35,sealR*.42);
    c.fillStyle='rgba(88,56,14,.84)';star4(sealX,sealY,sealR*.42);
    c.restore();
    pouchRim();
    c.restore();c.restore();return;
  }
  if(!options.materialOnly){c.fillStyle=gradient(0,0,width,height,[[0,series.top],[.48,series.mid],[1,series.bottom]]);c.fillRect(0,0,width,height);
    var iw=image&&(image.width||image.naturalWidth),ih=image&&(image.height||image.naturalHeight);
    if(iw&&ih){
      var imgRatio=iw/ih,packRatio=width/height;
      if(imgRatio>packRatio){
        // Preserve full artwork width (e.g. 2:3 cover) so the archway and flanking gold symbols stay completely inside the pouch.
        var dw=width,dh=width*ih/iw;
        var dy=Math.max(0,Math.min(height*.08,(height*.88-dh)*.5));
        c.fillStyle=gradient(0,0,0,height,[[0,'#1e1b3a'],[.45,'#171530'],[.82,'#110f22'],[1,'#0d0b18']]);
        c.fillRect(0,0,width,height);
        c.drawImage(image,0,0,iw,ih,0,dy,dw,dh);
        // Clean noisy pale speckle clusters in the dark-indigo sky around the archway while preserving the golden arch & side icons.
        var cleanBlobs=[
          [width*.16,dy+dh*.25,width*.21,dh*.14,.62],
          [width*.28,dy+dh*.08,width*.26,dh*.09,.54],
          [width*.66,dy+dh*.11,width*.34,dh*.11,.56],
          [width*.14,dy+dh*.62,width*.16,dh*.10,.48]
        ];
        for(var cbi=0;cbi<cleanBlobs.length;cbi++){
          var cb=cleanBlobs[cbi];
          c.save();c.translate(cb[0],cb[1]);c.scale(cb[2],cb[3]);
          var cbg=c.createRadialGradient(0,0,0,0,0,1);
          cbg.addColorStop(0,'rgba(19,18,43,'+cb[4]+')');
          cbg.addColorStop(.58,'rgba(19,18,43,'+(cb[4]*.48).toFixed(3)+')');
          cbg.addColorStop(1,'rgba(19,18,43,0)');
          c.fillStyle=cbg;c.fillRect(-1,-1,2,2);c.restore();
        }
        // Targeted deep-indigo masks strictly outside the golden arch pillars (x<34 / x>105)
        // silencing the right pale quadrilateral blotch, right lower circle motif, and lower-left speckle spray.
        var noiseMasks=[
          [width*.833,dy+dh*.314,width*.064,dh*.044,.97,'17,15,36'],
          [width*.813,dy+dh*.484,width*.054,dh*.042,.97,'20,16,41'],
          [width*.216,dy+dh*.566,width*.029,dh*.034,.97,'19,16,39'],
          [width*.169,dy+dh*.606,width*.072,dh*.064,.96,'19,16,40'],
          [width*.188,dy+dh*.682,width*.054,dh*.045,.96,'21,16,41']
        ];
        for(var nmi=0;nmi<noiseMasks.length;nmi++){
          var nm=noiseMasks[nmi];
          c.save();c.translate(nm[0],nm[1]);c.scale(nm[2],nm[3]);
          var nmg=c.createRadialGradient(0,0,0,0,0,1);
          nmg.addColorStop(0,'rgba('+nm[5]+','+nm[4]+')');
          nmg.addColorStop(.60,'rgba('+nm[5]+','+(nm[4]*.94).toFixed(3)+')');
          nmg.addColorStop(.85,'rgba('+nm[5]+','+(nm[4]*.42).toFixed(3)+')');
          nmg.addColorStop(1,'rgba('+nm[5]+',0)');
          c.fillStyle=nmg;c.fillRect(-1,-1,2,2);c.restore();
        }
        // Soft outer-sky indigo veil quiets grainy paper speckles without dimming the golden archway center.
        c.save();c.translate(width*.5,dy+dh*.50);c.scale(width*.62,dh*.54);
        var skyClean=c.createRadialGradient(0,0,.44,0,0,1);
        skyClean.addColorStop(0,'rgba(16,14,34,0)');
        skyClean.addColorStop(.68,'rgba(16,14,34,.14)');
        skyClean.addColorStop(1,'rgba(16,14,34,.34)');
        c.fillStyle=skyClean;c.fillRect(-1,-1,2,2);c.restore();
        // Crisp champagne-gold four-point starlight accents replacing dusty speckle noise.
        var archStars=[
          [22,63,2.2,.86],[45,54,1.5,.74],[96,55,1.7,.78],
          [118,65,2.4,.88],[16,99,1.4,.68],[123,103,1.6,.72],[108,49,1.25,.66],
          [116,84,1.8,.78],[113.5,119,1.35,.68],[22.5,152,1.65,.74]
        ];
        for(var asi=0;asi<archStars.length;asi++){
          var st=archStars[asi];
          c.save();c.translate(st[0],st[1]);
          var sg=c.createRadialGradient(0,0,0,0,0,st[2]*2.4);
          sg.addColorStop(0,'rgba(255,238,196,'+(st[3]*.36).toFixed(3)+')');
          sg.addColorStop(1,'rgba(255,238,196,0)');
          c.fillStyle=sg;c.fillRect(-st[2]*2.4,-st[2]*2.4,st[2]*4.8,st[2]*4.8);
          c.restore();
          c.fillStyle='rgba(248,228,178,'+st[3]+')';
          star4(st[0],st[1],st[2]);
          c.fillStyle='rgba(255,250,236,'+(st[3]*.85).toFixed(3)+')';
          star4(st[0],st[1],st[2]*.48);
        }
        // Smoothly merge the artwork's lower edge into the deep indigo title lockup zone.
        var fadeTop=Math.max(height*.64,dy+dh-34);
        c.fillStyle=gradient(0,fadeTop,0,dy+dh+4,[[0,'rgba(17,15,34,0)'],[.62,'rgba(17,15,34,.76)'],[1,'rgba(17,15,34,1)']]);
        c.fillRect(0,fadeTop,width,Math.max(0,dy+dh+4-fadeTop));
      } else {
        var sh=iw/packRatio;
        c.drawImage(image,0,(ih-sh)/2,iw,sh,0,0,width,height);
      }
    }
    // Lower dark velvet vignette ensuring crisp readability for hot-stamped gold cover typography.
    c.fillStyle=gradient(0,height*.66,0,height*.90,[[0,'rgba(14,12,26,0)'],[.48,'rgba(14,12,26,.46)'],[1,'rgba(14,12,26,.74)']]);c.fillRect(0,height*.66,width,height*.24);
    // Hot-stamped antique-gold front typography (self-contained inside paint).
    var frontSans='-apple-system, "PingFang SC", "Helvetica Neue", sans-serif';
    var frontSerif='"Songti SC", "STSong", "Noto Serif CJK SC", serif';
    var fcx=width/2;
    c.save();
    c.textAlign='center';c.textBaseline='middle';
    // Top tear-strip micro-label (sits above SEAM=46.5 and flies away when torn).
    c.font='500 6.2px '+frontSans;
    c.fillStyle='rgba(8,6,18,.62)';c.fillText('第一弹 · 9 张角色卡',fcx,35.7);
    c.fillStyle='rgba(232,208,158,.86)';c.fillText('第一弹 · 9 张角色卡',fcx,35);
    // Subtle gold divider above the title lockup.
    c.strokeStyle='rgba(218,184,120,.38)';c.lineWidth=.65;
    c.beginPath();c.moveTo(26,186);c.lineTo(fcx-9,186);c.moveTo(fcx+9,186);c.lineTo(width-26,186);c.stroke();
    c.fillStyle='rgba(226,194,132,.62)';star4(fcx,186,2.5);
    // Embossed antique-gold serif product title.
    var titleText=(series&&series.name)||'每日角色';
    c.font='600 17px '+frontSerif;
    c.fillStyle='rgba(6,4,14,.74)';c.fillText(titleText,fcx,206.1);
    c.fillStyle='rgba(255,244,210,.26)';c.fillText(titleText,fcx,204.65);
    c.fillStyle=gradient(0,196,0,214,[[0,'#f8e6b4'],[.42,'#e2c278'],[.76,'#bc9044'],[1,'#e7ca84']]);
    c.fillText(titleText,fcx,205);
    // Subtitle & bottom blind-bag spec line.
    c.font='400 7.4px '+frontSans;
    c.fillStyle='rgba(6,4,14,.58)';c.fillText('今天先不当自己了',fcx,223.7);
    c.fillStyle='rgba(234,214,174,.90)';c.fillText('今天先不当自己了',fcx,223);
    c.font='400 5.8px '+frontSans;
    c.fillStyle='rgba(206,178,130,.76)';c.fillText('随机抽 1 张 · 当天有效',fcx,238.5);
    c.restore();}
  material(); // Heat-crimped indigo seal bands, pouch shading and embossed gold peanut seal.
  if(!options.materialOnly){
    if(options.sheen!==false){var sheen=c.createRadialGradient(width*.5,height*.5,0,width*.5,height*.5,width*.46);sheen.addColorStop(0,'rgba(255,255,255,.04)');sheen.addColorStop(.52,'rgba(255,255,255,.012)');sheen.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=sheen;c.fillRect(0,0,width,height);}}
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
