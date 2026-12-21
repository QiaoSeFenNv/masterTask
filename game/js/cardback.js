/**
 * 共享卡背绘制（环上 9 张背面、撕包抽出卡叠、翻卡背面、图鉴未抽到共用）。
 *
 * 优先使用远端托管卡背图（CARD_BASE_URL/card-back.jpg），成图后仅保留圆角裁切与细金外框，
 * 绝不在远端图之上叠加双层文字或多余装饰；图片未就绪或加载失败时，退回同色系的
 * 清新蓝青渐变 + 细金边 + 金星月徽章 + 奶油「希腊弹」背条占位。
 */

var draw = require("./draw.js");
var assets = require("./assets.js");

var SKY_BG = ["#4e8cc9", "#7eb4df", "#cce4f5"];
var SERIF_FONT = '"Songti SC", "STSong", "Noto Serif CJK SC", serif';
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
  if (hasLin) {
    var mg = c.createLinearGradient(cx - moonR, cy - moonR, cx + moonR, cy + moonR);
    mg.addColorStop(0, "#f9e8b5");
    mg.addColorStop(0.55, "#dfb868");
    mg.addColorStop(1, "#c29443");
    c.fillStyle = mg;
  } else {
    c.fillStyle = "#dfb868";
  }
  c.fill();

  // 居中金色五角星
  var starR = embR * 0.44;
  drawStar5(c, cx + embR * 0.07, cy - embR * 0.03, starR, starR * 0.44);
  if (hasLin) {
    var sg = c.createLinearGradient(cx, cy - starR, cx, cy + starR);
    sg.addColorStop(0, "#fff2c9");
    sg.addColorStop(0.6, "#e6c170");
    sg.addColorStop(1, "#c89b49");
    c.fillStyle = sg;
  } else {
    c.fillStyle = "#f2d68a";
  }
  c.fill();
  c.strokeStyle = "rgba(176,132,52,0.48)";
  c.lineWidth = Math.max(0.55, embR * 0.032);
  c.stroke();
}

/**
 * 绘制一张卡背。
 * 返回 true 表示已使用远端托管图；返回 false 表示使用同色系渐变 + 背条占位。
 */
function paint(x, y, w, h, r, opts) {
  if (!(w > 0 && h > 0)) return false;
  var c = draw.getCtx();
  var alpha = typeof opts === "number" ? opts : (opts && opts.alpha != null ? opts.alpha : 1);
  var a = alpha * c.globalAlpha;
  var safeR = Math.max(0, Math.min(r || 0, w / 2, h / 2));

  var img = typeof assets.cardBack === "function" ? assets.cardBack() : null;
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
    // 样张本身已含蓝青天幕、金星月徽章、奶油「童话弹」背条与内金框，仅补一层极克制的细金外描边，绝不叠字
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

  // 加载中 / 加载失败占位：同色系清新蓝青渐变 + 细金边 + 金星月徽章 + 奶油「希腊弹」背条
  c.save();
  c.globalAlpha = a;

  // 1. 清新蓝青竖向渐变底色（与 card-back.jpg 色板一致）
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

  // 3. 金星月徽章（极扁翻面态自动隐去，保持干净）
  if (w >= 34 && h >= 56) {
    var embR = Math.min(w * 0.24, h * 0.155);
    drawEmblem(c, cx, y + h * 0.405, embR, hasLin);
  }

  // 4. 奶油背条（「希腊弹」+ 暖金细边）
  var bandH = h * 0.145;
  var bandMidY = y + h * 0.615;
  var bandY = bandMidY - bandH * 0.5;
  var bandPad = Math.max(inset * 1.15, w * 0.085);
  var bandX = x + bandPad;
  var bandW = Math.max(0, w - bandPad * 2);
  var bandR = Math.min(4, bandH * 0.22, bandW * 0.2);

  if (bandW > 2) {
    // 背条下方柔和微投影
    if (hasLin) {
      var dropH = Math.max(2.5, h * 0.024);
      var sh = c.createLinearGradient(0, bandY + bandH, 0, bandY + bandH + dropH);
      sh.addColorStop(0, "rgba(28,64,104,0.16)");
      sh.addColorStop(1, "rgba(28,64,104,0)");
      c.beginPath();
      c.rect(bandX, bandY + bandH, bandW, dropH);
      c.fillStyle = sh;
      c.fill();
    }

    // 奶油缎带主体
    if (typeof c.quadraticCurveTo === "function") {
      traceRoundRect(c, bandX, bandY, bandW, bandH, bandR);
    } else {
      c.beginPath();
      c.rect(bandX, bandY, bandW, bandH);
    }
    if (hasLin) {
      var bg = c.createLinearGradient(bandX, bandY, bandX + bandW, bandY + bandH);
      bg.addColorStop(0, "#f4e0bc");
      bg.addColorStop(0.5, "#fdf5e6");
      bg.addColorStop(1, "#efd8af");
      c.fillStyle = bg;
    } else {
      c.fillStyle = "#faf0db";
    }
    c.fill();

    // 奶油背条细金边
    c.strokeStyle = "rgba(198,156,78,0.88)";
    c.lineWidth = Math.max(0.75, Math.min(1.2, h * 0.006));
    c.stroke();

    // 背条文字：「希腊弹」+ 两侧暖金小星点（极扁态隐去防挤字；仅在远端卡背未加载时作为占位绘制）
    if (typeof c.fillText === "function" && w >= 28 && h >= 44) {
      var titleSize = Math.max(7.5, Math.min(15.5, Math.min(h * 0.072, w * 0.185)));
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = "600 " + titleSize.toFixed(1) + "px " + SERIF_FONT;
      c.fillStyle = "rgba(35,71,104,0.96)";
      c.fillText("希腊弹", cx, bandMidY + 0.4);

      if (w >= 54) {
        var starOff = Math.min(bandW * 0.36, titleSize * 2.05);
        var starR = Math.max(1.4, Math.min(2.8, bandH * 0.095));
        c.fillStyle = "rgba(202,160,82,0.86)";
        drawStar4(c, cx - starOff, bandMidY, starR);
        drawStar4(c, cx + starOff, bandMidY, starR);
      }
    }
  }

  c.restore();

  // 5. 外圈细金收边
  if (typeof c.quadraticCurveTo === "function") {
    traceRoundRect(c, x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1), Math.max(0, safeR - 0.5));
    c.strokeStyle = OUTER_GOLD_FALLBACK;
    c.lineWidth = 1;
    c.stroke();
  }

  c.restore();
  return false;
}

module.exports = {
  paint: paint,
  SKY_BG: SKY_BG,
};
