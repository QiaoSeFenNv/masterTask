/** WeChat mini-game PAG I/O and bitmap preparation. No autonomous PAG play loop. */
var env = require("./env.js");
var draw = require("./draw.js");
var cardface = require("./cardface.js");
var assets = require("./assets.js");
var template = require("./pag-template.js");
var ROLE_WAIT_MS = 2500;
var runtimePromise = null;
var sdkPromise = null;
var BASE64_TABLE = null;

function base64Table() {
  if (BASE64_TABLE) return BASE64_TABLE;
  var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var table = new Uint8Array(128);
  for (var i = 0; i < alphabet.length; i++) table[alphabet.charCodeAt(i)] = i;
  BASE64_TABLE = table;
  return table;
}
function decodeBase64(w, text) {
  if (w && typeof w.base64ToArrayBuffer === "function") return w.base64ToArrayBuffer(text);
  var table = base64Table();
  var len = text.length;
  var padding = len >= 2 && text.charCodeAt(len - 2) === 61 ? 2 : len >= 1 && text.charCodeAt(len - 1) === 61 ? 1 : 0;
  var bytes = new Uint8Array((len * 3) / 4 - padding);
  var at = 0;
  for (var i = 0; i < len; i += 4) {
    var c0 = text.charCodeAt(i), c1 = text.charCodeAt(i + 1), c2 = text.charCodeAt(i + 2), c3 = text.charCodeAt(i + 3);
    var value = ((c0 < 128 ? table[c0] : 0) << 18) | ((c1 < 128 ? table[c1] : 0) << 12) |
      ((c2 === 61 || c2 >= 128 ? 0 : table[c2]) << 6) | (c3 === 61 || c3 >= 128 ? 0 : table[c3]);
    if (at < bytes.length) bytes[at++] = (value >> 16) & 255;
    if (at < bytes.length) bytes[at++] = (value >> 8) & 255;
    if (at < bytes.length) bytes[at++] = value & 255;
  }
  return bytes.buffer;
}

function supported() {
  var w = env.getWx();
  return typeof WXWebAssembly !== "undefined" && WXWebAssembly &&
    typeof WXWebAssembly.instantiate === "function" && w &&
    typeof w.getFileSystemManager === "function" &&
    (typeof w.createOffscreenCanvas === "function" || typeof w.createCanvas === "function");
}
/** The mini-game filesystem may reject package .pag paths; load the generated binary module. */
function readTemplate(w) {
  return Promise.resolve().then(function () {
    var packaged = require("../data/reveal-pag.js");
    if (!packaged || packaged.encoding !== "base64" || typeof packaged.data !== "string") throw new Error("PAG binary module is invalid");
    var buffer = decodeBase64(w, packaged.data);
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== packaged.byteLength) throw new Error("PAG binary length mismatch");
    return buffer;
  });
}
function preloadSdk() {
  if (sdkPromise) return sdkPromise;
  if (!supported()) return Promise.reject(new Error("PAG runtime is unavailable"));
  sdkPromise = Promise.resolve().then(function () {
    return require("../vendor/pag/libpag.js").PAGInit({
      locateFile: function () { return "/vendor/pag/libpag.wasm.br"; },
    });
  });
  return sdkPromise;
}
function preload() {
  if (runtimePromise) return runtimePromise;
  if (!supported()) return Promise.reject(new Error("PAG runtime is unavailable"));
  var w = env.getWx();
  runtimePromise = Promise.all([
    preloadSdk(),
    readTemplate(w),
  ]).then(function (values) { return { sdk: values[0], bytes: values[1] }; });
  return runtimePromise;
}
function makeCanvas(type, width, height, label) {
  var w = env.getWx();
  var canvas;
  if (w && typeof w.createOffscreenCanvas === "function") {
    try { canvas = w.createOffscreenCanvas({ type: type, width: width, height: height }); } catch (e) {}
  }
  if (!canvas && w && typeof w.createCanvas === "function") canvas = w.createCanvas();
  if (!canvas || canvas === draw.getCanvas()) throw new Error("No secondary canvas for " + (label || "PAG"));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  return canvas;
}
function roleBitmap(role) {
  var ratio = Math.max(1, Math.min(2, env.size().pixelRatio || 1));
  var width = template.card.width;
  var height = template.card.height;
  var bitmap = makeCanvas("2d", Math.round(width * ratio), Math.round(height * ratio));
  try {
    draw.withCanvas(bitmap, function (ctx) {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      cardface.paint(1, 1, width - 2, height - 2, template.card.radius, role, {
        border: role.accent || "#e8d7ae", borderWidth: 2,
      });
    });
  } catch (error) {
    bitmap.width = 1;
    bitmap.height = 1;
    throw error;
  }
  return bitmap;
}
function destroy(resource) {
  if (!resource || resource.destroyed) return;
  resource.destroyed = true;
  resource.portraitImage = null;
  var handles = [resource.view, resource.file, resource.image];
  for (var i = 0; i < handles.length; i++) {
    if (handles[i] && typeof handles[i].destroy === "function") {
      try { handles[i].destroy(); } catch (e) {}
    }
  }
  if (resource.gl) {
    try {
      var extension = resource.gl.getExtension("WEBGL_lose_context");
      if (extension) extension.loseContext();
    } catch (e) {}
  }
  var canvases = [resource.canvas, resource.glCanvas, resource.bitmap];
  for (var j = 0; j < canvases.length; j++) {
    if (canvases[j]) { canvases[j].width = 1; canvases[j].height = 1; }
  }
}
function isStale(resource, role) {
  if (!resource || !role || !role.id || typeof assets.peekRole !== "function") return false;
  var current = assets.peekRole(role.id);
  return Boolean(current && resource.portraitImage !== current);
}
function create(role) {
  var portraitReady = role && role.id && typeof assets.waitRole === "function"
    ? assets.waitRole(role.id, ROLE_WAIT_MS)
    : Promise.resolve(null);
  return preload().then(function (runtime) {
    var sdk = runtime.sdk;
    var resource = { view: null, file: null, image: null, canvas: null, glCanvas: null, bitmap: null, gl: null, portraitImage: null };
    return sdk.PAGFile.load(runtime.bytes).then(function (file) {
      resource.file = file;
      if (file.width() !== template.width || file.height() !== template.height ||
          file.duration() !== template.durationMs * 1000 || file.frameRate() !== template.frameRate ||
          file.numImages() <= template.card.imageIndex) throw new Error("PAG reveal template contract mismatch");
      var layers = file.getLayersByEditableIndex(template.card.imageIndex, 5);
      try {
        if (layers.size() !== 1) throw new Error("PAG card must have one editable image layer");
        var cardLayer = layers.get(0);
        try {
          if (cardLayer.layerName() !== template.card.layerName) throw new Error("PAG card layer name mismatch");
        } finally { cardLayer.destroy(); }
      } finally { layers.delete(); }
      return portraitReady;
    }).then(function () {
      resource.portraitImage = role && role.id && typeof assets.peekRole === "function" ? assets.peekRole(role.id) : null;
      resource.bitmap = roleBitmap(role);
      resource.image = sdk.PAGImage.fromSource(resource.bitmap);
      resource.file.replaceImage(template.card.imageIndex, resource.image);
      // SDK 4.3.51 applies device DPR in PAGView.init. Bound the final GL buffer to 2x.
      var dpr = Math.max(1, env.size().pixelRatio || 1);
      var scale = Math.min(2, dpr);
      resource.glCanvas = makeCanvas("webgl", Math.max(1, Math.round(template.width * scale / dpr)), Math.max(1, Math.round(template.height * scale / dpr)));
      resource.gl = resource.glCanvas.getContext("webgl", {
        alpha: true, premultipliedAlpha: true,
        depth: false, stencil: false, antialias: false,
      });
      if (!resource.gl) throw new Error("PAG WebGL context is unavailable");
      return sdk.PAGView.init(resource.file, resource.glCanvas, { firstFrame: false });
    }).then(function (view) {
      resource.view = view;
      resource.durationMs = template.durationMs;
      resource.frameRate = template.frameRate;
      // pag-reveal.js reads resource.canvas on later RAFs, so expose a stable 2D frame there.
      resource.canvas = makeCanvas("2d", resource.glCanvas.width, resource.glCanvas.height);
      resource.canvas.isPAGFrame = true;
      resource.renderCtx = resource.canvas.getContext("2d");
      if (!resource.renderCtx) throw new Error("PAG reveal frame snapshot is unavailable");
      view.setProgress(0);
      return view.flush().then(function (result) {
        if (result === false) throw new Error("PAG reveal initial frame was not rendered");
        copyFrame(resource);
      });
    }).then(function () { return resource; }).catch(function (error) {
      destroy(resource);
      throw error;
    });
  });
}
function copyFrame(resource) {
  // No delayed GL readback or screenshot API: preserve only the already-flushed 2D bitmap.
  var c = resource.renderCtx, op = c.globalCompositeOperation;
  c.globalCompositeOperation = "copy";
  if (c.globalCompositeOperation !== "copy") c.clearRect(0, 0, resource.canvas.width, resource.canvas.height);
  try { c.drawImage(resource.glCanvas, 0, 0); }
  finally { c.globalCompositeOperation = op; }
}
function flush(resource, progress) {
  resource.view.setProgress(progress);
  return resource.view.flush().then(function (result) {
    if (result !== false) copyFrame(resource);
    return result;
  });
}
module.exports = {
  supported: supported,
  preload: preload,
  preloadSdk: preloadSdk,
  decodeBase64: decodeBase64,
  makeCanvas: makeCanvas,
  isStale: isStale,
  create: create,
  flush: flush,
  destroy: destroy,
};
