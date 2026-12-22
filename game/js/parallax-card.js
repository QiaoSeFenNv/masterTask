/**
 * 2.5D three-layer Canvas parallax renderer for multi-layer cards (psycheeros).
 * Layers (all 720x1280 cover-cropped to card bounds):
 *   1. bg    — moves opposite to drag/tilt (recessed depth)
 *   2. glow  — lightweight pre-generated offscreen silhouette rim halo (zero per-frame blur)
 *   3. fg    — moves positively with drag/tilt, capped within ±14px scaled by card width
 *   4. frame — moves positively with a small subtle offset
 * No timers, RAF, store state, or per-frame gradient/blur allocations.
 */
var env = require("./env.js");
var draw = require("./draw.js");
var theme = require("./theme.js");
var animation = require("./animation.js");
var assets = require("./assets.js");

var REF_CARD_W = 280;
var MAX_FG_PX = 14;
var BG_RATIO = -0.6;
var FG_RATIO = 1.0;
var FRAME_RATIO = 0.25;
var Y_AXIS_RATIO = 0.72;

var BG_SCALE = 1.1;
var FG_SCALE = 1.04;
var FRAME_SCALE = 1.04;

var RETURN_MS = 420;
var LERP = 0.16;
var EPSILON = 0.0005;

var GLOW_W = 140;
var GLOW_H = 210;
var GLOW_RING_1 = 2.4;
var GLOW_RING_2 = 4.4;
var GLOW_DIRS = [
  [1, 0], [0.7071, 0.7071], [0, 1], [-0.7071, 0.7071],
  [-1, 0], [-0.7071, -0.7071], [0, -1], [0.7071, -0.7071],
];

var EMPTY_OPTS = {};
var DEFAULT_GLOW_COLOR = "#ffd8e8";

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

function shrinkCanvas(target) {
  if (!target) return;
  try {
    target.width = 1;
    target.height = 1;
  } catch (_) {}
}

/** Pure parallax displacement math: bg opposite, fg positive (<= ±14px scaled by cardW; optional boost for Lv3), frame small positive. */
function computeOffsets(nx, ny, cardW, cardH, boost) {
  var cx = isFinite(nx) ? clamp(nx, -1, 1) : 0;
  var cy = isFinite(ny) ? clamp(ny, -1, 1) : 0;
  var w = cardW > 0 ? cardW : REF_CARD_W;
  var scaleBoost = typeof boost === "number" && isFinite(boost) && boost > 0 ? clamp(boost, 0.5, 1.3) : 1;
  var maxFg = MAX_FG_PX * scaleBoost;
  var fgMaxX = Math.min(maxFg, maxFg * (w / REF_CARD_W));
  var fgMaxY = Math.min(maxFg, fgMaxX * Y_AXIS_RATIO);
  return {
    nx: cx || 0,
    ny: cy || 0,
    fgMaxX: fgMaxX,
    fgMaxY: fgMaxY,
    bgX: (cx * fgMaxX * BG_RATIO) || 0,
    bgY: (cy * fgMaxY * BG_RATIO) || 0,
    fgX: (cx * fgMaxX * FG_RATIO) || 0,
    fgY: (cy * fgMaxY * FG_RATIO) || 0,
    frameX: (cx * fgMaxX * FRAME_RATIO) || 0,
    frameY: (cy * fgMaxY * FRAME_RATIO) || 0,
  };
}

/** Return { bg, fg, frame } only when all 3 layers are loaded; triggers lazy load for supported roles. */
function layersFor(role) {
  if (!role || !role.id || typeof assets.parallax !== "function") return null;
  return assets.parallax(role.id);
}

function hasRole(role) {
  if (!role || !role.id || typeof assets.hasParallax !== "function") return false;
  return Boolean(assets.hasParallax(role.id));
}

/* ---------------- Smooth pose & release return ---------------- */

function createPose() {
  return {
    nx: 0,
    ny: 0,
    targetX: 0,
    targetY: 0,
    active: false,
    tiltX: 0,
    tiltY: 0,
    tiltActive: false,
    returning: null,
    lastTime: null,
  };
}

function setTarget(pose, nx, ny) {
  if (!pose || !isFinite(nx) || !isFinite(ny)) return false;
  nx = clamp(nx, -1, 1);
  ny = clamp(ny, -1, 1);
  var changed = !pose.active || nx !== pose.targetX || ny !== pose.targetY;
  pose.targetX = nx;
  pose.targetY = ny;
  pose.active = true;
  pose.returning = null;
  return changed;
}

function release(pose, time) {
  if (!pose) return false;
  if (!pose.active && pose.returning) return false;
  var moving = Math.abs(pose.nx) > EPSILON || Math.abs(pose.ny) > EPSILON;
  var changed = pose.active || moving;
  pose.targetX = 0;
  pose.targetY = 0;
  pose.active = false;
  pose.tiltActive = false;
  pose.tiltX = 0;
  pose.tiltY = 0;
  if (moving) {
    pose.returning = {
      at: time == null ? animation.now() : time,
      nx: pose.nx,
      ny: pose.ny,
    };
  } else {
    pose.nx = 0;
    pose.ny = 0;
    pose.returning = null;
  }
  return changed;
}

function setTilt(pose, nx, ny) {
  if (!pose || pose.active || !isFinite(nx) || !isFinite(ny)) return false;
  nx = clamp(nx, -1, 1);
  ny = clamp(ny, -1, 1);
  var changed = !pose.tiltActive || Math.abs(nx - pose.tiltX) > EPSILON || Math.abs(ny - pose.tiltY) > EPSILON;
  pose.tiltX = nx;
  pose.tiltY = ny;
  pose.tiltActive = true;
  pose.returning = null;
  return changed;
}

function clearTilt(pose, time) {
  if (!pose || !pose.tiltActive) return false;
  pose.tiltActive = false;
  pose.tiltX = 0;
  pose.tiltY = 0;
  if (!pose.active) return release(pose, time);
  return true;
}

function destOf(pose) {
  if (pose.active) return { x: pose.targetX, y: pose.targetY };
  if (pose.tiltActive) return { x: pose.tiltX, y: pose.tiltY };
  return { x: 0, y: 0 };
}

function busy(pose) {
  if (!pose) return false;
  if (pose.returning) return true;
  var d = destOf(pose);
  return Math.abs(pose.nx - d.x) > EPSILON || Math.abs(pose.ny - d.y) > EPSILON;
}

function reset(pose) {
  if (!pose) return;
  pose.nx = 0;
  pose.ny = 0;
  pose.targetX = 0;
  pose.targetY = 0;
  pose.active = false;
  pose.tiltX = 0;
  pose.tiltY = 0;
  pose.tiltActive = false;
  pose.returning = null;
  pose.lastTime = null;
}

function update(pose, time, enabled, reduced) {
  if (!pose) return;
  if (!enabled) {
    reset(pose);
    return;
  }
  var dt = pose.lastTime == null ? 1000 / 60 : Math.max(0, time - pose.lastTime);
  pose.lastTime = time;
  if (pose.returning) {
    var p = animation.progress(pose.returning.at, reduced ? 0 : RETURN_MS, time);
    var k = 1 - animation.easing.outCubic(p);
    pose.nx = pose.returning.nx * k;
    pose.ny = pose.returning.ny * k;
    if (p === 1) {
      pose.nx = 0;
      pose.ny = 0;
      pose.returning = null;
    }
    return;
  }
  var d = destOf(pose);
  var alpha = reduced ? 1 : 1 - Math.pow(1 - LERP, Math.min(dt, 64) / (1000 / 60));
  pose.nx += (d.x - pose.nx) * alpha;
  pose.ny += (d.y - pose.ny) * alpha;
  if (Math.abs(pose.nx - d.x) <= EPSILON) pose.nx = d.x;
  if (Math.abs(pose.ny - d.y) <= EPSILON) pose.ny = d.y;
}

/* ---------------- Layer drawing & cached rim glow ---------------- */

function makeCanvas(width, height, customCreate) {
  var target = null;
  if (typeof customCreate === "function") {
    target = customCreate(width, height);
  } else {
    var wx = env.getWx();
    if (wx && typeof wx.createOffscreenCanvas === "function") {
      target = wx.createOffscreenCanvas({ type: "2d", width: width, height: height });
    } else if (wx && typeof wx.createCanvas === "function") {
      target = wx.createCanvas();
    }
  }
  if (!target || target === draw.getCanvas()) return null;
  if (target.width !== width) target.width = width;
  if (target.height !== height) target.height = height;
  if (typeof target.getContext !== "function" || !target.getContext("2d")) return null;
  return target;
}

function drawCoverLayer(c, img, x, y, w, h, scale, ox, oy) {
  var iw = img.width || img.naturalWidth || 0;
  var ih = img.height || img.naturalHeight || 0;
  var dw = w * scale;
  var dh = h * scale;
  var dx = x + (w - dw) / 2 + ox;
  var dy = y + (h - dh) / 2 + oy;
  if (iw > 0 && ih > 0) {
    var k = Math.max(dw / iw, dh / ih);
    var sw = dw / k;
    var sh = dh / k;
    c.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, dx, dy, dw, dh);
  } else {
    c.drawImage(img, dx, dy, dw, dh);
  }
}

/**
 * Pre-generate a lightweight half-resolution rim-glow silhouette bitmap ONCE per fg image.
 * Uses pure Canvas compositing (source-in + multi-ring offset stamps): no per-frame blur, no pixel readback.
 */
function buildGlowCanvas(fgImg, glowColor, customCreate) {
  if (!fgImg) return null;
  var sil = null;
  var glow = null;
  try {
    sil = makeCanvas(GLOW_W, GLOW_H, customCreate);
    if (!sil) return null;
    var sc = sil.getContext("2d");
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.clearRect(0, 0, GLOW_W, GLOW_H);
    sc.globalAlpha = 1;
    sc.globalCompositeOperation = "source-over";
    drawCoverLayer(sc, fgImg, 0, 0, GLOW_W, GLOW_H, FG_SCALE, 0, 0);
    sc.globalCompositeOperation = "source-in";
    if (sc.globalCompositeOperation !== "source-in") {
      shrinkCanvas(sil);
      return null;
    }
    sc.fillStyle = glowColor || DEFAULT_GLOW_COLOR;
    sc.fillRect(0, 0, GLOW_W, GLOW_H);
    sc.globalCompositeOperation = "source-over";

    glow = makeCanvas(GLOW_W, GLOW_H, customCreate);
    if (!glow) {
      shrinkCanvas(sil);
      return null;
    }
    var gc = glow.getContext("2d");
    gc.setTransform(1, 0, 0, 1, 0, 0);
    gc.clearRect(0, 0, GLOW_W, GLOW_H);
    gc.globalCompositeOperation = "source-over";

    // Outer soft halo ring
    gc.globalAlpha = 0.12;
    for (var i = 0; i < GLOW_DIRS.length; i++) {
      gc.drawImage(sil, GLOW_DIRS[i][0] * GLOW_RING_2, GLOW_DIRS[i][1] * GLOW_RING_2);
    }
    // Inner crisp outline rim ring
    gc.globalAlpha = 0.24;
    for (var j = 0; j < GLOW_DIRS.length; j++) {
      gc.drawImage(sil, GLOW_DIRS[j][0] * GLOW_RING_1, GLOW_DIRS[j][1] * GLOW_RING_1);
    }
    gc.globalAlpha = 1;
    shrinkCanvas(sil);
    return glow;
  } catch (_) {
    shrinkCanvas(sil);
    shrinkCanvas(glow);
    return null;
  }
}

function glowColorOf(role) {
  return (role && role.parallaxGlow) || DEFAULT_GLOW_COLOR;
}

/**
 * Paint all 3 parallax layers + optional pre-cached rim glow onto the current draw context.
 * Returns true if painted cleanly, false if any layer is missing or fails to draw (caller falls back to static art).
 */
function paint(x, y, w, h, r, role, layers, nx, ny, opts, glowCanvas) {
  if (!role || !layers || !layers.bg || !layers.fg || !layers.frame) return false;
  if (!(w > 0 && h > 0)) return false;
  var o = opts || EMPTY_OPTS;
  var c = draw.getCtx();
  var boost = typeof o.parallaxBoost === "number" && o.parallaxBoost > 0 ? o.parallaxBoost : 1;
  var lv = o.level >= 3 ? 3 : (o.level >= 2 ? 2 : 1);
  var off = computeOffsets(nx, ny, w, h, boost);
  var mag = Math.min(1, Math.sqrt(off.nx * off.nx + off.ny * off.ny));

  c.save();
  try {
    draw.roundRect(x, y, w, h, r || 0);
    c.clip();

    // 1. Background layer (opposite direction)
    drawCoverLayer(c, layers.bg, x, y, w, h, BG_SCALE, off.bgX, off.bgY);

    // 2. Pre-cached lightweight rim glow (behind foreground people; single drawImage, zero blur)
    if (glowCanvas) {
      var prevAlpha = c.globalAlpha;
      var prevOp = c.globalCompositeOperation;
      var glowAlpha = lv >= 3 ? Math.min(0.88, 0.42 + mag * 0.46) : (0.28 + mag * 0.44);
      try {
        c.globalCompositeOperation = "screen";
      } catch (_) {}
      c.globalAlpha = prevAlpha * glowAlpha;
      c.drawImage(glowCanvas, x + off.fgX * 1.04, y + off.fgY * 1.04, w, h);
      c.globalCompositeOperation = prevOp || "source-over";
      c.globalAlpha = prevAlpha;
    }

    // 3. Foreground people layer (positive direction, scaled by card width within ±14px)
    drawCoverLayer(c, layers.fg, x, y, w, h, FG_SCALE, off.fgX, off.fgY);

    // 4. Frame overlay layer (small positive direction)
    drawCoverLayer(c, layers.frame, x, y, w, h, FRAME_SCALE, off.frameX, off.frameY);
  } catch (_) {
    c.restore();
    return false;
  }
  c.restore();

  draw.strokeRoundRect(x, y, w, h, r || 0, o.border || theme.frame, o.borderWidth || 1);
  if (o.innerFrame) {
    draw.strokeRoundRect(x + 11, y + 11, w - 22, h - 22, Math.max(0, (r || 0) - 6), "rgba(255,255,255,.20)", 0.7);
  }
  return true;
}

/** Offscreen surface & rim-glow cache per card viewer (Today / Detail Sheet / Reveal). */
function createRenderer(options) {
  var o = options || EMPTY_OPTS;
  var width = o.width || REF_CARD_W;
  var height = o.height || 420;
  var radius = o.radius != null ? o.radius : 18;
  var customCreate = o.createCanvas || null;

  var output = null;
  var outDpr = 0;
  var failed = false;

  var glow = null;
  var glowFg = null;
  var glowColor = "";
  var glowAttempted = false;

  var hasComposed = false;
  var lastRoleId = "";
  var lastBg = null;
  var lastFg = null;
  var lastFrame = null;
  var lastNx = 0;
  var lastNy = 0;
  var lastBorder = "";
  var lastInner = false;
  var lastLevel = 1;
  var lastBoost = 1;

  function ensureGlow(role, fgImg) {
    var color = glowColorOf(role);
    if (glowAttempted && glowFg === fgImg && glowColor === color) return glow;
    if (glow) {
      shrinkCanvas(glow);
      glow = null;
    }
    glowFg = fgImg;
    glowColor = color;
    glowAttempted = true;
    glow = buildGlowCanvas(fgImg, color, customCreate);
    return glow;
  }

  function ensureOutput(dpr) {
    if (output && outDpr === dpr) return output;
    if (output) {
      shrinkCanvas(output);
      output = null;
    }
    outDpr = dpr;
    hasComposed = false;
    var cw = Math.ceil(width * dpr);
    var ch = Math.ceil(height * dpr);
    output = makeCanvas(cw, ch, customCreate);
    if (!output) failed = true;
    return output;
  }

  function surface(role, layers, nx, ny, paintOpts) {
    if (!role || !layers || !layers.bg || !layers.fg || !layers.frame || failed) return null;
    var dpr = Math.max(1, Math.min(1.5, env.size().pixelRatio || 1));
    var target = ensureOutput(dpr);
    if (!target) return null;

    var cx = isFinite(nx) ? clamp(nx, -1, 1) : 0;
    var cy = isFinite(ny) ? clamp(ny, -1, 1) : 0;
    var po = paintOpts || EMPTY_OPTS;
    var border = po.border || "";
    var inner = Boolean(po.innerFrame);
    var level = po.level >= 3 ? 3 : (po.level >= 2 ? 2 : 1);
    var boost = typeof po.parallaxBoost === "number" && po.parallaxBoost > 0 ? po.parallaxBoost : 1;
    var glowImg = ensureGlow(role, layers.fg);

    if (
      hasComposed &&
      lastRoleId === role.id &&
      lastBg === layers.bg &&
      lastFg === layers.fg &&
      lastFrame === layers.frame &&
      lastNx === cx &&
      lastNy === cy &&
      lastBorder === border &&
      lastInner === inner &&
      lastLevel === level &&
      lastBoost === boost
    ) {
      return target;
    }

    var ok = false;
    try {
      draw.withCanvas(target, function (c) {
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, target.width, target.height);
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        ok = paint(0, 0, width, height, radius, role, layers, cx, cy, po, glowImg);
      });
    } catch (_) {
      ok = false;
    }
    if (!ok) {
      failed = true;
      return null;
    }
    hasComposed = true;
    lastRoleId = role.id;
    lastBg = layers.bg;
    lastFg = layers.fg;
    lastFrame = layers.frame;
    lastNx = cx;
    lastNy = cy;
    lastBorder = border;
    lastInner = inner;
    lastLevel = level;
    lastBoost = boost;
    return target;
  }

  function glowCanvasFor(role, layers) {
    if (!layers || !layers.fg) return null;
    return ensureGlow(role, layers.fg);
  }

  function releaseCache() {
    if (output) {
      shrinkCanvas(output);
      output = null;
    }
    if (glow) {
      shrinkCanvas(glow);
      glow = null;
    }
    outDpr = 0;
    failed = false;
    glowFg = null;
    glowColor = "";
    glowAttempted = false;
    hasComposed = false;
    lastRoleId = "";
    lastBg = null;
    lastFg = null;
    lastFrame = null;
  }

  return {
    surface: surface,
    glowCanvasFor: glowCanvasFor,
    release: releaseCache,
  };
}

module.exports = {
  REF_CARD_W: REF_CARD_W,
  MAX_FG_PX: MAX_FG_PX,
  BG_RATIO: BG_RATIO,
  FG_RATIO: FG_RATIO,
  FRAME_RATIO: FRAME_RATIO,
  Y_AXIS_RATIO: Y_AXIS_RATIO,
  BG_SCALE: BG_SCALE,
  FG_SCALE: FG_SCALE,
  FRAME_SCALE: FRAME_SCALE,
  RETURN_MS: RETURN_MS,
  GLOW_W: GLOW_W,
  GLOW_H: GLOW_H,
  computeOffsets: computeOffsets,
  layersFor: layersFor,
  hasRole: hasRole,
  createPose: createPose,
  setTarget: setTarget,
  release: release,
  setTilt: setTilt,
  clearTilt: clearTilt,
  update: update,
  busy: busy,
  reset: reset,
  buildGlowCanvas: buildGlowCanvas,
  paint: paint,
  createRenderer: createRenderer,
};
