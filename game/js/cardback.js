/**
 * 卡背绘制：
 * - 统一盲抽卡背（环上 9 张背面、撕包抽出卡叠、翻卡前背面、图鉴未抽到锁定态）：调用 paint(..., opts) 且绝不传 roleId，
 *   始终使用统一希腊卡背图（CARD_BASE_URL/card-back-greek.jpg）。
 * - 角色专属卡背（今日页翻面、图鉴详情翻面、历史卡翻面等已翻开态）：调用 paintFor(roleId, ...) 或传 opts.roleId，
 *   优先使用该角色专属卡背整图（如 psycheeros -> back-psyche-eros.jpg），无专属或未加载就绪时回退统一背 / 深蓝玻璃金边渐变占位。
 * 成图后仅保留圆角裁切与细金外框，绝不在任何卡背图或占位之上叠加文字。
 */

var draw = require("./draw.js");
var assets = require("./assets.js");

var SKY_BG = ["#152c52", "#1f4276", "#0e1d3b"];
var MOON_STOPS = [[0, "#f9e8b5"], [0.55, "#dfb868"], [1, "#c29443"]];
var STAR_STOPS = [[0, "#fff2c9"], [0.6, "#e6c170"], [1, "#c89b49"]];
var FALLBACK_W = 200;
var FALLBACK_H = 300;
var FALLBACK_R = 16;
var fallbackCache = null;
var OUTER_GOLD_IMG = "rgba(196,162,92,0.48)";
var OUTER_GOLD_FALLBACK = "rgba(196,162,92,0.56)";
var INNER_GOLD = "rgba(232,200,126,0.76)";
var INNER_GOLD_SOFT = "rgba(232,200,126,0.34)";
var CRESCENT_ROT = -0.39;
var CRESCENT_A1 = 0.8347;
var CRESCENT_A2 = 1.1844;

function traceRoundRect(c, x, y, w, h, r) {
  var k = Math.max(0, Math.min(r || 0, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + k, y);
  c.lineTo(x + w - k, y);
  c.quadraticCurveTo(x + w, y, x + w, y + k);
  c.lineTo(x + w, y + h - k);
  c.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  c.lineTo(x + k, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - k);
  c.lineTo(x, y + k);
  c.quadraticCurveTo(x, y, x + k, y);
  c.closePath();
}

function drawStar4(c, cx, cy, rad) {
  c.beginPath();
  c.moveTo(cx, cy - rad);
  c.lineTo(cx + rad * 0.28, cy - rad * 0.28);
  c.lineTo(cx + rad, cy);
  c.lineTo(cx + rad * 0.28, cy + rad * 0.28);
  c.lineTo(cx, cy + rad);
  c.lineTo(cx - rad * 0.28, cy + rad * 0.28);
  c.lineTo(cx - rad, cy);
  c.lineTo(cx - rad * 0.28, cy - rad * 0.28);
  c.closePath();
  c.fill();
}

function drawStar5(c, cx, cy, outerR, innerR) {
  c.beginPath();
  for (var i = 0; i < 10; i++) {
    var ang = -Math.PI / 2 + (i * Math.PI) / 5;
    var rad = i % 2 === 0 ? outerR : innerR;
    var px = cx + Math.cos(ang) * rad;
    var py = cy + Math.sin(ang) * rad;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.closePath();
}

function drawEmblem(c, cx, cy, embR, hasLin) {
  if (typeof c.arc !== "function" || embR < 7) return;

  // 外圈细金光环与顶部金珠
  c.beginPath();
  c.arc(cx, cy, embR, 0, Math.PI * 2);
  c.strokeStyle = "rgba(246,226,170,0.58)";
  c.lineWidth = Math.max(0.7, embR * 0.045);
  c.stroke();

  c.beginPath();
  c.arc(cx, cy - embR, Math.max(1.2, embR * 0.1), 0, Math.PI * 2);
  c.fillStyle = "#ecd08a";
  c.fill();

  // 金色新月（向右上方开口，与样张构图一致）
  var moonR = embR * 0.72;
  var cutR = moonR * 0.80;
  var cutD = moonR * 0.37;
  var cutX = cx + Math.cos(CRESCENT_ROT) * cutD;
  var cutY = cy + Math.sin(CRESCENT_ROT) * cutD;
  c.beginPath();
  c.arc(cx, cy, moonR, CRESCENT_ROT + CRESCENT_A1, CRESCENT_ROT + Math.PI * 2 - CRESCENT_A1, false);
  c.arc(cutX, cutY, cutR, CRESCENT_ROT + Math.PI * 2 - CRESCENT_A2, CRESCENT_ROT + CRESCENT_A2, true);
  c.closePath();
  c.fillStyle = "#dfb868";
  c.fill();

  // 居中金色五角星
  var starR = embR * 0.44;
  drawStar5(c, cx + embR * 0.07, cy - embR * 0.03, starR, starR * 0.44);
  c.fillStyle = "#f2d68a";
  c.fill();
  c.strokeStyle = "rgba(176,132,52,0.48)";
  c.lineWidth = Math.max(0.55, embR * 0.032);
  c.stroke();
}

function resolveImage(roleId) {
  var img = null;
  if (roleId && typeof assets.cardBackFor === "function") {
    img = assets.cardBackFor(roleId);
  }
  if (!img && typeof assets.cardBack === "function") {
    img = assets.cardBack();
  }
  return img;
}

/**
 * 绘制一张卡背。
 * opts 为数字时视为 alpha；为对象时支持 { alpha, roleId }。
 * 未传 roleId 时严格使用统一盲抽卡背（assets.cardBack()）；传入 roleId 时优先使用专属卡背（assets.cardBackFor(roleId)），
 * 专属图未就绪/失败或无专属图时退回统一背 / 深蓝玻璃金边渐变占位。全程绝不叠字。
 * 返回 true 表示已使用远端托管图；返回 false 表示使用同色系渐变占位。
 */
function paintFallbackVector(c, x, y, w, h, safeR) {
  // 1. 深蓝玻璃竖向渐变底色（与 card-back-greek.jpg 色板一致）
  draw.fillGradientRect(x, y, w, h, SKY_BG, 90, safeR);

  // 裁剪在圆角卡面内绘制（不调用 c.translate，保持外层坐标统计纯净）
  c.save();
  if (typeof c.quadraticCurveTo === "function") {
    traceRoundRect(c, x, y, w, h, safeR);
  } else {
    c.beginPath();
    c.rect(x, y, w, h);
  }
  if (typeof c.clip === "function") c.clip();

  var cx = x + w * 0.5;
  var hasLin = typeof c.createLinearGradient === "function";
  var inset = Math.max(2.5, Math.min(6, w * 0.044, h * 0.028));

  // 2. 细金内框 + 四角星芒
  if (w > inset * 3 && h > inset * 3 && typeof c.quadraticCurveTo === "function") {
    traceRoundRect(c, x + inset, y + inset, w - inset * 2, h - inset * 2, Math.max(2, safeR - inset * 0.65));
    c.strokeStyle = INNER_GOLD;
    c.lineWidth = 0.85;
    c.stroke();

    if (w >= 56 && h >= 84) {
      var inset2 = inset + 2.4;
      traceRoundRect(c, x + inset2, y + inset2, w - inset2 * 2, h - inset2 * 2, Math.max(1.5, safeR - inset2 * 0.65));
      c.strokeStyle = INNER_GOLD_SOFT;
      c.lineWidth = 0.5;
      c.stroke();
    }

    if (w >= 52 && h >= 80) {
      var cs = Math.max(1.8, Math.min(3.6, w * 0.026));
      var cOff = inset + Math.max(3.5, cs * 1.45);
      c.fillStyle = "rgba(242,216,148,0.86)";
      drawStar4(c, x + cOff, y + cOff, cs);
      drawStar4(c, x + w - cOff, y + cOff, cs);
      drawStar4(c, x + cOff, y + h - cOff, cs);
      drawStar4(c, x + w - cOff, y + h - cOff, cs);
    }
  }

  // 3. 居中金星月徽章（极扁翻面态自动隐去，保持干净无文字）
  if (w >= 34 && h >= 56) {
    var embR = Math.min(w * 0.24, h * 0.155);
    drawEmblem(c, cx, y + h * 0.5, embR, hasLin);
  }

  c.restore();

  // 4. 外圈细金收边
  if (typeof c.quadraticCurveTo === "function") {
    traceRoundRect(c, x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1), Math.max(0, safeR - 0.5));
    c.strokeStyle = OUTER_GOLD_FALLBACK;
    c.lineWidth = 1;
    c.stroke();
  }
}

function getFallbackSurface() {
  var main = null;
  try { main = draw.getCanvas(); } catch (_) {}
  if (fallbackCache && fallbackCache.owner === main) return fallbackCache.canvas;
  if (typeof draw.createOffscreen !== "function") return null;
  try {
    var scale = 2;
    var off = draw.createOffscreen(FALLBACK_W * scale, FALLBACK_H * scale);
    if (!off || off === main) return null;
    draw.withCanvas(off, function (oc) {
      if (typeof oc.setTransform === "function") oc.setTransform(scale, 0, 0, scale, 0, 0);
      paintFallbackVector(oc, 0, 0, FALLBACK_W, FALLBACK_H, FALLBACK_R);
    });
    fallbackCache = { owner: main, canvas: off };
    return off;
  } catch (_) {
    return null;
  }
}

function paint(x, y, w, h, r, opts) {
  if (!(w > 0 && h > 0)) return false;
  var c = draw.getCtx();
  var alpha = typeof opts === "number" ? opts : (opts && opts.alpha != null ? opts.alpha : 1);
  var roleId = opts && typeof opts === "object" && opts.roleId ? opts.roleId : "";
  var a = alpha * c.globalAlpha;
  var safeR = Math.max(0, Math.min(r || 0, w / 2, h / 2));

  var img = resolveImage(roleId);
  var iw = img ? (img.width || img.naturalWidth || 0) : 0;
  var ih = img ? (img.height || img.naturalHeight || 0) : 0;
  // 翻面或环上侧视角会把卡横向压扁，此时改为拉伸以保持完整构图，避免放大裁切
  var fit = "cover";
  if (iw > 0 && ih > 0) {
    var want = w / h;
    var have = iw / ih;
    if (want / have < 0.85 || want / have > 1.18) fit = "stretch";
  }

  if (draw.image(img, x, y, w, h, safeR, a, fit)) {
    // 远端卡背整图（统一背或角色专属背），仅补一层极克制的细金外描边，绝不叠字
    if (typeof c.quadraticCurveTo === "function") {
      c.save();
      c.globalAlpha = a;
      traceRoundRect(c, x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1), Math.max(0, safeR - 0.5));
      c.strokeStyle = OUTER_GOLD_IMG;
      c.lineWidth = 1;
      c.stroke();
      c.restore();
    }
    return true;
  }

  // 加载中 / 加载失败占位：优先复用离屏预渲染卡背单次 blit（零逐帧梯度/路径分配），无离屏能力时回退矢量绘制
  var cached = getFallbackSurface();
  if (cached) {
    try {
      c.save();
      c.globalAlpha = a;
      c.drawImage(cached, x, y, w, h);
      c.restore();
      return false;
    } catch (_) {}
  }

  c.save();
  c.globalAlpha = a;
  paintFallbackVector(c, x, y, w, h, safeR);
  c.restore();
  return false;
}

/** 绘制指定角色的专属卡背（无专属或未加载时自动退回统一背 / 渐变占位，绝不叠字）。 */
function paintFor(roleId, x, y, w, h, r, opts) {
  var id = typeof roleId === "string" ? roleId : (roleId && roleId.id ? String(roleId.id) : "");
  var merged = typeof opts === "number"
    ? { alpha: opts, roleId: id }
    : Object.assign({}, opts || null, { roleId: id });
  return paint(x, y, w, h, r, merged);
}

module.exports = {
  paint: paint,
  paintFor: paintFor,
  SKY_BG: SKY_BG,
};
