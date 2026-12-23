/**
 * 绘制层。读 store.state,把界面画到 canvas 上。
 * 不修改状态,只画。
 */

var draw = require("./draw.js");
var layout = require("./layout.js");
var animation = require("./animation.js");
var theme = require("./theme.js");
var env = require("./env.js");
var todayCard = require("./today-card.js");
var cardface = require("./cardface.js");
var cardback = require("./cardback.js");
var holoCard = require("./holo-card.js");
var parallaxCard = require("./parallax-card.js");
var roleArt = require("./role-art.js");
var assets = require("./assets.js");
var glass = require("./glass.js");
var roleLines = require("./role-lines.js");
var roleVideo = require("./role-video.js");
var fusion = require("./fusion.js");
var athenaFx = require("./athena-fx.js");
var effects = require("./effects.js");
var story;
try {
  story = require("./story.js");
} catch (_) {
  story = {
    storyForRole: function () { return null; },
    storyUnlockState: function () { return null; },
    hiddenCardState: function () { return null; },
  };
}
var cardLevel;
try {
  cardLevel = require("./card-level.js");
} catch (_) {
  cardLevel = {
    levelOf: function (t) { return t >= 3 ? 3 : (t >= 2 ? 2 : (t >= 1 ? 1 : 0)); },
    parallaxBoostOf: function () { return 1; },
    paintBorder: function () { return false; },
    paintBadge: function () { return null; },
    calendarStackLayout: function (entries, r) {
      var list = Array.isArray(entries) ? entries : [];
      if (!list.length) return { layers: [], badge: "", count: 0 };
      return { layers: [{ entry: list[list.length - 1], x: r.x, y: r.y, w: r.w, h: r.h, r: r.r || 4, isTop: true }], badge: "", count: list.length };
    },
  };
}

var W = layout.W;
var PAD = layout.PAD;

/* ---------------- 基础块 ---------------- */

function fill(rect, color, radius) {
  var c = draw.getCtx();
  if (radius) {
    draw.roundRect(rect.x, rect.y, rect.w, rect.h, radius);
    c.fillStyle = color;
    c.fill();
  } else {
    draw.fillRect(rect.x, rect.y, rect.w, rect.h, color);
  }
}

function stroke(rect, color, radius, width) {
  draw.strokeRoundRect(rect.x, rect.y, rect.w, rect.h, radius || 0, color, width || 1);
}

function gradientFill(rect, colors, angle, radius) {
  draw.fillGradientRect(rect.x, rect.y, rect.w, rect.h, colors, angle, radius || 0);
}

/** 顶部状态栏 + 标题，返回标题基线 y */
function header(vp, title, sub) {
  draw.text(title, PAD, vp.safeTop + 40, {
    size: 26,
    weight: "600",
    serif: true,
    color: theme.text,
  });
  if (sub) {
    // 只有一个主题，没有「换背景」按钮，副标题直接贴右沿
    var rightEdge = vp.width - PAD;
    draw.text(sub, rightEdge, vp.safeTop + 40, {
      size: 12.5,
      color: theme.muted,
      align: "right",
    });
  }
}


/* ---------------- TabBar ---------------- */

var TABS = [
  { id: "today", label: "今日" },
  { id: "collection", label: "图鉴" },
];

function tabbarRects(vp) {
  var h = layout.tabbarH();
  var y = vp.height - vp.safeBottom - h;
  var w = W / TABS.length;
  return TABS.map(function (t, i) {
    return { id: t.id, label: t.label, x: i * w, y: y, w: w, h: h, r: 0 };
  });
}

function renderTabbar(vp, active) {
  var rects = tabbarRects(vp);
  var top = rects[0].y;
  var barH = vp.safeBottom + layout.tabbarH();
  // Liquid glass: frosted starfield + dark tint + rim shine + hairline.
  // Falls back to the flat fill when glass is unavailable (tests, no canvas).
  if (!glass.paint(0, top, W, barH, 0, { tint: theme.glassTint, hairline: theme.glassHairline, shadowH: 10, shadowAlpha: 0.18 })) {
    draw.fillRect(0, top, W, barH, theme.tabbarFill);
    draw.fillRect(0, top, W, 1, theme.line);
  }

  rects.forEach(function (r) {
    var on = r.id === active;
    draw.text(r.label, r.x + r.w / 2, top + 30, {
      size: 14,
      color: on ? theme.gold : theme.muted,
      align: "center",
      weight: on ? "600" : "400",
    });
    if (on) {
      draw.circle(r.x + r.w / 2, top + 46, 2, theme.gold);
    }
  });
  return rects;
}

/* ---------------- 今日 ---------------- */

function renderToday(vp, state) {
  var top = layout.contentTop(vp);

  if (state.status === "loading") {
    draw.text("等一下，翻翻今天的包…", W / 2, top + 40, {
      size: 14,
      color: theme.muted,
      align: "center",
    });
    return [];
  }

  if (state.status === "error") {
    draw.text("没刷出来", W / 2, top + 30, {
      size: 15,
      color: theme.body,
      align: "center",
    });
    draw.text(state.error || "", W / 2, top + 56, {
      size: 12,
      color: theme.faint,
      align: "center",
    });
    draw.text("再试一次", W / 2, top + 82, {
      size: 12,
      color: theme.gold,
      align: "center",
    });
    return {
      zones: [{ id: "retry", rect: { x: PAD, y: top + 10, w: layout.innerW(), h: 86 } }],
      contentH: layout.contentH(vp),
    };
  }

  // 开卡包/环上连翻过场进行中时，今日卡与配额按钮由 packview 全权绘制，避免环上出现重复按钮
  if (state.inPackFlow && state.offer && state.offer.length) {
    return { zones: [], contentH: layout.contentH(vp) };
  }

  if (!state.draw) {
    if (state.offer && state.offer.length) return []; // 开卡包过场由 packview 画
    return renderIdle(vp, state);
  }
  return renderDrawn(vp, state);
}


/** 兜底:今日待抽牌组没拿到(老服务端/接口异常)时给一个重新加载入口 */
function renderIdle(vp, state) {
  var zones = [];
  var top = layout.contentTop(vp);
  var pack = layout.idlePackRect();
  pack.y = top;

  gradientFill(pack, [theme.packTop, theme.packMid, theme.packBottom], 160, pack.r);
  stroke(pack, theme.frame, pack.r, 1);
  stroke(
    { x: pack.x + 18, y: pack.y + 18, w: pack.w - 36, h: pack.h - 36 },
    theme.idleInner,
    14,
    1,
  );

  draw.text("?", pack.x + pack.w / 2, pack.y + pack.h / 2 + 42, {
    size: 132,
    color: theme.idleQ,
    align: "center",
    serif: true,
  });
  draw.fillRect(pack.x + pack.w / 2 - 40, pack.y + pack.h - 74, 80, 1, theme.idleRule);
  draw.text("今天的包还没送过来", pack.x + pack.w / 2, pack.y + pack.h - 34, {
    size: 12,
    color: theme.muted,
    align: "center",
  });

  var btn = layout.idleButtonRect();
  btn.y = top + 348;
  fill(btn, theme.idleBtn, btn.r);
  stroke(btn, theme.frame, btn.r, 1);
  draw.text("再刷一下", btn.x + btn.w / 2, btn.y + btn.h / 2 + 5, {
    size: 15,
    weight: "600",
    color: theme.gold,
    align: "center",
  });
  zones.push({ id: "retry", rect: btn, radius: btn.r });

  return { zones: zones, contentH: layout.idleContentH() };
}

/** 已抽卡：以可旋转的双面角色卡作为今日页主体。 */
function renderDrawn(vp, state) {
  return todayCard.render(vp, state, {holoEnabled:state.tab==='today' &&
    state.status==='ready' && !(state.anim && state.anim.kind) && !state.selected && !roleVideo.isActive(),
    videoHint:!roleVideo.isActive()});
}

/* ==================== 图鉴 ==================== */

function renderCollection(vp, state) {
  var zones = [];
  var col = state.collection;
  var top = layout.contentTop(vp);

  if (col.loading || col.error) {
    draw.text(col.error ? "图鉴没加载出来，点这儿重试" : "数卡片呢，稍等…", W / 2, top + 60, {
      size: 14,
      color: col.error ? theme.bodyBright : theme.muted,
      align: "center",
    });
    if (col.error) {
      zones.push({ id: "retry-collection", rect: { x: PAD, y: top + 30, w: layout.innerW(), h: 70 } });
    }
    return { zones: zones, contentH: layout.contentH(vp) };
  }

  var owned = 0;
  for (var k = 0; k < col.cards.length; k++) {
    if (col.cards[k].owned) owned++;
  }

  var total = col.cards.length;
  var progressText = total > 0 && owned >= total ? total + " 位全碰过面了" : "认识了 " + owned + " / " + total + " 位";
  draw.text(progressText, PAD, top + 14, {
    size: 12,
    color: theme.muted,
  });
  if (owned === 0 && total > 0) {
    draw.text("一张都还没拆呢，去把今天那包撕了吧", W - PAD, top + 14, {
      size: 10.5,
      color: theme.faint,
      align: "right",
    });
  }

  var ratio = col.cards.length ? owned / col.cards.length : 0;
  var bar = { x: PAD, y: top + 24, w: layout.innerW(), h: 4, r: 2 };
  fill(bar, theme.navFill, bar.r);
  if (ratio > 0) {
    fill({ x: bar.x, y: bar.y, w: bar.w * ratio, h: bar.h, r: bar.r }, theme.gold, bar.r);
  }

  // Keep the summary fixed while the grid follows the scroll position.
  var scroll = state.scroll || 0;
  var listTop = top + 42;
  var listBottom = top + layout.contentH(vp);
  var hiddenCard = typeof story.hiddenCardState === "function" ? story.hiddenCardState(col.cards) : null;
  var totalSlots = col.cards.length + (hiddenCard ? 1 : 0);
  draw.clipRect(0, listTop, W, listBottom - listTop);
  for (var i = 0; i < col.cards.length; i++) {
    var card = col.cards[i];
    var r = layout.collectionCardRect(i);
    r.y += top - scroll;

    // Do not decode offscreen/locked portraits; scroll clipping also bounds hit zones.
    if (r.y + r.h <= listTop || r.y >= listBottom) continue;
    if (card.owned) {
      var hasFusionInv = Boolean(state && state.fusion);
      var colCounts = hasFusionInv ? fusion.getRoleCounts(state.fusion, card.id) : card.fusionCounts;
      var colTier = hasFusionInv ? (fusion.tierOf(state.fusion, card.id) || 1) : 0;
      if (!colTier) colTier = typeof card.tier === "number" && card.tier > 0 ? card.tier : (typeof card.level === "number" && card.level > 0 ? card.level : 1);
      roleArt.paint(r, card, { showLevel: true, tier: colTier, counts: colCounts });
    } else {
      cardback.paint(r.x, r.y, r.w, r.h, r.r);
    }
    // Invisible parts of cards must not capture clicks on the summary or navigation.
    var hitTop = Math.max(listTop, r.y);
    var hitBottom = Math.min(listBottom, r.y + r.h);
    if (hitBottom > hitTop) {
      zones.push({ id: "card", card: card, rect: { x: r.x, y: hitTop, w: r.w, h: hitBottom - hitTop }, radius: r.r });
    }
  }
  if (hiddenCard) {
    var hr = layout.collectionCardRect(col.cards.length);
    hr.y += top - scroll;
    if (hr.y + hr.h > listTop && hr.y < listBottom) {
      paintHiddenCollectionSlot(hr, hiddenCard);
      var hHitTop = Math.max(listTop, hr.y);
      var hHitBot = Math.min(listBottom, hr.y + hr.h);
      if (hHitBot > hHitTop) {
        zones.push({ id: "card", card: hiddenCard, rect: { x: hr.x, y: hHitTop, w: hr.w, h: hHitBot - hHitTop }, radius: hr.r });
      }
    }
  }
  draw.restore();

  return { zones: zones, contentH: layout.collectionContentH(totalSlots) + 40 };
}

var HIDDEN_SHADE_STOPS = [[0, "rgba(10,12,24,0)"], [0.35, "rgba(10,12,24,0.68)"], [1, "rgba(10,12,24,0.90)"]];

function paintHiddenCollectionSlot(r, hidden) {
  var c = draw.getCtx();
  if (hidden.activated) {
    // 激活态占位：复用普绪克立绘，不生成新图，明确标注占位与 2.5D 预留
    var placeholderRole = {
      id: hidden.placeholderRoleId || "psycheeros",
      name: hidden.displayName,
      gradient: hidden.gradient,
      times: 0,
      level: 3,
    };
    roleArt.paint(r, placeholderRole, { caption: false, showLevel: false });
    cardLevel.paintBorder(r.x, r.y, r.w, r.h, r.r, 3);
  } else {
    // 锁定态：复用统一卡背，不发起额外角色图请求
    cardback.paint(r.x, r.y, r.w, r.h, r.r);
  }

  // 底部遮罩与状态文案（零 shadowBlur）
  var shadeTop = r.h * 0.50;
  c.save();
  draw.roundRect(r.x, r.y, r.w, r.h, r.r);
  c.clip();
  c.translate(r.x, r.y);
  c.fillStyle = draw.gradient(0, shadeTop, 0, r.h, HIDDEN_SHADE_STOPS);
  c.fillRect(0, shadeTop, r.w, r.h - shadeTop);
  c.restore();

  // 右上角标签
  var tagText = hidden.activated ? "隐藏 · 2.5D" : "隐藏";
  var tagW = hidden.activated ? 62 : 34;
  var tagH = 18;
  var tagX = r.x + r.w - tagW - 8;
  var tagY = r.y + 8;
  fill({ x: tagX, y: tagY, w: tagW, h: tagH, r: 9 }, hidden.activated ? "rgba(38,24,52,0.84)" : "rgba(18,22,32,0.72)", 9);
  stroke({ x: tagX, y: tagY, w: tagW, h: tagH }, hidden.activated ? "rgba(255,240,192,0.72)" : "rgba(255,255,255,0.28)", 9, 0.9);
  draw.text(tagText, tagX + tagW / 2, tagY + 12.2, {
    size: 9,
    weight: "600",
    color: hidden.activated ? "#fff4c2" : "rgba(255,255,255,0.86)",
    align: "center",
  });

  if (hidden.activated) {
    draw.text(hidden.displayName || "天使之吻 · 占位", r.x + r.w / 2, r.y + r.h - 32, {
      size: 13.5,
      weight: "600",
      serif: true,
      color: "#ffffff",
      align: "center",
    });
    draw.text("已激活 · " + hidden.progressText, r.x + r.w / 2, r.y + r.h - 14, {
      size: 10,
      color: "#fff4c2",
      align: "center",
    });
  } else {
    draw.text(hidden.name || "天使之吻", r.x + r.w / 2, r.y + r.h - 46, {
      size: 13.5,
      weight: "600",
      serif: true,
      color: "#ffffff",
      align: "center",
    });
    draw.text("进度 " + hidden.progressText, r.x + r.w / 2, r.y + r.h - 28, {
      size: 10.5,
      weight: "600",
      color: "#ffe9a8",
      align: "center",
    });
    draw.text(hidden.lockHint || "集齐章节插画激活", r.x + r.w / 2, r.y + r.h - 12, {
      size: 9.5,
      color: "rgba(255,255,255,0.78)",
      align: "center",
    });
  }
}

/* ==================== 详情弹层 ==================== */

/** Interactive holo appreciation card inside the detail sheet. */
var SHEET_CARD_W = 200, SHEET_CARD_H = 300;
var sheetHolo = holoCard.createHoloState();
var sheetMaterial = holoCard.createRenderer({width: SHEET_CARD_W, height: SHEET_CARD_H});
var sheetParallax = parallaxCard.createRenderer({width: SHEET_CARD_W, height: SHEET_CARD_H, radius: 18});
var sheetDeviceTilt = false;
var sheetParallaxActive = false;
var sheetAllowParallax = false;
var sheetAthenaFxActive = false;
var sheetRoleKey = "";
var sheetSelKey = "";
var sheetRoleLevel = 1;
var sheetLocked = false;
var sheetFace = null;
var sheetFaceKey = "";
var sheetFaceDpr = 0;
var sheetCardRectLast = null;
var sheetGesture = null;
var SHEET_TURN_MS = 420;
var sheetYaw = 0, sheetMotion = null;
var sheetBack = null, sheetBackKey = "", sheetBackDpr = 0, sheetBackImage = null;
var storyLayoutCache = { key: "", data: null };
var VIEWER_SHADOW_STOPS = [[0, "rgba(18,15,22,.13)"], [0.55, "rgba(18,15,22,.06)"], [1, "rgba(18,15,22,0)"]];
var viewerOpen = false;
var viewerItems = [];
var viewerIndex = 0;
var viewerSwipeOffsetX = 0;
var viewerCardRectLast = null;
var viewerGesture = null;
var viewerLastState = null;
var viewerOriginId = "";
var viewerOriginScroll = 0;

function sheetReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Paint the role card face to an offscreen canvas; null when no offscreen canvas exists. */
function sheetFaceCanvas(role) {
  var dpr = Math.max(1, Math.min(1.5, env.size().pixelRatio || 1));
  if (sheetFace && sheetFaceKey === role.id && sheetFaceDpr === dpr) return sheetFace;
  sheetFace = null; sheetFaceKey = role.id; sheetFaceDpr = dpr;
  var wx = env.getWx();
  var canvas = null;
  try {
    if (wx && typeof wx.createOffscreenCanvas === "function") {
      canvas = wx.createOffscreenCanvas({type: "2d", width: Math.ceil(SHEET_CARD_W * dpr), height: Math.ceil(SHEET_CARD_H * dpr)});
    } else if (wx && typeof wx.createCanvas === "function") {
      canvas = wx.createCanvas();
    }
    if (!canvas || canvas === draw.getCanvas() || !canvas.getContext("2d")) return null;
    canvas.width = Math.ceil(SHEET_CARD_W * dpr);
    canvas.height = Math.ceil(SHEET_CARD_H * dpr);
  } catch (e) { return null; }
  try {
    draw.withCanvas(canvas, function (c) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      cardface.paint(0, 0, SHEET_CARD_W, SHEET_CARD_H, 18, role, {
        nameSize: 32, tagline: false,
        border: "rgba(237,220,171,.65)", borderWidth: 1.2,
      });
    });
  } catch (e) { return null; }
  sheetFace = canvas;
  return canvas;
}

function sheetCurrentBackImage(role) {
  var id = role && role.id ? role.id : "";
  if (id && typeof assets.cardBackFor === "function") {
    var img = assets.cardBackFor(id);
    if (img) return img;
  }
  return typeof assets.cardBack === "function" ? assets.cardBack() : null;
}

/** Collection detail card back: role-exclusive card-back full artwork (fallback to unified back / gradient, never overlays text). */
function sheetPaintBack(x, y, role, w, h, r) {
  var bw = w || SHEET_CARD_W, bh = h || SHEET_CARD_H, br = r || 18;
  var roleId = role && role.id ? role.id : "";
  if (typeof cardback.paintFor === "function") {
    cardback.paintFor(roleId, x, y, bw, bh, br);
  } else {
    cardback.paint(x, y, bw, bh, br, roleId ? {roleId: roleId} : undefined);
  }
}

/** Paint the role-exclusive card back to an offscreen canvas; null when none exists. */
function sheetBackCanvas(role) {
  var dpr = Math.max(1, Math.min(1.5, env.size().pixelRatio || 1));
  var curImg = sheetCurrentBackImage(role);
  if (sheetBack && sheetBackKey === role.id && sheetBackDpr === dpr && sheetBackImage === curImg) return sheetBack;
  sheetBack = null; sheetBackKey = role.id; sheetBackDpr = dpr; sheetBackImage = null;
  var wx = env.getWx();
  var canvas = null;
  try {
    if (wx && typeof wx.createOffscreenCanvas === "function") {
      canvas = wx.createOffscreenCanvas({type: "2d", width: Math.ceil(SHEET_CARD_W * dpr), height: Math.ceil(SHEET_CARD_H * dpr)});
    } else if (wx && typeof wx.createCanvas === "function") {
      canvas = wx.createCanvas();
    }
    if (!canvas || canvas === draw.getCanvas() || !canvas.getContext("2d")) return null;
    canvas.width = Math.ceil(SHEET_CARD_W * dpr);
    canvas.height = Math.ceil(SHEET_CARD_H * dpr);
  } catch (e) { return null; }
  try {
    draw.withCanvas(canvas, function (c) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      sheetPaintBack(0, 0, role, SHEET_CARD_W, SHEET_CARD_H);
    });
  } catch (e) { return null; }
  sheetBack = canvas;
  sheetBackImage = sheetCurrentBackImage(role);
  return canvas;
}

/** Advance the flip animation; same pattern as the today card's sample(). */
function sheetSample(time) {
  if (!sheetMotion) return;
  var p = animation.progress(sheetMotion.at, sheetMotion.ms, time);
  var k = animation.easing.outCubic(p);
  sheetYaw = sheetMotion.yaw + (sheetMotion.toYaw - sheetMotion.yaw) * k;
  if (p === 1) { sheetYaw = sheetMotion.toYaw % (2 * Math.PI); sheetMotion = null; }
}

function sheetSettle(target) {
  sheetMotion = {at: animation.now(), ms: sheetReducedMotion() ? 0 : SHEET_TURN_MS,
    yaw: sheetYaw, toYaw: target};
  sheetSample(animation.now());
}

function sheetFlip() {
  if (sheetMotion) return;
  sheetDeviceTilt = false;
  holoCard.release(sheetHolo);
  sheetSettle(Math.round(sheetYaw / Math.PI) * Math.PI + Math.PI);
}

/** Draw fn(x, y) with the card's width squashed by the flip; no transform at rest. */
function sheetDrawSquashed(c, card, squash, fn) {
  if (squash > 0.995) { fn(card.x, card.y); return; }
  var s = Math.max(squash, 0.02);
  c.save();
  c.translate(card.x + card.w / 2, card.y + card.h / 2);
  c.scale(s, 1);
  fn(-card.w / 2, -card.h / 2);
  c.restore();
}

function sheetCardRectNow() {
  if (sheetCardRectLast) return sheetCardRectLast;
  try { return layout.sheetCardRect(env.viewport()); } catch (e) { return null; }
}

function sheetHoloPoint(x, y) {
  var r = sheetCardRectNow();
  if (!r) return null;
  if (x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) return null;
  return {nx: (x - (r.x + r.w / 2)) / (r.w / 2), ny: (y - (r.y + r.h / 2)) / (r.h / 2)};
}

function isViewerCardLocked(card) {
  if (!card || !card.id) return true;
  if (card.isHidden) return !card.activated;
  return card.owned === false;
}

function sheetSelKeyOf(sel) {
  if (!sel || !sel.id) return "";
  if (sel.isHidden) return sel.id + ":hidden:" + (sel.activated ? "1" : "0");
  return sel.id + ":" + (sel.owned === false ? "0" : "1");
}

function sheetEffRoleIdOf(sel) {
  if (isViewerCardLocked(sel)) return "";
  if (sel.isHidden) return sel.placeholderRoleId || "psycheeros";
  return sel.id || "";
}

function ownedViewerCards(state, fallbackSel) {
  var list = [];
  var seen = Object.create(null);
  var rawCards = state && state.collection && Array.isArray(state.collection.cards)
    ? state.collection.cards
    : [];
  for (var i = 0; i < rawCards.length; i++) {
    var c = rawCards[i];
    if (!c || !c.id || c.owned !== true || seen[c.id]) continue;
    seen[c.id] = true;
    list.push(c);
  }
  if (rawCards.length && typeof story.hiddenCardState === "function") {
    var hidden = story.hiddenCardState(rawCards);
    if (hidden && hidden.id && hidden.activated && !seen[hidden.id]) {
      seen[hidden.id] = true;
      list.push(hidden);
    }
  }
  if (fallbackSel && fallbackSel.id && !isViewerCardLocked(fallbackSel) && !seen[fallbackSel.id]) {
    list.unshift(fallbackSel);
  }
  return list;
}

function viewerLayout(vp) {
  var v = vp || env.viewport();
  var safeTop = Math.max(0, v.safeTop || 0);
  var safeBottom = Math.max(0, v.safeBottom || 0);
  var closeSize = 40;
  var close = {
    x: W - PAD - closeSize,
    y: safeTop + 12,
    w: closeSize,
    h: closeSize,
    r: closeSize / 2,
  };
  var headerY = close.y + 25;
  var hintY = v.height - Math.max(22, safeBottom + 18);

  var availTop = close.y + close.h + 14;
  var availBottom = hintY - 26;
  var availH = Math.max(150, availBottom - availTop);
  var maxW = Math.min(284, W - 88);
  var cardW = maxW;
  var cardH = cardW * 1.5;
  if (cardH > availH) {
    cardH = availH;
    cardW = cardH * (2 / 3);
  }
  var cardR = Math.max(14, Math.min(24, Math.round(18 * (cardW / SHEET_CARD_W))));
  var card = {
    x: (W - cardW) / 2,
    y: availTop + (availH - cardH) / 2,
    w: cardW,
    h: cardH,
    r: cardR,
  };
  var arrowW = 36, arrowH = 44;
  var arrowY = card.y + card.h / 2 - arrowH / 2;
  var prev = {
    x: Math.max(4, card.x - arrowW - 5),
    y: arrowY,
    w: arrowW,
    h: arrowH,
    r: arrowW / 2,
  };
  var next = {
    x: Math.min(W - arrowW - 4, card.x + card.w + 5),
    y: arrowY,
    w: arrowW,
    h: arrowH,
    r: arrowW / 2,
  };
  return {
    card: card,
    close: close,
    prev: prev,
    next: next,
    headerY: headerY,
    hintY: hintY,
  };
}

function viewerHoloPoint(x, y, clampOutside) {
  var r = viewerCardRectLast;
  if (!r) {
    try { r = viewerLayout(env.viewport()).card; } catch (e) { return null; }
  }
  if (!r || !r.w || !r.h) return null;
  if (!clampOutside && (x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h)) return null;
  var nx = (x - (r.x + r.w / 2)) / (r.w / 2);
  var ny = (y - (r.y + r.h / 2)) / (r.h / 2);
  if (nx < -1) nx = -1; else if (nx > 1) nx = 1;
  if (ny < -1) ny = -1; else if (ny > 1) ny = 1;
  return { nx: nx, ny: ny };
}

function resetCardViewerState() {
  viewerOpen = false;
  viewerItems = [];
  viewerIndex = 0;
  viewerSwipeOffsetX = 0;
  viewerCardRectLast = null;
  viewerGesture = null;
  viewerOriginId = "";
  viewerOriginScroll = 0;
}

function resetSheetCardForViewerSwitch(card) {
  viewerSwipeOffsetX = 0;
  viewerGesture = null;
  sheetDeviceTilt = false;
  sheetParallaxActive = false;
  sheetAllowParallax = false;
  sheetAthenaFxActive = false;
  holoCard.reset(sheetHolo);
  sheetMaterial.release();
  sheetParallax.release();
  sheetFace = null; sheetFaceKey = ""; sheetFaceDpr = 0;
  sheetYaw = 0; sheetMotion = null;
  sheetBack = null; sheetBackKey = ""; sheetBackDpr = 0; sheetBackImage = null;
  sheetRoleKey = sheetEffRoleIdOf(card);
  sheetLocked = isViewerCardLocked(card);
}

var cardViewerController = {
  isOpen: function () {
    return viewerOpen;
  },
  open: function (state) {
    var st = state || viewerLastState;
    var sel = (st && st.selected) || null;
    if (sel && isViewerCardLocked(sel)) return false;
    if (sheetLocked || !sheetRoleKey) return false;
    if (viewerOpen) return true;
    var items = ownedViewerCards(st, sel);
    if (!items.length && sel && !isViewerCardLocked(sel)) items = [sel];
    var targetId = (sel && sel.id) || sheetRoleKey;
    var idx = 0;
    for (var i = 0; i < items.length; i++) {
      if (items[i] && items[i].id === targetId) {
        idx = i;
        break;
      }
    }
    viewerItems = items;
    viewerIndex = idx;
    viewerOriginId = (items[idx] && items[idx].id) || targetId || "";
    viewerOriginScroll = (st && typeof st.sheetScroll === "number") ? st.sheetScroll : 0;
    viewerOpen = true;
    viewerSwipeOffsetX = 0;
    viewerGesture = null;
    sheetGesture = null;
    sheetDeviceTilt = false;
    holoCard.release(sheetHolo);
    return true;
  },
  close: function () {
    if (!viewerOpen) return false;
    resetCardViewerState();
    sheetYaw = 0;
    sheetMotion = null;
    sheetDeviceTilt = false;
    holoCard.reset(sheetHolo);
    return true;
  },
  activeCard: function () {
    if (!viewerOpen) return null;
    return viewerItems[viewerIndex] || null;
  },
  activeId: function () {
    var cur = this.activeCard();
    return cur && cur.id ? cur.id : "";
  },
  originId: function () {
    return viewerOriginId;
  },
  originScroll: function () {
    return viewerOriginScroll;
  },
  select: function (index) {
    if (!viewerOpen || !viewerItems.length) return false;
    var next = Math.max(0, Math.min(viewerItems.length - 1, Number(index) || 0));
    if (next === viewerIndex) return false;
    viewerIndex = next;
    resetSheetCardForViewerSwitch(viewerItems[viewerIndex]);
    return true;
  },
  prev: function () {
    if (!viewerOpen || viewerItems.length <= 1) return false;
    return this.select((viewerIndex - 1 + viewerItems.length) % viewerItems.length);
  },
  next: function () {
    if (!viewerOpen || viewerItems.length <= 1) return false;
    return this.select((viewerIndex + 1) % viewerItems.length);
  },
  flip: function () {
    if (!viewerOpen || sheetLocked || sheetMotion) return false;
    sheetFlip();
    return true;
  },
  setSwipeOffset: function (dx) {
    if (!viewerOpen) return;
    var n = Number(dx);
    viewerSwipeOffsetX = isFinite(n) ? Math.max(-110, Math.min(110, n)) : 0;
  },
  clearSwipeOffset: function () {
    viewerSwipeOffsetX = 0;
  },
  begin: function (x, y) {
    if (!viewerOpen || sheetLocked || sheetMotion) return false;
    var p = viewerHoloPoint(x, y, false);
    if (!p) return false;
    sheetDeviceTilt = false;
    viewerGesture = { active: true };
    holoCard.setTarget(sheetHolo, p.nx, p.ny);
    return true;
  },
  move: function (x, y) {
    if (!viewerOpen || !viewerGesture) return false;
    var p = viewerHoloPoint(x, y, true);
    if (p) holoCard.setTarget(sheetHolo, p.nx, p.ny);
    return true;
  },
  end: function (cancelled, tapped) {
    if (!viewerGesture) return;
    viewerGesture = null;
    holoCard.release(sheetHolo);
    if (tapped && !cancelled && !sheetLocked && !sheetMotion) sheetFlip();
  },
  hover: function (x, y) {
    if (!viewerOpen || viewerGesture) return false;
    var p = viewerHoloPoint(x, y, false);
    if (!p) return holoCard.release(sheetHolo);
    return holoCard.setTarget(sheetHolo, p.nx, p.ny);
  },
  leave: function () {
    if (viewerGesture) return false;
    return holoCard.release(sheetHolo);
  },
  cancel: function () {
    viewerGesture = null;
    viewerSwipeOffsetX = 0;
    sheetDeviceTilt = false;
    holoCard.reset(sheetHolo);
    sheetYaw = Math.round(sheetYaw / Math.PI) * Math.PI % (2 * Math.PI);
    sheetMotion = null;
  },
  layout: viewerLayout,
  rect: function (vp) {
    if (!viewerOpen) return null;
    return viewerCardRectLast || viewerLayout(vp || env.viewport()).card;
  },
  snapshot: function () {
    var base = sheetHoloController.snapshot();
    var active = viewerOpen ? (viewerItems[viewerIndex] || null) : null;
    return {
      open: viewerOpen,
      count: viewerItems.length,
      activeIndex: viewerIndex,
      roleId: active && active.id ? active.id : sheetRoleKey,
      back: base.back,
      yaw: base.yaw,
      flipping: base.flipping,
      nx: base.nx,
      ny: base.ny,
      holoOpacity: base.holoOpacity,
      holoMaterial: base.holoMaterial,
      athenaFx: base.athenaFx,
      parallax: base.parallax,
      level: base.level,
      tier: base.tier,
      swipeOffsetX: viewerSwipeOffsetX,
      dragging: Boolean(viewerGesture),
      busy: base.busy,
    };
  },
};

var sheetHoloController = {
  begin: function (x, y) {
    if (viewerOpen || sheetMotion || sheetLocked) return false;
    var p = sheetHoloPoint(x, y);
    if (!p) return false;
    sheetDeviceTilt = false;
    sheetGesture = {active: true};
    holoCard.setTarget(sheetHolo, p.nx, p.ny);
    return true;
  },
  move: function (x, y) {
    if (!sheetGesture) return;
    var p = sheetHoloPoint(x, y);
    if (!p) return;
    holoCard.setTarget(sheetHolo, p.nx, p.ny);
  },
  end: function (cancelled, tapped) {
    if (!sheetGesture) return;
    sheetGesture = null;
    holoCard.release(sheetHolo);
    if (tapped && !cancelled && !sheetLocked) cardViewerController.open();
  },
  flip: function () {
    if (sheetLocked) return;
    sheetFlip();
  },
  cancel: function () {
    sheetDeviceTilt = false;
    sheetGesture = null;
    viewerGesture = null;
    holoCard.reset(sheetHolo);
    sheetYaw = Math.round(sheetYaw / Math.PI) * Math.PI % (2 * Math.PI);
    sheetMotion = null;
  },
  hover: function (x, y) {
    if (viewerOpen) return cardViewerController.hover(x, y);
    if (sheetGesture) return false;
    var p = sheetHoloPoint(x, y);
    if (!p) return holoCard.release(sheetHolo);
    return holoCard.setTarget(sheetHolo, p.nx, p.ny);
  },
  leave: function () {
    if (viewerOpen) return cardViewerController.leave();
    if (sheetGesture) return false;
    return holoCard.release(sheetHolo);
  },
  setTilt: function (nx, ny) {
    if (sheetGesture || viewerGesture || sheetMotion || Math.cos(sheetYaw) < 0 || roleVideo.isActive()) return false;
    if (!sheetAllowParallax || !sheetRoleKey || !parallaxCard.hasRole({id: sheetRoleKey})) return false;
    sheetDeviceTilt = true;
    return holoCard.setTarget(sheetHolo, nx, ny);
  },
  clearTilt: function () {
    if (!sheetDeviceTilt) return false;
    sheetDeviceTilt = false;
    if (!sheetGesture && !viewerGesture) return holoCard.release(sheetHolo);
    return false;
  },
  active: function (state) {
    return Boolean(state && state.selected && state.selected.id);
  },
  rect: sheetCardRectNow,
  snapshot: function () {
    var isBack = Math.cos(sheetYaw) < 0;
    var hasPar = Boolean(sheetAllowParallax && sheetRoleKey && parallaxCard.hasRole({id: sheetRoleKey}));
    var pReady = Boolean(hasPar && typeof assets.peekParallax === "function" && assets.peekParallax(sheetRoleKey));
    var pActive = Boolean(pReady && !isBack && !sheetMotion && !roleVideo.isActive());
    var r = viewerOpen ? (viewerCardRectLast || sheetCardRectNow()) : sheetCardRectNow();
    var pOff = parallaxCard.computeOffsets(pActive ? sheetHolo.nx : 0, pActive ? sheetHolo.ny : 0, r ? r.w : SHEET_CARD_W, r ? r.h : SHEET_CARD_H);
    var fxBusy = Boolean(sheetAthenaFxActive && !isBack && !roleVideo.isActive() && !sheetReducedMotion());
    return {nx: sheetHolo.nx, ny: sheetHolo.ny, holoOpacity: sheetHolo.holoOpacity,
      holoAngle: sheetHolo.holoAngle, active: sheetHolo.target.active, level: sheetRoleLevel, tier: sheetRoleLevel,
      holoMaterial: Boolean(!isBack && !sheetLocked && sheetRoleLevel >= 2),
      athenaFx: Boolean(sheetAthenaFxActive && !isBack),
      dragging: Boolean(sheetGesture || viewerGesture), busy: holoCard.busy(sheetHolo) || Boolean(sheetMotion) || fxBusy,
      back: isBack, yaw: sheetYaw, flipping: Boolean(sheetMotion),
      viewerOpen: viewerOpen,
      parallax: hasPar ? {ready: pReady, active: pActive, nx: pOff.nx, ny: pOff.ny,
        bgX: pOff.bgX, bgY: pOff.bgY, fgX: pOff.fgX, fgY: pOff.fgY, frameX: pOff.frameX, frameY: pOff.frameY} : null};
  },
  reset: function () {
    sheetDeviceTilt = false;
    sheetParallaxActive = false;
    sheetAllowParallax = false;
    sheetAthenaFxActive = false;
    sheetGesture = null;
    resetCardViewerState();
    holoCard.reset(sheetHolo);
    sheetMaterial.release();
    sheetParallax.release();
    sheetFace = null; sheetFaceKey = ""; sheetFaceDpr = 0;
    sheetYaw = 0; sheetMotion = null;
    sheetBack = null; sheetBackKey = ""; sheetBackDpr = 0; sheetBackImage = null;
  },
};

var sheetCache = null;
assets.onLoad(function () {
  if (sheetCache) sheetCache.key = "";
  sheetFace = null;
  sheetBack = null;
  sheetBackImage = null;
  if (sheetRoleKey) sheetMaterial.release();
});

function clearSheetCache() {
  if (sheetCache && sheetCache.img) {
    try { sheetCache.img.width = 1; sheetCache.img.height = 1; } catch (e) {}
  }
  sheetCache = null;
}

function wrapStoryText(text, maxW, size, weight, serif) {
  var str = String(text || "");
  if (!str) return [];
  var c = draw.getCtx();
  var lines = [];
  var line = "";
  c.save();
  try {
    c.font = draw.font(size, weight, serif);
    var glyphs = Array.from(str);
    for (var i = 0; i < glyphs.length; i++) {
      var ch = glyphs[i];
      if (ch === "\n") { lines.push(line); line = ""; continue; }
      if (line && c.measureText(line + ch).width > maxW) {
        if (/[，。、；：！？）》】」』”]/.test(ch)) {
          var chars = Array.from(line);
          if (chars.length > 1) {
            var last = chars.pop();
            lines.push(chars.join(""));
            line = last + ch;
          } else {
            lines.push(line);
            line = ch;
          }
        } else {
          lines.push(line);
          line = ch;
        }
      } else {
        line += ch;
      }
    }
  } finally {
    c.restore();
  }
  if (line) lines.push(line);
  return lines;
}

/** 根据当前选中卡与状态解析故事解锁态（雅典娜等无故事角色返回 null） */
function resolveSheetStory(state) {
  var sel = state && state.selected;
  if (!sel || !sel.id || typeof story.storyUnlockState !== "function") return null;
  if (sel.isHidden) {
    var hiddenStory = typeof story.getStory === "function" ? story.getStory(sel.id) : null;
    if (!hiddenStory) return null;
    var ownedIds = [];
    if (sel.activated && sel.placeholderRoleId) ownedIds.push(sel.placeholderRoleId);
    if (state && state.collection && Array.isArray(state.collection.cards)) {
      for (var i = 0; i < state.collection.cards.length; i++) {
        var cc = state.collection.cards[i];
        if (cc && cc.id && (cc.owned || cc.times > 0)) ownedIds.push(cc.id);
      }
    }
    return story.storyUnlockState(ownedIds, hiddenStory);
  }
  var stObj = typeof story.storyForRole === "function" ? story.storyForRole(sel) : null;
  if (!stObj) return null;
  if (sel.owned === false) {
    return story.storyUnlockState([], stObj);
  }
  var owned = [sel.id];
  if (state && state.collection && Array.isArray(state.collection.cards)) {
    for (var j = 0; j < state.collection.cards.length; j++) {
      var c2 = state.collection.cards[j];
      if (c2 && c2.id && (c2.owned || c2.times > 0)) owned.push(c2.id);
    }
  }
  return story.storyUnlockState(owned, stObj);
}

/** 预排版故事块（带缓存），渲染时只画可见区，长文滚动流畅无卡顿 */
function measureStoryLayout(unlock, maxW) {
  if (!unlock) return null;
  var lockSig = "";
  for (var i = 0; i < unlock.chapters.length; i++) {
    lockSig += unlock.chapters[i].unlocked ? "1" : "0";
  }
  var key = unlock.storyId + "|" + lockSig + "|" + Math.round(maxW);
  if (storyLayoutCache.key === key && storyLayoutCache.data) {
    return storyLayoutCache.data;
  }

  var blocks = [];
  var y = 0;
  var bodySize = 13.5;
  var bodyLineH = 22;
  var paraGap = 11;
  var titleSize = 15.5;
  var titleLineH = 23;

  // 故事总头部
  var statusText = unlock.allUnlocked
    ? "完整故事 · 共 " + unlock.totalCount + " 章+尾声"
    : "未解锁 · 抽到普绪克后解锁全文（" + unlock.progressText + "）";
  blocks.push({
    kind: "storyHeader",
    y: y,
    h: 74,
    title: unlock.title,
    subtitle: [unlock.subtitleEn, unlock.subtitleZh].filter(Boolean).join(" · "),
    statusText: statusText,
    allUnlocked: unlock.allUnlocked,
  });
  y += 82;

  for (var ci = 0; ci < unlock.chapters.length; ci++) {
    var ch = unlock.chapters[ci];
    if (ch.unlocked) {
      if (ci > 0) y += 14;
      var tLines = wrapStoryText(ch.title, maxW - 10, titleSize, "600", true);
      var tH = Math.max(24, tLines.length * titleLineH);
      blocks.push({
        kind: "chapterTitle",
        y: y,
        h: tH,
        title: ch.title,
        lines: tLines,
        lineH: titleLineH,
        size: titleSize,
      });
      y += tH + 10;

      var paras = Array.isArray(ch.paragraphs) ? ch.paragraphs : [];
      for (var pi = 0; pi < paras.length; pi++) {
        var pLines = wrapStoryText(paras[pi], maxW, bodySize, "400", false);
        var pH = pLines.length * bodyLineH;
        blocks.push({
          kind: "paragraph",
          y: y,
          h: pH,
          lines: pLines,
          lineH: bodyLineH,
          size: bodySize,
          chapterTitle: ch.title,
        });
        y += pH + paraGap;
      }
    } else {
      var rowH = 40;
      blocks.push({
        kind: "lockedChapter",
        y: y,
        h: rowH,
        title: ch.title,
      });
      y += rowH + 8;
    }
  }

  y += 18;
  var data = { blocks: blocks, totalH: y };
  storyLayoutCache.key = key;
  storyLayoutCache.data = data;
  return data;
}

function paintStoryBlocks(c, storyLayout, originY, bodyTop, bodyBottom) {
  if (!storyLayout || !storyLayout.blocks || !storyLayout.blocks.length) return;
  var blocks = storyLayout.blocks;
  var x = PAD;
  var maxW = W - PAD * 2;

  for (var i = 0; i < blocks.length; i++) {
    var b = blocks[i];
    var topY = originY + b.y;
    var botY = topY + b.h;
    // 严格视口裁剪：完全在可见区外直接跳过，长文滚动只画屏幕内条目
    if (botY < bodyTop - 4 || topY > bodyBottom + 4) continue;

    if (b.kind === "storyHeader") {
      draw.fillRect(x, topY, maxW, 1, theme.line);
      draw.text(b.title, x, topY + 26, {
        size: 18,
        weight: "600",
        serif: true,
        color: theme.text,
      });
      if (b.subtitle) {
        draw.text(b.subtitle, x, topY + 44, {
          size: 11.5,
          color: theme.muted,
        });
      }
      draw.text(b.statusText, x, topY + 62, {
        size: 11,
        weight: "600",
        color: b.allUnlocked ? theme.gold : theme.muted,
      });
      draw.fillRect(x, topY + 72, maxW, 1, theme.line);
    } else if (b.kind === "chapterTitle") {
      fill({ x: x, y: topY + 3, w: 3, h: 16, r: 1.5 }, theme.gold, 1.5);
      for (var ti = 0; ti < b.lines.length; ti++) {
        var ly = topY + 17 + ti * b.lineH;
        if (ly >= bodyTop - b.lineH && ly <= bodyBottom + b.lineH) {
          draw.text(b.lines[ti], x + 10, ly, {
            size: b.size,
            weight: "600",
            serif: true,
            color: theme.text,
          });
        }
      }
    } else if (b.kind === "paragraph") {
      for (var li = 0; li < b.lines.length; li++) {
        var py = topY + 15 + li * b.lineH;
        if (py < bodyTop - b.lineH || py > bodyBottom + b.lineH) continue;
        draw.text(b.lines[li], x, py, {
          size: b.size,
          color: theme.body,
        });
      }
    } else if (b.kind === "lockedChapter") {
      fill({ x: x, y: topY, w: maxW, h: b.h, r: 10 }, "rgba(0,0,0,0.035)", 10);
      stroke({ x: x, y: topY, w: maxW, h: b.h }, theme.softBorder, 10, 0.8);
      draw.text(b.title, x + 12, topY + 25, {
        size: 13,
        weight: "500",
        serif: true,
        color: theme.muted,
      });
      draw.text("未解锁", x + maxW - 12, topY + 24.5, {
        size: 10.5,
        color: theme.faint,
        align: "right",
      });
    }
  }
}

function resolveSheetFusion(state, sel) {
  if (!sel || !sel.id || sel.isHidden) return null;
  var isLocked = sel.owned === false;
  var inv = state && state.fusion ? state.fusion : null;
  var counts = inv
    ? fusion.getRoleCounts(inv, sel.id)
    : (sel.fusionCounts
      ? {
        plain: Number(sel.fusionCounts.plain) || 0,
        holo: Number(sel.fusionCounts.holo) || 0,
        effect: Number(sel.fusionCounts.effect) >= 1 ? 1 : 0,
        seenTimes: Number(sel.fusionCounts.seenTimes) || 0,
      }
      : {
        plain: isLocked ? 0 : Math.max(1, Number(sel.times) || 1),
        holo: 0,
        effect: 0,
        seenTimes: isLocked ? 0 : Math.max(1, Number(sel.times) || 1),
      });
  var tier = 0;
  if (!isLocked) {
    if (inv) {
      tier = fusion.tierOf(inv, sel.id) || 1;
    } else {
      if (typeof sel.tier === "number" && sel.tier > 0) tier = Math.floor(sel.tier);
      else if (typeof sel.level === "number" && sel.level > 0) tier = Math.floor(sel.level);
      else tier = counts.effect >= 1 ? 3 : (counts.holo >= 1 ? 2 : 1);
    }
  }
  var synthInv = inv || { version: 1, roles: {} };
  if (!inv) {
    synthInv.roles[sel.id] = counts;
  }
  return {
    roleId: sel.id,
    isLocked: isLocked,
    counts: counts,
    tier: tier,
    holoCheck: fusion.canFuse(synthInv, sel.id, "holo"),
    effectCheck: fusion.canFuse(synthInv, sel.id, "effect"),
  };
}

function paintSheetFusionPanel(c, panelY, panelH, fInfo, bodyTop, bodyBottom) {
  var zones = [];
  if (!fInfo) return zones;
  var x = PAD;
  var w = W - PAD * 2;
  if (panelY + panelH < bodyTop - 4 || panelY > bodyBottom + 4) return zones;

  // 面板底框（零 shadowBlur）
  fill({ x: x, y: panelY, w: w, h: panelH, r: 12 }, "rgba(255,255,255,0.72)", 12);
  stroke({ x: x, y: panelY, w: w, h: panelH }, "rgba(0,0,0,0.08)", 12, 0.9);

  // 标题行 + 不可抽取声明
  var titleY = panelY + 20;
  if (titleY >= bodyTop - 12 && titleY <= bodyBottom - 2) {
    draw.text("卡牌合成", x + 12, titleY, {
      size: 13,
      weight: "600",
      serif: true,
      color: theme.text,
    });
    var hasEffectTop = fInfo.counts.effect >= 1;
    var noteLabel = hasEffectTop ? "特效卡 · 合成兑换（不可抽取）" : "特效卡仅合成兑换（不可抽取）";
    draw.text(noteLabel, x + w - 12, titleY - 0.5, {
      size: 9.5,
      weight: hasEffectTop ? "600" : "400",
      color: hasEffectTop ? theme.gold : theme.muted,
      align: "right",
    });
  }
  var hasEffect = fInfo.counts.effect >= 1;

  // 三档库存计数格
  var colGap = 8;
  var colW = (w - 24 - colGap * 2) / 3;
  var colY = panelY + 30;
  var colH = 34;
  var slots = [
    { tier: 1, name: "普卡", val: "×" + fInfo.counts.plain },
    { tier: 2, name: "彩光", val: "×" + fInfo.counts.holo },
    { tier: 3, name: "特效", val: fInfo.counts.effect + "/1" },
  ];
  if (colY + colH >= bodyTop && colY <= bodyBottom - 2) {
    for (var si = 0; si < slots.length; si++) {
      var s = slots[si];
      var sx = x + 12 + si * (colW + colGap);
      var isTop = !fInfo.isLocked && fInfo.tier === s.tier;
      fill({ x: sx, y: colY, w: colW, h: colH, r: 8 }, isTop ? "rgba(255,248,226,0.92)" : "rgba(0,0,0,0.035)", 8);
      stroke({ x: sx, y: colY, w: colW, h: colH }, isTop ? theme.gold : "rgba(0,0,0,0.06)", 8, isTop ? 1.1 : 0.7);
      if (colY + 13.5 >= bodyTop && colY + 13.5 <= bodyBottom - 2) {
        draw.text(s.name, sx + colW / 2, colY + 13.5, {
          size: 10,
          weight: isTop ? "600" : "400",
          color: isTop ? theme.gold : theme.muted,
          align: "center",
        });
      }
      if (colY + 27.5 >= bodyTop && colY + 27.5 <= bodyBottom - 2) {
        draw.text(s.val, sx + colW / 2, colY + 27.5, {
          size: 11.5,
          weight: "600",
          color: isTop ? theme.text : theme.body,
          align: "center",
        });
      }
    }
  }

  // 合成路径说明（由 fusion 单一常量生成，禁止硬编码数量）
  var pathY = panelY + 82;
  if (pathY >= bodyTop - 10 && pathY <= bodyBottom - 2) {
    var recipeCopy = typeof fusion.recipeText === "function"
      ? fusion.recipeText()
      : ("普卡 ×" + fusion.COST_HOLO + " → 彩光 ×1   ·   彩光 ×" + fusion.COST_EFFECT + " → 特效 ×1");
    draw.text(recipeCopy, x + w / 2, pathY, {
      size: 10.5,
      color: theme.muted,
      align: "center",
    });
  }

  // 两个合成按钮（可合成高亮可点，不足置灰标明还差几张，锁定态置灰不可合成）
  var btnGap = 10;
  var btnW = (w - 24 - btnGap) / 2;
  var btnH = 34;
  var btnY = panelY + 94;

  var holoEnabled = !fInfo.isLocked && fInfo.holoCheck.ok;
  var holoLabel = fInfo.isLocked
    ? "合成彩光（未拥有）"
    : (holoEnabled ? "合成彩光" : "合成彩光（差" + fInfo.holoCheck.missing + "张）");

  var effectEnabled = !fInfo.isLocked && fInfo.effectCheck.ok;
  var effectLabel = fInfo.isLocked
    ? "合成特效（未拥有）"
    : (hasEffect
      ? "已拥有特效"
      : (effectEnabled ? "合成特效" : "合成特效（差" + fInfo.effectCheck.missing + "张）"));

  var btns = [
    {
      id: "fuse-holo",
      target: "holo",
      x: x + 12,
      label: holoLabel,
      enabled: holoEnabled,
      ownedEffect: false,
    },
    {
      id: "fuse-effect",
      target: "effect",
      x: x + 12 + btnW + btnGap,
      label: effectLabel,
      enabled: effectEnabled,
      ownedEffect: hasEffect,
    },
  ];

  if (btnY + btnH >= bodyTop && btnY <= bodyBottom) {
    for (var bi = 0; bi < btns.length; bi++) {
      var b = btns[bi];
      var bgColor = b.enabled
        ? (b.target === "effect" ? "rgba(218,178,92,0.95)" : "rgba(44,58,86,0.90)")
        : (b.ownedEffect ? "rgba(255,246,216,0.88)" : "rgba(0,0,0,0.06)");
      var borderColor = b.enabled
        ? (b.target === "effect" ? "rgba(255,244,210,0.9)" : "rgba(180,210,255,0.45)")
        : (b.ownedEffect ? theme.gold : "rgba(0,0,0,0.08)");
      var textColor = b.enabled
        ? (b.target === "effect" ? "#2a1e0a" : "#f6f9ff")
        : (b.ownedEffect ? theme.gold : theme.faint);
      fill({ x: b.x, y: btnY, w: btnW, h: btnH, r: 17 }, bgColor, 17);
      stroke({ x: b.x, y: btnY, w: btnW, h: btnH }, borderColor, 17, b.enabled ? 1.1 : 0.8);
      var btnTextY = btnY + btnH / 2 + 4;
      if (btnTextY >= bodyTop && btnTextY <= bodyBottom - 2) {
        draw.text(b.label, b.x + btnW / 2, btnTextY, {
          size: 11,
          weight: "600",
          color: textColor,
          align: "center",
        });
      }

      if (!fInfo.isLocked) {
        var hitTop = Math.max(bodyTop, btnY);
        var hitBot = Math.min(bodyBottom, btnY + btnH);
        if (hitBot > hitTop) {
          zones.push({
            id: b.id,
            roleId: fInfo.roleId,
            target: b.target,
            enabled: b.enabled,
            rect: { x: b.x, y: hitTop, w: btnW, h: hitBot - hitTop },
            radius: 17,
          });
        }
      }
    }
  }
  return zones;
}

function sheetMetricsFor(vp, state) {
  var sheet = layout.sheetRect(vp);
  var close = { x: W - PAD - 64, y: sheet.y + sheet.h - 46, w: 64, h: 30, r: 15 };
  var bodyTop = sheet.y + 4;
  var bodyBottom = close.y - 8;
  var sel = state && state.selected;
  var unlock = resolveSheetStory(state);
  var storyLayout = unlock ? measureStoryLayout(unlock, W - PAD * 2) : null;
  var fInfo = sel ? resolveSheetFusion(state, sel) : null;
  var baseCard = layout.sheetCardRect(vp);
  var baseCardBottom = baseCard.y + baseCard.h;
  var fusionY = 0;
  var fusionH = 0;
  if (fInfo) {
    fusionH = 140;
    if (fInfo.isLocked) {
      fusionY = baseCardBottom + 56;
    } else {
      var canVid = roleVideo.canPlay(sel);
      var infoTop = baseCardBottom + (canVid ? 50 : 36);
      var introStart = infoTop + 38;
      var introHeight = sel.intro ? 38 : 6;
      fusionY = introStart + introHeight + 10;
    }
  }
  var storyStartY = bodyBottom + 14;
  if (fInfo && fusionY + fusionH + 14 > storyStartY) {
    storyStartY = fusionY + fusionH + 14;
  }
  var contentBottomY = bodyBottom;
  if (fInfo) {
    contentBottomY = Math.max(contentBottomY, fusionY + fusionH + 16);
  }
  if (storyLayout) {
    contentBottomY = Math.max(contentBottomY, storyStartY + storyLayout.totalH);
  }
  var maxScroll = Math.max(0, Math.ceil(contentBottomY - bodyBottom));
  var rawScroll = (state && typeof state.sheetScroll === "number") ? state.sheetScroll : 0;
  if (state && state.sheetAutoScrollTo === "fusion" && fInfo && maxScroll > 0) {
    rawScroll = Math.max(0, Math.ceil(fusionY + fusionH + 12 - bodyBottom));
    state.sheetAutoScrollTo = "";
  }
  var sheetScroll = Math.max(0, Math.min(rawScroll, maxScroll));
  if (state && typeof state === "object") {
    state.sheetScrollMax = maxScroll;
    if (state.sheetScroll !== sheetScroll) {
      state.sheetScroll = sheetScroll;
    }
  }
  return {
    sheet: sheet,
    close: close,
    bodyTop: bodyTop,
    bodyBottom: bodyBottom,
    unlock: unlock,
    storyLayout: storyLayout,
    storyStartY: storyStartY,
    fusion: fInfo,
    fusionY: fusionY,
    fusionH: fusionH,
    maxScroll: maxScroll,
    sheetScroll: sheetScroll,
  };
}

/** Cache the static scrim/glass/text backdrop separately from the interactive card layer. */
function renderSheet(vp, state) {
  if (!state.selected) {
    viewerLastState = null;
    if (sheetCache || sheetRoleKey || sheetSelKey || sheetFace || sheetBack || sheetGesture || sheetMotion || sheetYaw || sheetLocked || viewerOpen) {
      clearSheetCache();
      sheetRoleKey = "";
      sheetSelKey = "";
      sheetLocked = false;
      sheetCardRectLast = null;
      sheetHoloController.reset();
    }
    if (state && typeof state === "object") {
      state.sheetScroll = 0;
      state.sheetScrollMax = 0;
    }
    return [];
  }
  viewerLastState = state;
  var sel = state.selected;
  var isLockedSel = isViewerCardLocked(sel);
  var selKey = sheetSelKeyOf(sel);
  var effRoleId = sheetEffRoleIdOf(sel);
  var viewerCur = viewerOpen ? (viewerItems[viewerIndex] || null) : null;
  var viewerCurKey = viewerCur ? sheetSelKeyOf(viewerCur) : "";
  if (selKey && selKey !== sheetSelKey) {
    if (viewerOpen && viewerCurKey && selKey === viewerCurKey) {
      sheetSelKey = selKey;
      sheetRoleKey = sheetEffRoleIdOf(viewerCur);
    } else {
      sheetHoloController.reset();
      sheetSelKey = selKey;
      sheetRoleKey = effRoleId;
    }
  } else if (!viewerOpen && effRoleId !== sheetRoleKey) {
    sheetRoleKey = effRoleId;
  }
  if (viewerOpen && viewerItems[viewerIndex]) {
    sheetLocked = isViewerCardLocked(viewerItems[viewerIndex]);
    sheetRoleKey = sheetEffRoleIdOf(viewerItems[viewerIndex]);
  } else {
    sheetLocked = isLockedSel;
  }
  if (sheetLocked || !sel.id || roleVideo.isActive()) {
    if (viewerOpen) resetCardViewerState();
  }
  var metrics = sheetMetricsFor(vp, state);
  var now = animation.now();
  if (roleVideo.isActive() || sheetLocked) {
    holoCard.reset(sheetHolo);
  } else {
    sheetSample(now);
    if (sel.id) holoCard.update(sheetHolo, now, true, sheetReducedMotion());
  }
  var main = draw.getCanvas(), c = draw.getCtx();
  if (!main || !main.width || !main.height) return paintSheet(vp, state, metrics);
  var unlockSig = metrics.unlock ? metrics.unlock.storyId + ":" + metrics.unlock.unlockedSections : "";
  var fusionSig = metrics.fusion
    ? [metrics.fusion.tier, metrics.fusion.counts.plain, metrics.fusion.counts.holo, metrics.fusion.counts.effect].join(",")
    : "";
  var key = JSON.stringify([state.selected, unlockSig, fusionSig, vp.width, vp.height, vp.safeTop, vp.safeBottom,
    state.scroll || 0, metrics.sheetScroll, theme.phase, theme.sheetFill, theme.scrim,
    theme.glassTintSheet, theme.glassHairline,
    theme.frame, theme.text, theme.muted, theme.body, theme.faint, theme.closeFill,
    theme.gold, theme.packTop, theme.packBottom]);
  if (!sheetCache || sheetCache.owner !== main || sheetCache.width !== main.width || sheetCache.height !== main.height) {
    clearSheetCache();
    try {
      var api = env.getWx();
      var off = api && typeof api.createOffscreenCanvas === "function" &&
        api.createOffscreenCanvas({type:"2d", width:main.width, height:main.height});
      if (!off || off === main || !off.getContext("2d")) return paintSheet(vp, state, metrics);
      sheetCache = {img:off, owner:main, width:main.width, height:main.height};
    } catch (e) { return paintSheet(vp, state, metrics); }
  }
  if (sheetCache.key !== key) {
    // Snapshot the live page (background + content + tab bar) before the
    // static sheet layer renders offscreen; interactive card frames reuse it.
    glass.capture();
    sheetCache.zones = draw.withCanvas(sheetCache.img, function (offCtx) {
      offCtx.setTransform(1,0,0,1,0,0);offCtx.clearRect(0,0,main.width,main.height);
      offCtx.setTransform(main.width/env.DESIGN_WIDTH,0,0,main.width/env.DESIGN_WIDTH,0,0);
      return paintSheetBackdrop(vp, state, metrics);
    });
    sheetCache.key = key;
  }
  try { c.drawImage(sheetCache.img,0,0,W,vp.height); }
  catch (e) { clearSheetCache(); return paintSheet(vp, state, metrics); }
  if (sel.id && viewerOpen && !sheetLocked) {
    return paintCardViewer(vp, sel, metrics, state);
  }
  if (sel.id) {
    var cardZone = paintSheetCard(vp, sel, metrics, state);
    return cardZone ? [cardZone].concat(sheetCache.zones) : sheetCache.zones;
  }
  sheetCardRectLast = null;
  return sheetCache.zones;
}

function paintSheetBackdrop(vp, state, metrics) {
  var sel = state.selected;
  if (!sel) return [];
  var m = metrics || sheetMetricsFor(vp, state);
  var zones = [];
  var sheet = m.sheet;
  var close = m.close;
  var bodyTop = m.bodyTop;
  var bodyBottom = m.bodyBottom;
  var scrollY = m.sheetScroll;
  var c = draw.getCtx();

  c.save();
  c.globalAlpha = 0.45;
  c.fillStyle = theme.scrim;
  c.fillRect(0, 0, W, vp.height);
  c.restore();

  // Liquid glass sheet: frosted page behind it + a darker tint (the scrim
  // is not in the capture, so the tint compensates). Flat fallback as usual.
  if (!glass.paint(0, sheet.y, W, vp.height - sheet.y + 1, 0, { tint: theme.glassTintSheet, hairline: theme.glassHairline, shadowH: 12, shadowAlpha: 0.22 })) {
    fill(
      { x: 0, y: sheet.y, w: W, h: vp.height - sheet.y + 1 },
      theme.sheetFill,
      0
    );
    draw.fillRect(0, sheet.y, W, 1, theme.frame);
  }

  // 可滚动主体区严格裁在底部操作栏上方，绝不遮挡「收起来」按钮
  draw.clipRect(0, bodyTop, W, Math.max(0, bodyBottom - bodyTop));
  if (sel.id) {
    var baseCard = layout.sheetCardRect(vp);
    var cardY = baseCard.y - scrollY;
    var cardBottom = cardY + baseCard.h;
    var isHidden = Boolean(sel.isHidden);
    var isLocked = Boolean(sel.owned === false || (isHidden && !sel.activated));

    if (cardBottom < bodyBottom + 240 && cardBottom > bodyTop - 220) {
      if (isHidden) {
        var hTitleY = cardBottom + 20;
        if (hTitleY >= bodyTop - 16 && hTitleY <= bodyBottom - 2) {
          draw.text(sel.activated ? (sel.displayName || "天使之吻 · 占位") : (sel.name || "天使之吻"), W / 2, hTitleY, {
            size: 16, weight: "600", serif: true, color: theme.text, align: "center",
          });
        }
        var hSubY = hTitleY + 20;
        if (hSubY >= bodyTop - 16 && hSubY <= bodyBottom - 2) {
          draw.text(
            sel.activated ? ("已激活 · " + (sel.progressText || "12/12") + " · 2.5D 预留") : ("进度 " + (sel.progressText || "0/12") + " · " + (sel.lockHint || "集齐章节插画激活")),
            W / 2, hSubY, { size: 11.5, weight: "600", color: sel.activated ? theme.gold : theme.muted, align: "center" }
          );
        }
        var hIntroY = hSubY + 22;
        if (hIntroY >= bodyTop - 60 && hIntroY <= bodyBottom - 10) {
          draw.wrapText(
            sel.activated ? (sel.intro || "") : "隐藏卡不进抽卡池、不占抽卡次数，集齐全部章节插画后自动激活。",
            PAD, hIntroY, W - PAD * 2, 18, { size: 12.5, color: theme.body, maxLines: 3 }
          );
        }
        if (m.unlock && m.maxScroll > 0) {
          var hCueY = Math.min(bodyBottom - 6, hIntroY + 58);
          if (hCueY >= bodyTop && hCueY <= bodyBottom - 2) {
            draw.text(sel.activated ? "↓ 向下滑重温完整故事（12章+尾声）" : "↓ 向下滑查看章节目录（" + m.unlock.progressText + "）", W / 2, hCueY, {
              size: 11, color: theme.gold, align: "center",
            });
          }
        }
      } else if (isLocked) {
        var lHintY = cardBottom + 18;
        if (lHintY >= bodyTop - 16 && lHintY <= bodyBottom - 2) {
          draw.text(sel.name || "", W / 2, lHintY, {
            size: 16, weight: "600", serif: true, color: theme.text, align: "center",
          });
        }
        var lSubY = lHintY + 20;
        if (lSubY >= bodyTop - 16 && lSubY <= bodyBottom - 2) {
          var lockCopy = m.unlock ? "还没抽到这张卡，抽到后解锁立绘与故事全文" : "还没抽到这张卡，抽到后即可收集与合成";
          draw.text(lockCopy, W / 2, lSubY, {
            size: 11.5, color: theme.muted, align: "center",
          });
        }
      } else {
        var canVideo = roleVideo.canPlay(sel);
        var flipHintY = cardBottom + 16;
        if (flipHintY >= bodyTop - 16 && flipHintY <= bodyBottom - 2) {
          draw.text("划着看反光 · 点一下大图欣赏", W / 2, flipHintY, {
            size: 10.5, color: theme.faint, align: "center",
          });
        }
        var infoTop = cardBottom + 36;
        if (canVideo) {
          var vY = cardBottom + 32;
          if (vY >= bodyTop - 16 && vY <= bodyBottom - 2) {
            draw.text(roleLines.videoHintOf(sel), W / 2, vY, {
              size: 10.5, color: theme.gold, align: "center",
            });
          }
          infoTop = cardBottom + 50;
        }
        if (infoTop >= bodyTop - 16 && infoTop <= bodyBottom - 2) {
          draw.text(sel.tagline || "", W / 2, infoTop, {
            size: 12, color: theme.muted, align: "center",
          });
        }
        if (infoTop + 18 >= bodyTop - 16 && infoTop + 18 <= bodyBottom - 2) {
          draw.text("当过 " + sel.times + " 天", W / 2, infoTop + 18, {
            size: 11, color: theme.muted, align: "center",
          });
        }
        var introStartY = infoTop + 38;
        if (introStartY >= bodyTop - 60 && introStartY <= bodyBottom - 4) {
          draw.wrapText(sel.intro || "", PAD, introStartY, W - PAD * 2, 18, {
            size: 12.5, color: theme.body, maxLines: 2,
          });
        }
      }
    }

    if (m.fusion) {
      var fusionZones = paintSheetFusionPanel(c, m.fusionY - scrollY, m.fusionH, m.fusion, bodyTop, bodyBottom);
      for (var fzi = 0; fzi < fusionZones.length; fzi++) zones.push(fusionZones[fzi]);
    }

    if (m.storyLayout) {
      paintStoryBlocks(c, m.storyLayout, m.storyStartY - scrollY, bodyTop, bodyBottom);
    }
  } else {
    draw.text(sel.emoji || "", sheet.x + PAD, sheet.y + 56, { size: 30 });
    draw.text(sel.name || "", sheet.x + PAD + 44, sheet.y + 46, {
      size: 20,
      weight: "600",
      serif: true,
      color: theme.text,
    });
    draw.text(sel.tagline || "", sheet.x + PAD + 44, sheet.y + 66, {
      size: 11,
      color: theme.muted,
    });

    var introLines = draw.wrapText(sel.intro || "", sheet.x + PAD, sheet.y + 100, sheet.w - PAD * 2, 19, {
      size: 12.5,
      color: theme.body,
      maxLines: 5,
    });
    var metaY = introLines ? sheet.y + 100 + introLines * 19 + 12 : sheet.y + 100;

    if (typeof sel.times === "number") {
      draw.text("当过 " + sel.times + " 天", sheet.x + PAD, metaY, {
        size: 11,
        color: theme.faint,
      });
    } else if (sel.roleId) {
      draw.text("那天当的是这位", sheet.x + PAD, metaY, {
        size: 12,
        color: theme.muted,
      });
    }
  }
  draw.restore();

  // 底部固定操作栏：仅在向下滚动阅读时显示进度与「回顶部」，首屏保持简洁仅留「收起来」
  if (m.maxScroll > 0 && scrollY > 0) {
    draw.fillRect(0, close.y - 7, W, 1, theme.line);
    var pct = Math.min(100, Math.round((scrollY / m.maxScroll) * 100));
    var progLabel = m.unlock
      ? (!m.unlock.allUnlocked
        ? "章节目录 · " + pct + "%"
        : (pct >= 99 ? "故事已读完" : "阅读进度 " + pct + "%"))
      : "卡牌合成 · " + pct + "%";
    draw.text(progLabel, PAD, close.y + 19.5, {
      size: 11.5,
      color: theme.muted,
    });
    if (scrollY > 180) {
      var topBtn = { x: close.x - 66, y: close.y, w: 58, h: 30, r: 15 };
      fill(topBtn, theme.closeFill, topBtn.r);
      draw.text("回顶部", topBtn.x + topBtn.w / 2, topBtn.y + 20, {
        size: 11.5,
        color: theme.body,
        align: "center",
      });
      zones.push({ id: "sheet-top", rect: topBtn, radius: topBtn.r });
    }
  }

  fill(close, theme.closeFill, close.r);
  draw.text("收起来", close.x + close.w / 2, close.y + 20, {
    size: 12,
    color: theme.gold,
    align: "center",
  });
  zones.push({ id: "sheet-close", rect: close, radius: close.r });
  return zones;
}

function paintSheetCardBody(card, sel, metrics, state, opts) {
  var c = draw.getCtx();
  var o = opts || {};
  var m = metrics || {};
  var isHidden = Boolean(sel.isHidden);
  var displayRole = isHidden
    ? { id: sel.placeholderRoleId || "psycheeros", name: sel.displayName || "天使之吻 · 占位", gradient: sel.gradient, times: 3, level: 3 }
    : sel;
  var radius = card.r || 18;
  var back = Math.cos(sheetYaw) < 0;
  var squash = Math.abs(Math.cos(sheetYaw));
  var selTimes = typeof displayRole.times === "number" ? displayRole.times : 0;
  var selLevel = isHidden
    ? 3
    : (m.fusion ? (m.fusion.tier || 1) : (typeof sel.tier === "number" && sel.tier > 0 ? sel.tier : (typeof sel.level === "number" && sel.level > 0 ? sel.level : 1)));
  sheetRoleLevel = selLevel || 1;
  var effLevel = sheetRoleLevel;
  var pBoost = cardLevel.parallaxBoostOf(effLevel);
  // 普绪克只有特效档（tier 3）才启用 2.5D 视差；隐藏激活占位卡保留 2.5D 预留
  var allowParallax = isHidden
    ? Boolean(sel.activated && sel.parallax25d)
    : fusion.shouldUseParallax(displayRole, effLevel, "sheet");
  sheetAllowParallax = allowParallax;
  var parallaxLayers = (!back && allowParallax) ? parallaxCard.layersFor(displayRole) : null;
  var useParallax = Boolean(parallaxLayers);
  if (useParallax !== sheetParallaxActive) {
    sheetParallaxActive = useParallax;
    sheetMaterial.release();
  }
  var useAthenaFx = Boolean(!isHidden && !back && fusion.shouldUseAthenaFx(displayRole, effLevel, "sheet"));
  sheetAthenaFxActive = useAthenaFx;
  var pActive = useParallax && !sheetMotion && !roleVideo.isActive();
  var parX = pActive ? sheetHolo.nx : 0;
  var parY = pActive ? sheetHolo.ny : 0;
  var side = back
    ? sheetBackCanvas(displayRole)
    : (useParallax
      ? sheetParallax.surface(displayRole, parallaxLayers, parX, parY, {border: "rgba(237,220,171,.65)", borderWidth: 1.2, level: effLevel, parallaxBoost: pBoost})
      : sheetFaceCanvas(displayRole));
  var now = animation.now();
  var drawn = false;
  if (side) {
    var img = side;
    // 只有彩光/特效（tier >= 2）启用彩虹 holo 材质；普卡（tier 1）保持无彩光
    if (!back && effLevel >= 2) {
      try { img = sheetMaterial.surface(side, sheetHolo, effLevel); } catch (e) { img = null; }
    }
    if (img) {
      sheetDrawSquashed(c, card, squash, function (x, y) {
        c.drawImage(img, x, y, card.w, card.h);
        if (useAthenaFx && squash > 0.25) {
          athenaFx.paint(c, { x: x, y: y, w: card.w, h: card.h, r: radius }, now, {
            radius: radius,
            reduced: sheetReducedMotion(),
            nx: sheetHolo.nx,
            ny: sheetHolo.ny,
          });
        }
      });
      drawn = true;
    }
  }
  if (!drawn) {
    sheetDrawSquashed(c, card, squash, function (x, y) {
      if (back) sheetPaintBack(x, y, displayRole, card.w, card.h, radius);
      else {
        if (!parallaxLayers || !parallaxCard.paint(
          x, y, card.w, card.h, radius, displayRole, parallaxLayers, parX, parY,
          {border: "rgba(237,220,171,.65)", borderWidth: 1.2, level: effLevel, parallaxBoost: pBoost},
          sheetParallax.glowCanvasFor(displayRole, parallaxLayers)
        )) {
          cardface.paint(x, y, card.w, card.h, radius, displayRole, {nameSize: 32, tagline: false, border: "rgba(237,220,171,.65)", borderWidth: 1.2});
        }
        if (useAthenaFx && squash > 0.25) {
          athenaFx.paint(c, { x: x, y: y, w: card.w, h: card.h, r: radius }, now, {
            radius: radius,
            reduced: sheetReducedMotion(),
            nx: sheetHolo.nx,
            ny: sheetHolo.ny,
          });
        }
        if (effLevel >= 2) cardLevel.paintBorder(x, y, card.w, card.h, radius, effLevel);
      }
    });
  }
  // 合成成功轻扫光反馈（零 shadowBlur）
  if (o.showFusionFx !== false && state && state.fusionFx && state.fusionFx.roleId === sel.id && !back) {
    var fxElapsed = now - (state.fusionFx.at || 0);
    if (fxElapsed >= 0 && fxElapsed < 580 && typeof effects.sweep === "function") {
      effects.sweep(card, fxElapsed / 580);
    }
  }
  if (!back && squash > 0.5) {
    if (isHidden) {
      fill({ x: card.x + 10, y: card.y + 10, w: 86, h: 20, r: 10 }, "rgba(38,24,52,0.84)", 10);
      stroke({ x: card.x + 10, y: card.y + 10, w: 86, h: 20 }, "rgba(255,240,192,0.72)", 10, 0.9);
      draw.text("占位 · 2.5D", card.x + 53, card.y + 23.5, {
        size: 9.5, weight: "600", color: "#fff4c2", align: "center",
      });
    } else if (selLevel >= 1) {
      cardLevel.paintBadge(card.x + card.w - 10, card.y + 10, selLevel, selTimes, {
        align: "right",
        showTimes: false,
      });
    }
  }
}

function paintSheetCard(vp, sel, metrics, state) {
  var m = metrics || sheetMetricsFor(vp, state || { selected: sel });
  var baseCard = layout.sheetCardRect(vp);
  var card = { x: baseCard.x, y: baseCard.y - m.sheetScroll, w: baseCard.w, h: baseCard.h, r: baseCard.r };
  if (card.y + card.h <= m.bodyTop || card.y >= m.bodyBottom) {
    sheetCardRectLast = null;
    sheetAthenaFxActive = false;
    return null;
  }
  sheetCardRectLast = card;
  var isHidden = Boolean(sel.isHidden);
  var isLocked = Boolean(sel.owned === false || (isHidden && !sel.activated));

  draw.clipRect(0, m.bodyTop, W, Math.max(0, m.bodyBottom - m.bodyTop));
  if (isLocked) {
    sheetAllowParallax = false;
    sheetAthenaFxActive = false;
    // 未拥有角色或未激活隐藏卡：只画统一卡背，绝不请求或露出角色立绘
    cardback.paint(card.x, card.y, card.w, card.h, card.r);
    var lockTag = isHidden ? ("隐藏卡 · " + (sel.progressText || "0/12")) : "未拥有";
    var lw = isHidden ? 92 : 52;
    fill({ x: card.x + card.w - lw - 10, y: card.y + 10, w: lw, h: 20, r: 10 }, "rgba(18,22,32,0.78)", 10);
    stroke({ x: card.x + card.w - lw - 10, y: card.y + 10, w: lw, h: 20 }, "rgba(255,255,255,0.28)", 10, 0.8);
    draw.text(lockTag, card.x + card.w - lw / 2 - 10, card.y + 23.5, {
      size: 10, weight: "600", color: "#ffe9a8", align: "center",
    });
    draw.restore();
    var lTop = Math.max(m.bodyTop, card.y);
    var lBot = Math.min(m.bodyBottom, card.y + card.h);
    return lBot > lTop ? { id: "sheet-card", rect: { x: card.x, y: lTop, w: card.w, h: lBot - lTop }, radius: card.r } : null;
  }

  paintSheetCardBody(card, sel, m, state, { showFusionFx: true });
  draw.restore();
  var cTop = Math.max(m.bodyTop, card.y);
  var cBot = Math.min(m.bodyBottom, card.y + card.h);
  return cBot > cTop ? { id: "sheet-card", rect: { x: card.x, y: cTop, w: card.w, h: cBot - cTop }, radius: card.r } : null;
}

function paintCardViewer(vp, sel, metrics, state) {
  var activeSel = (viewerItems[viewerIndex]) || sel;
  var cardMetrics = activeSel === sel
    ? metrics
    : {
      fusion: (!activeSel.isHidden && state && state.fusion && typeof fusion.infoFor === "function")
        ? fusion.infoFor(state.fusion, activeSel.id)
        : null,
    };
  var vl = viewerLayout(vp);
  var baseCard = vl.card;
  viewerCardRectLast = baseCard;
  var tiltDx = !sheetMotion ? sheetHolo.nx * 3 : 0;
  var tiltDy = !sheetMotion ? sheetHolo.ny * 2 : 0;
  var card = {
    x: baseCard.x + viewerSwipeOffsetX + tiltDx,
    y: baseCard.y + tiltDy,
    w: baseCard.w,
    h: baseCard.h,
    r: baseCard.r,
  };

  var c = draw.getCtx();
  // 全屏明亮背景，沿用旧日历详情的纯净大图欣赏观感（零 shadowBlur）
  c.save();
  c.fillStyle = theme.sheetFill;
  c.fillRect(0, 0, W, vp.height);
  c.restore();

  // 顶部标题与第 N / M 张
  var titleName = activeSel.isHidden ? (activeSel.displayName || activeSel.name || "天使之吻") : (activeSel.name || "");
  var totalCount = Math.max(1, viewerItems.length);
  var curNum = Math.min(totalCount, viewerIndex + 1);
  var headerText = titleName ? (titleName + " · 第 " + curNum + " / " + totalCount + " 张") : ("第 " + curNum + " / " + totalCount + " 张");
  draw.text(headerText, W / 2, vl.headerY, {
    size: 14,
    weight: "600",
    color: theme.bodyBright,
    align: "center",
  });

  // 右上角关闭按钮 ×
  fill(vl.close, theme.closeFill, vl.close.r);
  draw.text("×", vl.close.x + vl.close.w / 2, vl.close.y + vl.close.h / 2 + 8, {
    size: 24,
    color: theme.bodyBright,
    align: "center",
  });

  // 卡片底部柔和投影（复用缓存色标，零 shadowBlur）
  var shadowRad = card.w * 0.72;
  if (shadowRad > 0 && typeof c.createRadialGradient === "function") {
    try {
      var shadowGrad = draw.radialGradient(0, 0, 0, 0, 0, 1, VIEWER_SHADOW_STOPS);
      if (shadowGrad) {
        c.save();
        c.translate(card.x + card.w / 2 - tiltDx * 1.5, baseCard.y + baseCard.h + 14);
        c.scale(shadowRad, shadowRad * 0.12);
        c.fillStyle = shadowGrad;
        c.fillRect(-1, -1, 2, 2);
        c.restore();
      }
    } catch (e) {}
  }

  // 复用 sheet 卡面/卡背/holo/视差/雅典娜FX 与档位规则
  paintSheetCardBody(card, activeSel, cardMetrics, state, {
    showFusionFx: false,
  });

  // 多张已拥有卡时显示左右切换箭头
  if (totalCount > 1) {
    fill(vl.prev, theme.closeFill, vl.prev.r);
    stroke(vl.prev, theme.line, vl.prev.r, 0.9);
    draw.text("‹", vl.prev.x + vl.prev.w / 2, vl.prev.y + vl.prev.h / 2 + 8, {
      size: 24,
      color: theme.bodyBright,
      align: "center",
    });
    fill(vl.next, theme.closeFill, vl.next.r);
    stroke(vl.next, theme.line, vl.next.r, 0.9);
    draw.text("›", vl.next.x + vl.next.w / 2, vl.next.y + vl.next.h / 2 + 8, {
      size: 24,
      color: theme.bodyBright,
      align: "center",
    });
  }

  // 底部交互提示文案
  var isBack = Math.cos(sheetYaw) < 0;
  var hintText = isBack
    ? (totalCount > 1 ? "左右滑切卡 · 点一下翻回正面" : "点一下翻回正面")
    : (totalCount > 1 ? "左右滑切卡 · 划着看反光 · 点一下翻面" : "划着看反光 · 点一下翻面");
  draw.text(hintText, W / 2, vl.hintY, {
    size: 12,
    color: theme.muted,
    align: "center",
  });

  var out = [
    { id: "viewer-backdrop", rect: { x: 0, y: 0, w: W, h: vp.height }, radius: 0 },
    { id: "viewer-card", rect: card, radius: card.r },
  ];
  if (totalCount > 1) {
    out.push({ id: "viewer-prev", rect: vl.prev, radius: vl.prev.r });
    out.push({ id: "viewer-next", rect: vl.next, radius: vl.next.r });
  }
  out.push({ id: "viewer-close", rect: vl.close, radius: vl.close.r });
  return out;
}

function paintSheet(vp, state, metrics) {
  var sel = state.selected;
  if (!sel) return [];
  var m = metrics || sheetMetricsFor(vp, state);
  var zones = paintSheetBackdrop(vp, state, m);
  if (sel.id && viewerOpen && !sheetLocked) {
    return paintCardViewer(vp, sel, m, state);
  }
  if (sel.id) {
    var cardZone = paintSheetCard(vp, sel, m, state);
    return cardZone ? [cardZone].concat(zones) : zones;
  }
  sheetCardRectLast = null;
  return zones;
}

/* ==================== 提示条 ==================== */

function renderToast(vp, state) {
  if (!state.toast) return;
  var age = animation.now() - (state.toastAt || 0);
  if (age > 2000) return;
  var alpha = animation.tween(1, 0, (state.toastAt || 0) + 1700, 300);
  var w = Math.min(layout.innerW(), draw.measure(state.toast, 12.5) + 40);
  var r = {
    x: (W - w) / 2,
    y: vp.height - vp.safeBottom - layout.tabbarH() - 58,
    w: w,
    h: 36,
    r: 18,
  };

  var c = draw.getCtx();
  c.save();
  c.globalAlpha = alpha;
  // Liquid glass pill; falls back to the flat fill when unavailable.
  if (!glass.paint(r.x, r.y, r.w, r.h, r.r, { tint: "rgba(28,28,30,0.72)", hairline: "rgba(255,255,255,0.25)", shadowH: 8, shadowAlpha: 0.25 })) {
    fill(r, theme.toastFill, r.r);
    stroke(r, theme.frame, r.r, 1);
  }
  draw.text(state.toast, r.x + r.w / 2, r.y + 23, {
    size: 12.5,
    color: theme.toastText,
    align: "center",
  });
  c.restore();
}

module.exports = {
  header: header,
  tabbarRects: tabbarRects,
  renderTabbar: renderTabbar,
  renderToday: renderToday,
  renderIdle: renderIdle,
  renderDrawn: renderDrawn,
  renderCollection: renderCollection,
  renderSheet: renderSheet,
  sheetHolo: sheetHoloController,
  cardViewer: cardViewerController,
  renderToast: renderToast,
  fill: fill,
  stroke: stroke,
  gradientFill: gradientFill,
  TABS: TABS,
};
