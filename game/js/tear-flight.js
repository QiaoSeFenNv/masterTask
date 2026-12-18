/** Cohesive 9-card stack vertical slide-out from open foil sleeve, then staggered unfold into the ring. */
var pack=require('./pack.js');
var DURATION_MS=2200;
var DECK_START_MS=24,SLIDE_MS=600,SPREAD_MS=660;
var SPREAD_BASE_MS=980,SPREAD_CARD_MS=960;
var SEAM_RATIO=46.5/278;
function clamp(v){return Math.max(0,Math.min(1,v));}
function smooth(v){v=clamp(v);return v*v*(3-2*v);}
function outCubic(v){v=clamp(v);var k=1-v;return 1-k*k*k;}
function plan(count){
  return pack.ring(count,0,0,0).map(function(slot,rank){
    var ang=Math.abs(Math.atan2(Math.sin(slot.a),Math.cos(slot.a)))/Math.PI;
    var side=Math.sin(slot.a)>0.001?0:1;
    var spreadDelay=ang<0.02?0:Math.round(ang*200+side*24);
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
  var ms=clamp(p)*DURATION_MS,elapsed=ms-flight.start*DURATION_MS,u=clamp(elapsed/SLIDE_MS),slide=outCubic(u);
  var spStart=(flight.spreadStart!=null?flight.spreadStart:(DURATION_MS-SPREAD_MS)/DURATION_MS)*DURATION_MS;
  var spread=smooth((ms-spStart)/SPREAD_CARD_MS);
  var frontSX=pack.RING.cardW/92,frontSY=pack.RING.cardH/138;
  var fromFront=Math.max(0,flight.count-1-flight.rank);
  var fitScale=Math.min(.88,Math.max(.64,(packetRect.w*.84)/pack.RING.cardW));
  var fitHalfH=(pack.RING.cardH*fitScale)/2;
  var seamLocalY=packetRect.y+packetRect.h*SEAM_RATIO;
  var hoverY=Math.min(pack.RING.cyOff-76,seamLocalY+74);
  var maxInsideY=packetRect.y+packetRect.h-fitHalfH-6;
  var originBaseY=Math.min(maxInsideY,Math.max(hoverY+62,seamLocalY+fitHalfH+38));
  // Visible 3D 9-card stack thickness step (right & top layered edge while emerging and hovering).
  var stackStep=0.55+0.45*slide;
  var stackOffX=fromFront*1.15*stackStep;
  var stackOffY=-fromFront*0.85*stackStep;
  var originX=cx+fromFront*0.55;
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
  var bornAlpha=smooth(elapsed/60);
  var stackStrength=smooth(elapsed/80)*(1-spread);
  return {x:x,y:y,scaleX:scaleX,scaleY:scaleY,rotation:0,
    opacity:bornAlpha*(1+(slot.alpha-1)*spread),progress:u,spread:spread,stackStrength:stackStrength};
}
function packet(p){
  var ms=clamp(p)*DURATION_MS,q=smooth((ms-110)/1210);
  return {drop:q*96,scale:1-q*.04,opacity:1-smooth((ms-980)/920),curl:outCubic(clamp(ms/380))};
}
module.exports={plan:plan,sample:sample,packet:packet,DURATION_MS:DURATION_MS,SLIDE_MS:SLIDE_MS,SPREAD_MS:SPREAD_MS};
