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
    // Flat heat-crimped matte obsidian aluminum seal bands aligned with the side profile:
    // 8% top (0–22.24), 10% bottom (250.2–278), with crisp vertical crimp ribs,
    // restrained satin metallic glint, inner press groove and a subtle 1px pewter seal hairline.
    var h=height*(top?.08:.10),y=top?0:height-h;
    var stops=top
      ?[[0,'rgba(44,46,52,.94)'],[.14,'rgba(30,31,36,.94)'],[.56,'rgba(22,23,27,.95)'],[.86,'rgba(16,17,20,.96)'],[1,'rgba(11,12,15,.98)']]
      :[[0,'rgba(24,25,29,.96)'],[.16,'rgba(28,29,34,.95)'],[.58,'rgba(18,19,23,.96)'],[.90,'rgba(12,13,16,.97)'],[1,'rgba(8,9,11,.98)']];
    c.fillStyle=gradient(0,y,0,y+h,stops);c.fillRect(0,y,width,h);
    // Fine vertical heat-crimp embossing (batched into two paths, zero 1px-high fillRects).
    var cy0=top?y+2.2:y+3.6,ch=h-5.8,x;
    c.beginPath();
    for(x=2.5;x<width-2.5;x+=3.5)c.rect(x,cy0,1.1,ch);
    c.fillStyle=top?'rgba(2,2,4,.42)':'rgba(2,2,4,.46)';c.fill();
    c.beginPath();
    for(x=3.6;x<width-2.5;x+=3.5)c.rect(x,cy0,1.0,ch);
    c.fillStyle=top?'rgba(196,202,212,.085)':'rgba(182,188,198,.065)';c.fill();
    // Restrained matte-anodized diagonal glint across the flat crimp flange (no plastic gloss).
    c.beginPath();c.rect(0,y,width,h);
    c.fillStyle=gradient(0,y,width*.72,y+h*2.4,top
      ?[[0,'rgba(255,255,255,0)'],[.24,'rgba(218,224,234,.085)'],[.38,'rgba(255,255,255,.02)'],[.56,'rgba(4,4,8,.08)'],[.74,'rgba(206,212,222,.045)'],[1,'rgba(255,255,255,0)']]
      :[[0,'rgba(255,255,255,0)'],[.46,'rgba(255,255,255,0)'],[.64,'rgba(206,212,222,.06)'],[.80,'rgba(255,255,255,0)'],[1,'rgba(255,255,255,0)']]);
    c.fill();
    // Side edge falloff on the seal band to match the pouch wrap.
    c.beginPath();c.rect(0,y,width,h);
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(3,3,5,.36)'],[.07,'rgba(3,3,5,.08)'],[.15,'rgba(3,3,5,0)'],[.85,'rgba(3,3,5,0)'],[.93,'rgba(3,3,5,.08)'],[1,'rgba(3,3,5,.36)']]);
    c.fill();
    // Outer cut-edge bevel and inner heat-press recess groove.
    c.beginPath();c.rect(0,top?0:height-1.4,width,1.4);
    c.fillStyle=top?'rgba(196,202,214,.14)':'rgba(2,2,4,.55)';c.fill();
    c.beginPath();c.rect(0,top?y+h-2.4:y+1,width,1.4);
    c.fillStyle=top?'rgba(3,3,6,.56)':'rgba(3,3,6,.54)';c.fill();
    // Clean 1px matte cold-pewter foil hairline at the inner edge of each seal.
    c.fillStyle=top?'rgba(154,160,170,.38)':'rgba(142,148,158,.32)';
    c.fillRect(0,top?y+h-1:y,width,1);
  }
  function star4(cx,cy,r) {
    // Minimal four-pointed archival mark: two thin diamonds crossed.
    c.beginPath();
    c.moveTo(cx,cy-r);c.lineTo(cx+r*.24,cy-r*.24);c.lineTo(cx+r,cy);
    c.lineTo(cx+r*.24,cy+r*.24);c.lineTo(cx,cy+r);c.lineTo(cx-r*.24,cy+r*.24);
    c.lineTo(cx-r,cy);c.lineTo(cx-r*.24,cy-r*.24);c.closePath();c.fill();
  }
  function pouchRim() {
    // Delicate matte pewter inner edge bevel so the dark foil silhouette separates cleanly.
    c.save();face();
    c.strokeStyle=gradient(0,0,0,height,[[0,'rgba(210,216,226,.16)'],[.45,'rgba(186,192,204,.07)'],[1,'rgba(156,162,174,.05)']]);
    c.lineWidth=1.1;c.stroke();c.restore();
  }
  function material() {
    var topH=height*.08,botY=height*.90,bodyH=botY-topH;
    // Subtle cylindrical side-edge wrap shading only at extreme margins (never dims 049 artwork center).
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(2,2,4,.30)'],[.032,'rgba(2,2,4,.10)'],[.075,'rgba(2,2,4,0)'],[.925,'rgba(2,2,4,0)'],[.968,'rgba(2,2,4,.10)'],[1,'rgba(2,2,4,.30)']]);c.fillRect(0,0,width,height);
    // Whisper-subtle matte aluminum localized satin sheen & soft rim catch (restrained, zero plastic glare).
    c.fillStyle=gradient(0,topH,width,topH+bodyH*.78,[[0,'rgba(255,255,255,0)'],[.30,'rgba(255,255,255,0)'],[.44,'rgba(214,220,232,.034)'],[.55,'rgba(255,255,255,0)'],[1,'rgba(255,255,255,0)']]);c.fillRect(0,topH,width,bodyH);
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(255,255,255,0)'],[.025,'rgba(206,212,224,.032)'],[.065,'rgba(255,255,255,0)'],[.935,'rgba(255,255,255,0)'],[.975,'rgba(206,212,224,.032)'],[1,'rgba(255,255,255,0)']]);c.fillRect(0,topH,width,bodyH);
    // Tight contact shadows where pouch body meets the flat top and bottom heat seals (clear of bottom text).
    c.fillStyle=gradient(0,topH,0,topH+6,[[0,'rgba(2,2,4,.24)'],[.45,'rgba(2,2,4,.07)'],[1,'rgba(2,2,4,0)']]);c.fillRect(0,topH,width,6);
    c.fillStyle=gradient(0,botY-4.5,0,botY,[[0,'rgba(2,2,4,0)'],[.55,'rgba(2,2,4,.06)'],[1,'rgba(2,2,4,.20)']]);c.fillRect(0,botY-4.5,width,4.5);
    seal(true);seal(false);pouchRim();
  }
  c.save();c.translate(rect.x,rect.y);c.scale(rect.w/width,rect.h/height);
  if(options.shadow!==false){c.save();c.translate(width/2,height*.56+6);c.scale(.70,1.05);var shadow=c.createRadialGradient(0,0,0,0,0,height*.57);shadow.addColorStop(0,'rgba(0,0,0,.26)');shadow.addColorStop(.58,'rgba(0,0,0,.11)');shadow.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=shadow;c.fillRect(-height*.57,-height*.57,height*1.14,height*1.14);c.restore();}
  if(options.shadowOnly){c.restore();return;}c.save();face();c.clip();
  if(options.back){
    // 背面：与黑底 SCP-049 封面协调的哑光黑曜铝箔包（上下压纹热封 + 中缝折边 + 冷银档案铭牌 + 熏钢封口条 + 暗红收容蜡封）。
    var topH=height*.08,botY=height*.90,bodyH=botY-topH,cx=width/2;
    var sans='-apple-system, "PingFang SC", "Helvetica Neue", sans-serif';
    var serif='"Songti SC", "STSong", "Noto Serif CJK SC", serif';
    c.fillStyle=gradient(0,0,width,height,[[0,'#17181c'],[.44,'#101114'],[.80,'#0b0c0f'],[1,'#08080a']]);c.fillRect(0,0,width,height);
    // Subtle center-back folded foil fin seam (authentic matte booster pack construction).
    c.fillStyle=gradient(cx-5.5,0,cx+8.5,0,[[0,'rgba(2,2,4,0)'],[.10,'rgba(2,2,4,.28)'],[.28,'rgba(200,206,216,.028)'],[.44,'rgba(210,216,226,.055)'],[.50,'rgba(2,2,4,.34)'],[.76,'rgba(2,2,4,.12)'],[1,'rgba(2,2,4,0)']]);
    c.fillRect(cx-5.5,topH,14,bodyH);
    c.beginPath();c.rect(cx+.4,topH,.8,bodyH);c.fillStyle='rgba(204,210,220,.065)';c.fill();
    // Archival containment collector back panel: real series specs, clean cold-pewter rules.
    c.save();
    c.strokeStyle='rgba(168,174,184,.22)';c.lineWidth=.75;
    c.strokeRect(12.5,64.5,width-25,175);
    c.strokeStyle='rgba(168,174,184,.09)';c.lineWidth=.55;
    c.strokeRect(15.5,67.5,width-31,169);
    // Minimal cold-silver corner alignment ticks.
    c.fillStyle='rgba(176,182,192,.36)';
    star4(18.5,70.5,1.8);star4(width-18.5,70.5,1.8);star4(18.5,233.5,1.8);star4(width-18.5,233.5,1.8);
    c.textAlign='center';c.textBaseline='middle';
    // Series header inside the back panel.
    c.font='400 5.6px '+sans;c.fillStyle='rgba(176,182,192,.72)';
    c.fillText('收容弹 · SCP-049',cx,81);
    c.font='600 12px '+serif;c.fillStyle='rgba(232,235,240,.92)';
    c.fillText('每日角色',cx,96.5);
    // Compact cold-pewter & oxblood diamond divider.
    var my=114,mr=6.6;
    c.strokeStyle='rgba(168,174,184,.26)';c.lineWidth=.65;
    c.beginPath();c.moveTo(cx,my-mr);c.lineTo(cx+mr*.72,my);c.lineTo(cx,my+mr);c.lineTo(cx-mr*.72,my);c.closePath();c.stroke();
    c.fillStyle='rgba(156,52,56,.78)';star4(cx,my,2.5);
    c.beginPath();c.moveTo(24,my);c.lineTo(cx-mr*1.2,my);c.moveTo(cx+mr*1.2,my);c.lineTo(width-24,my);c.stroke();
    // Restrained human-voiced back blurb.
    c.font='500 7.6px '+sans;c.fillStyle='rgba(222,226,232,.88)';
    c.fillText('今天先不当自己了',cx,135);
    c.font='400 6.1px '+sans;c.fillStyle='rgba(168,174,184,.74)';
    c.fillText('收容封存 · 疫医降临',cx,150);
    c.font='400 5.7px '+sans;c.fillStyle='rgba(146,152,162,.62)';
    c.fillText('划一下拆开，看今天轮到谁',cx,163);
    // Lower structured specification block.
    c.strokeStyle='rgba(168,174,184,.20)';c.lineWidth=.6;
    c.beginPath();c.moveTo(22,178);c.lineTo(width-22,178);c.stroke();
    c.textAlign='left';c.font='400 5.6px '+sans;c.fillStyle='rgba(146,152,162,.62)';
    c.fillText('系列',23,191);c.fillText('规格',23,204);
    c.textAlign='right';c.font='400 5.6px '+sans;c.fillStyle='rgba(214,218,226,.84)';
    c.fillText('收容弹 · SCP-049',width-23,191);c.fillText('18张/包 · 随机抽取',width-23,204);
    c.strokeStyle='rgba(168,174,184,.16)';c.lineWidth=.55;
    c.beginPath();c.moveTo(22,214.5);c.lineTo(width-22,214.5);c.stroke();
    c.textAlign='center';c.font='500 6px '+sans;c.fillStyle='rgba(202,208,218,.84)';
    c.fillText('随机抽 1 张 · 当天有效',cx,226.5);
    c.restore();
    // Pouch 3D curvature shading + restrained matte sheen + shoulder creases.
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(2,2,4,.44)'],[.035,'rgba(4,4,8,.16)'],[.075,'rgba(196,202,216,.055)'],[.14,'rgba(255,255,255,0)'],[.86,'rgba(255,255,255,0)'],[.925,'rgba(196,202,216,.055)'],[.965,'rgba(4,4,8,.16)'],[1,'rgba(2,2,4,.44)']]);c.fillRect(0,0,width,height);
    c.fillStyle=gradient(0,topH,width,topH+bodyH*.72,[[0,'rgba(255,255,255,0)'],[.26,'rgba(255,255,255,0)'],[.40,'rgba(208,214,226,.042)'],[.52,'rgba(255,255,255,0)'],[.78,'rgba(204,210,222,.025)'],[1,'rgba(255,255,255,0)']]);c.fillRect(0,topH,width,bodyH);
    c.fillStyle=gradient(0,topH,0,topH+11,[[0,'rgba(2,2,4,.36)'],[.38,'rgba(2,2,4,.10)'],[1,'rgba(2,2,4,0)']]);c.fillRect(0,topH,width,11);
    c.fillStyle=gradient(0,botY-12,0,botY,[[0,'rgba(2,2,4,0)'],[.62,'rgba(2,2,4,.10)'],[1,'rgba(2,2,4,.38)']]);c.fillRect(0,botY-12,width,12);
    // Matching top and bottom matte obsidian heat-crimped foil seals.
    seal(true);seal(false);
    // Smoked-steel archival tamper-seal band across the tear seam (y≈36, h≈20.85), curved to hug the pouch.
    var bandH=height*.075,bandY=height*.167-bandH/2;
    c.fillStyle=gradient(0,bandY+bandH,0,bandY+bandH+4.5,[[0,'rgba(2,2,4,.48)'],[1,'rgba(2,2,4,0)']]);c.fillRect(0,bandY+bandH,width,4.5);
    c.fillStyle=gradient(0,bandY-2.2,0,bandY,[[0,'rgba(2,2,4,0)'],[1,'rgba(2,2,4,.28)']]);c.fillRect(0,bandY-2.2,width,2.2);
    c.fillStyle=gradient(0,bandY,0,bandY+bandH,[[0,'#272930'],[.5,'#1e2026'],[1,'#15171c']]);c.fillRect(0,bandY,width,bandH);
    // Cylindrical wrap shading across the tamper-seal band.
    c.fillStyle=gradient(0,0,width,0,[[0,'rgba(2,2,4,.42)'],[.07,'rgba(2,2,4,.12)'],[.18,'rgba(216,222,232,.045)'],[.5,'rgba(216,222,232,.065)'],[.82,'rgba(216,222,232,.045)'],[.93,'rgba(2,2,4,.12)'],[1,'rgba(2,2,4,.42)']]);c.fillRect(0,bandY,width,bandH);
    c.fillStyle='rgba(154,160,170,.42)';c.fillRect(0,bandY,width,1);c.fillRect(0,bandY+bandH-1,width,1);
    c.beginPath();c.rect(0,bandY+2.4,width,.55);c.rect(0,bandY+bandH-2.95,width,.55);c.fillStyle='rgba(136,46,50,.36)';c.fill();
    // Subtle letterpress seal labels flanking the containment seal.
    var notchY=bandY+bandH/2;
    c.save();
    c.textAlign='center';c.textBaseline='middle';
    c.font='500 5.8px '+sans;c.fillStyle='rgba(208,214,222,.78)';
    c.fillText('收容弹',29,notchY+.3);
    c.fillText('18张/包',width-29,notchY+.3);
    c.restore();
    // Subtle symmetric easy-tear edge pips at left and right ends of the seal band.
    c.fillStyle='rgba(180,186,196,.28)';
    c.beginPath();c.moveTo(0,notchY-1.4);c.lineTo(2.6,notchY);c.lineTo(0,notchY+1.4);c.closePath();c.fill();
    c.beginPath();c.moveTo(width,notchY-1.4);c.lineTo(width-2.6,notchY);c.lineTo(width,notchY+1.4);c.closePath();c.fill();
    // Embossed dark oxblood-crimson & pewter containment wax seal centered on the band.
    var sealR=bandH*.56,sealX=cx,sealY=notchY;
    c.save();
    c.fillStyle='rgba(2,2,4,.46)';c.beginPath();c.arc(sealX+.6,sealY+1.5,sealR+.6,0,Math.PI*2);c.fill();
    var wax=c.createRadialGradient(sealX-sealR*.30,sealY-sealR*.34,sealR*.08,sealX,sealY,sealR*1.08);
    wax.addColorStop(0,'#6e2326');wax.addColorStop(.50,'#4c1518');wax.addColorStop(.86,'#300c0e');wax.addColorStop(1,'#1e0708');
    c.fillStyle=wax;c.beginPath();c.arc(sealX,sealY,sealR,0,Math.PI*2);c.fill();
    var dish=c.createRadialGradient(sealX+sealR*.20,sealY+sealR*.22,0,sealX,sealY,sealR*.82);
    dish.addColorStop(0,'#5a1b1e');dish.addColorStop(.68,'#3c1012');dish.addColorStop(1,'#26090b');
    c.fillStyle=dish;c.beginPath();c.arc(sealX,sealY,sealR-2.2,0,Math.PI*2);c.fill();
    c.strokeStyle='rgba(196,202,212,.42)';c.lineWidth=.75;c.beginPath();c.arc(sealX,sealY,sealR-.7,0,Math.PI*2);c.stroke();
    c.strokeStyle='rgba(18,4,6,.68)';c.lineWidth=.9;c.beginPath();c.arc(sealX,sealY,sealR-2.2,0,Math.PI*2);c.stroke();
    c.fillStyle='rgba(216,222,232,.46)';star4(sealX-.3,sealY-.3,sealR*.40);
    c.fillStyle='rgba(24,6,8,.82)';star4(sealX,sealY,sealR*.36);
    c.restore();
    pouchRim();
    c.restore();c.restore();return;
  }
  if(!options.materialOnly){
    // Deep matte obsidian base matching the black SCP-049 artwork (no pink/indigo bleed).
    c.fillStyle=gradient(0,0,0,height,[[0,'#111216'],[.45,'#090a0d'],[1,'#060608']]);c.fillRect(0,0,width,height);
    var iw=image&&(image.width||image.naturalWidth),ih=image&&(image.height||image.naturalHeight);
    if(iw&&ih){
      var imgRatio=iw/ih,packRatio=width/height;
      if(Math.abs(imgRatio-packRatio)<=0.04){
        // 1:2 SCP-049 cover (e.g. 900x1800): unstretched 1:1 full-width framing inside the pouch body.
        // Main subject spans seamlessly from under the top heat seal to the bottom heat seal so 049's hat,
        // plague mask and outstretched hand stay completely uncropped; the artwork's own top bar (每日角色 / 18张/包)
        // is placed safely below SEAM=46.5 (max tear tooth 48.9) so it is never torn off, and the artwork's
        // bottom logo + 收容弹·SCP-049 lockup sit cleanly above the bottom heat seal (y=250.2).
        var scale=width/iw;
        var subjSy0=ih*(120/1800),subjSy1=ih*(1635/1800),subjSh=subjSy1-subjSy0;
        var subjDy=48-(ih*(290/1800)-subjSy0)*scale;
        c.drawImage(image,0,subjSy0,iw,subjSh,0,subjDy,width,subjSh*scale);
        var prevOp=c.globalCompositeOperation||'source-over';
        c.save();
        c.globalCompositeOperation='lighten';
        // Top artwork header (每日角色 + 18张/包): lands at y=50.5..61.3 (badge at 52.0..59.3, safely below SEAM=46.5).
        var hdrSy0=ih*(36/1800),hdrSh=ih*(70/1800);
        c.drawImage(image,0,hdrSy0,iw,hdrSh,0,50.5,width,hdrSh*scale);
        // Bottom-left artwork logo (每日角色 DAILY CHARACTERS): lands at y=231.6..239.9 cleanly over lower mist.
        var logoSx0=iw*(30/900),logoSw=iw*(196/900),logoSy0=ih*(1648/1800),logoSh=ih*(54/1800);
        c.drawImage(image,logoSx0,logoSy0,logoSw,logoSh,width*(30/900),231.6,width*(196/900),logoSh*scale);
        // Bottom-center artwork series line (收容弹 · SCP-049): lands at y=241.8..248.3 (cleanly above bottom seal 250.2).
        var serSy0=ih*(1726/1800),serSh=ih*(42/1800);
        c.drawImage(image,0,serSy0,iw,serSh,0,241.8,width,serSh*scale);
        c.globalCompositeOperation=prevOp;
        c.restore();
      } else if(imgRatio>packRatio){
        var csw=ih*packRatio;
        c.drawImage(image,(iw-csw)/2,0,csw,ih,0,0,width,height);
      } else {
        var csh=iw/packRatio;
        c.drawImage(image,0,(ih-csh)/2,iw,csh,0,0,width,height);
      }
    } else {
      // Frame-1 fallback before pack-joy.jpg loads: restrained matte-silver placeholder matching cover layout (no gold/indigo clutter).
      var fbSans='-apple-system, "PingFang SC", "Helvetica Neue", sans-serif';
      var fbSerif='"Songti SC", "STSong", "Noto Serif CJK SC", serif';
      c.save();
      c.textBaseline='middle';
      c.textAlign='left';c.font='400 5.4px '+fbSans;c.fillStyle='rgba(208,214,222,.76)';
      c.fillText((series&&series.name)||'每日角色',9,56);
      c.textAlign='right';c.font='400 5.2px '+fbSans;c.fillStyle='rgba(208,214,222,.82)';
      c.fillText('18张/包',width-9,56);
      c.textAlign='center';c.font='600 13px '+fbSerif;c.fillStyle='rgba(226,230,236,.86)';
      c.fillText('SCP-049',width/2,148);
      c.font='400 5.6px '+fbSans;c.fillStyle='rgba(176,182,192,.72)';
      c.fillText('收容弹 · SCP-049',width/2,244);
      c.restore();
    }
  }
  material(); // Heat-crimped matte obsidian seal bands, subtle pouch wrap shading and pewter rim.
  if(!options.materialOnly){
    if(options.sheen!==false){var sheen=c.createRadialGradient(width*.5,height*.5,0,width*.5,height*.5,width*.46);sheen.addColorStop(0,'rgba(220,226,236,.032)');sheen.addColorStop(.52,'rgba(210,216,226,.009)');sheen.addColorStop(1,'rgba(210,216,226,0)');c.fillStyle=sheen;c.fillRect(0,0,width,height);}}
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
      rg.addColorStop(0,'rgba(220,226,236,.045)');rg.addColorStop(.52,'rgba(210,216,226,.012)');rg.addColorStop(1,'rgba(210,216,226,0)');
      cache.rest=rg;
    }
    return cache.rest;
  }
  if(cache.glow===glow&&cache.active)return cache.active;
  var ag=c.createRadialGradient(0,0,0,0,0,1);
  ag.addColorStop(0,'rgba(224,230,240,'+(.045+glow*.105)+')');ag.addColorStop(.52,'rgba(210,216,228,'+(.012+glow*.032)+')');ag.addColorStop(1,'rgba(210,216,228,0)');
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
      light.addColorStop(0,'rgba(224,230,240,'+(.045+pose.glow*.105)+')');light.addColorStop(.52,'rgba(210,216,228,'+(.012+pose.glow*.032)+')');light.addColorStop(1,'rgba(210,216,228,0)');c.fillStyle=light;c.fillRect(rect.x,rect.y,rect.w,rect.h);}
    c.restore();
  }
  c.restore();
}
module.exports={paint:paint,draw:draw,interior:interior,WIDTH:WIDTH,HEIGHT:HEIGHT,SEAM:SEAM,DISPLAY_H:DISPLAY_H};
