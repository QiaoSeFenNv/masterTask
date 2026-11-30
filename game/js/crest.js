/**
 * Card-face crests: one original geometric emblem per role.
 *
 * Each crest is drawn in a normalized -1..1 space (center 0,0) with the
 * role's accent colour, using only line art and a few solid shapes. No
 * emoji, no image, no generation quota: the emblems are code.
 *
 * The set is deliberately geometric and minimal (Digimon-crest spirit,
 * but every symbol is original): a single readable silhouette per role.
 */

function arc(c, x, y, r, a0, a1) {
  c.beginPath();
  c.arc(x, y, r, a0, a1);
}

function circle(c, x, y, r, fill) {
  arc(c, x, y, r, 0, Math.PI * 2);
  if (fill) c.fill(); else c.stroke();
}

function ring(c, x, y, r) {
  circle(c, x, y, r, false);
}

function line(c, x1, y1, x2, y2) {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

function poly(c, pts, fill) {
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.closePath();
  if (fill) c.fill(); else c.stroke();
}

/** Rectangle as a path (c.rect is not on every canvas: use moveTo/lineTo). */
function rectPath(c, x, y, w, h) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + w, y);
  c.lineTo(x + w, y + h);
  c.lineTo(x, y + h);
  c.closePath();
}

/** Tilted ellipse via arc + transform (c.ellipse is not on every canvas). */
function ellipseFill(c, x, y, rx, ry, rot) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale(1, ry / rx);
  c.beginPath();
  c.arc(0, 0, rx, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** chef: a flame. Solid silhouette, the cook's fire. */
function chef(c) {
  c.beginPath();
  c.moveTo(0, -0.9);
  c.bezierCurveTo(0.55, -0.25, 0.65, 0.3, 0.4, 0.65);
  c.bezierCurveTo(0.2, 0.9, -0.2, 0.9, -0.4, 0.65);
  c.bezierCurveTo(-0.65, 0.3, -0.55, -0.25, 0, -0.9);
  c.closePath();
  c.fill();
  circle(c, 0, 0.42, 0.09, true);
}

/** gardener: a sprout, two upright leaves on one stem. */
function gardener(c) {
  line(c, 0, 0.85, 0, -0.05);
  c.beginPath();
  c.moveTo(0, -0.05);
  c.quadraticCurveTo(-0.5, -0.5, -0.42, -0.85);
  c.quadraticCurveTo(-0.12, -0.55, 0, -0.05);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(0, -0.05);
  c.quadraticCurveTo(0.5, -0.5, 0.42, -0.85);
  c.quadraticCurveTo(0.12, -0.55, 0, -0.05);
  c.closePath();
  c.fill();
}

/** photographer: a lens, aperture lines and a flash dot. */
function photographer(c) {
  ring(c, 0, 0, 0.72);
  ring(c, 0, 0, 0.42);
  circle(c, 0, 0, 0.12, true);
  line(c, 0, -0.42, 0, -0.72);
  line(c, 0.36, 0.21, 0.62, 0.36);
  line(c, -0.36, 0.21, -0.62, 0.36);
  circle(c, 0.58, -0.58, 0.09, true);
}

/** poet: a pen nib, the writer's tool. */
function poet(c) {
  poly(c, [[0, -0.85], [0.48, 0.15], [0.16, 0.85], [-0.16, 0.85], [-0.48, 0.15]], false);
  line(c, 0, -0.85, 0, 0.45);
  circle(c, 0, 0.05, 0.09, true);
  line(c, -0.48, 0.15, 0.48, 0.15);
}

/** bard: a single eighth note. */
function bard(c) {
  ellipseFill(c, -0.32, 0.5, 0.28, 0.2, -0.35);
  line(c, -0.06, 0.48, -0.06, -0.7);
  c.beginPath();
  c.moveTo(-0.06, -0.7);
  c.quadraticCurveTo(0.35, -0.6, 0.5, -0.2);
  c.quadraticCurveTo(0.3, -0.35, -0.06, -0.42);
  c.closePath();
  c.fill();
}

/** storyteller: an open book with a spine and text lines. */
function storyteller(c) {
  poly(c, [[0, 0], [-0.78, -0.32], [-0.78, 0.48], [0, 0.78]], false);
  poly(c, [[0, 0], [0.78, -0.32], [0.78, 0.48], [0, 0.78]], false);
  line(c, 0, 0, 0, 0.78);
  line(c, -0.6, -0.05, -0.2, 0.12);
  line(c, -0.6, 0.18, -0.2, 0.35);
  line(c, 0.2, 0.12, 0.6, -0.05);
  line(c, 0.2, 0.35, 0.6, 0.18);
}

/** watchmaker: a gear, eight teeth around a hub. */
function watchmaker(c) {
  ring(c, 0, 0, 0.55);
  ring(c, 0, 0, 0.26);
  circle(c, 0, 0, 0.08, true);
  var i, a;
  for (i = 0; i < 8; i++) {
    a = (i / 8) * Math.PI * 2;
    line(c, Math.cos(a) * 0.55, Math.sin(a) * 0.55, Math.cos(a) * 0.82, Math.sin(a) * 0.82);
  }
}

/** collector: a cut gem, faceted. */
function collector(c) {
  poly(c, [[-0.5, -0.8], [0.5, -0.8], [0.72, -0.2], [-0.72, -0.2]], false);
  poly(c, [[-0.72, -0.2], [0, 0.85], [0.72, -0.2]], false);
  line(c, -0.5, -0.8, 0, 0.85);
  line(c, 0.5, -0.8, 0, 0.85);
  line(c, -0.72, -0.2, 0.72, -0.2);
}

/** translator: two overlapping speech bubbles. */
function translator(c) {
  ring(c, -0.28, -0.18, 0.44);
  ring(c, 0.28, 0.18, 0.44);
  poly(c, [[-0.55, 0.18], [-0.72, 0.62], [-0.32, 0.28]], true);
  poly(c, [[0.55, 0.55], [0.72, 0.85], [0.32, 0.6]], true);
  line(c, -0.28, -0.18, 0.28, 0.18);
}

/** apprentice: a pencil, tilted 45 degrees. */
function apprentice(c) {
  c.save();
  c.rotate(-Math.PI / 4);
  rectPath(c, -0.16, -0.5, 0.32, 1.0);
  c.stroke();
  poly(c, [[-0.16, 0.5], [0.16, 0.5], [0, 0.88]], false);
  line(c, -0.16, -0.5, 0.16, -0.5);
  rectPath(c, -0.16, -0.78, 0.32, 0.28);
  c.stroke();
  line(c, 0, 0.5, 0, 0.72);
  c.restore();
}

/** wanderer: a compass, needle and four ticks. */
function wanderer(c) {
  ring(c, 0, 0, 0.78);
  poly(c, [[0, -0.62], [0.17, 0], [0, 0.62], [-0.17, 0]], true);
  circle(c, 0, 0, 0.09, true);
  line(c, 0, -0.78, 0, -0.92);
  line(c, 0, 0.78, 0, 0.92);
  line(c, -0.78, 0, -0.92, 0);
  line(c, 0.78, 0, 0.92, 0);
}

/** explorer: two peaks and a sun. */
function explorer(c) {
  poly(c, [[-0.85, 0.75], [-0.25, -0.55], [0.3, 0.75]], false);
  poly(c, [[0.05, 0.75], [0.5, -0.25], [0.88, 0.75]], false);
  circle(c, 0.58, -0.58, 0.13, true);
  line(c, -0.85, 0.75, 0.88, 0.75);
}

/** architect: a house, roof over a body with a door. */
function architect(c) {
  poly(c, [[-0.72, 0.05], [0, -0.75], [0.72, 0.05]], false);
  rectPath(c, -0.55, 0.05, 1.1, 0.75);
  c.stroke();
  rectPath(c, -0.12, 0.35, 0.24, 0.45);
  c.stroke();
}

/** detective: a magnifier. */
function detective(c) {
  ring(c, -0.18, -0.18, 0.52);
  line(c, 0.2, 0.2, 0.72, 0.72);
  line(c, -0.18, -0.5, -0.18, -0.62);
  circle(c, -0.18, -0.18, 0.08, true);
}

/** alchemist: an Erlenmeyer flask with liquid and a bubble. */
function alchemist(c) {
  c.beginPath();
  c.moveTo(-0.16, -0.85);
  c.lineTo(0.16, -0.85);
  c.lineTo(0.16, -0.25);
  c.lineTo(0.62, 0.55);
  c.quadraticCurveTo(0.62, 0.85, 0.3, 0.85);
  c.lineTo(-0.3, 0.85);
  c.quadraticCurveTo(-0.62, 0.85, -0.62, 0.55);
  c.lineTo(-0.16, -0.25);
  c.closePath();
  c.stroke();
  line(c, -0.16, -0.85, 0.16, -0.85);
  line(c, -0.42, 0.35, 0.42, 0.35);
  circle(c, 0.12, 0.58, 0.11, true);
}

/** courier: an envelope with a wax seal. */
function courier(c) {
  rectPath(c, -0.72, -0.5, 1.44, 1.05);
  c.stroke();
  line(c, -0.72, -0.5, 0, 0.12);
  line(c, 0.72, -0.5, 0, 0.12);
  circle(c, 0, 0.12, 0.14, true);
}

/** nightwatch: a crescent moon and a four-point star. */
function nightwatch(c) {
  // Crescent: outer circle (0,0,r=0.68) minus inner circle (0.3,0,r=0.55).
  // The two circles meet at (0.42, +/-0.54). Outer arc sweeps the long way
  // round the left; inner arc returns the long way round the inner circle's
  // left side, so the filled region is the thin crescent between them.
  c.beginPath();
  c.arc(0, 0, 0.68, -0.912, 0.912, true);
  c.arc(0.3, 0, 0.55, 1.357, -1.357, false);
  c.closePath();
  c.fill();
  poly(c, [[0.62, -0.82], [0.7, -0.54], [0.96, -0.46], [0.7, -0.38], [0.62, -0.1], [0.54, -0.38], [0.28, -0.46], [0.54, -0.54]], true);
}

/** surveyor: a map pin with an inner ring. */
function surveyor(c) {
  c.beginPath();
  c.moveTo(0, 0.88);
  c.bezierCurveTo(-0.62, 0.15, -0.62, -0.45, 0, -0.85);
  c.bezierCurveTo(0.62, -0.45, 0.62, 0.15, 0, 0.88);
  c.closePath();
  c.stroke();
  ring(c, 0, -0.28, 0.24);
}

/** coach: a target, three rings and a bullseye. */
function coach(c) {
  ring(c, 0, 0, 0.78);
  ring(c, 0, 0, 0.5);
  ring(c, 0, 0, 0.24);
  circle(c, 0, 0, 0.1, true);
}

/** screenwriter: a clapperboard with stripes and a play mark. */
function screenwriter(c) {
  rectPath(c, -0.72, -0.32, 1.44, 0.95);
  c.stroke();
  c.save();
  c.translate(0, -0.58);
  c.rotate(-0.12);
  rectPath(c, -0.72, -0.18, 1.44, 0.36);
  c.stroke();
  line(c, -0.45, -0.18, -0.25, 0.18);
  line(c, 0, -0.18, 0.2, 0.18);
  line(c, 0.45, -0.18, 0.65, 0.18);
  c.restore();
  poly(c, [[-0.12, 0.02], [-0.12, 0.42], [0.28, 0.22]], true);
}

var CRESTS = {
  chef: chef,
  gardener: gardener,
  photographer: photographer,
  poet: poet,
  bard: bard,
  storyteller: storyteller,
  watchmaker: watchmaker,
  collector: collector,
  translator: translator,
  apprentice: apprentice,
  wanderer: wanderer,
  explorer: explorer,
  architect: architect,
  detective: detective,
  alchemist: alchemist,
  courier: courier,
  nightwatch: nightwatch,
  surveyor: surveyor,
  coach: coach,
  screenwriter: screenwriter,
};

/** A plain four-point star for roles without a crest yet. */
function fallback(c) {
  poly(c, [[0, -0.8], [0.16, -0.16], [0.8, 0], [0.16, 0.16], [0, 0.8], [-0.16, 0.16], [-0.8, 0], [-0.16, -0.16]], true);
}

/**
 * Draw one crest.
 * c: raw canvas context; roleId: the role; cx, cy: centre; s: half-size
 * (the emblem spans -s..s); color: stroke/fill colour.
 */
function paint(c, roleId, cx, cy, s, color) {
  var fn = CRESTS[roleId] || fallback;
  c.save();
  c.translate(cx, cy);
  c.scale(s, s);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 0.09;
  c.lineCap = "round";
  c.lineJoin = "round";
  fn(c);
  c.restore();
}

module.exports = { paint: paint, CRESTS: CRESTS };
