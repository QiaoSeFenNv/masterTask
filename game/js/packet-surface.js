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

  // Organic irregular jagged aluminum foil tear profiles (0 at pouch side welds, asymmetric foil snags).
  var rearJag = [0, 0.42, -0.58, 0.85, -0.30, 0.62, -0.82, 0.48, -0.22, 0.94, -0.54, 0.36, -0.78, 0.72, -0.40, 0.65, -0.52, 0.32, 0];
  var frontJag = [0, -0.34, 0.64, -0.76, 0.45, -0.52, 0.88, -0.38, 0.68, -0.86, 0.32, -0.60, 0.82, -0.44, 0.56, -0.72, 0.40, -0.28, 0];
  function sampleJag(arr, normU) {
    var clamped = normU < 0 ? 0 : normU > 1 ? 1 : normU;
    var last = arr.length - 1;
    var pos = clamped * last;
    var idx = Math.floor(pos);
    if (idx >= last) return arr[last];
    return arr[idx] + (arr[idx + 1] - arr[idx]) * (pos - idx);
  }

  var centerBlend = tearP * tearP;
  var peakT = dir > 0 ? (0.34 + 0.16 * centerBlend) : (0.66 - 0.16 * centerBlend);
  var uPeak = uL + span * peakT;
  var lift = open * (0.56 + 0.44 * Math.min(1, tearP / 0.55));
  var seamY = 20.0;
  var maxBackRise = part === 'back' ? 21.5 : 17.0;
  var jagScale = 1.85 * (0.45 + 0.55 * lift);

  function rearTopY(u) {
    var segT = (u - uL) / span;
    var normU = (u - uMin) / fullSpan;
    // Broad shouldered pouch opening: stays tall across left/right quarters instead of pinching flat.
    var sCurve = Math.sin(Math.max(0, Math.min(1, segT)) * Math.PI);
    var broad = Math.pow(sCurve, 0.55);
    // Asymmetric peel bias toward the already-torn free end during partial drag.
    var freeBias = dir > 0 ? (1 - segT) : segT;
    var shoulder = (1 - centerBlend) * 0.28 * Math.sin(Math.min(1, freeBias * 1.35) * Math.PI * 0.5) * Math.min(1, segT * 5) * Math.min(1, (1 - segT) * 5);
    var rise = maxBackRise * lift * Math.min(1.06, broad + shoulder);
    var endPinch = Math.min(1, segT * 6, (1 - segT) * 6);
    var jag = sampleJag(rearJag, normU) * jagScale * endPinch;
    return seamY - rise + jag;
  }

  function frontTopY(u) {
    var segT = (u - uL) / span;
    var normU = (u - uMin) / fullSpan;
    var endPinch = Math.min(1, segT * 6, (1 - segT) * 6);
    return seamY - 0.5 * lift + sampleJag(frontJag, normU) * (1.65 * endPinch);
  }

  function frontBotY(u) {
    var segT = (u - uL) / span;
    var sCurve = Math.sin(Math.max(0, Math.min(1, segT)) * Math.PI);
    var thick = (3.4 + 2.8 * Math.pow(sCurve, 0.65)) * lift;
    var normU = (u - uMin) / fullSpan;
    var endPinch = Math.min(1, segT * 5, (1 - segT) * 5);
    return seamY + thick + sampleJag(frontJag, normU) * (0.55 * endPinch);
  }

  // Neutral medium-gray crinkled aluminum foil stops (drastically reduced blue tint, crisp dark creases).
  var silverWallStops = [
    [0.00, '#3a3d42'],
    [0.07, '#7d8188'],
    [0.15, '#a4a8af'],
    [0.24, '#565a61'],
    [0.33, '#8e9299'],
    [0.43, '#c6cacf'],
    [0.50, '#5e6269'],
    [0.59, '#b5b9bf'],
    [0.69, '#4f535a'],
    [0.79, '#9ea2a9'],
    [0.91, '#797d84'],
    [1.00, '#36393e'],
  ];
  var silverRimStops = [
    [0.00, '#46494f'],
    [0.12, '#9a9ea5'],
    [0.25, '#61656c'],
    [0.39, '#ced2d7'],
    [0.51, '#6d7178'],
    [0.65, '#bfc3c9'],
    [0.78, '#585c63'],
    [0.90, '#9b9fa6'],
    [1.00, '#42454b'],
  ];

  var steps = 24;
  var deepCtrlY = seamY + 15.0 * lift;

  // 1. Rear neutral-silver crinkled aluminum foil inner wall & dark neutral cavity depth
  if (part === 'back' || part === 'full') {
    var topMinY = seamY - maxBackRise * lift - 3;
    var fillBotY = part === 'back' ? seamY + 15.5 * lift : seamY + 6.5 * lift;
    c.save();
    c.beginPath();
    c.moveTo(uL, seamY + 0.3);
    for (var ri = 1; ri < steps; ri++) {
      var ru = uL + (span * ri) / steps;
      c.lineTo(ru, rearTopY(ru));
    }
    c.lineTo(uR, seamY + 0.3);
    if (part === 'back') {
      c.lineTo(uR, seamY + 1.0);
      quadTo(uPeak, deepCtrlY, uL, seamY + 1.0);
    } else {
      quadTo(uPeak, seamY + 5.2 * lift, uL, seamY + 0.3);
    }
    c.closePath();
    c.fillStyle = linGrad(uMin, 0, uMax, 0, silverWallStops, '#868a91');
    c.fill();
    c.clip();

    // Vertical 3D pouch depth: readable neutral-silver rear wall dropping into deep dark charcoal interior cavity (zero blue glow).
    c.fillStyle = linGrad(0, topMinY, 0, seamY + 10, [
      [0.00, 'rgba(245,247,250,0.16)'],
      [0.28, 'rgba(130,134,142,0.06)'],
      [0.56, 'rgba(32,34,38,0.28)'],
      [0.78, 'rgba(18,20,24,0.64)'],
      [1.00, 'rgba(10,11,14,0.88)'],
    ], 'rgba(24,26,30,0.38)');
    c.fillRect(uMin - 2, topMinY - 2, fullSpan + 4, fillBotY - topMinY + 6);

    // Crinkled aluminum foil facets: irregular paired dark charcoal fold creases + sharp white specular streaks.
    var crinkles = [
      [16, 26, -4, 24, -4.5, 0.44, 0],
      [25, 31, -4, 24, -4.5, 0.42, 1],
      [31, 34.5, -4, 24, -4.5, 0.76, 2],
      [40, 49, -4, 24, 3.8, 0.48, 0],
      [48, 57, -4, 24, 3.8, 0.36, 1],
      [56, 59.5, -4, 24, 3.8, 0.80, 2],
      [66, 76, -4, 24, -5.2, 0.50, 0],
      [75, 83, -4, 24, -5.2, 0.38, 1],
      [84, 87.2, -4, 24, -5.2, 0.74, 2],
      [94, 104, -4, 24, 4.4, 0.46, 0],
      [103, 112, -4, 24, 4.4, 0.40, 1],
      [113, 116.2, -4, 24, 4.4, 0.78, 2],
      [123, 133, -4, 24, -4.0, 0.46, 0],
      [132, 140, -4, 24, -4.0, 0.36, 1],
    ];
    for (var ci = 0; ci < crinkles.length; ci++) {
      var cr = crinkles[ci];
      if (cr[1] + Math.max(0, cr[4]) < uL - 2 || cr[0] + Math.min(0, cr[4]) > uR + 2) continue;
      c.beginPath();
      c.moveTo(cr[0], cr[2]);
      c.lineTo(cr[1], cr[2]);
      c.lineTo(cr[1] + cr[4], cr[3]);
      c.lineTo(cr[0] + cr[4], cr[3]);
      c.closePath();
      c.fillStyle = cr[6] === 2
        ? 'rgba(255,255,255,' + cr[5] + ')'
        : cr[6] === 1
          ? 'rgba(232,235,240,' + cr[5] + ')'
          : 'rgba(24,26,30,' + cr[5] + ')';
      c.fill();
    }

    // Crisp diagonal fold crease hairlines (dark valley + bright ridge) for realistic foil crinkle relief.
    var creaseLines = [
      [28, -2, 23, 21],
      [52, -3, 57, 21],
      [79, -3, 73, 22],
      [107, -3, 112, 21],
      [131, -2, 126, 21],
    ];
    for (var li = 0; li < creaseLines.length; li++) {
      var cl = creaseLines[li];
      if (Math.max(cl[0], cl[2]) < uL - 2 || Math.min(cl[0], cl[2]) > uR + 2) continue;
      c.beginPath();
      c.moveTo(cl[0], cl[1]);
      c.lineTo(cl[2], cl[3]);
      c.strokeStyle = 'rgba(20,22,26,0.50)';
      c.lineWidth = 1.05;
      c.stroke();

      c.beginPath();
      c.moveTo(cl[0] + 1.2, cl[1]);
      c.lineTo(cl[2] + 1.2, cl[3]);
      c.strokeStyle = 'rgba(255,255,255,0.46)';
      c.lineWidth = 0.75;
      c.stroke();
    }

    // Fine brushed aluminum horizontal grain & curved foil tension ripples.
    for (var bi = 0; bi < 6; bi++) {
      var by = topMinY + 3.2 + bi * 3.6;
      c.beginPath();
      c.moveTo(uL + 2, by + 2.4);
      quadTo(uPeak, by - 2.2 * lift, uR - 2, by + 2.4);
      c.strokeStyle = bi % 2 === 0 ? 'rgba(255,255,255,0.20)' : 'rgba(24,26,30,0.24)';
      c.lineWidth = bi % 2 === 0 ? 0.65 : 0.75;
      c.stroke();
    }

    // Left & right side-weld gusset pinch shadows (neutral charcoal for real hollow pouch thickness).
    c.fillStyle = linGrad(uMin, 0, uMin + 17, 0, [
      [0.00, 'rgba(14,16,20,0.68)'],
      [0.42, 'rgba(20,22,26,0.26)'],
      [1.00, 'rgba(20,22,26,0)'],
    ], 'rgba(16,18,22,0.34)');
    c.fillRect(uMin - 1, topMinY - 2, 19, fillBotY - topMinY + 6);
    c.fillStyle = linGrad(uMax - 17, 0, uMax, 0, [
      [0.00, 'rgba(20,22,26,0)'],
      [0.58, 'rgba(20,22,26,0.26)'],
      [1.00, 'rgba(14,16,20,0.68)'],
    ], 'rgba(16,18,22,0.34)');
    c.fillRect(uMax - 18, topMinY - 2, 19, fillBotY - topMinY + 6);

    // Subtle stacked card edges resting inside the dark neutral cavity throat before cards extract.
    if (showCardEdge) {
      var cardL = Math.max(uL + 4, 24);
      var cardR = Math.min(uR - 4, 136);
      if (cardR > cardL + 6) {
        for (var k = 2; k >= 0; k--) {
          var cy = 17.8 + k * 1.15;
          var inset = k * 0.9;
          c.fillStyle = k === 0 ? 'rgba(226,224,218,0.48)' : k === 1 ? 'rgba(182,180,176,0.30)' : 'rgba(146,144,142,0.18)';
          c.fillRect(cardL + inset, cy, Math.max(0, cardR - cardL - inset * 2), 0.72);
        }
      }
    }
    c.restore();

    // Outer dark laminate polymer backing along the rear jagged cut edge (separates cleanly from white page bg).
    c.beginPath();
    c.moveTo(uL, seamY - 0.2);
    for (var bi2 = 1; bi2 < steps; bi2++) {
      var bu = uL + (span * bi2) / steps;
      c.lineTo(bu, rearTopY(bu) - 0.85);
    }
    c.lineTo(uR, seamY - 0.2);
    c.strokeStyle = 'rgba(30,30,42,0.86)';
    c.lineWidth = 1.65;
    c.stroke();

    // Bright neutral metallic silver inner cut-edge highlight along the jagged rear rim.
    c.beginPath();
    c.moveTo(uL, seamY + 0.15);
    for (var bi3 = 1; bi3 < steps; bi3++) {
      var bu3 = uL + (span * bi3) / steps;
      c.lineTo(bu3, rearTopY(bu3) + 0.3);
    }
    c.lineTo(uR, seamY + 0.15);
    c.strokeStyle = 'rgba(238,240,244,0.92)';
    c.lineWidth = 1.0;
    c.stroke();
  }

  // 2. Front irregular jagged torn foil lip & exposed silver inner-layer thickness edge (flush along seamY=20)
  if (part === 'front' || part === 'full') {
    // Deep contact shadow beneath the front torn lip so foil thickness pops against dark indigo pouch exterior.
    c.beginPath();
    c.moveTo(uL, seamY + 1.0);
    for (var si = 1; si < steps; si++) {
      var su = uL + (span * si) / steps;
      c.lineTo(su, frontBotY(su) + 1.35);
    }
    c.lineTo(uR, seamY + 1.0);
    c.strokeStyle = 'rgba(8,9,14,0.74)';
    c.lineWidth = 2.6;
    c.stroke();

    // Exposed silver aluminum inner-layer thickness lip with irregular jagged upper torn contour.
    c.save();
    c.beginPath();
    c.moveTo(uL, seamY - 0.2);
    for (var fi = 1; fi < steps; fi++) {
      var fu = uL + (span * fi) / steps;
      c.lineTo(fu, frontTopY(fu));
    }
    c.lineTo(uR, seamY - 0.2);
    c.lineTo(uR, seamY + 0.8);
    for (var fi2 = steps - 1; fi2 >= 1; fi2--) {
      var fu2 = uL + (span * fi2) / steps;
      c.lineTo(fu2, frontBotY(fu2));
    }
    c.lineTo(uL, seamY + 0.8);
    c.closePath();
    c.fillStyle = linGrad(uMin, 0, uMax, 0, silverRimStops, '#9a9ea5');
    c.fill();
    c.clip();

    // Vertical metallic micro-bevel across the torn silver thickness band (dark throat -> bright crest -> dark underside).
    c.fillStyle = linGrad(0, seamY - 2.2, 0, seamY + 7.2 * lift, [
      [0.00, 'rgba(22,24,28,0.52)'],
      [0.32, 'rgba(255,255,255,0.52)'],
      [0.64, 'rgba(130,134,142,0.16)'],
      [1.00, 'rgba(20,22,26,0.54)'],
    ], 'rgba(255,255,255,0.22)');
    c.fillRect(uMin - 1, seamY - 3.0, fullSpan + 2, 12.0);

    // Irregular crinkle creases & crisp white specular streaks along the front torn silver lip.
    var lipFacets = [
      [22, 28, 0.42, 0],
      [34, 41, 0.72, 1],
      [54, 62, 0.46, 0],
      [68, 74, 0.78, 1],
      [88, 96, 0.44, 0],
      [101, 109, 0.74, 1],
      [122, 130, 0.42, 0],
      [133, 139, 0.68, 1],
    ];
    for (var lfi = 0; lfi < lipFacets.length; lfi++) {
      var lf = lipFacets[lfi];
      if (lf[1] < uL || lf[0] - 2.4 > uR) continue;
      c.beginPath();
      c.moveTo(lf[0], seamY - 3);
      c.lineTo(lf[1], seamY - 3);
      c.lineTo(lf[1] - 2.4, seamY + 8);
      c.lineTo(lf[0] - 2.4, seamY + 8);
      c.closePath();
      c.fillStyle = lf[3] ? 'rgba(255,255,255,' + lf[2] + ')' : 'rgba(26,28,32,' + lf[2] + ')';
      c.fill();
    }
    c.restore();

    // Inner cavity rim shadow along the very top of the front jagged lip.
    c.beginPath();
    c.moveTo(uL, seamY - 0.3);
    for (var ti = 1; ti < steps; ti++) {
      var tu = uL + (span * ti) / steps;
      c.lineTo(tu, frontTopY(tu) - 0.55);
    }
    c.lineTo(uR, seamY - 0.3);
    c.strokeStyle = 'rgba(18,20,24,0.62)';
    c.lineWidth = 1.05;
    c.stroke();

    // Crisp bright neutral-silver jagged cut-edge ridge highlight.
    c.beginPath();
    c.moveTo(uL, seamY + 0.15);
    for (var hi = 1; hi < steps; hi++) {
      var hu = uL + (span * hi) / steps;
      c.lineTo(hu, frontTopY(hu) + 0.65);
    }
    c.lineTo(uR, seamY + 0.15);
    c.strokeStyle = 'rgba(244,246,248,0.92)';
    c.lineWidth = 0.95;
    c.stroke();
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
