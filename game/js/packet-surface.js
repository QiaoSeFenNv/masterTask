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
    c.fillStyle=top?'rgba(222,226,252,.085)':'rgba(184,186,218,.065)';c.fill();
    // Diagonal satin reflection across the flat crimp flange.
    c.beginPath();c.rect(0,y,width,h);
    c.fillStyle=gradient(0,y,width*.72,y+h*2.4,top
      ?[[0,'rgba(255,255,255,0)'],[.24,'rgba(232,236,255,.15)'],[.38,'rgba(255,255,255,.03)'],[.58,'rgba(255,255,255,0)'],[1,'rgba(255,255,255,0)']]
      :[[0,'rgba(255,255,255,0)'],[.46,'rgba(255,255,255,0)'],[.64,'rgba(218,222,248,.09)'],[.80,'rgba(255,255,255,0)'],[1,'rgba(255,255,255,0)']]);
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
    // Continuous cylindrical side roll-off with soft inset foil specular rims (no harsh inner gutter).
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(6,5,14,.38)'],[.032,'rgba(10,9,20,.14)'],[.068,'rgba(255,255,255,.11)'],[.13,'rgba(255,255,255,0)'],[.87,'rgba(255,255,255,0)'],[.932,'rgba(255,255,255,.11)'],[.968,'rgba(10,9,20,.14)'],[1,'rgba(6,5,14,.38)']]);c.fillRect(0,0,width,height);
    // The air-filled bulge: one soft highlight centred slightly above mid-body.
    var belly=c.createRadialGradient(width*.48,height*.40,0,width*.48,height*.40,height*.56);belly.addColorStop(0,'rgba(255,255,255,.16)');belly.addColorStop(.55,'rgba(255,255,255,.04)');belly.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=belly;c.fillRect(0,0,width,height);
    // Broad diagonal satin foil sheen across the inflated pouch body.
    c.fillStyle=gradient(0,topH,width,topH+bodyH*.68,[[0,'rgba(255,255,255,0)'],[.22,'rgba(255,255,255,0)'],[.35,'rgba(235,240,255,.10)'],[.45,'rgba(255,255,255,.035)'],[.58,'rgba(255,255,255,0)'],[.78,'rgba(235,240,255,.055)'],[1,'rgba(255,255,255,0)']]);c.fillRect(0,topH,width,bodyH);
    // Pouch-inflation creases: tight contact shadow + soft elliptical shoulder catch-light where body meets flat seals.
    c.fillStyle=gradient(0,topH,0,topH+13,[[0,'rgba(6,5,16,.34)'],[.32,'rgba(6,5,16,.10)'],[1,'rgba(6,5,16,0)']]);c.fillRect(0,topH,width,13);
    c.save();c.translate(width*.5,topH+11.5);c.scale(width*.48,7.5);
    var topGlow=c.createRadialGradient(0,0,0,0,0,1);topGlow.addColorStop(0,'rgba(244,246,255,.11)');topGlow.addColorStop(.65,'rgba(244,246,255,.04)');topGlow.addColorStop(1,'rgba(244,246,255,0)');
    c.fillStyle=topGlow;c.fillRect(-1,-1,2,2);c.restore();
    c.fillStyle=gradient(0,botY-13,0,botY,[[0,'rgba(6,5,16,0)'],[.68,'rgba(6,5,16,.10)'],[1,'rgba(6,5,16,.36)']]);c.fillRect(0,botY-13,width,13);
    c.save();c.translate(width*.5,botY-14);c.scale(width*.46,6.5);
    var botGlow=c.createRadialGradient(0,0,0,0,0,1);botGlow.addColorStop(0,'rgba(244,246,255,.065)');botGlow.addColorStop(.65,'rgba(244,246,255,.02)');botGlow.addColorStop(1,'rgba(244,246,255,0)');
    c.fillStyle=botGlow;c.fillRect(-1,-1,2,2);c.restore();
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
    if(options.sheen!==false){var sheen=c.createRadialGradient(width*.5,height*.5,0,width*.5,height*.5,width*.46);sheen.addColorStop(0,'rgba(255,255,255,.084)');sheen.addColorStop(.52,'rgba(255,255,255,.024)');sheen.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=sheen;c.fillRect(0,0,width,height);}}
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

  // Align strictly inside the 139px pouch walls for both 149px PAG mouth and 149*scale Canvas mouth.
  var uMin = 6.2, uMax = 153.8, fullSpan = uMax - uMin;
  var uL = dir > 0 ? uMin : uMax - fullSpan * tearP;
  var uR = dir > 0 ? uMin + fullSpan * tearP : uMax;
  var span = uR - uL;
  if (span <= 0.5) { c.restore(); return; }

  // Non-uniform jagged aluminum foil tear teeth (33 asymmetric vertices, sharp snags & micro-notches).
  var rearJag = [
    0, 0.28, -0.46, 0.62, -0.18, -0.54, 0.78, -0.32,
    0.44, -0.72, 0.22, 0.68, -0.48, 0.84, -0.26, -0.62,
    0.58, -0.40, 0.74, -0.66, 0.30, 0.52, -0.78, 0.42,
    -0.24, 0.70, -0.52, 0.36, -0.64, 0.48, -0.28, 0.20, 0
  ];
  var frontJag = [
    0, -0.42, 0.86, -0.94, 0.34, 0.78, -0.82, 0.52,
    -0.96, 0.70, -0.28, -0.84, 0.98, -0.46, 0.62, -0.92,
    0.44, 0.84, -0.76, 0.38, -0.90, 0.88, -0.54, 0.66,
    -0.86, 0.48, -0.34, 0.92, -0.74, 0.58, -0.62, 0.36, 0
  ];
  function sampleJag(arr, normU) {
    var clamped = normU < 0 ? 0 : normU > 1 ? 1 : normU;
    var last = arr.length - 1;
    var pos = clamped * last;
    var idx = Math.floor(pos);
    if (idx >= last) return arr[last];
    return arr[idx] + (arr[idx + 1] - arr[idx]) * (pos - idx);
  }

  var centerBlend = tearP * tearP;
  var peakT = dir > 0 ? (0.36 + 0.14 * centerBlend) : (0.64 - 0.14 * centerBlend);
  var uPeak = uL + span * peakT;
  var lift = open * (0.56 + 0.44 * Math.min(1, tearP / 0.55));
  var seamY = 20.0;
  // Soft, low, pliable rear foil wall (avoids a tall stiff domed metal-lid silhouette).
  var maxBackRise = part === 'back' ? 11.0 : 8.5;
  var rearJagScale = 1.65 * (0.50 + 0.50 * lift);
  var frontJagScale = 2.45;
  var steps = 32;

  function rearTopY(u) {
    var segT = (u - uL) / span;
    var normU = (u - uMin) / fullSpan;
    var sCurve = Math.sin(Math.max(0, Math.min(1, segT)) * Math.PI);
    // Gentle soft foil billow with subtle organic asymmetry rather than a stiff geometric dome.
    var ripple = 1 + 0.14 * Math.sin(normU * 11.4 + 0.7) - 0.09 * Math.cos(normU * 19.2 - 0.4);
    var freeBias = dir > 0 ? (1 - segT) : segT;
    var shoulder = (1 - centerBlend) * 0.24 * Math.sin(Math.min(1, freeBias * 1.35) * Math.PI * 0.5) * Math.min(1, segT * 5) * Math.min(1, (1 - segT) * 5);
    var rise = maxBackRise * lift * Math.min(1.08, (Math.pow(sCurve, 0.85) * 0.92 + shoulder) * ripple);
    var endPinch = Math.min(1, segT * 6, (1 - segT) * 6);
    return seamY - rise + sampleJag(rearJag, normU) * rearJagScale * endPinch;
  }

  function frontBowY(u) {
    if (frontCurl <= 0.001) return 0;
    var segT = Math.max(0, Math.min(1, (u - uL) / span));
    return frontCurl * 22.0 * Math.pow(Math.sin(segT * Math.PI), 0.78);
  }

  function frontTopY(u) {
    var segT = (u - uL) / span;
    var normU = (u - uMin) / fullSpan;
    var endPinch = Math.min(1, segT * 7, (1 - segT) * 7);
    return seamY + frontBowY(u) + sampleJag(frontJag, normU) * frontJagScale * endPinch;
  }

  function frontBotY(u) {
    var segT = (u - uL) / span;
    var normU = (u - uMin) / fullSpan;
    var sCurve = Math.sin(Math.max(0, Math.min(1, segT)) * Math.PI);
    var endPinch = Math.min(1, segT * 7, (1 - segT) * 7);
    // Crisp, thin opaque metallic cut-edge at rest (1.0-2.2u); rolls down into curled inner-foil flap when frontCurl > 0.
    var curlFlap = frontCurl * 15.5 * Math.pow(sCurve, 0.68);
    var thinEdge = (0.95 + 0.95 * sCurve + 0.35 * Math.abs(sampleJag(rearJag, normU))) * (0.65 + 0.35 * lift);
    var jagAmp = frontCurl > 0.05 ? (1.85 + 0.70 * frontCurl) : 1.75;
    return seamY + frontBowY(u) + thinEdge + curlFlap + sampleJag(frontJag, normU) * jagAmp * endPinch;
  }

  // Neutral crinkled aluminum base stops (non-uniform spacing, zero heavy blue tint).
  var silverWallStops = [
    [0.00, '#42454a'],
    [0.05, '#7e8289'],
    [0.14, '#a6aab1'],
    [0.21, '#60646b'],
    [0.36, '#969aa1'],
    [0.44, '#c7cbd0'],
    [0.53, '#686c73'],
    [0.64, '#b6bac0'],
    [0.71, '#585c63'],
    [0.83, '#a1a5ac'],
    [0.93, '#7b7f86'],
    [1.00, '#3e4147'],
  ];
  var silverRimStops = [
    [0.00, '#4a4d53'],
    [0.11, '#9ca0a7'],
    [0.23, '#666a71'],
    [0.41, '#ced2d7'],
    [0.54, '#6f737a'],
    [0.68, '#bec2c8'],
    [0.81, '#5d6168'],
    [0.92, '#999da4'],
    [1.00, '#46494f'],
  ];

  // Deterministic irregular crumpled-foil polygonal facets (non-uniform triangles & quads, no repeating grid).
  // Format: [pts array [x0,y0,x1,y1,...], kind(0=dark crease,1=mid plane,2=bright specular), alpha]
  function paintCrumpledFacets(facets, yShift, yScale) {
    for (var fi = 0; fi < facets.length; fi++) {
      var f = facets[fi];
      var pts = f[0];
      var minX = pts[0], maxX = pts[0];
      for (var pi = 2; pi < pts.length; pi += 2) {
        if (pts[pi] < minX) minX = pts[pi];
        if (pts[pi] > maxX) maxX = pts[pi];
      }
      if (maxX < uL || minX > uR || pts[0] < uL - 2 || pts[0] > uR + 2) continue;
      c.beginPath();
      c.moveTo(pts[0], yShift + pts[1] * yScale);
      for (var pj = 2; pj < pts.length; pj += 2) {
        c.lineTo(pts[pj], yShift + pts[pj + 1] * yScale);
      }
      c.closePath();
      c.fillStyle = f[1] === 2
        ? 'rgba(255,255,255,' + f[2] + ')'
        : f[1] === 1
          ? 'rgba(222,226,232,' + f[2] + ')'
          : 'rgba(24,26,30,' + f[2] + ')';
      c.fill();
    }
  }

  var rearFacets = [
    [[8, 9, 24, 5, 19, 19, 11, 24], 0, 0.36],
    [[19, 19, 31, 8, 37, 16, 25, 29], 1, 0.38],
    [[28, 7, 34, 6, 27, 23, 24, 21], 2, 0.64],
    [[34, 14, 49, 6, 56, 17, 42, 26], 0, 0.44],
    [[47, 5, 59, 9, 53, 21], 2, 0.56],
    [[55, 17, 72, 11, 67, 27, 51, 31], 1, 0.34],
    [[64, 7, 79, 12, 74, 24, 61, 18], 0, 0.46],
    [[74, 9, 82, 8, 86, 22, 79, 25], 2, 0.72],
    [[82, 19, 98, 10, 104, 24, 89, 33], 0, 0.40],
    [[93, 6, 108, 11, 99, 21], 1, 0.42],
    [[105, 8, 111, 10, 103, 26, 99, 24], 2, 0.66],
    [[109, 16, 126, 8, 131, 21, 115, 29], 0, 0.42],
    [[123, 6, 137, 12, 129, 23], 1, 0.36],
    [[131, 11, 138, 10, 135, 24, 129, 21], 2, 0.58],
    [[136, 14, 152, 9, 149, 27, 135, 30], 0, 0.38],
    // Deeper open-sleeve irregular crumpled facets visible when front wall curls down
    [[14, 23, 33, 20, 29, 38, 16, 41], 1, 0.30],
    [[31, 26, 47, 22, 54, 39, 37, 44], 0, 0.42],
    [[48, 25, 57, 23, 63, 40, 52, 38], 2, 0.48],
    [[61, 24, 78, 28, 72, 46, 56, 41], 0, 0.46],
    [[76, 25, 92, 21, 88, 39, 73, 42], 1, 0.34],
    [[89, 27, 101, 24, 96, 43, 86, 39], 2, 0.52],
    [[99, 24, 118, 27, 112, 45, 97, 40], 0, 0.44],
    [[116, 23, 134, 28, 127, 43, 112, 38], 1, 0.32],
    [[131, 25, 146, 22, 142, 40, 129, 43], 0, 0.40],
  ];

  // Irregular broken short crease hairlines (non-parallel, varying lengths & angles, no grid).
  var rearCreases = [
    [22, 10, 17, 22],
    [39, 13, 48, 23],
    [66, 9, 60, 20],
    [83, 11, 91, 25],
    [108, 10, 101, 24],
    [127, 12, 135, 22],
    [45, 27, 55, 38],
    [95, 26, 87, 39],
    [122, 27, 130, 38],
  ];

  var deepCtrlY = seamY + (16.5 + 24.0 * frontCurl) * lift;

  // 1. Soft pliable crumpled-aluminum rear inner wall & open-cylinder sleeve cavity
  if (part === 'back' || part === 'full') {
    var topMinY = seamY - maxBackRise * lift - 2.5;
    var fillBotY = part === 'back' ? deepCtrlY + 4 : seamY + 7.5 * lift;
    c.save();
    c.beginPath();
    c.moveTo(uL, seamY + 0.3);
    for (var ri = 1; ri < steps; ri++) {
      var ru = uL + (span * ri) / steps;
      c.lineTo(ru, rearTopY(ru));
    }
    c.lineTo(uR, seamY + 0.3);
    if (part === 'back') {
      c.lineTo(uR, seamY + 2.0 + frontCurl * 10.0);
      quadTo(uPeak, deepCtrlY, uL, seamY + 2.0 + frontCurl * 10.0);
    } else {
      quadTo(uPeak, seamY + 5.2 * lift, uL, seamY + 0.3);
    }
    c.closePath();
    c.fillStyle = linGrad(uMin, 0, uMax, 0, silverWallStops, '#888c93');
    c.fill();
    c.clip();

    // Soft cylindrical pouch depth gradient: lit supple silver wall dropping softly into hollow sleeve.
    c.fillStyle = linGrad(0, topMinY, 0, fillBotY, [
      [0.00, 'rgba(244,246,249,0.14)'],
      [0.24, 'rgba(138,142,149,0.06)'],
      [0.54, 'rgba(34,36,41,0.22)'],
      [0.80, 'rgba(18,20,24,0.52)'],
      [1.00, 'rgba(10,11,15,0.82)'],
    ], 'rgba(24,26,30,0.34)');
    c.fillRect(uMin - 2, topMinY - 2, fullSpan + 4, fillBotY - topMinY + 6);

    // Randomized irregular crumpled aluminum foil facets.
    paintCrumpledFacets(rearFacets, 0, 1);

    // Subtle short broken irregular crease ridges (no repeating stripes or horizontal grid).
    for (var li = 0; li < rearCreases.length; li++) {
      var cl = rearCreases[li];
      if (Math.max(cl[0], cl[2]) < uL - 2 || Math.min(cl[0], cl[2]) > uR + 2) continue;
      if (cl[1] > fillBotY && cl[3] > fillBotY) continue;
      c.beginPath();
      c.moveTo(cl[0], cl[1]);
      c.lineTo(cl[2], cl[3]);
      c.strokeStyle = 'rgba(22,24,28,0.42)';
      c.lineWidth = 0.85;
      c.stroke();

      c.beginPath();
      c.moveTo(cl[0] + 1.0, cl[1] - 0.3);
      c.lineTo(cl[2] + 1.0, cl[3] - 0.3);
      c.strokeStyle = 'rgba(255,255,255,0.40)';
      c.lineWidth = 0.65;
      c.stroke();
    }

    // Soft left & right side-weld gusset inward curl shadows (reads as pliable hollow foil sleeve).
    c.fillStyle = linGrad(uMin, 0, uMin + 20, 0, [
      [0.00, 'rgba(16,18,22,0.62)'],
      [0.45, 'rgba(22,24,28,0.22)'],
      [1.00, 'rgba(22,24,28,0)'],
    ], 'rgba(18,20,24,0.30)');
    c.fillRect(uMin - 1, topMinY - 2, 21, fillBotY - topMinY + 6);
    c.fillStyle = linGrad(uMax - 20, 0, uMax, 0, [
      [0.00, 'rgba(22,24,28,0)'],
      [0.55, 'rgba(22,24,28,0.22)'],
      [1.00, 'rgba(16,18,22,0.62)'],
    ], 'rgba(18,20,24,0.30)');
    c.fillRect(uMax - 20, topMinY - 2, 21, fillBotY - topMinY + 6);

    // Subtle stacked card edges nestled inside the foil throat before extraction begins.
    if (showCardEdge) {
      var cardL = Math.max(uL + 4, 24);
      var cardR = Math.min(uR - 4, 136);
      if (cardR > cardL + 6) {
        for (var k = 2; k >= 0; k--) {
          var cy = 18.2 + k * 1.15;
          var inset = k * 0.9;
          c.fillStyle = k === 0 ? 'rgba(226,224,218,0.52)' : k === 1 ? 'rgba(182,180,176,0.32)' : 'rgba(146,144,142,0.20)';
          c.fillRect(cardL + inset, cy, Math.max(0, cardR - cardL - inset * 2), 0.72);
        }
      }
    }
    c.restore();

    // Delicate pliable rear foil edge (thin soft shadow + fine foil glint — never a heavy metal-lid rim).
    c.beginPath();
    c.moveTo(uL, seamY);
    for (var bi2 = 1; bi2 < steps; bi2++) {
      var bu = uL + (span * bi2) / steps;
      c.lineTo(bu, rearTopY(bu) - 0.35);
    }
    c.lineTo(uR, seamY);
    c.strokeStyle = 'rgba(42,45,50,0.44)';
    c.lineWidth = 0.80;
    c.stroke();

    c.beginPath();
    c.moveTo(uL, seamY + 0.15);
    for (var bi3 = 1; bi3 < steps; bi3++) {
      var bu3 = uL + (span * bi3) / steps;
      c.lineTo(bu3, rearTopY(bu3) + 0.30);
    }
    c.lineTo(uR, seamY + 0.15);
    c.strokeStyle = 'rgba(234,237,242,0.72)';
    c.lineWidth = 0.65;
    c.stroke();
  }

  // 2. Front sharp jagged torn foil edge & downward-curling open-cylinder silver inner lip
  if (part === 'front' || part === 'full') {
    var curlShadowW = frontCurl > 0.02 ? (2.2 + 3.4 * frontCurl) : 1.5;
    // Tight contact shadow directly beneath the jagged front foil edge (deepens when curling down over pouch front).
    c.beginPath();
    c.moveTo(uL, seamY + 0.8);
    for (var si = 1; si < steps; si++) {
      var su = uL + (span * si) / steps;
      c.lineTo(su, frontBotY(su) + (0.75 + 1.8 * frontCurl));
    }
    c.lineTo(uR, seamY + 0.8);
    c.strokeStyle = frontCurl > 0.05 ? 'rgba(6,8,14,0.68)' : 'rgba(8,9,14,0.72)';
    c.lineWidth = curlShadowW;
    c.stroke();

    // Opaque metallic jagged torn edge (at frontCurl=0) expanding smoothly into downward-rolled crumpled-silver lip (at frontCurl>0).
    c.save();
    c.beginPath();
    c.moveTo(uL, seamY - 0.1);
    for (var fi = 1; fi < steps; fi++) {
      var fu = uL + (span * fi) / steps;
      c.lineTo(fu, frontTopY(fu));
    }
    c.lineTo(uR, seamY - 0.1);
    c.lineTo(uR, seamY + 0.7);
    for (var fi2 = steps - 1; fi2 >= 1; fi2--) {
      var fu2 = uL + (span * fi2) / steps;
      c.lineTo(fu2, frontBotY(fu2));
    }
    c.lineTo(uL, seamY + 0.7);
    c.closePath();
    c.fillStyle = linGrad(uMin, 0, uMax, 0, silverRimStops, '#9a9ea5');
    c.fill();
    c.clip();

    var lipMinY = seamY - 3.5;
    var lipMaxY = seamY + 22.0 * frontCurl + 15.5 * frontCurl + 6.0;
    if (frontCurl > 0.04) {
      // Curled-down front wall cylindrical roll shading (bright bend crest -> crumpled silver face -> dark underside).
      c.fillStyle = linGrad(0, seamY, 0, lipMaxY, [
        [0.00, 'rgba(28,30,36,0.34)'],
        [0.24, 'rgba(255,255,255,0.34)'],
        [0.58, 'rgba(130,134,142,0.12)'],
        [0.86, 'rgba(26,28,34,0.38)'],
        [1.00, 'rgba(16,18,22,0.58)'],
      ], 'rgba(180,184,190,0.22)');
      c.fillRect(uMin - 1, lipMinY, fullSpan + 2, lipMaxY - lipMinY + 2);
    }

    // Irregular crumpled aluminum polygonal facets along the jagged lip / downward-curled front flap.
    var lipFacets = [
      [[15, 0, 27, -1, 21, 9, 13, 8], 0, 0.44],
      [[25, -1, 35, 1, 30, 10, 21, 8], 2, 0.72],
      [[38, 1, 52, -2, 46, 11, 35, 9], 0, 0.46],
      [[50, -1, 61, 1, 57, 10, 48, 8], 1, 0.40],
      [[60, 0, 66, -1, 63, 10, 58, 9], 2, 0.78],
      [[70, -1, 85, 2, 79, 11, 67, 9], 0, 0.48],
      [[83, 0, 93, -2, 90, 10, 81, 9], 2, 0.74],
      [[96, 1, 111, -1, 106, 11, 93, 9], 0, 0.44],
      [[109, -1, 119, 1, 114, 10, 106, 8], 1, 0.38],
      [[118, 0, 124, -2, 121, 10, 115, 9], 2, 0.70],
      [[127, -1, 141, 1, 136, 11, 124, 9], 0, 0.42],
      [[139, 0, 147, -1, 144, 9, 136, 8], 2, 0.62],
    ];
    var facetScale = 0.52 + 2.8 * frontCurl;
    var facetBaseY = seamY - 1.2 + frontCurl * 10.5;
    paintCrumpledFacets(lipFacets, facetBaseY, facetScale);
    c.restore();

    // Crisp inner throat rim shadow along the jagged upper edge.
    c.beginPath();
    c.moveTo(uL, seamY - 0.2);
    for (var ti = 1; ti < steps; ti++) {
      var tu = uL + (span * ti) / steps;
      c.lineTo(tu, frontTopY(tu) - 0.35);
    }
    c.lineTo(uR, seamY - 0.2);
    c.strokeStyle = 'rgba(18,20,24,0.68)';
    c.lineWidth = 0.90;
    c.stroke();

    // Crisp bright opaque neutral-silver jagged cut-edge highlight tracing every tooth.
    c.beginPath();
    c.moveTo(uL, seamY + 0.1);
    for (var hi = 1; hi < steps; hi++) {
      var hu = uL + (span * hi) / steps;
      c.lineTo(hu, frontCurl > 0.15 ? frontBotY(hu) - 0.35 : frontTopY(hu) + 0.35);
    }
    c.lineTo(uR, seamY + 0.1);
    c.strokeStyle = 'rgba(244,246,248,0.92)';
    c.lineWidth = 0.90;
    c.stroke();

    // Soft metallic bend highlight along the top curve when front wall curls down like an open cylinder.
    if (frontCurl > 0.08) {
      c.beginPath();
      c.moveTo(uL, seamY + 0.2);
      for (var ci2 = 1; ci2 < steps; ci2++) {
        var cu2 = uL + (span * ci2) / steps;
        c.lineTo(cu2, frontTopY(cu2) + 1.2 * frontCurl);
      }
      c.lineTo(uR, seamY + 0.2);
      c.strokeStyle = 'rgba(250,252,255,' + (0.55 * frontCurl).toFixed(3) + ')';
      c.lineWidth = 0.85;
      c.stroke();
    }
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
