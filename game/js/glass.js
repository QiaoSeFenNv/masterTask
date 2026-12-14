/**
 * Liquid-glass panels, translated to Canvas 2D for the mini game.
 *
 * The Liquid Glass UI library (WebGL2 + React) builds the look from six
 * layers: tint, frost, a rim lens that bends the backdrop hardest at the
 * edge (with red bending further than blue), a rim shine, a 1px hairline
 * and a shadow. A mini game has no WebGL2 and no DOM, so the same material
 * is rebuilt from Canvas 2D primitives:
 *
 *   - frost: the background is captured once per frame at 1/4 size into a
 *     shared offscreen canvas; drawing it back upscaled IS the blur, so
 *     every panel reuses one cheap capture instead of blurring per panel.
 *   - rim lens: the captured background is sampled a touch smaller than
 *     the panel and stretched to fill it, so the backdrop reads magnified
 *     toward the centre (a real per-pixel bend needs a shader; this is
 *     the honest Canvas 2D stand-in).
 *   - tint: a white wash (light glass: 85% white) so text stays legible.
 *   - rim shine: a soft white gradient from the top edge.
 *   - hairline: a 1px dark line at ~8% on the rim.
 *   - shadow: a soft dark band above the panel, separating it from content.
 *
 * Usage (render loop, after background + content, before the panels):
 *   glass.capture();                       // snapshot the canvas, 1/4 scale
 *   if (!glass.paint(x, y, w, h, r, opts)) {
 *     // flat fallback: draw the old solid fill instead
 *   }
 *
 * paint() samples the shared capture, so it also works while rendering to
 * an offscreen canvas (the card sheet): capture on the main canvas first,
 * then paint inside the offscreen pass.
 *
 * Never throws. On any failure (no offscreen canvas, the mock canvas in
 * Node tests) capture() / paint() return false and the caller keeps the
 * current flat fill, so the game looks exactly as before.
 */

var draw = require("./draw.js");
var env = require("./env.js");

var SCALE = 0.25; // capture at 1/4 size; upscaling it is the frost
var MAGNIFY = 1.05; // rim lens: sample a touch smaller, stretch to the panel
var TINT = "rgba(255,255,255,0.80)"; // light glass tint (Apple light glass: 85% white)
var SHINE_TOP = 0.13; // rim shine at the top edge
var HAIRLINE = "rgba(0,0,0,0.08)"; // 1px dark hairline on light glass
var SHADOW_H = 14; // soft shadow band above the panel, design units
var SHADOW_ALPHA = 0.30;

var EMPTY_OPTS = {};
var shadowStopsCache = {};
var shadowStopsCount = 0;
var shineStopsCache = {};
var shineStopsCount = 0;

var bg = null; // shared low-res capture of the main canvas
var bgCtx = null;
var bgValid = false;

function shadowStops(sa) {
  var key = String(sa);
  if (!shadowStopsCache[key]) {
    if (shadowStopsCount >= 32) { shadowStopsCache = {}; shadowStopsCount = 0; }
    shadowStopsCache[key] = [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0," + sa + ")"]];
    shadowStopsCount++;
  }
  return shadowStopsCache[key];
}

function shineStops(shine) {
  var key = String(shine);
  if (!shineStopsCache[key]) {
    if (shineStopsCount >= 32) { shineStopsCache = {}; shineStopsCount = 0; }
    shineStopsCache[key] = [[0, "rgba(255,255,255," + shine + ")"], [1, "rgba(255,255,255,0)"]];
    shineStopsCount++;
  }
  return shineStopsCache[key];
}

function makeOffscreen(w, h) {
  try {
    var api = env.getWx && env.getWx();
    if (api && typeof api.createOffscreenCanvas === "function") {
      var c = api.createOffscreenCanvas({ type: "2d", width: w, height: h });
      if (c && c.getContext && c.getContext("2d")) return c;
    }
  } catch (e) {}
  try {
    if (typeof document !== "undefined" && document.createElement) {
      var d = document.createElement("canvas");
      d.width = w;
      d.height = h;
      if (d.getContext("2d")) return d;
    }
  } catch (e2) {}
  return null;
}

/** Snapshot the current canvas at 1/4 size. Call before painting panels. */
function capture() {
  bgValid = false;
  var main;
  try {
    main = draw.getCanvas();
  } catch (e) {
    return false;
  }
  if (!main || !main.width || !main.height) return false;
  var w = Math.max(2, Math.round(main.width * SCALE));
  var h = Math.max(2, Math.round(main.height * SCALE));
  try {
    if (!bg || bg.width !== w || bg.height !== h) {
      if (bg) {
        try { bg.width = 1; bg.height = 1; } catch (e0) {}
      }
      bg = makeOffscreen(w, h);
      bgCtx = bg ? bg.getContext("2d") : null;
      if (!bg || !bgCtx) {
        bg = null;
        bgCtx = null;
        return false;
      }
    }
    bgCtx.setTransform(1, 0, 0, 1, 0, 0);
    bgCtx.clearRect(0, 0, w, h);
    bgCtx.drawImage(main, 0, 0, main.width, main.height, 0, 0, w, h);
    bgValid = true;
    return true;
  } catch (e) {
    bgValid = false;
    return false;
  }
}

/**
 * Paint a glass panel at design-unit rect (x, y, w, h) with corner radius r.
 * opts: tint, magnify, shine, hairline, shadow (false to skip), shadowH,
 * shadowAlpha. Returns false when glass is unavailable (caller draws flat).
 */
function paint(x, y, w, h, r, opts) {
  opts = opts || EMPTY_OPTS;
  if (!(w > 0 && h > 0)) return false;
  var main;
  var c;
  try {
    main = draw.getCanvas();
    c = draw.getCtx();
  } catch (e) {
    return false;
  }
  if (!main || !main.width || !bgValid || !bg) return false;
  var clipped = false;
  try {
    var s = main.width / env.DESIGN_WIDTH;
    if (!s || !isFinite(s)) return false;

    // Rim lens: compute sample bounds before painting anything so out-of-bounds
    // returns cleanly without leaving an orphaned shadow band above the fallback.
    var bs = SCALE * s; // design unit -> captured-bg pixel
    var mag = opts.magnify == null ? MAGNIFY : opts.magnify;
    if (!(mag > 0)) mag = MAGNIFY;
    var cx = (x + w / 2) * bs;
    var cy = (y + h / 2) * bs;
    var sw = (w * bs) / mag;
    var sh2 = (h * bs) / mag;
    var sx = cx - sw / 2;
    var sy = cy - sh2 / 2;
    if (sx < 0) {
      sw += sx;
      sx = 0;
    }
    if (sy < 0) {
      sh2 += sy;
      sy = 0;
    }
    if (sx + sw > bg.width) sw = bg.width - sx;
    if (sy + sh2 > bg.height) sh2 = bg.height - sy;
    if (sw <= 0 || sh2 <= 0) return false;

    // Soft shadow band above the panel, separating it from the content.
    if (opts.shadow !== false) {
      var sh = opts.shadowH == null ? SHADOW_H : opts.shadowH;
      var sa = opts.shadowAlpha == null ? SHADOW_ALPHA : opts.shadowAlpha;
      if (sh > 0 && sa > 0) {
        c.fillStyle = draw.gradient(0, y - sh, 0, y, shadowStops(sa));
        c.fillRect(x, y - sh, w, sh);
      }
    }

    // Clip to the panel, then lay the frosted backdrop inside it.
    draw.clipRoundRect(x, y, w, h, r);
    clipped = true;

    c.drawImage(bg, sx, sy, sw, sh2, x, y, w, h);

    // Tint so text stays legible over any backdrop.
    c.fillStyle = opts.tint || TINT;
    c.fillRect(x, y, w, h);

    // Rim shine: light from the top edge, fading halfway down.
    var shine = opts.shine == null ? SHINE_TOP : opts.shine;
    if (shine > 0) {
      c.fillStyle = draw.gradient(0, y, 0, y + h * 0.5, shineStops(shine));
      c.fillRect(x, y, w, h * 0.5);
    }

    draw.restore();
    clipped = false;

    // Hairline on the rim, one device pixel wide.
    draw.strokeRoundRect(x, y, w, h, r, opts.hairline || HAIRLINE, 1 / s);
    return true;
  } catch (e) {
    if (clipped) {
      try {
        draw.restore();
      } catch (e2) {}
    }
    return false;
  }
}

function invalidate() {
  bgValid = false;
}

module.exports = {
  capture: capture,
  paint: paint,
  invalidate: invalidate,
};
