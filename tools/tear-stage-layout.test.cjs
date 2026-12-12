const test=require('node:test'),assert=require('node:assert/strict');
const {stageRect}=require('../game/js/tear-stage-layout.js');
const template=require('../game/js/pag-tear-template.js');

// 与 pack.tearRect 相同的几何：保持卡包宽高比，y=top+48。
function makeTearRect(top,h){
  const w=h*template.packet.width/template.packet.height;
  return {x:187.5-w/2,y:top+48,w:w,h:h};
}
function near(actual,expected,name){
  assert.ok(Math.abs(actual-expected)<=1e-9,name+': expected '+expected+', got '+actual);
}
function assertPacketAligned(packet,stage){
  const scaleX=stage.w/template.width,scaleY=stage.h/template.height;
  near(scaleX,scaleY,'uniform scale');
  near(stage.x+template.packet.x*scaleX,packet.x,'packet x');
  near(stage.y+template.packet.y*scaleY,packet.y,'packet y');
  near(template.packet.width*scaleX,packet.w,'packet width');
  near(template.packet.height*scaleY,packet.h,'packet height');
}

test('h=278: stage rect matches the legacy unscaled placement',()=>{
  const top=72,packet=makeTearRect(top,278),stage=stageRect(packet,template);
  assert.deepEqual(stage,{x:0,y:top,w:template.width,h:template.height});
  assertPacketAligned(packet,stage);
});

test('h=420: enlarged stage packet lands exactly on tearRect',()=>{
  const top=91,packet=makeTearRect(top,420),stage=stageRect(packet,template);
  assert.deepEqual(packet,{x:82.5,y:top+48,w:210,h:420});
  assertPacketAligned(packet,stage);
  assert.ok(stage.x<0); // 舞台可越过屏幕左侧，透明部分靠裁剪
});

test('h=64: shrunk stage stays uniformly scaled and aligned',()=>{
  const packet=makeTearRect(20,64);
  assertPacketAligned(packet,stageRect(packet,template));
});

test('resize: each tearRect aligns independently, nothing cached',()=>{
  [makeTearRect(72,420),makeTearRect(12,180),makeTearRect(30,278)]
    .forEach(packet=>assertPacketAligned(packet,stageRect(packet,template)));
});

test('stageRect is pure: inputs untouched, fresh object each call',()=>{
  const packet=Object.freeze(makeTearRect(72,420));
  const frozen=Object.freeze(JSON.parse(JSON.stringify(template)));
  const first=stageRect(packet,frozen),second=stageRect(packet,frozen);
  assert.deepEqual(first,second);
  assert.notStrictEqual(first,second);
});
