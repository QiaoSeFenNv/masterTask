/** PAG tear I/O. Shares the warmed SDK with reveal; owns a separate file and GL surface. */
var env=require('./env.js');
var shared=require('./pag-runtime.js');
var assets=require('./assets.js');
var textures=require('./tear-textures.js');
var packetSurface=require('./packet-surface.js');
var flight=require('./tear-flight.js');
var template=require('./pag-tear-template.js');
var runtimePromise=null;
function readTemplate(w) {
  var packaged=require('../data/tear-pag.js');
  if(!packaged || packaged.encoding!=='base64' || typeof packaged.data!=='string')throw new Error('PAG tear binary module is invalid');
  var buffer=shared.decodeBase64(w,packaged.data);
  if(!(buffer instanceof ArrayBuffer) || buffer.byteLength!==packaged.byteLength)throw new Error('PAG tear binary length mismatch');
  return buffer;
}
function preload() {
  if(runtimePromise)return runtimePromise;
  if(!shared.supported())return Promise.reject(new Error('PAG runtime is unavailable'));
  var sdk=typeof shared.preloadSdk==='function'?shared.preloadSdk():shared.preload().then(function(r){return r.sdk;});
  runtimePromise=Promise.all([sdk,Promise.resolve().then(function(){return readTemplate(env.getWx());})])
    .then(function(values){return {sdk:values[0],bytes:values[1]};});
  return runtimePromise;
}
function makeCanvas(type,width,height) {
  return shared.makeCanvas(type,width,height,'PAG tear');
}
function destroy(resource) {
  if(!resource || resource.destroyed)return;resource.destroyed=true;
  var handles=[resource.view];
  (resource.poseControls||[]).forEach(function(control){handles.push(control.layer,control.matrix);});
  handles=handles.concat([resource.file],resource.images||[]);
  for(var i=0;i<handles.length;i++)if(handles[i] && typeof handles[i].destroy==='function'){try{handles[i].destroy();}catch(e){}}
  if(resource.gl){try{var extension=resource.gl.getExtension('WEBGL_lose_context');if(extension)extension.loseContext();}catch(e){}}
  var canvases=[resource.canvas,resource.renderCanvas].concat(resource.bitmaps||[]);
  for(var j=0;j<canvases.length;j++)if(canvases[j]){canvases[j].width=1;canvases[j].height=1;}
}
function checkFile(file) {
  if(file.width()!==template.width || file.height()!==template.height || file.duration()!==template.durationMs*1000 || file.frameRate()!==template.frameRate || file.numImages()!==template.textures.length)
    throw new Error('PAG tear template contract mismatch');
  template.textures.forEach(function(texture){
    var layers=file.getLayersByEditableIndex(texture.imageIndex,5);
    try{
      var expected=texture.name==='card-back'?template.cardBacks:texture.name==='fiber'?template.fibers:1;
      if(layers.size()!==expected)throw new Error('PAG tear editable texture layer count mismatch: '+texture.name);
      for(var i=0;i<layers.size();i++){var layer=layers.get(i);try{
        var name=layer.layerName();if(name!==texture.name && name.indexOf(texture.name+'-')!==0)throw new Error('PAG tear texture layer name mismatch: '+texture.name);
      }finally{layer.destroy();}}
    }finally{layers.delete();}
  });
}
/** One packet painting and one atlas readback; copy contiguous RGBA rows into each upload. */
function prepareImages(resource,sdk,file,series,ratio,pixelTypes) {
  var artwork=assets.pack(series.id),foil=assets.foil(series.id),packet=template.packet,cardBack=assets.cardBack();
  var packetBitmap=makeCanvas('2d',Math.round(packet.width*ratio),Math.round(packet.height*ratio));
  resource.bitmaps.push(packetBitmap);
  var packetCtx=packetBitmap.getContext('2d');
  if(!packetCtx)throw new Error('PAG tear packet 2D context is unavailable');
  packetCtx.setTransform(ratio,0,0,ratio,0,0);
  packetSurface.paint(packetCtx,artwork,{x:0,y:0,w:packet.width,h:packet.height},series,{shadow:false,foil:foil});
  var slots=template.textures.map(function(texture){return {
    texture:texture,width:Math.round(texture.width*ratio),height:Math.round(texture.height*ratio),x:0,y:0,
  };});
  var atlasWidth=Math.max.apply(null,slots.map(function(slot){return slot.width;}));
  var x=0,y=0,rowHeight=0;
  slots.slice().sort(function(a,b){return b.height-a.height;}).forEach(function(slot){
    if(x+slot.width>atlasWidth){y+=rowHeight;x=0;rowHeight=0;}
    slot.x=x;slot.y=y;x+=slot.width;rowHeight=Math.max(rowHeight,slot.height);
  });
  var atlas=makeCanvas('2d',atlasWidth,y+rowHeight);resource.bitmaps.push(atlas);
  var c=atlas.getContext('2d');
  if(!c)throw new Error('PAG tear atlas 2D context is unavailable');
  slots.forEach(function(slot){
    var texture=slot.texture;
    // 卡牌抽出、封口条甩飞、撕口闪光与撕口唇边统一由主 Canvas 屏幕坐标绘制，避免舞台裁剪、双层唇边或超宽侧片。
    if(texture.name==='card-back'||texture.name==='series-glow'||texture.name==='packet-mouth'||texture.name.indexOf('strip-')===0)return;
    c.save();c.setTransform(1,0,0,1,0,0);c.beginPath();c.rect(slot.x,slot.y,slot.width,slot.height);c.clip();
    c.setTransform(ratio,0,0,ratio,slot.x,slot.y);
    textures.paint(c,texture.name,texture.width,texture.height,series,artwork,packetSurface.paint,packetSurface.interior,foil,packet,packetBitmap,cardBack);
    c.restore();
  });
  // ImageData is straight RGBA. SDK 4.3.51 copies fromPixels before returning.
  var data=c.getImageData(0,0,atlas.width,atlas.height).data;
  slots.forEach(function(slot){
    var rowBytes=slot.width*4,pixels=new Uint8Array(rowBytes*slot.height);
    if(slot.x===0 && slot.width===atlas.width){
      var start=slot.y*rowBytes;
      pixels.set(data.subarray(start,start+pixels.length));
    }else{
      for(var row=0;row<slot.height;row++){
        var offset=((slot.y+row)*atlas.width+slot.x)*4;
        pixels.set(data.subarray(offset,offset+rowBytes),row*rowBytes);
      }
    }
    var image=sdk.PAGImage.fromPixels(pixels,slot.width,slot.height,pixelTypes.ColorType.RGBA_8888,pixelTypes.AlphaType.Unpremultiplied);
    resource.images.push(image);file.replaceImage(slot.texture.imageIndex,image);
  });
  // These CPU surfaces are preparation-only, not retained for the lifetime of the PAG view.
  resource.bitmaps.forEach(function(bitmap){bitmap.width=1;bitmap.height=1;});resource.bitmaps=[];
}
var artworkWaiters=[];
var artworkListenerBound=false;
function onArtworkLoad(){
  for(var i=artworkWaiters.length-1;i>=0;i--)artworkWaiters[i]();
}
function waitForArtwork(series) {
  var artwork=assets.pack(series.id),cardBack=assets.cardBack();
  if (artwork && cardBack) return Promise.resolve();
  if(!artworkListenerBound){artworkListenerBound=true;assets.onLoad(onArtworkLoad);}
  return new Promise(function(resolve) {
    var done=false,timer=null;
    function finish(){
      if(done)return;
      done=true;
      if(timer!=null){clearTimeout(timer);timer=null;}
      var idx=artworkWaiters.indexOf(check);
      if(idx>=0)artworkWaiters.splice(idx,1);
      resolve();
    }
    function check(){if(assets.pack(series.id) && assets.cardBack())finish();}
    artworkWaiters.push(check);
    timer=setTimeout(finish, 2500);
    if(timer && typeof timer.unref==='function')timer.unref();
  });
}
function create(series) {
  return preload().then(function(runtime){
    var sdk=runtime.sdk,ratio=Math.max(1,Math.min(2,env.size().pixelRatio||1));
    var pixelTypes=require("../vendor/pag/libpag.js").types;
    var resource={view:null,file:null,canvas:null,gl:null,images:[],bitmaps:[],poseControls:[],poseDirty:false,direction:1};
    return sdk.PAGFile.load(runtime.bytes).then(function(file){
      resource.file=file;checkFile(file);
      return waitForArtwork(series).then(function(){
        prepareImages(resource,sdk,file,series,ratio,pixelTypes);
        // Reuse matrices for direction changes; no extra file, view, GL buffer or frame allocation.
        [0,1,2,4,5].forEach(function(index){
          var list=file.getLayersByEditableIndex(index,5);
          try{var layer=list.get(0),control={index:index,layer:layer,matrix:null};resource.poseControls.push(control);
            control.matrix=layer.matrix();
          }finally{list.delete();}
        });
        // SDK applies DPR itself. Compensate the larger pack display (up to
        // DISPLAY_H/HEIGHT) so the scaled stage stays sharp; cap at 2x.
        var dpr=Math.max(1,env.size().pixelRatio||1);
        var displayScale=Math.max(1,(packetSurface.DISPLAY_H||packetSurface.HEIGHT)/packetSurface.HEIGHT);
        var scale=Math.min(2,Math.min(1.5,dpr)*displayScale);
        resource.canvas=makeCanvas('webgl',Math.max(1,Math.floor(template.width*scale/dpr)),Math.max(1,Math.floor(template.height*scale/dpr)));
        resource.gl=resource.canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,depth:false,stencil:false,antialias:false});
        if(!resource.gl)throw new Error('PAG tear WebGL context is unavailable');
        return sdk.PAGView.init(file,resource.canvas,{firstFrame:false});
      });
    }).then(function(view){
      resource.view=view;resource.durationMs=template.durationMs;resource.frameRate=template.frameRate;
      resource.renderCanvas=makeCanvas("2d",resource.canvas.width,resource.canvas.height);
      resource.renderCanvas.isPAGFrame=true;resource.renderCtx=resource.renderCanvas.getContext("2d");
      if(!resource.renderCtx)throw new Error("PAG tear frame snapshot is unavailable");
      // Frame zero hides the curl, fibers and cards. Decode them now, before the swipe.
      var warming=Promise.resolve();
      [0,.08,.60,0].forEach(function(progress,index){warming=warming.then(function(){
        view.setProgress(progress);return view.flush().then(function(result){
          if(index===3){
            if(result===false)throw new Error("PAG tear initial frame was not rendered");
            copyFrame(resource);
          }
        });
      });});
      return warming;
    }).then(function(){
      return resource;
    }).catch(function(error){destroy(resource);throw error;});
  });
}
function out(value){value=value<0?0:value>1?1:value;var k=1-value;return 1-k*k*k;}
function smooth(value){value=value<0?0:value>1?1:value;return value*value*(3-2*value);}
var SMOOTH_RETURN_MS=420;
function setDirection(resource,progress,direction){
  var controls=resource.poseControls;
  if(!controls||!controls.length)return;
  var p=template.packet,cx=p.x+p.width/2,cy=p.y+p.height/2;
  var ms=progress*template.durationMs;
  var baked=p.tiltDegrees*(1-out(ms/p.returnMs));
  var smoothTilt=p.tiltDegrees*(1-out(ms/SMOOTH_RETURN_MS));
  var dir=direction===-1?-1:1;
  var tiltDelta=dir*smoothTilt-baked;
  // Sync baked packet-body drop/scale (baseline tear-flight: smooth((ms-110)/1210)) to current flight.packet(progress)
  // so the PAG body and main-Canvas torn foil rim share one exact tear seam without vertical split or card-back gap.
  var bakedQ=smooth((ms-110)/1210);
  var bakedDrop=bakedQ*96;
  var bakedScale=1-bakedQ*0.035;
  var exit=flight.packet(progress);
  var dy=exit.drop-bakedDrop;
  var sRatio=bakedScale>1e-4?exit.scale/bakedScale:1;
  if(dir!==-1 && Math.abs(tiltDelta)<0.001 && Math.abs(dy)<0.01 && Math.abs(sRatio-1)<0.0005){
    if(!resource.poseDirty)return;
    for(var r=0;r<controls.length;r++){controls[r].matrix.reset();controls[r].layer.setMatrix(controls[r].matrix);}
    resource.poseDirty=false;
    return;
  }
  resource.poseDirty=true;
  var stripTx=dir===-1?-2*(28+32*out(ms/480/.85)):0;
  var pivotY=cy+exit.drop;
  for(var i=0;i<controls.length;i++){
    var control=controls[i],m=control.matrix;m.reset();
    if(control.index<=2){if(stripTx)m.setTranslate(stripTx,0);}
    else if(control.index===4||control.index===5){
      if(Math.abs(dy)>=0.01)m.setTranslate(0,dy);
      if(Math.abs(sRatio-1)>=0.0005 && typeof m.postScale==='function')m.postScale(sRatio,sRatio,cx,pivotY);
      if(Math.abs(tiltDelta)>=0.001){
        if(typeof m.postRotate==='function')m.postRotate(tiltDelta,cx,pivotY);
        else m.setRotate(tiltDelta,cx,pivotY);
      }
    }
    control.layer.setMatrix(m);
  }
}
function copyFrame(resource){
  // Consume the GL frame in the flush microtask, before the non-preserved buffer is discarded.
  var c=resource.renderCtx,op=c.globalCompositeOperation;c.globalCompositeOperation="copy";
  if(c.globalCompositeOperation!=="copy")c.clearRect(0,0,resource.renderCanvas.width,resource.renderCanvas.height);
  try{c.drawImage(resource.canvas,0,0);}finally{c.globalCompositeOperation=op;}
}
function flush(resource,progress,direction){
  resource.view.setProgress(progress);setDirection(resource,progress,direction==null?resource.direction:direction);
  return resource.view.flush().then(function(result){if(result!==false)copyFrame(resource);return result;});
}
module.exports={supported:shared.supported,preload:preload,create:create,flush:flush,destroy:destroy};
