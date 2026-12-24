/**
 * 分享时刻（#38）：离屏 Canvas 生成带日期、角色、金句/今日任务的分享卡图。
 *
 * 文案红线：
 * - 金句仅普绪克定稿（roleLines.mottoOf("psycheeros") -> "For the one who doesn't know. 心有所向，行有所往。"）。
 * - 其余角色不编造定稿金句，统一展示「角色名 + 日期 + 今日任务」。
 *
 * 导出与降级：
 * - 跨域图片加载显式设置 crossOrigin = "anonymous"；加载失败或导出触发安全污染时，自动降级为无图金青底分享卡，绝不白屏或报错。
 * - Web 预览触发 PNG 下载（a[download]，受限时新开图片）。
 * - 微信小游戏使用 wx.canvasToTempFilePath + wx.saveImageToPhotosAlbum，失败时降级 wx.showShareImageMenu / wx.previewImage 并给 toast 提示。
 */

var env = require("./env.js");
var config = require("./config.js");
var roleLines = require("./role-lines.js");
var theme = require("./theme.js");
var effects;
try {
  effects = require("./effects.js");
} catch (_) {
  effects = null;
}

var CARD_W = 750;
var CARD_H = 1180;
var BRAND_FOOTER = "每日角色 · 希腊神话";
var SAVE_SUCCESS_TOAST = "分享卡图已保存";
var CORS_TIMEOUT_MS = 3200;

var CLOSING_PUNCT_RE = /[，。、；：！？）》】」』”.,!?;:]/;
var OPENING_PUNCT_RE = /[（《【「『“]/;
var ASCII_WORD_RE = /[A-Za-z0-9'’-]/;
var NON_VISIBLE_RE = /[，。、；：！？）》】」』”.,!?;:\s]/g;

function formatDateDisplay(dateStr) {
  var raw = String(dateStr || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw.replace(/-/g, " · ");
  }
  var d = new Date();
  var y = d.getFullYear();
  var m = d.getMonth() + 1;
  var day = d.getDate();
  return y + " · " + (m < 10 ? "0" + m : m) + " · " + (day < 10 ? "0" + day : day);
}

function rawDateSlug(dateStr) {
  var raw = String(dateStr || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  var d = new Date();
  var y = d.getFullYear();
  var m = d.getMonth() + 1;
  var day = d.getDate();
  return y + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
}

function splitBilingualMotto(text) {
  var str = String(text || "").trim();
  if (!str) return { subEn: "", mainZh: "" };
  var biMatch = str.match(/^([A-Za-z0-9 ,.'’"!?-]+[.!?])\s+([一-鿿　-〿＀-￯“「『《（].+)$/);
  if (biMatch) {
    return { subEn: biMatch[1].trim(), mainZh: biMatch[2].trim() };
  }
  return { subEn: "", mainZh: str };
}

/** 纯函数：根据角色与日期生成分享卡文案（仅普绪克使用定稿金句，其余角色用今日任务）。 */
function shareContentOf(role, dateStr) {
  var r = role || {};
  var id = r.id || "";
  var name = r.name || "今日角色";
  var motto = id ? String(roleLines.mottoOf(id) || "").trim() : "";
  var task = id ? String(roleLines.taskOf(id) || "").trim() : "";
  var line = id ? String(roleLines.lineOf(id) || "").trim() : "";
  var hasMotto = Boolean(motto);
  var bodyText = hasMotto ? motto : (task || line || String(r.tagline || "").trim() || "今天，换一种视角度过这一天。");
  var mottoParts = hasMotto ? splitBilingualMotto(motto) : { subEn: "", mainZh: "" };
  return {
    roleId: id,
    roleName: name,
    emoji: r.emoji || "✦",
    accent: r.accent || theme.ritualGold || "#c59436",
    dateRaw: rawDateSlug(dateStr),
    dateDisplay: formatDateDisplay(dateStr),
    hasMotto: hasMotto,
    sectionLabel: hasMotto ? "专属金句" : "今日任务",
    bodyText: bodyText,
    taskText: task,
    mottoEn: mottoParts.subEn,
    mottoZh: mottoParts.mainZh,
    brandFooter: BRAND_FOOTER,
  };
}

function roundRectPath(c, x, y, w, h, r) {
  var rad = Math.max(0, Math.min(r || 0, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + rad, y);
  c.lineTo(x + w - rad, y);
  if (typeof c.quadraticCurveTo === "function") {
    c.quadraticCurveTo(x + w, y, x + w, y + rad);
    c.lineTo(x + w, y + h - rad);
    c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    c.lineTo(x + rad, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - rad);
    c.lineTo(x, y + rad);
    c.quadraticCurveTo(x, y, x + rad, y);
  } else {
    c.lineTo(x + w, y + h);
    c.lineTo(x, y + h);
    c.lineTo(x, y);
  }
  c.closePath();
}

function paintDiamond(c, cx, cy, r, color) {
  c.save();
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(cx, cy - r);
  c.lineTo(cx + r * 0.78, cy);
  c.lineTo(cx, cy + r);
  c.lineTo(cx - r * 0.78, cy);
  c.closePath();
  c.fill();
  c.restore();
}

function visibleCharCount(s) {
  return Array.from(String(s || "").replace(NON_VISIBLE_RE, "")).length;
}

function greedyWrapParagraph(para, maxW, measure) {
  var glyphs = Array.from(para);
  var out = [];
  var line = "";
  for (var i = 0; i < glyphs.length; i++) {
    var ch = glyphs[i];
    if (line && measure(line + ch) > maxW) {
      if (CLOSING_PUNCT_RE.test(ch)) {
        var chars = Array.from(line);
        if (chars.length > 1) {
          var last = chars.pop();
          out.push(chars.join("").trim());
          line = last + ch;
        } else {
          out.push(line.trim());
          line = ch;
        }
      } else {
        out.push(line.trim());
        line = ch === " " ? "" : ch;
      }
    } else {
      line += ch;
    }
  }
  if (line.trim()) out.push(line.trim());
  return out;
}

/** 平衡断行：避免孤字/孤行，优先在标点处均衡分行。 */
function balanceParagraph(para, maxW, measure) {
  var trimmed = String(para || "").trim();
  if (!trimmed) return [];
  var totalW = measure(trimmed);
  if (totalW <= maxW) return [trimmed];

  var glyphs = Array.from(trimmed);
  var n = glyphs.length;
  if (n > 160) return greedyWrapParagraph(trimmed, maxW, measure);

  var breaks = [0];
  for (var i = 1; i < n; i++) {
    var prev = glyphs[i - 1];
    var curr = glyphs[i];
    if (CLOSING_PUNCT_RE.test(curr)) continue;
    if (OPENING_PUNCT_RE.test(prev)) continue;
    if (curr === " ") continue;
    if (ASCII_WORD_RE.test(prev) && ASCII_WORD_RE.test(curr)) continue;
    breaks.push(i);
  }
  breaks.push(n);

  var m = breaks.length;
  var minCnt = new Array(m);
  for (var a = 0; a < m; a++) minCnt[a] = Infinity;
  minCnt[0] = 0;

  for (var u = 0; u < m - 1; u++) {
    if (minCnt[u] === Infinity) continue;
    for (var v = u + 1; v < m; v++) {
      var seg = glyphs.slice(breaks[u], breaks[v]).join("").trim();
      if (!seg) continue;
      if (measure(seg) > maxW) break;
      if (minCnt[u] + 1 < minCnt[v]) minCnt[v] = minCnt[u] + 1;
    }
  }

  var targetLines = minCnt[m - 1];
  if (!isFinite(targetLines) || targetLines <= 1) {
    return greedyWrapParagraph(trimmed, maxW, measure);
  }

  var idealW = totalW / targetLines;
  var totalVis = visibleCharCount(trimmed);
  var dp = [];
  var back = [];
  for (var k = 0; k <= targetLines; k++) {
    dp[k] = new Array(m);
    back[k] = new Array(m);
    for (var j = 0; j < m; j++) {
      dp[k][j] = Infinity;
      back[k][j] = -1;
    }
  }
  dp[0][0] = 0;

  for (var lineIdx = 1; lineIdx <= targetLines; lineIdx++) {
    for (var sIdx = 0; sIdx < m - 1; sIdx++) {
      var baseCost = dp[lineIdx - 1][sIdx];
      if (!isFinite(baseCost)) continue;
      for (var eIdx = sIdx + 1; eIdx < m; eIdx++) {
        var piece = glyphs.slice(breaks[sIdx], breaks[eIdx]).join("").trim();
        if (!piece) continue;
        var w = measure(piece);
        if (w > maxW) break;
        var diff = (w - idealW) / maxW;
        var cost = 2.0 * diff * diff;
        var vis = visibleCharCount(piece);
        if (vis <= 2) cost += 6.0;
        else if (vis === 3 && totalVis >= 10) cost += 1.5;
        if (eIdx < m - 1) {
          if (/[，。；：！？、]$/.test(piece)) cost -= 0.22;
          else if (/[,.!?;:]$/.test(piece)) cost -= 0.18;
          else if (breaks[eIdx] > 0 && glyphs[breaks[eIdx] - 1] === " ") cost -= 0.06;
        }
        var cand = baseCost + cost;
        if (cand < dp[lineIdx][eIdx]) {
          dp[lineIdx][eIdx] = cand;
          back[lineIdx][eIdx] = sIdx;
        }
      }
    }
  }

  if (!isFinite(dp[targetLines][m - 1])) {
    return greedyWrapParagraph(trimmed, maxW, measure);
  }

  var lines = [];
  var cur = m - 1;
  for (var step = targetLines; step >= 1; step--) {
    var prevIdx = back[step][cur];
    if (prevIdx < 0) return greedyWrapParagraph(trimmed, maxW, measure);
    var lineText = glyphs.slice(breaks[prevIdx], breaks[cur]).join("").trim();
    lines.unshift(lineText);
    cur = prevIdx;
  }
  return lines;
}

function estimateFallbackMeasure(fontSpec) {
  var sizeMatch = String(fontSpec || "").match(/(\d+(?:\.\d+)?)px/);
  var px = sizeMatch ? parseFloat(sizeMatch[1]) : 24;
  return function (s) {
    var chars = Array.from(String(s || ""));
    var sum = 0;
    for (var i = 0; i < chars.length; i++) {
      sum += chars[i].charCodeAt(0) <= 127 ? px * 0.56 : px;
    }
    return sum;
  };
}

function wrapPosterText(c, text, maxW, fontSpec) {
  var str = String(text || "").trim();
  if (!str) return [];
  var hasCtx = Boolean(c && typeof c.measureText === "function");
  if (hasCtx && typeof c.save === "function") c.save();
  if (hasCtx && fontSpec) c.font = fontSpec;
  var measure = hasCtx
    ? function (s) { return c.measureText(s).width; }
    : estimateFallbackMeasure(fontSpec);
  var paragraphs = str.split(/\n+/);
  var out = [];
  for (var p = 0; p < paragraphs.length; p++) {
    var para = paragraphs[p].trim();
    if (!para) continue;
    var bi = splitBilingualMotto(para);
    if (bi.subEn && bi.mainZh) {
      out = out.concat(balanceParagraph(bi.subEn, maxW, measure));
      out = out.concat(balanceParagraph(bi.mainZh, maxW, measure));
    } else {
      out = out.concat(balanceParagraph(para, maxW, measure));
    }
  }
  if (hasCtx && typeof c.restore === "function") c.restore();
  return out;
}

function paintFallbackArtwork(c, box, content) {
  c.save();
  roundRectPath(c, box.x, box.y, box.w, box.h, box.r);
  c.clip();
  if (typeof c.createLinearGradient === "function") {
    var g = c.createLinearGradient(box.x, box.y, box.x + box.w, box.y + box.h);
    g.addColorStop(0, "#0f6e6d");
    g.addColorStop(0.54, "#15575a");
    g.addColorStop(1, "#0d3a3f");
    c.fillStyle = g;
  } else {
    c.fillStyle = "#0e6a69";
  }
  c.fillRect(box.x, box.y, box.w, box.h);

  // 金色拱门与装饰线框（无图版同样完整体面、绝不白屏）
  if (typeof c.createRadialGradient === "function") {
    var rg = c.createRadialGradient(
      box.x + box.w / 2, box.y + box.h * 0.42, 10,
      box.x + box.w / 2, box.y + box.h * 0.42, box.w * 0.65
    );
    rg.addColorStop(0, "rgba(232,192,102,0.34)");
    rg.addColorStop(0.6, "rgba(232,192,102,0.10)");
    rg.addColorStop(1, "rgba(232,192,102,0)");
    c.fillStyle = rg;
    c.fillRect(box.x, box.y, box.w, box.h);
  }

  c.strokeStyle = "rgba(229,190,103,0.52)";
  c.lineWidth = 2;
  roundRectPath(c, box.x + 22, box.y + 22, box.w - 44, box.h - 44, Math.max(8, box.r - 10));
  c.stroke();

  var cx = box.x + box.w / 2;
  var cy = box.y + box.h * 0.46;
  paintDiamond(c, cx, box.y + 58, 9, "#e5be67");
  paintDiamond(c, cx, box.y + box.h - 58, 9, "#e5be67");

  c.fillStyle = "#f7e2a8";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = '600 42px "PingFang SC", "STSong", serif';
  c.fillText(content.roleName, cx, cy);
  c.restore();
}

/**
 * 将分享卡绘制到目标 Canvas 上。返回 { usedImage: boolean }。
 */
function renderSharePoster(canvas, content, portraitImg) {
  if (!canvas) throw new Error("share canvas is unavailable");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  var c = canvas.getContext("2d");
  if (!c) throw new Error("share canvas 2d context is unavailable");

  var usedImage = false;
  c.save();
  if (typeof c.setTransform === "function") c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;

  // 1. 明亮暖金青渐变底
  if (typeof c.createLinearGradient === "function") {
    var bgGrad = c.createLinearGradient(0, 0, CARD_W * 0.35, CARD_H);
    bgGrad.addColorStop(0, "#fffdf6");
    bgGrad.addColorStop(0.52, "#f5faf9");
    bgGrad.addColorStop(1, "#e8f2f0");
    c.fillStyle = bgGrad;
  } else {
    c.fillStyle = "#fffdf6";
  }
  c.fillRect(0, 0, CARD_W, CARD_H);

  // 顶部与底部克制金青柔光
  if (typeof c.createRadialGradient === "function") {
    var topGlow = c.createRadialGradient(CARD_W * 0.2, CARD_H * 0.12, 10, CARD_W * 0.2, CARD_H * 0.12, 420);
    topGlow.addColorStop(0, "rgba(218,172,76,0.18)");
    topGlow.addColorStop(1, "rgba(218,172,76,0)");
    c.fillStyle = topGlow;
    c.fillRect(0, 0, CARD_W, CARD_H);

    var botGlow = c.createRadialGradient(CARD_W * 0.82, CARD_H * 0.86, 10, CARD_W * 0.82, CARD_H * 0.86, 420);
    botGlow.addColorStop(0, "rgba(14,124,123,0.14)");
    botGlow.addColorStop(1, "rgba(14,124,123,0)");
    c.fillStyle = botGlow;
    c.fillRect(0, 0, CARD_W, CARD_H);
  }

  // 2. 外层仪式金青双细框 + 与全站一致的金青矢量 motif（同心弧 + 双角框 + 菱星，#66/#74）
  var pad = 34;
  roundRectPath(c, pad, pad, CARD_W - pad * 2, CARD_H - pad * 2, 28);
  c.strokeStyle = "rgba(181,132,38,0.58)";
  c.lineWidth = 2.4;
  c.stroke();
  roundRectPath(c, pad + 8, pad + 8, CARD_W - (pad + 8) * 2, CARD_H - (pad + 8) * 2, 22);
  c.strokeStyle = "rgba(14,124,123,0.28)";
  c.lineWidth = 1.4;
  c.stroke();
  if (effects && typeof effects.paintMotif === "function") {
    c.save();
    if (typeof c.scale === "function") c.scale(2, 2);
    effects.paintMotif(c, (CARD_W - pad * 2) / 2, (CARD_H - pad * 2) / 2, {
      offsetX: pad / 2,
      offsetY: pad / 2,
      goldLine: theme.goldMotifLine || "rgba(181,132,38,0.44)",
      goldAccent: theme.goldMotifAccent || "rgba(181,132,38,0.72)",
      tealLine: theme.tealMotifLine || "rgba(14,124,123,0.34)",
    });
    c.restore();
  }
  paintDiamond(c, pad + 22, pad + 22, 6.5, "#b58426");
  paintDiamond(c, CARD_W - pad - 22, pad + 22, 6.5, "#b58426");
  paintDiamond(c, pad + 22, CARD_H - pad - 22, 6.5, "#b58426");
  paintDiamond(c, CARD_W - pad - 22, CARD_H - pad - 22, 6.5, "#b58426");

  // 3. 顶部日期与「今日角色」标记（#68 加大加深可读；#72 全卡仅顶部保留唯一一处日期）
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  c.fillStyle = "#095e5d";
  c.font = '600 26px "PingFang SC", "STSong", serif';
  c.fillText("今日角色", pad + 36, pad + 58);

  c.textAlign = "right";
  c.fillStyle = "#4a2d02";
  c.font = '700 26px "PingFang SC", sans-serif';
  c.fillText(content.dateDisplay, CARD_W - pad - 36, pad + 58);

  // 顶部分割细线
  c.fillStyle = "rgba(181,132,38,0.38)";
  c.fillRect(pad + 34, pad + 76, CARD_W - (pad + 34) * 2, 1.8);

  // 4. 中央 2:3 角色卡图（跨域图片失败或未加载则自动绘制金青无图版）
  var artW = 360;
  var artH = 540;
  var artBox = { x: (CARD_W - artW) / 2, y: pad + 92, w: artW, h: artH, r: 24 };

  if (portraitImg && portraitImg.width > 0 && portraitImg.height > 0) {
    try {
      c.save();
      roundRectPath(c, artBox.x, artBox.y, artBox.w, artBox.h, artBox.r);
      c.clip();
      var iw = portraitImg.naturalWidth || portraitImg.width;
      var ih = portraitImg.naturalHeight || portraitImg.height;
      var scale = Math.max(artBox.w / iw, artBox.h / ih);
      var dw = iw * scale;
      var dh = ih * scale;
      var dx = artBox.x + (artBox.w - dw) / 2;
      var dy = artBox.y + (artBox.h - dh) / 2;
      c.drawImage(portraitImg, dx, dy, dw, dh);
      c.restore();
      usedImage = true;
    } catch (_) {
      usedImage = false;
    }
  }
  if (!usedImage) {
    paintFallbackArtwork(c, artBox, content);
  }

  // 卡框金边
  roundRectPath(c, artBox.x, artBox.y, artBox.w, artBox.h, artBox.r);
  c.strokeStyle = "rgba(197,148,54,0.65)";
  c.lineWidth = 2.5;
  c.stroke();

  // 5. #99/#103 角色大标题（大字高对比时刻）+ 金色菱形分隔
  var nameY = artBox.y + artBox.h + 54;
  c.textAlign = "center";
  c.fillStyle = "#10191c";
  c.font = '700 50px "PingFang SC", "STSong", serif';
  c.fillText(content.roleName, CARD_W / 2, nameY);

  var divY = nameY + 20;
  c.fillStyle = "rgba(197,148,54,0.46)";
  c.fillRect(CARD_W / 2 - 96, divY, 72, 1.8);
  c.fillRect(CARD_W / 2 + 24, divY, 72, 1.8);
  paintDiamond(c, CARD_W / 2, divY + 0.9, 6.5, "#c59436");

  // 6. 金句（仅普绪克定稿原文一字不改 + 英文弱化/中文为主 + 同步大字展示今日任务）或其他角色大字今日任务（绝不编造金句）
  // #68/#72/#99/#103 底部任务与品牌大标题层级清晰、大字可读，普绪克英文弱化不喧宾夺主
  var textMaxW = CARD_W - pad * 2 - 72;
  var zoneTop = divY + 12;
  var footerRuleY = CARD_H - pad - 92;
  var zoneBot = footerRuleY - 12;
  if (content.hasMotto) {
    var mottoParts = splitBilingualMotto(content.bodyText);
    var zhText = mottoParts.mainZh || content.bodyText;
    var enText = mottoParts.subEn || "";

    var zhSize = 42;
    var zhFont = '700 ' + zhSize + 'px "PingFang SC", "STSong", serif';
    var zhLines = wrapPosterText(c, zhText, textMaxW, zhFont);
    if (zhLines.length > 2) {
      zhSize = 36;
      zhFont = '700 ' + zhSize + 'px "PingFang SC", "STSong", serif';
      zhLines = wrapPosterText(c, zhText, textMaxW, zhFont);
    }
    zhLines = zhLines.slice(0, 2);
    var zhLineH = zhSize >= 42 ? 50 : 44;

    var enFont = 'italic 400 18px "Georgia", "Times New Roman", "PingFang SC", serif';
    var enLines = enText ? wrapPosterText(c, enText, textMaxW, enFont).slice(0, 2) : [];
    var enLineH = 24;
    var enGap = enLines.length ? 6 : 0;

    var peTaskStr = String(content.taskText || "").trim();
    var peTaskSize = 32;
    var peTaskFont = '600 ' + peTaskSize + 'px "PingFang SC", sans-serif';
    var peTaskLines = peTaskStr ? wrapPosterText(c, peTaskStr, textMaxW - 22, peTaskFont) : [];
    if (peTaskLines.length > 2) {
      peTaskSize = 29;
      peTaskFont = '600 ' + peTaskSize + 'px "PingFang SC", sans-serif';
      peTaskLines = wrapPosterText(c, peTaskStr, textMaxW - 22, peTaskFont);
    }
    var peTaskLineH = peTaskSize >= 32 ? 42 : 38;
    var peTaskCardPadY = 12;
    var peTaskBoxH = peTaskLines.length ? (peTaskCardPadY * 2 + 34 + 10 + peTaskLines.length * peTaskLineH) : 0;
    var peTaskBlockH = peTaskLines.length ? (12 + peTaskBoxH) : 0;

    var mottoBlockH = zhLines.length * zhLineH + enGap + enLines.length * enLineH + peTaskBlockH;
    var mottoTop = zoneTop + Math.max(0, Math.round((zoneBot - zoneTop - mottoBlockH) / 2));
    var zhBaseY = mottoTop + zhSize;

    c.font = zhFont;
    c.fillStyle = "#10191c";
    for (var zi = 0; zi < zhLines.length; zi++) {
      c.fillText(zhLines[zi], CARD_W / 2, zhBaseY + zi * zhLineH);
    }

    var afterMottoY = zhBaseY + (zhLines.length - 1) * zhLineH;
    if (enLines.length) {
      var enBaseY = afterMottoY + enGap + 18;
      c.font = enFont;
      c.fillStyle = "rgba(46, 44, 38, 0.66)";
      for (var ei = 0; ei < enLines.length; ei++) {
        c.fillText(enLines[ei], CARD_W / 2, enBaseY + ei * enLineH);
      }
      afterMottoY = enBaseY + (enLines.length - 1) * enLineH;
    }

    if (peTaskLines.length) {
      var tBoxX = pad + 38;
      var tBoxW = CARD_W - (pad + 38) * 2;
      var tBoxY = afterMottoY + 12;
      roundRectPath(c, tBoxX, tBoxY, tBoxW, peTaskBoxH, 18);
      c.fillStyle = "rgba(255,253,248,0.90)";
      c.fill();
      c.strokeStyle = "rgba(14,124,123,0.32)";
      c.lineWidth = 1.6;
      c.stroke();

      var tpW = 148, tpH = 34;
      var tpX = (CARD_W - tpW) / 2;
      var tpY = tBoxY + peTaskCardPadY;
      roundRectPath(c, tpX, tpY, tpW, tpH, tpH / 2);
      c.fillStyle = "rgba(14,124,123,0.14)";
      c.fill();
      c.strokeStyle = "rgba(14,124,123,0.38)";
      c.lineWidth = 1.4;
      c.stroke();
      c.fillStyle = "#095e5d";
      c.font = '700 22px "PingFang SC", sans-serif';
      c.fillText("今日任务", CARD_W / 2, tpY + 24.5);

      var peTaskStartY = tpY + tpH + 35;
      c.font = peTaskFont;
      c.fillStyle = "#10191c";
      for (var pti = 0; pti < peTaskLines.length; pti++) {
        c.fillText(peTaskLines[pti], CARD_W / 2, peTaskStartY + pti * peTaskLineH);
      }
    }
  } else {
    // 非普绪克角色：独立任务卡盒 + 清晰青色标签 + 大字高对比今日任务正文（均衡断行、不小挤，绝不编造定稿金句）
    var taskSize = 38;
    var taskFont = '600 ' + taskSize + 'px "PingFang SC", sans-serif';
    var taskLines = wrapPosterText(c, content.bodyText, textMaxW - 22, taskFont);
    if (taskLines.length > 3) {
      taskSize = 34;
      taskFont = '600 ' + taskSize + 'px "PingFang SC", sans-serif';
      taskLines = wrapPosterText(c, content.bodyText, textMaxW - 22, taskFont);
    }
    taskLines = taskLines.slice(0, 4);
    var taskLineH = taskSize >= 38 ? 54 : 48;

    var pillW = 176;
    var pillH = 44;
    var cardPadY = 20;
    var taskCardH = cardPadY * 2 + pillH + 18 + taskLines.length * taskLineH;
    var taskCardY = zoneTop + Math.max(0, Math.round((zoneBot - zoneTop - taskCardH) / 2));
    var taskCardX = pad + 38;
    var taskCardW = CARD_W - (pad + 38) * 2;
    roundRectPath(c, taskCardX, taskCardY, taskCardW, taskCardH, 20);
    c.fillStyle = "rgba(255,253,248,0.90)";
    c.fill();
    c.strokeStyle = "rgba(14,124,123,0.32)";
    c.lineWidth = 1.6;
    c.stroke();

    var pillX = (CARD_W - pillW) / 2;
    var pillY = taskCardY + cardPadY;
    roundRectPath(c, pillX, pillY, pillW, pillH, pillH / 2);
    c.fillStyle = "rgba(14,124,123,0.15)";
    c.fill();
    c.strokeStyle = "rgba(14,124,123,0.38)";
    c.lineWidth = 1.5;
    c.stroke();
    c.fillStyle = "#095e5d";
    c.font = '700 24px "PingFang SC", sans-serif';
    c.fillText(content.sectionLabel, CARD_W / 2, pillY + 30.5);

    var taskStartY = pillY + pillH + 18 + taskSize;
    c.font = taskFont;
    c.fillStyle = "#10191c";
    for (var ti = 0; ti < taskLines.length; ti++) {
      c.fillText(taskLines[ti], CARD_W / 2, taskStartY + ti * taskLineH);
    }
  }

  // 7. #68/#72/#99/#103 底部清晰金青分割线 + 醒目品牌大标题落款（日期仅顶部出现一处，不再重复）
  c.fillStyle = "rgba(181,132,38,0.48)";
  c.fillRect(pad + 56, footerRuleY, CARD_W - (pad + 56) * 2, 1.8);
  c.fillStyle = "#0b2429";
  c.font = '700 36px "PingFang SC", "STSong", serif';
  c.fillText("✦  " + content.brandFooter + "  ✦", CARD_W / 2, CARD_H - pad - 34);

  c.restore();
  return { usedImage: usedImage };
}

function createExportCanvas() {
  if (typeof document !== "undefined" && document && typeof document.createElement === "function") {
    var el = document.createElement("canvas");
    el.width = CARD_W;
    el.height = CARD_H;
    return el;
  }
  var w = env.getWx();
  if (w && typeof w.createOffscreenCanvas === "function") {
    try {
      var off = w.createOffscreenCanvas({ type: "2d", width: CARD_W, height: CARD_H });
      if (off && typeof off.getContext === "function") return off;
    } catch (_) {}
  }
  if (w && typeof w.createCanvas === "function") {
    try {
      var c = w.createCanvas();
      if (c && typeof c.getContext === "function") {
        c.width = CARD_W;
        c.height = CARD_H;
        return c;
      }
    } catch (_) {}
  }
  return null;
}

/** 跨域安全加载角色立绘：显式 crossOrigin="anonymous"，失败或超时返回 null（由调用方降级为无图金青卡）。 */
function loadCorsPortrait(roleId, timeoutMs) {
  var url = roleId && typeof config.cardUrl === "function" ? config.cardUrl(roleId) : "";
  if (!url) return Promise.resolve(null);
  var limit = timeoutMs || CORS_TIMEOUT_MS;
  return new Promise(function (resolve) {
    var settled = false;
    var timer = setTimeout(function () {
      if (!settled) { settled = true; resolve(null); }
    }, limit);
    if (timer && typeof timer.unref === "function") timer.unref();
    function done(img) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(img || null);
    }
    try {
      var img = null;
      if (typeof Image === "function") {
        img = new Image();
        img.crossOrigin = "anonymous";
      } else {
        var w = env.getWx();
        if (w && typeof w.createImage === "function") {
          img = w.createImage();
          try { img.crossOrigin = "anonymous"; } catch (_) {}
        }
      }
      if (!img) { done(null); return; }
      img.onload = function () { done(img); };
      img.onerror = function () { done(null); };
      img.src = url;
    } catch (_) {
      done(null);
    }
  });
}

function triggerWebDownload(dataUrl, filename) {
  if (typeof document === "undefined" || !document) return false;
  try {
    var a = document.createElement("a");
    if (a && typeof a.click === "function") {
      a.href = dataUrl;
      a.download = filename;
      a.rel = "noopener";
      a.style.display = "none";
      if (document.body && typeof document.body.appendChild === "function") {
        document.body.appendChild(a);
        a.click();
        if (typeof document.body.removeChild === "function") document.body.removeChild(a);
      } else {
        a.click();
      }
      return true;
    }
  } catch (_) {}
  try {
    if (typeof window !== "undefined" && window && typeof window.open === "function") {
      window.open(dataUrl, "_blank", "noopener");
      return true;
    }
  } catch (_) {}
  return false;
}

function exportWechatCanvas(canvas, w) {
  return new Promise(function (resolve) {
    try {
      w.canvasToTempFilePath({
        canvas: canvas,
        fileType: "png",
        quality: 1,
        destWidth: CARD_W,
        destHeight: CARD_H,
        success: function (res) {
          var path = res && res.tempFilePath;
          if (!path) {
            resolve({ ok: false, mode: "wx", message: "生成分享图失败，请稍后重试" });
            return;
          }
          if (typeof w.saveImageToPhotosAlbum === "function") {
            w.saveImageToPhotosAlbum({
              filePath: path,
              success: function () {
                resolve({ ok: true, mode: "wx-album", path: path, message: SAVE_SUCCESS_TOAST });
              },
              fail: function () {
                if (typeof w.showShareImageMenu === "function") {
                  w.showShareImageMenu({
                    path: path,
                    success: function () { resolve({ ok: true, mode: "wx-share-menu", path: path, message: "已打开分享菜单" }); },
                    fail: function () { resolve({ ok: false, mode: "wx-album-fail", path: path, message: "保存失败，请检查相册权限后重试" }); },
                  });
                } else if (typeof w.previewImage === "function") {
                  w.previewImage({
                    urls: [path],
                    current: path,
                    success: function () { resolve({ ok: true, mode: "wx-preview", path: path, message: "长按图片即可保存或分享" }); },
                    fail: function () { resolve({ ok: false, mode: "wx-album-fail", path: path, message: "保存失败，请检查相册权限后重试" }); },
                  });
                } else {
                  resolve({ ok: false, mode: "wx-album-fail", path: path, message: "保存失败，请检查相册权限后重试" });
                }
              },
            });
          } else if (typeof w.showShareImageMenu === "function") {
            w.showShareImageMenu({
              path: path,
              success: function () { resolve({ ok: true, mode: "wx-share-menu", path: path, message: "已打开分享菜单" }); },
              fail: function () { resolve({ ok: false, mode: "wx-share-fail", path: path, message: "分享取消或失败，请稍后重试" }); },
            });
          } else {
            resolve({ ok: true, mode: "wx-temp", path: path, message: "分享卡已生成" });
          }
        },
        fail: function () {
          resolve({ ok: false, mode: "wx-export-fail", message: "分享图生成失败，请稍后重试" });
        },
      });
    } catch (_) {
      resolve({ ok: false, mode: "wx-error", message: "分享图生成失败，请稍后重试" });
    }
  });
}

/**
 * 端到端生成并导出/保存分享卡图。
 * opts: { role, date, onToast, portraitLoader?, canvasFactory? }
 */
function shareRoleCard(opts) {
  var o = opts || {};
  var notify = typeof o.onToast === "function" ? o.onToast : function () {};
  if (!o.role || !o.role.id) {
    notify("暂无可分享的角色卡");
    return Promise.resolve({ ok: false, reason: "no-role" });
  }
  var content = shareContentOf(o.role, o.date);
  var makeCanvas = typeof o.canvasFactory === "function" ? o.canvasFactory : createExportCanvas;
  var loadPortrait = typeof o.portraitLoader === "function" ? o.portraitLoader : loadCorsPortrait;

  return Promise.resolve()
    .then(function () { return loadPortrait(content.roleId); })
    .catch(function () { return null; })
    .then(function (portraitImg) {
      var canvas = makeCanvas();
      if (!canvas) {
        notify("当前环境暂不支持生成分享图");
        return { ok: false, reason: "no-canvas", content: content };
      }

      var drawRes = { usedImage: false };
      try {
        drawRes = renderSharePoster(canvas, content, portraitImg);
      } catch (_) {
        // 立绘绘制异常时降级重绘无图金青版
        canvas = makeCanvas() || canvas;
        drawRes = renderSharePoster(canvas, content, null);
      }

      var fallbackNoImage = !drawRes.usedImage;
      var w = env.getWx();
      var isWeb = typeof document !== "undefined" && document && typeof canvas.toDataURL === "function" && !(w && typeof w.canvasToTempFilePath === "function");

      if (isWeb) {
        var dataUrl = "";
        try {
          dataUrl = canvas.toDataURL("image/png");
        } catch (_) {
          // 跨域图片导致 canvas 被污染：新建干净离屏画布重绘无图金青版，绝不报错/白屏
          var cleanCanvas = makeCanvas();
          if (!cleanCanvas) {
            notify("分享图生成失败，请稍后重试");
            return { ok: false, reason: "tainted-no-canvas", content: content };
          }
          renderSharePoster(cleanCanvas, content, null);
          fallbackNoImage = true;
          try {
            dataUrl = cleanCanvas.toDataURL("image/png");
          } catch (_) {
            notify("分享图生成失败，请稍后重试");
            return { ok: false, reason: "export-error", content: content };
          }
        }
        var safeName = String(content.roleName || content.roleId).replace(/[\\/:*?"<>|]/g, "-");
        var filename = "每日角色-" + safeName + "-" + content.dateRaw + ".png";
        var downloaded = triggerWebDownload(dataUrl, filename);
        if (downloaded) {
          notify(SAVE_SUCCESS_TOAST);
          return {
            ok: true,
            mode: "web-download",
            message: SAVE_SUCCESS_TOAST,
            fallbackNoImage: fallbackNoImage,
            filename: filename,
            dataUrl: dataUrl,
            content: content,
          };
        }
        notify("分享卡已生成，请手动保存图片");
        return {
          ok: true,
          mode: "web-dataurl",
          fallbackNoImage: fallbackNoImage,
          filename: filename,
          dataUrl: dataUrl,
          content: content,
        };
      }

      if (w && typeof w.canvasToTempFilePath === "function") {
        return exportWechatCanvas(canvas, w).then(function (wxRes) {
          notify(wxRes.message || (wxRes.ok ? SAVE_SUCCESS_TOAST : "保存失败，请稍后重试"));
          return Object.assign({}, wxRes, { fallbackNoImage: fallbackNoImage, content: content });
        });
      }

      notify("分享卡已生成");
      return { ok: true, mode: "canvas-only", fallbackNoImage: fallbackNoImage, content: content };
    })
    .catch(function () {
      notify("分享图生成失败，请稍后重试");
      return { ok: false, reason: "unexpected", content: content };
    });
}

module.exports = {
  CARD_W: CARD_W,
  CARD_H: CARD_H,
  BRAND_FOOTER: BRAND_FOOTER,
  SAVE_SUCCESS_TOAST: SAVE_SUCCESS_TOAST,
  splitBilingualMotto: splitBilingualMotto,
  wrapPosterText: wrapPosterText,
  shareContentOf: shareContentOf,
  renderSharePoster: renderSharePoster,
  loadCorsPortrait: loadCorsPortrait,
  shareRoleCard: shareRoleCard,
};
