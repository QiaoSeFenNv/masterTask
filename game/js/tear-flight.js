/** 3-beat extraction: (1) full vertical slide-out from solid pouch, (2) detached hold + showcase tilt/yaw as pouch sinks out, (3) 3D orbital unfold into the ring. */
var pack=require('./pack.js');
var DURATION_MS=2200;
var DECK_START_MS=80,SLIDE_MS=780,HOLD_MS=480,SPREAD_MS=860;
var HOLD_START_MS=DECK_START_MS+SLIDE_MS; // 860ms
var SPREAD_BASE_MS=HOLD_START_MS+HOLD_MS; // 1340ms
var SEAM_RATIO=46.5/278;
function clamp(v){return Math.max(0,Math.min(1,v));}
function smooth(v){v=clamp(v);return v*v*(3-2*v);}
function outCubic(v){v=clamp(v);var k=1-v;return 1-k*k*k;}
function hermite(t,y0,y1,m0,m1,h){
  var t2=t*t,t3=t2*t;
  return (2*t3-3*t2+1)*y0+(t3-2*t2+t)*h*m0+(-2*t3+3*t2)*y1+(t3-t2)*h*m1;
}
/** Beat 1 C1-smooth emergence: gentle peek -> steady vertical slide-out -> soft hover settle. */
function stagedSlide(u){
  u=clamp(u);
  if(u<=0)return 0;
  if(u>=1)return 1;
  if(u<0.30)return hermite(u/0.30,0,0.18,0,1.05,0.30);
  if(u<0.78)return hermite((u-0.30)/0.48,0.18,0.85,1.05,1.25,0.48);
  return hermite((u-0.78)/0.22,0.85,1,1.25,0,0.22);
}
function plan(count){
  return pack.ring(count,0,0,0).map(function(slot,rank){
    var targetA=Math.atan2(Math.sin(slot.a),Math.cos(slot.a));
    var tier=Math.abs(targetA)/Math.PI;
    // Outer/back cards peel out first with longer orbital arcs; inner cards follow so all lock into the ring together at 2200ms.
    var spreadDelay=tier<0.02?20:Math.round((1-tier)*110);
    var spreadStartMs=SPREAD_BASE_MS+spreadDelay;
    var spreadDurMs=Math.max(240,DURATION_MS-spreadStartMs);
    return {
      slot:slot,
      targetA:targetA,
      start:DECK_START_MS/DURATION_MS,
      spreadStart:spreadStartMs/DURATION_MS,
      spreadDur:spreadDurMs/DURATION_MS,
      rank:rank,
      count:count,
    };
  });
}
var DEFAULT_RECT=pack.tearRect(0);
function sample(flight,p,rectangle){
  var slot=flight.slot,packetRect=rectangle||DEFAULT_RECT,cx=packetRect.x+packetRect.w/2;
  var ms=clamp(p)*DURATION_MS,elapsed=ms-flight.start*DURATION_MS;
  var u=clamp(elapsed/SLIDE_MS),slide=stagedSlide(u);
  var holdT=ms<=HOLD_START_MS?0:ms>=SPREAD_BASE_MS?1:(ms-HOLD_START_MS)/HOLD_MS;
  // C1-smooth bell during Beat 2 hold (0 at 860ms -> 1 at 1100ms -> 0 at 1340ms) for 3D yaw & subtle tilt showcase.
  var showcase=(ms>HOLD_START_MS&&ms<SPREAD_BASE_MS)?0.5*(1-Math.cos(Math.PI*2*holdT)):0;
  var spStart=(flight.spreadStart!=null?flight.spreadStart:SPREAD_BASE_MS/DURATION_MS)*DURATION_MS;
  var spDur=(flight.spreadDur!=null?flight.spreadDur:(DURATION_MS-spStart)/DURATION_MS)*DURATION_MS;
  var orbit=smooth((ms-spStart)/spDur);
  var ringSettle=smooth((ms-SPREAD_BASE_MS)/SPREAD_MS);

  var frontSX=pack.RING.cardW/92,frontSY=pack.RING.cardH/138;
  var fromFront=Math.max(0,flight.count-1-flight.rank);
  var fitScale=Math.min(0.90,Math.max(0.64,(packetRect.w*0.84)/pack.RING.cardW));
  var fitHalfH=(pack.RING.cardH*fitScale)/2;
  var seamLocalY=packetRect.y+packetRect.h*SEAM_RATIO;
  var hoverY=Math.min(168,seamLocalY+56);
  var maxInsideY=packetRect.y+packetRect.h-fitHalfH-6;
  var originBaseY=Math.min(maxInsideY,Math.max(hoverY+54,seamLocalY+fitHalfH+14));

  // Beat 1: compact centered 9-card stack strictly inside pouch mouth.
  // Beat 2: detached 3D showcase yaw widens the layered right/top thickness cleanly after pouch clears.
  var spanCount=Math.max(1,flight.count-1);
  var midFront=spanCount*0.5;
  var stackStep=0.84+0.16*slide;
  var basePitchX=Math.min(1.65,(packetRect.w*0.082)/spanCount);
  var originPitchX=Math.min(1.30,(packetRect.w*0.064)/spanCount);
  var pitchX=basePitchX*stackStep+1.20*showcase;
  var pitchY=1.15*stackStep+0.35*showcase;
  var stackOffX=(fromFront-midFront)*pitchX;
  var stackOffY=-fromFront*pitchY;
  var originX=cx+(fromFront-midFront)*originPitchX;
  var stackX=pack.RING.cx+stackOffX;
  var stackY=hoverY+stackOffY;
  var originY=originBaseY+stackOffY;
  var liftedX=slide===1?stackX:originX+(stackX-originX)*slide;
  var liftedY=slide===1?stackY:originY+(stackY-originY)*slide;

  var yawRad=0.34*showcase;
  var deckTiltDeg=showcase?-5.5*showcase:0;
  var baseScale=fitScale+(1-fitScale)*slide;
  var bornAlpha=smooth(elapsed/80);
  var stackStrength=smooth(elapsed/100)*(1-smooth((ms-SPREAD_BASE_MS)/140));

  // Beat 1 & Beat 2: rigid cohesive 9-card stack (tilted around shared deck pivot during Beat 2 showcase).
  if(ms<=SPREAD_BASE_MS){
    var rx=liftedX,ry=liftedY;
    if(deckTiltDeg){
      var pivotX=pack.RING.cx;
      var pivotY=hoverY-midFront*pitchY;
      var dx=liftedX-pivotX,dy=liftedY-pivotY;
      var tr=deckTiltDeg*Math.PI/180,ct=Math.cos(tr),st=Math.sin(tr);
      rx=pivotX+dx*ct-dy*st;
      ry=pivotY+dx*st+dy*ct;
    }
    return {
      x:rx,y:ry,
      scaleX:frontSX*baseScale*Math.cos(yawRad),
      scaleY:frontSY*baseScale,
      rotation:deckTiltDeg,
      opacity:bornAlpha,
      progress:u,
      spread:0,
      stackStrength:stackStrength,
      depth:1,
      orbitAngle:0,
      yaw:yawRad,
    };
  }

  // Beat 3: each card orbits smoothly along the 3D ring circumference from angle 0 to targetA.
  var targetA=flight.targetA!=null?flight.targetA:Math.atan2(Math.sin(slot.a),Math.cos(slot.a));
  var curA=targetA*orbit;
  var sa=Math.sin(curA),ca=Math.cos(curA);
  var kNear=pack.RING.camK/(pack.RING.camK-1);
  var perspScale=(pack.RING.camK/(pack.RING.camK-ca))/kNear;
  var targetCos=Math.abs(Math.cos(targetA));
  // Keep a generous 3D width floor while sweeping through ±90° so cards never pinch/squash flat mid-orbit.
  var endFloor=Math.min(0.48,Math.max(pack.RING.wMin,targetCos));
  var wFloor=0.48+(endFloor-0.48)*smooth((orbit-0.55)/0.45);
  var orbitWScale=Math.max(wFloor,Math.abs(ca));
  var ringCy=(hoverY-pack.RING.ry)*(1-ringSettle)+pack.RING.cyOff*ringSettle;
  var slotBob=slot.y-(pack.RING.cyOff+Math.cos(slot.a)*pack.RING.ry);
  var offsetDecay=1-smooth(Math.max(orbit,ringSettle*1.4));
  var x=pack.RING.cx+sa*pack.RING.rx+stackOffX*offsetDecay;
  var y=ringCy+ca*pack.RING.ry+slotBob*orbit+stackOffY*offsetDecay;
  var scaleX=(slot.w/92)*perspScale*orbitWScale;
  var scaleY=(slot.h/138)*perspScale;
  // Stay crisp & solid throughout the orbital bloom; only ease into back-row ring alpha at final settle.
  var alphaSettle=smooth((orbit-0.72)/0.28);
  var opacity=bornAlpha*(1+(slot.alpha-1)*alphaSettle);
  return {
    x:x,y:y,
    scaleX:scaleX,
    scaleY:scaleY,
    rotation:0,
    opacity:opacity,
    progress:1,
    spread:orbit,
    stackStrength:stackStrength,
    depth:(ca+1)/2,
    orbitAngle:curA,
    yaw:0,
  };
}
function packet(p){
  var ms=clamp(p)*DURATION_MS;
  // C1-smooth two-segment descent: stays grounded & solid while cards peek out, clears card bottom by 860ms,
  // then actively plunges off the bottom of the viewport during Beat 2 (never evaporating in place behind cards).
  var drop=0;
  if(ms>180&&ms<=HOLD_START_MS){
    drop=hermite((ms-180)/(HOLD_START_MS-180),0,166,0,310,1);
  }else if(ms>HOLD_START_MS&&ms<1360){
    drop=hermite((ms-HOLD_START_MS)/(1360-HOLD_START_MS),166,476,228,360,1);
  }else if(ms>=1360){
    drop=476;
  }
  var scale=1-0.05*smooth((ms-180)/1180);
  // Stays 100% solid throughout Beat 1 and early Beat 2 plunge; only fades cleanly as it exits the bottom edge (1140..1360ms).
  var opacity=1-smooth((ms-1140)/220);
  // Two-stage outward front-wall curl: initial tear relax (0..200ms) + pushed fully open by emerging 9-card stack (120..640ms).
  var curl=clamp(0.44*outCubic(clamp(ms/200))+0.56*smooth((ms-120)/520));
  var flare=clamp(0.25*outCubic(clamp(ms/240))+0.75*smooth((ms-100)/540));
  return {drop:drop,scale:scale,opacity:opacity,curl:curl,flare:flare};
}
module.exports={plan:plan,sample:sample,packet:packet,DURATION_MS:DURATION_MS,SLIDE_MS:SLIDE_MS,HOLD_MS:HOLD_MS,SPREAD_MS:SPREAD_MS};
