/** Cosmetic pointer light and soft-bag tilt. Never changes series selection or the draw. */
var animation=require('./animation.js'),entries=Object.create(null);
function reduced(){return typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;}
function entry(id){return entries[id]||(entries[id]={cur:{rx:0,ry:0,mx:.5,my:.5,glow:0},target:{rx:0,ry:0,mx:.5,my:.5,glow:0},at:null});}
function move(id,x,y,rect){
  if(!rect||!isFinite(x)||!isFinite(y)||rect.w<=0||rect.h<=0)return;
  var e=entry(id),px=Math.max(0,Math.min(1,(x-rect.x)/rect.w)),py=Math.max(0,Math.min(1,(y-rect.y)/rect.h));
  var t=e.target;t.rx=(.5-py)*28;t.ry=(px-.5)*36;t.mx=px;t.my=py;t.glow=1;
}
function leave(){for(var id in entries){var t=entries[id].target;t.rx=0;t.ry=0;t.glow=0;}}
function reset(){entries=Object.create(null);}
function step(cur,target,factor){var next=cur+(target-cur)*factor;return Math.abs(target-next)<.001?target:next;}
function sample(id,time){
  var e=entry(id),at=time==null?animation.now():time,dt=e.at==null?16:Math.max(0,Math.min(64,at-e.at));e.at=at;
  var reduce=reduced(),cur=e.cur,t=e.target;
  if(reduce){cur.rx=0;cur.ry=0;cur.mx=t.mx;cur.my=t.my;cur.glow=t.glow;}
  else{
    var k=dt>0?1-Math.exp(-dt/125):0,g=dt>0?1-Math.exp(-dt/200):0;
    cur.rx=step(cur.rx,t.rx,k);cur.ry=step(cur.ry,t.ry,k);cur.mx=step(cur.mx,t.mx,k);cur.my=step(cur.my,t.my,k);cur.glow=step(cur.glow,t.glow,g);
  }
  return {rx:cur.rx,ry:cur.ry,mx:cur.mx,my:cur.my,glow:cur.glow,reduced:reduce};
}
function entryBusy(e,reduce){
  var cur=e.cur,t=e.target;
  return Math.abs((reduce?0:t.rx)-cur.rx)>=.001||Math.abs((reduce?0:t.ry)-cur.ry)>=.001||
    Math.abs(t.mx-cur.mx)>=.001||Math.abs(t.my-cur.my)>=.001||Math.abs(t.glow-cur.glow)>=.001;
}
function busy(id){
  if(id){var one=entries[id];return Boolean(one)&&entryBusy(one,reduced());}
  var reduce=null;
  for(var key in entries){
    if(reduce===null)reduce=reduced();
    if(entryBusy(entries[key],reduce))return true;
  }
  return false;
}
module.exports={move:move,leave:leave,reset:reset,sample:sample,busy:busy,reduced:reduced};
