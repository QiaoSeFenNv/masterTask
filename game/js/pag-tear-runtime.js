/** PAG tear I/O. Shares the warmed SDK with reveal; owns a separate file and GL surface. */
var env=require('./env.js');
var shared=require('./pag-runtime.js');
var textures=require('./tear-textures.js');
var packetSurface=require('./packet-surface.js');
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
  var handles=[resource.view,resource.file].concat(resource.images||[]);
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
/** Keep all editable slots, but upload only the fibers with visible pixels. */
function prepareImages(resource,sdk,file,series,ratio,pixelTypes) {
  template.textures.forEach(function(texture){
    var width=Math.round(texture.width*ratio),height=Math.round(texture.height*ratio);
    var pixels;
    if(texture.name==='fiber'){
      var bitmap=makeCanvas('2d',width,height);resource.bitmaps.push(bitmap);
      var c=bitmap.getContext('2d');
      if(!c)throw new Error('PAG tear fiber context is unavailable');
      c.setTransform(ratio,0,0,ratio,0,0);
      textures.paint(c,texture.name,texture.width,texture.height,series);
      pixels=new Uint8Array(c.getImageData(0,0,width,height).data);
    }else{
      pixels=new Uint8Array(width*height*4);
    }
    var image=sdk.PAGImage.fromPixels(pixels,width,height,pixelTypes.ColorType.RGBA_8888,pixelTypes.AlphaType.Unpremultiplied);
    resource.images.push(image);file.replaceImage(texture.imageIndex,image);
  });
  resource.bitmaps.forEach(function(bitmap){bitmap.width=1;bitmap.height=1;});resource.bitmaps=[];
}
function create(series) {
  return preload().then(function(runtime){
    var sdk=runtime.sdk,ratio=Math.max(1,Math.min(2,env.size().pixelRatio||1));
    var pixelTypes=require("../vendor/pag/libpag.js").types;
    var resource={view:null,file:null,canvas:null,gl:null,images:[],bitmaps:[],direction:1};
    return sdk.PAGFile.load(runtime.bytes).then(function(file){
      resource.file=file;checkFile(file);
      prepareImages(resource,sdk,file,series,ratio,pixelTypes);
      // SDK applies DPR itself. Compensate the larger pack display (up to
      // DISPLAY_H/HEIGHT) so the scaled stage stays sharp; cap at 2x.
      var dpr=Math.max(1,env.size().pixelRatio||1);
      var displayScale=Math.max(1,(packetSurface.DISPLAY_H||packetSurface.HEIGHT)/packetSurface.HEIGHT);
      var scale=Math.min(2,Math.min(1.5,dpr)*displayScale);
      resource.canvas=makeCanvas('webgl',Math.max(1,Math.floor(template.width*scale/dpr)),Math.max(1,Math.floor(template.height*scale/dpr)));
      resource.gl=resource.canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,depth:false,stencil:false,antialias:false});
      if(!resource.gl)throw new Error('PAG tear WebGL context is unavailable');
      return sdk.PAGView.init(file,resource.canvas,{firstFrame:false});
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
function copyFrame(resource){
  // Consume the GL frame in the flush microtask, before the non-preserved buffer is discarded.
  var c=resource.renderCtx,op=c.globalCompositeOperation;c.globalCompositeOperation="copy";
  if(c.globalCompositeOperation!=="copy")c.clearRect(0,0,resource.renderCanvas.width,resource.renderCanvas.height);
  try{c.drawImage(resource.canvas,0,0);}finally{c.globalCompositeOperation=op;}
}
function flush(resource,progress){
  resource.view.setProgress(progress);
  return resource.view.flush().then(function(result){if(result!==false)copyFrame(resource);return result;});
}
module.exports={supported:shared.supported,preload:preload,create:create,flush:flush,destroy:destroy};
