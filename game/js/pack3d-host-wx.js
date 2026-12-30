/** Mini-game host. WebGL is an offscreen canvas composited onto the primary 2D game canvas. Device validation pending. */
var env = require('./env.js');
var layout = require('./layout.js');
var createPack3DFlow = require('./pack3d-flow.js').createPack3DFlow;
var packScene = require('./pack3d-scene.js');
var createPackScene = packScene.createPackScene;
var assets = require('./assets.js');
function installWxPack3D(options) {
  var w = options.wx, game = options.game, app = options.app;
  if (!w || typeof w.loadSubpackage !== 'function' || typeof w.createCanvas !== 'function') return null;
  var canvas = null, visible = false, hidden = false, active = null, last = null, ended = false;
  var artReady = null;
  function createPrintCanvas(width, height) {
    var c = typeof w.createOffscreenCanvas === 'function' ? w.createOffscreenCanvas({type: '2d', width: width, height: height}) : w.createCanvas();
    c.width = width; c.height = height; return c;
  }
  function loadArtwork() {
    if (!artReady) {
      artReady = new Promise(function (resolve, reject) {
        w.loadSubpackage({name: 'pack3d', success: resolve, fail: reject});
      }).then(function () {
        return new Promise(function (resolve) {
          var art = w.createImage();
          var timeout = setTimeout(function () { finish(null); }, 1500);
          function finish(value) {
            clearTimeout(timeout);
            art.onload = art.onerror = null;
            resolve(value);
          }
          art.onload = function () { finish(art); };
          art.onerror = function () { finish(null); };
          try { art.src = 'subpackages/pack3d/pack-art.jpg'; }
          catch (_) { finish(null); }
        });
      });
      artReady.catch(function () { artReady = null; });
    }
    return artReady;
  }
  function dimensions() {
    var vp = env.viewport(), scale = env.size().width / 375;
    var top = layout.contentTop(vp) + 50, height = Math.max(1, layout.contentBottom(vp) - top - 48);
    return {width: env.size().width, height: height * scale, focusHeight: .8, top: top, designHeight: height};
  }
  var flow = createPack3DFlow(game.store, {
    now: function () { return Date.now(); },
    reduced: function () { return require('./pack-motion.js').reduced(); },
    hidden: function () { return hidden; }, dimensions: dimensions,
    show: function (value) { visible = value; },
    redraw: function () { game.render(); },
    onPose: function () { if (visible) game.render(); },
    onError: function (error) { console.warn('微信3D选包回退2D', error); },
    load: function () {
      var series = game.store.state.anim.series;
      return loadArtwork().then(function (art) {
        var adapter = options.adapter || require('../subpackages/pack3d/index.js');
        // The primary canvas was created by app.boot; subsequent canvases are offscreen in mini-games.
        canvas = w.createCanvas();
        canvas.createImage = function () { return w.createImage(); };
        var THREE = adapter.createScopedThreejs(canvas);
        THREE.MathUtils = THREE.MathUtils || THREE.Math;
        var context = null, maxTextureSize = 0, device = {};
        try {
          context = canvas.getContext('webgl', {alpha: true, antialias: true});
          if (context) maxTextureSize = context.getParameter(context.MAX_TEXTURE_SIZE);
        } catch (_) {}
        try {
          device = (typeof w.getDeviceInfo === 'function' ? w.getDeviceInfo() :
            typeof w.getSystemInfoSync === 'function' ? w.getSystemInfoSync() : {}) || {};
        } catch (_) {}
        var artwork = packScene.createPackArtwork({art: art, createCanvas: createPrintCanvas,
          deviceCapabilities: {benchmarkLevel: device.benchmarkLevel, maxTextureSize: maxTextureSize}});
        if (art) assets.setPackSurface(series, artwork.front, artwork.back);
        return function (sceneOptions) {
          if (!context) throw new Error('wx WebGL context unavailable');
          return createPackScene(THREE, canvas, Object.assign({}, sceneOptions, {
            context: context, artwork: artwork, pixelRatio: env.size().pixelRatio,
            onSurface: art ? function (textures) { assets.setPackSurface(series, textures.front, textures.back); } : undefined,
            createCanvas: createPrintCanvas,
            now: function () { return Date.now(); },
            requestFrame: function (fn) { return canvas.requestAnimationFrame(function () { fn(Date.now()); }); },
            cancelFrame: function (id) { canvas.cancelAnimationFrame(id); },
          }));
        };
      });
    },
  });
  function point(touch) {
    var d = dimensions(), scale = env.size().width / 375;
    return {x: touch.clientX != null ? touch.clientX : touch.x, y: (touch.clientY != null ? touch.clientY : touch.y) - d.top * scale};
  }
  function find(list) { return (list || []).filter(function (t) { return t.identifier === active; })[0]; }
  function hide() { hidden = true; if (active !== null) flow.pointerUp(last.x, last.y, active, true); active = null; flow.sync(); }
  function show() { hidden = false; flow.sync(); }
  function resize() { env.refreshMetrics(); flow.resize(); }
  if (w.onHide) w.onHide(hide); if (w.onShow) w.onShow(show); if (w.onWindowResize) w.onWindowResize(resize);
  var host = {
    // app.boot maps wx.onTouchStart/Move/End/Cancel into these methods before its 2D gesture handling.
    touchStart: function (e) {
      if (!visible || game.store.state.confirmModal || game.store.state.adBusy || game.store.state.adMock) return false;
      if (active !== null) return true;
      var t = (e.touches || [])[0]; if (!t) return false;
      var p = point(t), d = dimensions();
      if (p.y < 0 || p.y > d.height) return false;
      active = t.identifier; last = p; flow.pointerDown(p.x, p.y, active); return true;
    },
    touchMove: function (e) { if (active === null) return false; var t = find(e.touches); if (t) { last = point(t); flow.pointerMove(last.x, last.y, active); } return true; },
    touchEnd: function (e) {
      if (active === null) return false; var t = find(e.changedTouches);
      if (!t && !e.canceled && (e.changedTouches || []).length) return true;
      var p = t ? point(t) : last, id = active; active = null;
      flow.pointerUp(p.x, p.y, id, Boolean(e.canceled)); return true;
    },
    paint: function (ctx) { if (visible && canvas) { var d = dimensions(); ctx.drawImage(canvas, 0, d.top, 375, d.designHeight); } },
    snapshot: flow.snapshot,
    dispose: function () {
      if (ended) return; ended = true; flow.dispose(); app.setPack3DHost(null);
      if (w.offHide) w.offHide(hide); if (w.offShow) w.offShow(show); if (w.offWindowResize) w.offWindowResize(resize);
    },
  };
  app.setPack3DHost(host);
  loadArtwork().then(function (art) {
    if (ended || !art) return;
    var print = packScene.createPackArtwork({art: art, createCanvas: createPrintCanvas});
    assets.setPackSurface('joy', print.front, print.back);
    game.render();
  }).catch(function () { /* Home may continue with its existing cover. */ });
  return host;
}
module.exports = {installWxPack3D: installWxPack3D};
