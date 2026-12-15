/** Continuous extraction to front-row ring pose, then staggered unfold into the ring. */
var pack=require('./pack.js');
var DURATION_MS=2200;
var FIRST_MS=120,GAP_MS=72,SLIDE_MS=600,SPREAD_MS=660;
var SPREAD_BASE_MS=1380,SPREAD_CARD_MS=600;
function clamp(v){return Math.max(0,Math.min(1,v));}
function smooth(v){v=clamp(v);return v*v*(3-2*v);}
function outCubic(v){v=clamp(v);var k=1-v;return 1-k*k*k;}
function plan(count){
  return pack.ring(count,0,0,0).map(function(slot,rank){
    var ang=Math.abs(Math.atan2(Math.sin(slot.a),Math.cos(slot.a)))/Math.PI;
    var side=Math.sin(slot.a)>0.001?0:1;
    var spreadDelay=ang<0.02?0:Math.round(ang*140+side*20);
    return {
      slot:slot,
      start:(FIRST_MS+rank*GAP_MS)/DURATION_MS,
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
  var frontY=pack.RING.cyOff+pack.RING.ry;
  var frontSX=pack.RING.cardW/92,frontSY=pack.RING.cardH/138;
  var fromFront=Math.max(0,flight.count-1-flight.rank);
  var stackX=fromFront===0?pack.RING.cx:cx+(flight.rank-(flight.count-1)/2)*.35;
  var stackY=frontY-fromFront*.4;
  var liftDist=Math.min(54,Math.max(24,packetRect.h*.13));
  var originY=stackY+liftDist;
  var liftedY=slide===1?stackY:originY+(stackY-originY)*slide;
  var fitScale=Math.min(.88,Math.max(.62,(packetRect.w*.84)/pack.RING.cardW));
  var baseSX=frontSX*(fitScale+(1-fitScale)*slide);
  var baseSY=frontSY*(fitScale+(1-fitScale)*slide);
  var x=(cx+(stackX-cx)*slide)*(1-spread)+slot.x*spread;
  var y=liftedY*(1-spread)+slot.y*spread;
  var scaleX=baseSX+(slot.w/92*slot.scale*slot.wscale-baseSX)*spread;
  var scaleY=baseSY+(slot.h/138*slot.scale-baseSY)*spread;
  return {x:x,y:y,scaleX:scaleX,scaleY:scaleY,rotation:0,
    opacity:smooth(elapsed/120)*(1+(slot.alpha-1)*spread),progress:u,spread:spread};
}
function packet(p){var ms=clamp(p)*DURATION_MS,q=smooth((ms-110)/1210);return {drop:q*96,scale:1-q*.04,opacity:1-smooth((ms-980)/920)};}
module.exports={plan:plan,sample:sample,packet:packet,DURATION_MS:DURATION_MS,SLIDE_MS:SLIDE_MS,SPREAD_MS:SPREAD_MS};
