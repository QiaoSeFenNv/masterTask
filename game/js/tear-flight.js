/** Staged 9-card stack emergence from inside the open foil sleeve, then staggered unfold into the ring. */
var pack=require('./pack.js');
var DURATION_MS=2200;
var DECK_START_MS=100,SLIDE_MS=960,SPREAD_MS=800;
var SPREAD_BASE_MS=1220,SPREAD_CARD_MS=800;
var SEAM_RATIO=46.5/278;
function clamp(v){return Math.max(0,Math.min(1,v));}
function smooth(v){v=clamp(v);return v*v*(3-2*v);}
function outCubic(v){v=clamp(v);var k=1-v;return 1-k*k*k;}
function hermite(t,y0,y1,m0,m1,h){
  var t2=t*t,t3=t2*t;
  return (2*t3-3*t2+1)*y0+(t3-2*t2+t)*h*m0+(-2*t3+3*t2)*y1+(t3-t2)*h*m1;
}
/** 3-stage C1-smooth emergence: slow peek from inside opening -> steady controlled slide-out -> soft hover settle. */
function stagedSlide(u){
  u=clamp(u);
  if(u<=0)return 0;
  if(u>=1)return 1;
  if(u<0.35)return hermite(u/0.35,0,0.20,0,1.10,0.35);
  if(u<0.78)return hermite((u-0.35)/0.43,0.20,0.84,1.10,1.18,0.43);
  return hermite((u-0.78)/0.22,0.84,1,1.18,0,0.22);
}
function plan(count){
  return pack.ring(count,0,0,0).map(function(slot,rank){
    var ang=Math.abs(Math.atan2(Math.sin(slot.a),Math.cos(slot.a)))/Math.PI;
    var side=Math.sin(slot.a)>0.001?0:1;
    var spreadDelay=ang<0.02?0:Math.round(ang*160+side*20);
    return {
      slot:slot,
      start:DECK_START_MS/DURATION_MS,
      spreadStart:(SPREAD_BASE_MS+spreadDelay)/DURATION_MS,
      rank:rank,
      count:count,
    };
  });
}
var DEFAULT_RECT=pack.tearRect(0);
function sample(flight,p,rectangle){
  var slot=flight.slot,packetRect=rectangle||DEFAULT_RECT,cx=packetRect.x+packetRect.w/2;
  var ms=clamp(p)*DURATION_MS,elapsed=ms-flight.start*DURATION_MS,u=clamp(elapsed/SLIDE_MS),slide=stagedSlide(u);
  var spStart=(flight.spreadStart!=null?flight.spreadStart:(DURATION_MS-SPREAD_MS)/DURATION_MS)*DURATION_MS;
  var spread=smooth((ms-spStart)/SPREAD_CARD_MS);
  var frontSX=pack.RING.cardW/92,frontSY=pack.RING.cardH/138;
  var fromFront=Math.max(0,flight.count-1-flight.rank);
  var fitScale=Math.min(.88,Math.max(.64,(packetRect.w*.84)/pack.RING.cardW));
  var fitHalfH=(pack.RING.cardH*fitScale)/2;
  var seamLocalY=packetRect.y+packetRect.h*SEAM_RATIO;
  var hoverY=Math.min(pack.RING.cyOff-76,seamLocalY+74);
  var maxInsideY=packetRect.y+packetRect.h-fitHalfH-6;
  var originBaseY=Math.min(maxInsideY,Math.max(hoverY+46,seamLocalY+fitHalfH+14));
  // Centered, proportionate 9-card 3D stack thickness so the full deck stays strictly inside the pouch mouth.
  var spanCount=Math.max(1,flight.count-1);
  var midFront=spanCount*0.5;
  var stackStep=0.84+0.16*slide;
  var pitchX=Math.min(1.85,(packetRect.w*0.088)/spanCount);
  var originPitchX=Math.min(1.35,(packetRect.w*0.068)/spanCount);
  var stackOffX=(fromFront-midFront)*pitchX*stackStep;
  var stackOffY=-fromFront*1.25*stackStep;
  var originX=cx+(fromFront-midFront)*originPitchX;
  var stackX=pack.RING.cx+stackOffX;
  var stackY=hoverY+stackOffY;
  var originY=originBaseY+stackOffY;
  var liftedX=slide===1?stackX:originX+(stackX-originX)*slide;
  var liftedY=slide===1?stackY:originY+(stackY-originY)*slide;
  var baseSX=frontSX*(fitScale+(1-fitScale)*slide);
  var baseSY=frontSY*(fitScale+(1-fitScale)*slide);
  var x=liftedX*(1-spread)+slot.x*spread;
  var y=liftedY*(1-spread)+slot.y*spread;
  var scaleX=baseSX+(slot.w/92*slot.scale*slot.wscale-baseSX)*spread;
  var scaleY=baseSY+(slot.h/138*slot.scale-baseSY)*spread;
  var bornAlpha=smooth(elapsed/90);
  var stackStrength=smooth(elapsed/110)*(1-spread);
  return {x:x,y:y,scaleX:scaleX,scaleY:scaleY,rotation:0,
    opacity:bornAlpha*(1+(slot.alpha-1)*spread),progress:u,spread:spread,stackStrength:stackStrength};
}
function packet(p){
  var ms=clamp(p)*DURATION_MS,q=smooth((ms-220)/1400);
  // Two-stage outward front-wall curl: initial tear relax (0..220ms) + pushed further open by emerging 9-card stack (140..760ms).
  var curl=clamp(0.44*outCubic(clamp(ms/220))+0.56*smooth((ms-140)/620));
  var flare=clamp(0.25*outCubic(clamp(ms/260))+0.75*smooth((ms-120)/640));
  return {drop:q*98,scale:1-q*.06,opacity:1-smooth((ms-1040)/940),curl:curl,flare:flare};
}
module.exports={plan:plan,sample:sample,packet:packet,DURATION_MS:DURATION_MS,SLIDE_MS:SLIDE_MS,SPREAD_MS:SPREAD_MS};
