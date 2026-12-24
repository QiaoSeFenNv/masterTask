/**
 * 分享时刻（#38）：离屏 Canvas 生成带日期、角色、金句/今日任务的分享卡图。
 *
 * 文案红线：
 * - 金句仅普绪克定稿（roleLines.mottoOf("psycheeros") -> "For the one who doesn't know. 心有所向，行有所往。"）。
 * - 其余角色不编造定稿金句，统一展示「角色名 + 日期 + 今日任务」。
 *
 * 导出与降级：
 * - 跨域图片加载显式设置 crossOrigin = "anonymous"；加载失败或导出触发安全污染时，自动降级为无图金青底纯文字版分享卡，绝不白屏或报错。
 * - Web 预览触发 PNG 下载（a[download]，受限时新开图片）。
 * - 微信小游戏使用 wx.canvasToTempFilePath + wx.saveImageToPhotosAlbum，失败时降级 wx.showShareImageMenu / wx.previewImage 并给 toast 提示。
 */

var env = require("./env.js");
var config = require("./config.js");
var roleLines = require("./role-lines.js");
var theme = require("./theme.js");

var CARD_W = 750;
var CARD_H = 1180;
var BRAND_FOOTER = "每日角色 · 希腊神话";
var CORS_TIMEOUT_MS = 3200;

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

function wrapPosterText(c, text, maxW, fontSpec) {
  var str = String(text || "").trim();
  if (!str) return [];
  c.save();
  c.font = fontSpec;
  var measure = typeof c.measureText === "function"
    ? function (s) { return c.measureText(s).width; }
    : function (s) { return Array.from(s).length * 20; };
  var paragraphs = str.split(/\n+/);
  var out = [];
  for (var p = 0; p < paragraphs.length; p++) {
    var para = paragraphs[p].trim();
    if (!para) continue;
    // 英中双语定稿金句按句号自然分行，版式更舒展
    var biMatch = para.match(/^([A-Za-z0-9 ,.'’"!?-]+[.!?])\s+([一-鿿].+)$/);
    if (biMatch) {
      paragraphs.splice(p, 1, biMatch[1], biMatch[2]);
      para = biMatch[1];
    }
    var glyphs = Array.from(para);
    var line = "";
    for (var i = 0; i < glyphs.length; i++) {
      var ch = glyphs[i];
      if (line && measure(line + ch) > maxW) {
        if (/[，。、；：！？）》】」』”]/.test(ch)) {
          var chars = Array.from(line);
          if (chars.length > 1) {
            var last = chars.pop();
            out.push(chars.join(""));
            line = last + ch;
          } else {
            out.push(line);
            line = ch;
          }
        } else {
          out.push(line);
          line = ch;
        }
      } else {
        line += ch;
      }
    }
    if (line) out.push(line);
  }
  c.restore();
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

  c.fillStyle = "rgba(247,226,168,0.78)";
  c.font = '500 22px "PingFang SC", sans-serif';
  c.fillText(content.dateDisplay, cx, cy + 56);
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

  // 2. 外层仪式金细框
  var pad = 34;
  roundRectPath(c, pad, pad, CARD_W - pad * 2, CARD_H - pad * 2, 28);
  c.strokeStyle = "rgba(197,148,54,0.44)";
  c.lineWidth = 2;
  c.stroke();

  // 3. 顶部日期与「今日角色」标记
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  c.fillStyle = "#0e7c7b";
  c.font = '600 24px "PingFang SC", "STSong", serif';
  c.fillText("今日角色", pad + 32, pad + 56);

  c.textAlign = "right";
  c.fillStyle = "#9f6f18";
  c.font = '600 22px "PingFang SC", sans-serif';
  c.fillText(content.dateDisplay, CARD_W - pad - 32, pad + 56);

  // 顶部分割细线
  c.fillStyle = "rgba(197,148,54,0.28)";
  c.fillRect(pad + 32, pad + 74, CARD_W - (pad + 32) * 2, 1.5);

  // 4. 中央 2:3 角色卡图（跨域图片失败或未加载则自动绘制金青无图版）
  var artW = 410;
  var artH = 615;
  var artBox = { x: (CARD_W - artW) / 2, y: pad + 104, w: artW, h: artH, r: 24 };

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

  // 5. 角色名（金色/深墨大字时刻）+ 金色菱形分隔
  var nameY = artBox.y + artBox.h + 68;
  c.textAlign = "center";
  c.fillStyle = "#182226";
  c.font = '600 40px "PingFang SC", "STSong", serif';
  c.fillText(content.roleName, CARD_W / 2, nameY);

  var divY = nameY + 24;
  c.fillStyle = "rgba(197,148,54,0.42)";
  c.fillRect(CARD_W / 2 - 86, divY, 64, 1.5);
  c.fillRect(CARD_W / 2 + 22, divY, 64, 1.5);
  paintDiamond(c, CARD_W / 2, divY + 0.75, 6, "#c59436");

  // 6. 金句（仅普绪克）或今日任务（其他角色）
  var textTopY = divY + 46;
  var textMaxW = CARD_W - pad * 2 - 96;
  if (content.hasMotto) {
    var mottoFont = '600 28px "PingFang SC", "STSong", serif';
    var mottoLines = wrapPosterText(c, content.bodyText, textMaxW, mottoFont);
    c.font = mottoFont;
    for (var mi = 0; mi < Math.min(mottoLines.length, 4); mi++) {
      c.fillStyle = mi === 0 ? "#9f6f18" : "#182226";
      c.fillText(mottoLines[mi], CARD_W / 2, textTopY + mi * 44);
    }
  } else {
    // 非普绪克角色：克制标签 + 今日任务正文（绝不编造定稿金句）
    var pillW = 136;
    var pillH = 34;
    var pillX = (CARD_W - pillW) / 2;
    var pillY = divY + 22;
    roundRectPath(c, pillX, pillY, pillW, pillH, pillH / 2);
    c.fillStyle = "rgba(14,124,123,0.12)";
    c.fill();
    c.strokeStyle = "rgba(14,124,123,0.28)";
    c.lineWidth = 1.2;
    c.stroke();
    c.fillStyle = "#0e7c7b";
    c.font = '600 18px "PingFang SC", sans-serif';
    c.fillText(content.sectionLabel, CARD_W / 2, pillY + 23);

    var taskFont = '500 24px "PingFang SC", sans-serif';
    var taskLines = wrapPosterText(c, content.bodyText, textMaxW, taskFont);
    c.font = taskFont;
    c.fillStyle = "#344247";
    var taskStartY = pillY + pillH + 38;
    for (var ti = 0; ti < Math.min(taskLines.length, 4); ti++) {
      c.fillText(taskLines[ti], CARD_W / 2, taskStartY + ti * 38);
    }
  }

  // 7. 底部克制品牌小字
  c.fillStyle = "#788589";
  c.font = '500 19px "PingFang SC", sans-serif';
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
                resolve({ ok: true, mode: "wx-album", path: path, message: "分享卡已保存到相册" });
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
          notify(fallbackNoImage ? "分享卡已保存（纯文字典藏版）" : "分享卡已生成，开始保存");
          return {
            ok: true,
            mode: "web-download",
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
          notify(wxRes.message || (wxRes.ok ? "分享卡已保存" : "保存失败，请稍后重试"));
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
  shareContentOf: shareContentOf,
  renderSharePoster: renderSharePoster,
  loadCorsPortrait: loadCorsPortrait,
  shareRoleCard: shareRoleCard,
};
