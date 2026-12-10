/** Cosmetic pointer light and soft-bag tilt. Never changes series selection or the draw. */
var animation=require('./animation.js'),entries={};
function reduced(){return typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;}
function entry(id){return entries[id]||(entries[id]={cur:{rx:0,ry:0,mx:.5,my:.5,glow:0},target:{rx:0,ry:0,mx:.5,my:.5,glow:0},at:null});}
function move(id,x,y,rect){
  if(!isFinite(x)||!isFinite(y)||rect.w<=0||rect.h<=0)return;
  var e=entry(id),px=Math.max(0,Math.min(1,(x-rect.x)/rect.w)),py=Math.max(0,Math.min(1,(y-rect.y)/rect.h));
  e.target={rx:(.5-py)*28,ry:(px-.5)*36,mx:px,my:py,glow:1};
}
function leave(){Object.keys(entries).forEach(function(id){var e=entries[id];e.target.rx=0;e.target.ry=0;e.target.glow=0;});}
function reset(){entries={};}
function sample(id,time){
  var e=entry(id),at=time==null?animation.now():time,dt=e.at==null?16:Math.max(0,Math.min(64,at-e.at));e.at=at;
  var reduce=reduced(),k=1-Math.exp(-dt/125),g=1-Math.exp(-dt/200);
  ['rx','ry','mx','my','glow'].forEach(function(key){var target=reduce&&(key==='rx'||key==='ry')?0:e.target[key];e.cur[key]+=(target-e.cur[key])*(reduce?1:key==='glow'?g:k);if(Math.abs(target-e.cur[key])<.001)e.cur[key]=target;});
  return {rx:e.cur.rx,ry:e.cur.ry,mx:e.cur.mx,my:e.cur.my,glow:e.cur.glow,reduced:reduce};
}
function busy(id){return (id?[id]:Object.keys(entries)).filter(function(key){return Boolean(entries[key]);}).some(function(id){var e=entries[id];return ['rx','ry','mx','my','glow'].some(function(key){var target=reduced()&&(key==='rx'||key==='ry')?0:e.target[key];return Math.abs(target-e.cur[key])>=.001;});});}
module.exports={move:move,leave:leave,reset:reset,sample:sample,busy:busy,reduced:reduced};
