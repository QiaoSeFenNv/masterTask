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
  { id: "calendar", label: "日历" },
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

/* ==================== 日历 ==================== */

var WEEK = ["一", "二", "三", "四", "五", "六", "日"];

function renderCalendar(vp, state) {
  var zones=[],cal=state.calendar,top=layout.contentTop(vp);
  if(cal.loading || cal.error) {
    draw.text(cal.error?'日历没刷出来，点这儿重试':'正在翻日历…',W/2,top+60,
      {size:14,color:theme.bodyBright,align:'center'});
    if(cal.error) zones.push({id:'retry-calendar',rect:{x:PAD,y:top+30,w:layout.innerW(),h:70}});
    return {zones:zones,contentH:layout.contentH(vp)};
  }
  var navY=top+2;
  var prev={x:PAD,y:navY,w:38,h:38,r:19};
  var next={x:W-PAD-38,y:navY,w:38,h:38,r:19};
  draw.text('‹',prev.x+19,navY+27,{size:26,color:theme.bodyBright,align:'center'});
  draw.text('›',next.x+19,navY+27,{size:26,color:theme.bodyBright,align:'center'});
  zones.push({id:'prev-month',rect:prev},{id:'next-month',rect:next});
  draw.text(cal.year+' 年 '+cal.month+' 月',W/2,navY+25,
    {size:18,weight:'600',serif:true,color:theme.text,align:'center'});
  var cellW=layout.innerW()/layout.CAL_COLS;
  for(var wi=0;wi<WEEK.length;wi++) {
    draw.text(WEEK[wi],PAD+wi*cellW+cellW/2,top+61,{size:11,color:theme.muted,align:'center'});
  }
  var scroll=state.scroll || 0;
  var gridTop=top+layout.calendarGridTop()-4;
  var gridBottom=layout.contentBottom(vp)-32;
  var hasCards=false;
  draw.clipRect(0,gridTop,W,Math.max(0,gridBottom-gridTop));
  for(var i=0;i<cal.cells.length;i++) {
    var cell=cal.cells[i];
    if(cell.type!=='day') continue;
    var entries=Array.isArray(cell.entries) && cell.entries.length ? cell.entries : (cell.entry ? [cell.entry] : []);
    if(entries.length) hasCards=true;
    var r=layout.calendarCellRect(i);r.y+=top-scroll;
    // Skip offscreen cells before decoding role portraits or issuing clipped draws.
    if(r.y+r.h+2<=gridTop || r.y-2>=gridBottom) continue;
    if(entries.length) {
      var stack=cardLevel.calendarStackLayout(entries,r);
      for(var si=0;si<stack.layers.length;si++) {
        var lay=stack.layers[si];
        var ent=lay.entry;
        cardface.paint(lay.x,lay.y,lay.w,lay.h,lay.r,
          {id:ent.roleId,name:ent.roleName,emoji:ent.emoji,gradient:ent.gradient},
          {emojiSize:14,nameSize:7,tagline:false,
            border:lay.isTop?'rgba(230,218,187,.45)':'rgba(230,218,187,.28)',
            borderWidth:.65});
        if(lay.isTop) {
          var entLv=typeof ent.level==='number' && ent.level>0 ? ent.level : cardLevel.levelOf(ent.times || 0);
          if(entLv>=2) {
            cardLevel.paintBorder(lay.x,lay.y,lay.w,lay.h,lay.r,entLv,{lineWidth:1.3,sparkles:false,sheen:false});
          }
        }
      }
      // A quiet date corner, kept separate from the face artwork and role name.
      fill({x:r.x+2,y:r.y+2,w:14,h:12,r:3},'rgba(12,17,25,.44)',3);
      draw.text(String(cell.day),r.x+9,r.y+11,{size:8,color:'#ffffff',align:'center'});
      // 当天多张时在右下角显示数量角标（<=3 显示 ×2/×3，超过 3 显示 +N）
      if(stack.badge) {
        var bw=stack.badge.length>=3?20:16,bh=12;
        var bx=r.x+r.w-bw-1.5,by=r.y+r.h-bh-1.5;
        fill({x:bx,y:by,w:bw,h:bh,r:4},'rgba(24,20,34,.82)',4);
        stroke({x:bx,y:by,w:bw,h:bh},'rgba(237,220,171,.65)',4,.7);
        draw.text(stack.badge,bx+bw/2,by+9,{size:7.5,weight:'600',color:'#ffe9a8',align:'center'});
      }
    } else {
      draw.text(String(cell.day),r.x+r.w/2,r.y+r.h/2+4,
        {size:12,color:cell.future?theme.faint:theme.muted,align:'center'});
    }
    if(cell.isToday) {
      if(entries.length) stroke({x:r.x-2,y:r.y-2,w:r.w+4,h:r.h+4},theme.gold,6,1);
      else stroke({x:r.x+r.w/2-14,y:r.y+r.h/2-14,w:28,h:28},theme.gold,14,1);
    }
    if(entries.length && r.y+r.h>gridTop && r.y<gridBottom) {
      zones.push({id:'day',date:cell.date,entry:cell.entry || entries[entries.length-1],entries:entries,sourceRect:r,
        rect:{x:r.x,y:Math.max(r.y,gridTop),w:r.w,h:Math.min(r.y+r.h,gridBottom)-Math.max(r.y,gridTop)}});
    }
  }
  draw.restore();
  draw.text(hasCards?'点开看看那天当了谁':'这个月还是空的，先去撕今天那包吧',W/2,layout.contentBottom(vp)-9,
    {size:11,color:theme.bodyBright,align:'center'});
  return {zones:zones,contentH:layout.calendarContentH(Math.ceil(cal.cells.length/7))};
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
  draw.clipRect(0, listTop, W, listBottom - listTop);
  for (var i = 0; i < col.cards.length; i++) {
    var card = col.cards[i];
    var r = layout.collectionCardRect(i);
    r.y += top - scroll;

    // Do not decode offscreen/locked portraits; scroll clipping also bounds hit zones.
    if (r.y + r.h <= listTop || r.y >= listBottom) continue;
    if (card.owned) {
      roleArt.paint(r, card, { showLevel: true });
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
  draw.restore();

  return { zones: zones, contentH: layout.collectionContentH(col.cards.length) + 40 };
}

/* ==================== 详情弹层 ==================== */

/** Interactive holo appreciation card inside the detail sheet. */
var SHEET_CARD_W = 200, SHEET_CARD_H = 300;
var sheetHolo = holoCard.createHoloState();
var sheetMaterial = holoCard.createRenderer({width: SHEET_CARD_W, height: SHEET_CARD_H});
var sheetParallax = parallaxCard.createRenderer({width: SHEET_CARD_W, height: SHEET_CARD_H, radius: 18});
var sheetDeviceTilt = false;
var sheetParallaxActive = false;
var sheetRoleKey = "";
var sheetRoleLevel = 1;
var sheetFace = null;
var sheetFaceKey = "";
var sheetFaceDpr = 0;
var sheetCardRectLast = null;
var sheetGesture = null;
var SHEET_TURN_MS = 420;
var sheetYaw = 0, sheetMotion = null;
var sheetBack = null, sheetBackKey = "", sheetBackDpr = 0, sheetBackImage = null;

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
function sheetPaintBack(x, y, role, w, h) {
  var bw = w || SHEET_CARD_W, bh = h || SHEET_CARD_H;
  var roleId = role && role.id ? role.id : "";
  if (typeof cardback.paintFor === "function") {
    cardback.paintFor(roleId, x, y, bw, bh, 18);
  } else {
    cardback.paint(x, y, bw, bh, 18, roleId ? {roleId: roleId} : undefined);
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

var sheetHoloController = {
  begin: function (x, y) {
    if (sheetMotion) return false;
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
    if (tapped && !cancelled) sheetFlip();
  },
  flip: sheetFlip,
  cancel: function () {
    sheetDeviceTilt = false;
    sheetGesture = null;
    holoCard.reset(sheetHolo);
    sheetYaw = Math.round(sheetYaw / Math.PI) * Math.PI % (2 * Math.PI);
    sheetMotion = null;
  },
  hover: function (x, y) {
    if (sheetGesture) return false;
    var p = sheetHoloPoint(x, y);
    if (!p) return holoCard.release(sheetHolo);
    return holoCard.setTarget(sheetHolo, p.nx, p.ny);
  },
  leave: function () {
    if (sheetGesture) return false;
    return holoCard.release(sheetHolo);
  },
  setTilt: function (nx, ny) {
    if (sheetGesture || sheetMotion || Math.cos(sheetYaw) < 0 || roleVideo.isActive()) return false;
    if (!sheetRoleKey || !parallaxCard.hasRole({id: sheetRoleKey})) return false;
    sheetDeviceTilt = true;
    return holoCard.setTarget(sheetHolo, nx, ny);
  },
  clearTilt: function () {
    if (!sheetDeviceTilt) return false;
    sheetDeviceTilt = false;
    if (!sheetGesture) return holoCard.release(sheetHolo);
    return false;
  },
  active: function (state) {
    return Boolean(state && state.selected && state.selected.id);
  },
  rect: sheetCardRectNow,
  snapshot: function () {
    var isBack = Math.cos(sheetYaw) < 0;
    var hasPar = Boolean(sheetRoleKey && parallaxCard.hasRole({id: sheetRoleKey}));
    var pReady = Boolean(hasPar && typeof assets.peekParallax === "function" && assets.peekParallax(sheetRoleKey));
    var pActive = Boolean(pReady && !isBack && !sheetMotion && !roleVideo.isActive());
    var r = sheetCardRectNow();
    var pOff = parallaxCard.computeOffsets(pActive ? sheetHolo.nx : 0, pActive ? sheetHolo.ny : 0, r ? r.w : SHEET_CARD_W, r ? r.h : SHEET_CARD_H);
    return {nx: sheetHolo.nx, ny: sheetHolo.ny, holoOpacity: sheetHolo.holoOpacity,
      holoAngle: sheetHolo.holoAngle, active: sheetHolo.target.active, level: sheetRoleLevel,
      dragging: Boolean(sheetGesture), busy: holoCard.busy(sheetHolo) || Boolean(sheetMotion),
      back: isBack, yaw: sheetYaw, flipping: Boolean(sheetMotion),
      parallax: hasPar ? {ready: pReady, active: pActive, nx: pOff.nx, ny: pOff.ny,
        bgX: pOff.bgX, bgY: pOff.bgY, fgX: pOff.fgX, fgY: pOff.fgY, frameX: pOff.frameX, frameY: pOff.frameY} : null};
  },
  reset: function () {
    sheetDeviceTilt = false;
    sheetParallaxActive = false;
    sheetGesture = null;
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

/** Cache the static scrim/glass/text backdrop separately from the interactive card layer. */
function renderSheet(vp, state) {
  if (!state.selected) {
    if (sheetCache || sheetRoleKey || sheetFace || sheetBack || sheetGesture || sheetMotion || sheetYaw) {
      clearSheetCache();
      sheetRoleKey = "";
      sheetCardRectLast = null;
      sheetHoloController.reset();
    }
    return [];
  }
  var sel = state.selected;
  if (sel.id && sel.id !== sheetRoleKey) {
    sheetHoloController.reset();
    sheetRoleKey = sel.id;
  }
  var now = animation.now();
  if (roleVideo.isActive()) {
    holoCard.reset(sheetHolo);
  } else {
    sheetSample(now);
    if (sel.id) holoCard.update(sheetHolo, now, true, sheetReducedMotion());
  }
  var main = draw.getCanvas(), c = draw.getCtx();
  if (!main || !main.width || !main.height) return paintSheet(vp, state);
  var key = JSON.stringify([state.selected, vp.width, vp.height, vp.safeTop, vp.safeBottom,
    state.scroll || 0, state.sheetScroll || 0, theme.phase, theme.sheetFill, theme.scrim,
    theme.glassTintSheet, theme.glassHairline,
    theme.frame, theme.text, theme.muted, theme.body, theme.faint, theme.closeFill,
    theme.gold, theme.packTop, theme.packBottom]);
  if (!sheetCache || sheetCache.owner !== main || sheetCache.width !== main.width || sheetCache.height !== main.height) {
    clearSheetCache();
    try {
      var api = env.getWx();
      var off = api && typeof api.createOffscreenCanvas === "function" &&
        api.createOffscreenCanvas({type:"2d", width:main.width, height:main.height});
      if (!off || off === main || !off.getContext("2d")) return paintSheet(vp, state);
      sheetCache = {img:off, owner:main, width:main.width, height:main.height};
    } catch (e) { return paintSheet(vp, state); }
  }
  if (sheetCache.key !== key) {
    // Snapshot the live page (background + content + tab bar) before the
    // static sheet layer renders offscreen; interactive card frames reuse it.
    glass.capture();
    sheetCache.zones = draw.withCanvas(sheetCache.img, function (offCtx) {
      offCtx.setTransform(1,0,0,1,0,0);offCtx.clearRect(0,0,main.width,main.height);
      offCtx.setTransform(main.width/env.DESIGN_WIDTH,0,0,main.width/env.DESIGN_WIDTH,0,0);
      return paintSheetBackdrop(vp, state);
    });
    sheetCache.key = key;
  }
  try { c.drawImage(sheetCache.img,0,0,W,vp.height); }
  catch (e) { clearSheetCache(); return paintSheet(vp, state); }
  if (sel.id) {
    var cardZone = paintSheetCard(vp, sel);
    return [cardZone].concat(sheetCache.zones);
  }
  sheetCardRectLast = null;
  return sheetCache.zones;
}

function paintSheetBackdrop(vp, state) {
  var sel = state.selected;
  if (!sel) return [];
  var zones = [];
  var sheet = layout.sheetRect(vp);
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

  if (sel.id) {
    var card = layout.sheetCardRect(vp);
    var canVideo = roleVideo.canPlay(sel);
    draw.text("划着看反光 · 点一下翻面", W / 2, card.y + card.h + 16, {
      size: 10.5, color: theme.faint, align: "center",
    });
    var infoTop = card.y + card.h + 36;
    if (canVideo) {
      draw.text(roleLines.videoHintOf(sel), W / 2, card.y + card.h + 32, {
        size: 10.5, color: theme.gold, align: "center",
      });
      infoTop = card.y + card.h + 50;
    }
    draw.text(sel.tagline || "", W / 2, infoTop, {
      size: 12, color: theme.muted, align: "center",
    });
    draw.text("当过 " + sel.times + " 天", W / 2, infoTop + 18, {
      size: 11, color: theme.muted, align: "center",
    });
    draw.wrapText(sel.intro || "", PAD, infoTop + 38, W - PAD * 2, 18, {
      size: 12.5, color: theme.body, maxLines: 3,
    });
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

  var close = { x: W - PAD - 64, y: sheet.y + sheet.h - 46, w: 64, h: 30, r: 15 };
  fill(close, theme.closeFill, close.r);
  draw.text("收起来", close.x + close.w / 2, close.y + 20, {
    size: 12,
    color: theme.gold,
    align: "center",
  });
  zones.push({ id: "sheet-close", rect: close, radius: close.r });
  return zones;
}

function paintSheetCard(vp, sel) {
  var card = layout.sheetCardRect(vp);
  sheetCardRectLast = card;
  var c = draw.getCtx();
  var back = Math.cos(sheetYaw) < 0;
  var squash = Math.abs(Math.cos(sheetYaw));
  var selTimes = typeof sel.times === "number" ? sel.times : 0;
  var selLevel = typeof sel.level === "number" && sel.level > 0 ? sel.level : cardLevel.levelOf(selTimes);
  sheetRoleLevel = selLevel || 1;
  var effLevel = sheetRoleLevel;
  var pBoost = 1;
  var parallaxLayers = !back ? parallaxCard.layersFor(sel) : null;
  var useParallax = Boolean(parallaxLayers);
  if (useParallax !== sheetParallaxActive) {
    sheetParallaxActive = useParallax;
    sheetMaterial.release();
  }
  var pActive = useParallax && !sheetMotion && !roleVideo.isActive();
  var parX = pActive ? sheetHolo.nx : 0;
  var parY = pActive ? sheetHolo.ny : 0;
  var side = back
    ? sheetBackCanvas(sel)
    : (useParallax
      ? sheetParallax.surface(sel, parallaxLayers, parX, parY, {border: "rgba(237,220,171,.65)", borderWidth: 1.2, level: effLevel, parallaxBoost: pBoost})
      : sheetFaceCanvas(sel));
  var drawn = false;
  if (side) {
    var img = side;
    if (!back) {
      try { img = sheetMaterial.surface(side, sheetHolo, effLevel); } catch (e) { img = null; }
    }
    if (img) {
      sheetDrawSquashed(c, card, squash, function (x, y) { c.drawImage(img, x, y, card.w, card.h); });
      drawn = true;
    }
  }
  if (!drawn) {
    sheetDrawSquashed(c, card, squash, function (x, y) {
      if (back) sheetPaintBack(x, y, sel, card.w, card.h);
      else {
        if (!parallaxLayers || !parallaxCard.paint(
          x, y, card.w, card.h, 18, sel, parallaxLayers, parX, parY,
          {border: "rgba(237,220,171,.65)", borderWidth: 1.2, level: effLevel, parallaxBoost: pBoost},
          sheetParallax.glowCanvasFor(sel, parallaxLayers)
        )) {
          cardface.paint(x, y, card.w, card.h, 18, sel, {nameSize: 32, tagline: false, border: "rgba(237,220,171,.65)", borderWidth: 1.2});
        }
        if (effLevel >= 2) cardLevel.paintBorder(x, y, card.w, card.h, 18, effLevel);
      }
    });
  }
  if (!back && squash > 0.5 && selLevel >= 1) {
    cardLevel.paintBadge(card.x + card.w - 10, card.y + 10, selLevel, selTimes, {
      align: "right",
      showTimes: selTimes >= 2,
    });
  }
  return { id: "sheet-card", rect: card, radius: card.r };
}

function paintSheet(vp, state) {
  var sel = state.selected;
  if (!sel) return [];
  var zones = paintSheetBackdrop(vp, state);
  if (sel.id) return [paintSheetCard(vp, sel)].concat(zones);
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
  renderCalendar: renderCalendar,
  renderCollection: renderCollection,
  renderSheet: renderSheet,
  sheetHolo: sheetHoloController,
  renderToast: renderToast,
  fill: fill,
  stroke: stroke,
  gradientFill: gradientFill,
  TABS: TABS,
  WEEK: WEEK,
};
