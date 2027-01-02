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
var catalog = require("./catalog.js");
var athenaFx = require("./athena-fx.js");
var effects = require("./effects.js");
var pack = require("./pack.js");
var shareCard;
try {
  shareCard = require("./share-card.js");
} catch (_) {
  shareCard = null;
}
var sfx;
try {
  sfx = require("./sfx.js");
} catch (_) {
  sfx = { play: function () {} };
}
var story;
try {
  story = require("./story.js");
} catch (_) {
  story = {
    storyForRole: function () { return null; },
    storyUnlockState: function () { return null; },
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

/** 顶部状态栏 + 标题（SE128 视觉减法：安静留白，去掉眉饰金条/菱星与重釉层，只留标题与日期） */
function header(vp, title, sub) {
  draw.text(title, PAD, vp.safeTop + 40, {
    size: 25,
    weight: "600",
    serif: true,
    color: theme.text,
  });
  if (sub) {
    var safeRight = Math.max(0, (vp && vp.safeRight) || 0);
    var rightEdge = (vp.width || W) - Math.max(PAD, safeRight + 16);
    var subW = typeof draw.measure === "function" ? draw.measure(sub, 12, "600", false) : (sub.length * 8);
    var chipW = Math.max(60, Math.ceil(subW + 18));
    var chipH = 22;
    var chipX = rightEdge - chipW;
    var chipY = vp.safeTop + 23;
    if (typeof draw.paintLightSurface === "function") {
      draw.paintLightSurface(chipX, chipY, chipW, chipH, chipH / 2, {
        colors: ["#ffffff", "#f6f8f7"],
        angle: 180,
        borderColor: "rgba(14,42,46,0.10)",
        borderWidth: 1,
        innerGlow: "",
        shadow: false,
      });
    } else {
      fill({ x: chipX, y: chipY, w: chipW, h: chipH }, "#ffffff", chipH / 2);
      stroke({ x: chipX + 0.5, y: chipY + 0.5, w: chipW - 1, h: chipH - 1 }, "rgba(14,42,46,0.10)", chipH / 2 - 0.5, 1);
    }
    draw.text(sub, chipX + chipW / 2, chipY + 15, {
      size: 12,
      weight: "600",
      color: theme.muted,
      align: "center",
    });
  }
}

/** #38/#82 今日页右上角克制分享按钮（避开微信胶囊与内容区卡面，恒为 ghost 次按钮不抢主行动） */
function renderTodayShareButton(vp, state) {
  if (!state || !state.draw || !state.draw.role) return null;
  var safeRight = Math.max(0, (vp && vp.safeRight) || 0);
  var w = 78;
  var h = 26;
  var x = W - Math.max(PAD, safeRight + 16) - w;
  var y = vp.safeTop + 54;
  var pressed = state.pressedZoneId === "share-card";
  var py = pressed ? y + 1 : y;
  var r = h / 2;
  var c = draw.getCtx();
  c.save();
  if (!pressed && typeof draw.paintLightSurface === "function") {
    draw.paintLightSurface(x, py, w, h, r, {
      colors: [theme.pillLightTop || "rgba(255,254,249,0.96)", theme.pillLightBot || "rgba(241,249,247,0.92)"],
      borderColor: theme.ritualGoldBorder || theme.surfaceBorder || "rgba(197,148,54,0.42)",
      borderWidth: 1,
      innerGlow: theme.surfaceInnerGlow || "rgba(255,254,248,0.88)",
      shadow: true,
    });
  } else {
    draw.roundRect(x, py, w, h, r);
    c.fillStyle = pressed
      ? (theme.ghostPressed || "rgba(14,124,123,0.12)")
      : (theme.chromePillFill || "rgba(255,252,244,0.82)");
    c.fill();
    draw.strokeRoundRect(
      x + 0.5,
      py + 0.5,
      w - 1,
      h - 1,
      Math.max(0, r - 0.5),
      theme.ritualGoldBorder || theme.ghostBorder || "rgba(197,148,54,0.42)",
      1
    );
  }
  draw.text("分享卡图", x + w / 2, py + h / 2 + 4, {
    size: 11.5,
    weight: "600",
    color: theme.ghostText || theme.body,
    align: "center",
  });
  c.restore();
  return {
    id: "share-card",
    role: state.draw.role,
    date: state.draw.date || state.date || "",
    rect: { x: x, y: y, w: w, h: h },
    radius: r,
  };
}


/* ---------------- TabBar ---------------- */

var TABS = [
  { id: "today", label: "今日" },
  { id: "fusion", label: "合成" },
  { id: "collection", label: "图鉴" },
];

// #86/#88/#92/#98/#102/#105 底栏缓存色标（零每帧分配、零 shadowBlur）：明亮屏微阴影+温润瓷青毛玻璃景深与外层融合，深青舞台顶沿海瓷柔雾平滑过渡无硬边
var TAB_SHADOW_LIGHT_STOPS = [
  [0, "rgba(14,52,58,0)"],
  [0.32, "rgba(14,52,58,0.022)"],
  [0.68, "rgba(14,52,58,0.058)"],
  [1, "rgba(14,52,58,0.115)"],
];
var TAB_SURFACE_LIGHT_STOPS = [
  [0, "rgba(255,253,246,0.93)"],
  [0.36, "rgba(237,247,244,0.96)"],
  [0.74, "rgba(220,237,234,0.98)"],
  [1, "rgba(208,229,225,0.99)"],
];
var TAB_GLASS_GLAZE_LIGHT_STOPS = [
  [0, "rgba(255,253,246,0.34)"],
  [0.52, "rgba(232,245,242,0.42)"],
  [1, "rgba(208,229,225,0.56)"],
];
var TAB_SURFACE_DARK_FUSE_STOPS = [
  [0, "rgba(230,243,241,0.88)"],
  [0.22, "rgba(240,248,246,0.93)"],
  [0.62, "rgba(246,251,250,0.97)"],
  [1, "rgba(226,240,237,0.99)"],
];
var TAB_DARK_TOP_VEIL_STOPS = [
  [0, "rgba(224,240,238,0.44)"],
  [0.44, "rgba(240,248,247,0.18)"],
  [1, "rgba(255,255,255,0)"],
];
var TAB_RIM_GOLD_TEAL_STOPS = [
  [0, "rgba(197,148,54,0.08)"],
  [0.20, "rgba(197,148,54,0.58)"],
  [0.5, "rgba(14,124,123,0.48)"],
  [0.80, "rgba(197,148,54,0.58)"],
  [1, "rgba(197,148,54,0.08)"],
];
var TAB_RIM_DARK_FUSE_STOPS = [
  [0, "rgba(229,190,103,0)"],
  [0.24, "rgba(229,190,103,0.28)"],
  [0.5, "rgba(68,198,194,0.26)"],
  [0.76, "rgba(229,190,103,0.28)"],
  [1, "rgba(229,190,103,0)"],
];
var TAB_INNER_GLOW_STOPS = [
  [0, "rgba(255,255,255,0)"],
  [0.22, "rgba(255,254,248,0.54)"],
  [0.5, "rgba(255,253,245,0.78)"],
  [0.78, "rgba(255,254,248,0.54)"],
  [1, "rgba(255,255,255,0)"],
];
var SHARE_DOCK_SHADOW_STOPS = [
  [0, "rgba(14,52,58,0)"],
  [0.42, "rgba(14,52,58,0.028)"],
  [1, "rgba(14,52,58,0.095)"],
];

function paintTabIcon(c, tabId, cx, cy, active) {
  var strokeCol = active ? (theme.tabActiveText || "#085453") : (theme.tabInactiveText || "#2c3f45");
  var goldCol = theme.ritualGold || "#c59436";
  c.save();
  if (tabId === "today") {
    // 仪式四角星（今日角色徽记）：选中态黛青实心+暖金星芯，未选态锐利描边
    var outerR = 6.8;
    var innerR = 2.5;
    c.beginPath();
    c.moveTo(cx, cy - outerR);
    c.lineTo(cx + innerR, cy - innerR);
    c.lineTo(cx + outerR, cy);
    c.lineTo(cx + innerR, cy + innerR);
    c.lineTo(cx, cy + outerR);
    c.lineTo(cx - innerR, cy + innerR);
    c.lineTo(cx - outerR, cy);
    c.lineTo(cx - innerR, cy - innerR);
    c.closePath();
    if (active) {
      c.fillStyle = strokeCol;
      if (typeof c.fill === "function") c.fill();
      c.strokeStyle = goldCol;
      c.lineWidth = 0.9;
      if (typeof c.stroke === "function") c.stroke();
      paintGoldDiamond(c, cx, cy, 2.2, "#ffe69e");
    } else {
      c.strokeStyle = strokeCol;
      c.lineWidth = 1.35;
      if (typeof c.stroke === "function") c.stroke();
    }
  } else if (tabId === "fusion") {
    // 合成：两张小卡叠成一颗菱形（极简线条）
    draw.roundRect(cx - 7, cy - 5, 9, 12, 2);
    c.strokeStyle = active ? goldCol : "rgba(31,51,58,0.74)"; c.lineWidth = 1.15;
    if (typeof c.stroke === "function") c.stroke();
    draw.roundRect(cx - 2, cy - 7, 9, 12, 2);
    if (active) { c.fillStyle = strokeCol; if (typeof c.fill === "function") c.fill(); }
    else { c.fillStyle = "rgba(255,253,248,0.78)"; if (typeof c.fill === "function") c.fill(); c.strokeStyle = strokeCol; c.lineWidth = 1.25; if (typeof c.stroke === "function") c.stroke(); }
  } else {
    // 双叠卡图徽记（图鉴）：后卡暖金轻描，前卡黛青实心/描边
    var bw = 8.4, bh = 11.2;
    draw.roundRect(cx - bw / 2 + 2.4, cy - bh / 2 - 1.4, bw, bh, 2);
    c.strokeStyle = active ? goldCol : "rgba(31,51,58,0.74)";
    c.lineWidth = active ? 1.25 : 1.1;
    if (typeof c.stroke === "function") c.stroke();
    draw.roundRect(cx - bw / 2 - 2.2, cy - bh / 2 + 1.2, bw, bh, 2);
    if (active) {
      c.fillStyle = strokeCol;
      if (typeof c.fill === "function") c.fill();
      c.strokeStyle = goldCol;
      c.lineWidth = 0.9;
      if (typeof c.stroke === "function") c.stroke();
      paintGoldDiamond(c, cx - 2.2, cy + 1.2, 1.9, "#ffe69e");
    } else {
      c.fillStyle = "rgba(255,253,248,0.78)";
      if (typeof c.fill === "function") c.fill();
      c.strokeStyle = strokeCol;
      c.lineWidth = 1.3;
      if (typeof c.stroke === "function") c.stroke();
    }
  }
  c.restore();
}

function tabbarRects(vp) {
  var h = layout.tabbarH();
  var y = vp.height - vp.safeBottom - h;
  var w = (vp.width || W) / TABS.length;
  return TABS.map(function (t, i) {
    return { id: t.id, label: t.label, x: i * w, y: y, w: w, h: h, r: 0 };
  });
}

function renderTabbar(vp, active, opts) {
  var W = vp.width || layout.W;
  var rects = tabbarRects(vp);
  var top = rects[0].y;
  var barH = vp.safeBottom + layout.tabbarH();
  var c = draw.getCtx();

  // SE128 极简明亮底栏（零 glass.capture / 零菱星与多层渐变堆叠）：干净浅底 + 1px 顶分隔线 + 柔和托盘
  draw.fillRect(0, top, W, barH, "#fafbfa");
  draw.fillRect(0, top, W, 1, "rgba(14,42,46,0.08)");

  var trayX = 12;
  var trayY = top + 4;
  var trayW = W - 24;
  var trayH = 50;
  var trayR = 16;
  if (typeof draw.paintLightSurface === "function") {
    draw.paintLightSurface(trayX, trayY, trayW, trayH, trayR, {
      colors: ["#ffffff", "#f7faf9"],
      angle: 180,
      borderColor: "rgba(14,42,46,0.08)",
      borderWidth: 1,
      innerGlow: "",
      shadow: false,
    });
  } else {
    fill({ x: trayX, y: trayY, w: trayW, h: trayH }, "#ffffff", trayR);
    stroke({ x: trayX + 0.5, y: trayY + 0.5, w: trayW - 1, h: trayH - 1 }, "rgba(14,42,46,0.08)", trayR - 0.5, 1);
  }

  rects.forEach(function (r) {
    var on = r.id === active;
    var cx = r.x + r.w / 2;
    if (on) {
      var pillW = 104, pillH = 38;
      var pillX = cx - pillW / 2;
      var pillY = top + 10;
      fill({ x: pillX, y: pillY, w: pillW, h: pillH }, "rgba(14,124,123,0.10)", pillH / 2);
    }
    paintTabIcon(c, r.id, cx, top + 22, on);
    draw.text(r.label, cx, top + 43, {
      size: 12,
      color: on ? (theme.tabActiveText || "#085453") : (theme.tabInactiveText || "#1f333a"),
      align: "center",
      weight: on ? "700" : "500",
    });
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
  if (state.inPackFlow) {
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
  var inReveal = Boolean(state && state.anim && state.anim.kind === "reveal");
  return todayCard.render(vp, state, {holoEnabled: state.tab === "today" &&
    state.status === "ready" && !inReveal && !(state.anim && state.anim.kind) && !state.selected && !roleVideo.isActive(),
    suppressHints: inReveal,
    videoHint: !inReveal && !roleVideo.isActive()});
}

function isDesktopInputMode(o) {
  if (o && typeof o.inputMode === "string") return o.inputMode === "desktop";
  return typeof env.inputMode === "function" && env.inputMode() === "desktop";
}

/** #75/#130/#132 外层状态提示与画布同源：同一手势同一说法（按住看反光 / 点一下翻面 / 点一下看大图），桌面滚轮与触摸分别准确、绝不矛盾 */
function stageHintText(state, opts) {
  var o = opts || {};
  var st = state || {};
  var desktop = isDesktopInputMode(o);
  if (st.confirmModal) return "请确认是否清空当前记录（点确认清空，或点取消返回）";
  if (st.adMock) return "预览模拟播放中（倒计时结束后发放 +1，点取消不发放）";
  if (st.sharePreview) return "分享预览：保存或分享今日卡图";
  if (st.fusionCelebration) return "合成成功！点收下新卡返回合成";
  if (st.status !== "ready") return "等一下，翻翻今天的包…";
  if (st.tab === "collection" || (st.selected && st.selected.id)) {
    var viewerOpenNow = typeof o.viewerOpen === "boolean"
      ? o.viewerOpen
      : Boolean(cardViewerController && cardViewerController.isOpen());
    if (viewerOpenNow) {
      var vc = typeof o.viewerCount === "number"
        ? o.viewerCount
        : (cardViewerController ? (cardViewerController.snapshot().count || 1) : 1);
      return (vc > 1 ? "左右滑切卡 · " : "") + "按住看反光 · 点一下翻面";
    }
    if (st.selected && st.selected.id) {
      var scrollVerb = desktop ? "滚轮" : "往下划";
      if (st.selected.owned === false) {
        return "未拥有 · 抽到后解锁立绘、全文与寄语";
      }
      var sheetVid = Boolean(o.sheetVideo);
      return (st.sheetScrollMax > 0
        ? (roleLines.DETAIL_HINT + " · " + scrollVerb + "看详情")
        : roleLines.DETAIL_HINT) +
        (sheetVid ? " · 长按3秒看角色动起来" : "");
    }
    return collectionHintText(Boolean(o.colScrollable), desktop);
  }
  if (st.tab === "fusion") return "左右滑卡或点箭头切换 · 查看库存与合成进度";
  if (st.anim && st.anim.kind === "summary") return "本次收获已加入图鉴 · 点去今日开始今天";
  var stage = typeof o.stage === "string"
    ? o.stage
    : (st.draw && st.anim && st.anim.kind === "reveal"
      ? "reveal"
      : (st.inPackFlow && st.offer && st.offer.length
        ? ((st.anim && st.anim.kind) || "pack")
        : (st.draw ? "" : ((st.anim && st.anim.kind) || "pack"))));
  var rem = st.quota ? st.quota.remaining : 0;
  var holTag = typeof layout.holidayBonusLabel === "function"
    ? layout.holidayBonusLabel(st.date || (st.draw && st.draw.date), st.quota, st.drawsToday)
    : "";
  var remSuffix = rem > 0
    ? ("（可用机会 " + rem + " 次" + (holTag ? " · " + holTag : "") + "）")
    : (holTag ? ("（" + holTag + "）") : "");
  var hints = {
    pack: "点卡包开始" + remSuffix,
    packPick: "选一个卡包",
    opening: "卡包就位，准备撕开",
    tear: "划一下，把包撕开",
    tearFinish: "开了，卡牌正在出来",
    top: "就这张了",
    reveal: st.revealDraws && (st.revealIndex || 0) + 1 < st.revealDraws.length ? "点一下看下一张" : (st.revealDraws && st.revealDraws.length > 1 ? "查看本次收获" : "点去今日看全部"),
  };
  if (stage && Object.prototype.hasOwnProperty.call(hints, stage)) {
    return hints[stage];
  }
  var multiToday = Boolean(o.multiToday);
  var todayVid = Boolean(o.todayVideo);
  var scrollToday = st.scrollMax > 0 ? (desktop ? " · 滚轮看今日任务" : " · 往下划看今日任务") : "";
  return (multiToday ? "左右滑切卡 · " : "") + "按住看反光 · 点一下翻面" + scrollToday + (todayVid ? " · 长按3秒看角色动起来" : "");
}

/* ==================== 图鉴 ==================== */

function paintCollectionNextButton(c, x, y, w, h, label, variant, pressed, clipTop, clipBottom, onGoldPanel) {
  var isPrimary = variant === "primary";
  var isGhost = variant === "ghost";
  var py = pressed ? y + 1 : y;
  var r = h / 2;
  c.save();
  var hasGradColBtn = Boolean(typeof draw.fillGradientRect === "function" && c && typeof c.createLinearGradient === "function");
  if (!isPrimary && !pressed && typeof draw.paintLightSurface === "function") {
    // #120 图鉴次级按钮统一走 draw.paintLightSurface，色值/金青细边/柔和影语言与全站浅 surface 一致
    draw.paintLightSurface(x, py, w, h, r, {
      colors: onGoldPanel
        ? ["#fffdf7", "#f8f2df"]
        : [theme.pillLightTop || "rgba(255,254,249,0.96)", theme.pillLightBot || "rgba(241,249,247,0.92)"],
      angle: 180,
      borderColor: isGhost
        ? (onGoldPanel ? "rgba(122,82,12,0.46)" : (theme.surfaceBorder || "rgba(197,148,54,0.34)"))
        : (theme.surfaceBorderTeal || "rgba(14,124,123,0.22)"),
      borderWidth: 1,
      innerGlow: theme.surfaceInnerGlow || "rgba(255,254,248,0.88)",
      shadowSoft: theme.surfaceShadowSoft || "rgba(14,52,58,0.055)",
      shadowAmbient: theme.surfaceShadowAmbient || "rgba(14,52,58,0.028)",
      shadow: true,
    });
  } else {
    if (!pressed) {
      draw.roundRect(x, py + 1.4, w, h, r);
      c.fillStyle = isPrimary ? "rgba(10,74,74,0.14)" : (theme.surfaceShadowSoft || "rgba(14,52,58,0.055)");
      c.fill();
    }
    draw.roundRect(x, py, w, h, r);
    if (isPrimary) {
      c.fillStyle = pressed
        ? (theme.primaryPressed || "#0a5e5d")
        : (theme.primaryFill || theme.gold || "#0e7c7b");
    } else if (isGhost) {
      c.fillStyle = onGoldPanel
        ? (pressed ? "rgba(255,248,224,0.96)" : "rgba(255,253,246,0.92)")
        : (pressed
          ? (theme.ghostPressed || "rgba(14,124,123,0.10)")
          : (theme.ghostFill || "rgba(255,255,255,0.46)"));
    } else {
      c.fillStyle = pressed
        ? (theme.secondaryPressed || "rgba(14,124,123,0.10)")
        : (theme.secondaryFill || "rgba(255,255,255,0.92)");
    }
    c.fill();
    if (!pressed && hasGradColBtn) {
      draw.fillGradientRect(x, py, w, h,
        isPrimary
          ? ["rgba(255,254,248,0.14)", "rgba(0,0,0,0.06)"]
          : ["rgba(255,254,248,0.28)", "rgba(232,245,242,0.12)"],
        180, r);
    }
    if (w >= 20 && h >= 18) {
      draw.strokeRoundRect(x + 1.5, py + 1.5, w - 3, h - 3, Math.max(0, r - 1.5),
        isPrimary ? "rgba(255,250,234,0.22)" : (theme.surfaceInnerGlow || "rgba(255,254,248,0.88)"), 0.85);
    }
    draw.strokeRoundRect(
      x + 0.5,
      py + 0.5,
      w - 1,
      h - 1,
      Math.max(0, r - 0.5),
      isPrimary
        ? (theme.primaryBorder || "rgba(197,148,54,0.52)")
        : (isGhost
          ? (onGoldPanel ? "rgba(122,82,12,0.46)" : (theme.surfaceBorder || theme.ghostBorder || "rgba(197,148,54,0.34)"))
          : (theme.surfaceBorderTeal || theme.secondaryBorder || "rgba(14,124,123,0.22)")),
      isPrimary ? 1.15 : 1
    );
  }
  draw.text(label, x + w / 2, py + h / 2 + 4.3, {
    size: 12.5,
    weight: "600",
    color: isPrimary
      ? (theme.primaryText || "#ffffff")
      : (isGhost ? (onGoldPanel ? (theme.ritualGoldInk || "#4a2d02") : (theme.ghostText || theme.muted)) : theme.body),
    align: "center",
  });
  c.restore();
  var hitTop = Math.max(clipTop, y);
  var hitBottom = Math.min(clipBottom, y + h);
  if (hitBottom > hitTop) {
    return { x: x, y: hitTop, w: w, h: hitBottom - hitTop };
  }
  return null;
}

function paintGoldDiamond(c, cx, cy, r, color) {
  if (!c || typeof c.beginPath !== "function") return;
  c.save();
  c.fillStyle = color || theme.ritualGold || "#c59436";
  c.beginPath();
  c.moveTo(cx, cy - r);
  c.lineTo(cx + r * 0.78, cy);
  c.lineTo(cx, cy + r);
  c.lineTo(cx - r * 0.78, cy);
  c.closePath();
  c.fill();
  c.restore();
}

/** #41 解析今日/最近活跃角色 id，供图鉴下一步按钮路由（禁止写死列表第一位雅典娜）。 */
function resolvePreferredRoleId(state) {
  if (!state) return "";
  if (state.draw && state.draw.role && state.draw.role.id) return state.draw.role.id;
  if (Array.isArray(state.drawsToday) && state.drawsToday.length) {
    for (var i = state.drawsToday.length - 1; i >= 0; i--) {
      var d = state.drawsToday[i];
      if (d && d.role && d.role.id) return d.role.id;
    }
  }
  if (state.lastRoleId) return state.lastRoleId;
  return "";
}

function paintLockedPortrait(r) {
  fill(r, '#e1e9e6', r.r);
  var c = draw.getCtx(); c.save();
  draw.roundRect(r.x, r.y, r.w, r.h, r.r); c.clip();
  c.fillStyle = '#b9c9c3'; c.beginPath(); c.arc(r.x+r.w/2, r.y+r.h*.32, r.w*.16, 0, Math.PI*2); c.fill();
  c.save(); c.translate(r.x+r.w/2, r.y+r.h*.75); c.scale(r.w*.32, r.h*.25); c.beginPath(); c.arc(0, 0, 1, 0, Math.PI*2); c.fill(); c.restore();
  var lx = r.x+r.w/2, ly = r.y+r.h*.66;
  c.strokeStyle = '#536b61'; c.lineWidth = 2; c.beginPath(); c.arc(lx, ly-5, 6, Math.PI, 0); c.stroke();
  draw.fillRect(lx-9, ly-5, 18, 15, '#536b61');
  c.restore();
}
function renderCollection(vp, state) {
  var W = vp.width || layout.W;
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
      zones.push({ id: "retry-collection", rect: { x: PAD, y: top + 30, w: layout.innerW(vp), h: 70 } });
    }
    return { zones: zones, contentH: layout.contentH(vp) };
  }

  var owned = 0;
  var firstOwnedCard = null;
  var preferredRoleId = resolvePreferredRoleId(state);
  var preferredOwnedCard = null;
  for (var k = 0; k < col.cards.length; k++) {
    if (col.cards[k].owned) {
      owned++;
      if (!firstOwnedCard) firstOwnedCard = col.cards[k];
      if (preferredRoleId && col.cards[k].id === preferredRoleId) {
        preferredOwnedCard = col.cards[k];
      }
    }
  }
  var targetInspectCard = preferredOwnedCard || firstOwnedCard;

  var total = col.cards.length;
  var missing = Math.max(0, total - owned);
  var allCollected = total > 0 && owned >= total;
  var visibleCards = catalog.collectionCards(state);
  // 少量筛选结果用紧凑居中的卡组，不能留下整排空列。
  var filtered = (state.collectionFilter || 'all') !== 'all' || Boolean(state.collectionQuery);
  var gridVp = vp;
  if (filtered && visibleCards.length && visibleCards.length < layout.collectionColumns(vp)) {
    var cols = visibleCards.length;
    var compactW = Math.min(layout.innerW(vp), cols * 200 + (cols - 1) * 12);
    gridVp = Object.assign({}, vp, {width: compactW + PAD * 2, collectionColumns: cols});
  }
  var gridColumns = layout.collectionColumns(gridVp);
  var baseColContentH = visibleCards.length ? layout.collectionContentH(visibleCards.length, gridVp) + 84 : 200;
  var colScrollable = baseColContentH > layout.contentH(vp);
  var colContentH = baseColContentH;
  var sheetOpenBg = Boolean(state && state.selected && state.selected.id);
  // 136 详情打开时上方不再重复画一排小卡，只留详情大卡焦点
  if (sheetOpenBg) return { zones: zones, contentH: colContentH };
  // #40/#97 去重：整页图鉴仅在此处展示唯一一次 x/N 收集进度与进度条
  var progressText = "已收集 " + owned + "/" + total;
  draw.text(progressText, PAD, top + 16, {
    size: 13.5,
    weight: "600",
    color: allCollected ? (theme.ritualGoldDeep || theme.ritualGold || theme.text) : theme.text,
  });
  draw.text(collectionHintText(colScrollable), W - PAD, top + 16, {
    size: 12.5,
    weight: "600",
    color: theme.muted,
    align: "right",
  });

  // Keep the summary fixed while the grid follows the scroll position.
  var scroll = Math.max(0, Math.min(state.scroll || 0, Math.max(0, colContentH - layout.contentH(vp))));
  state.scroll = scroll;
  var filters = [{id:'all', label:'全部'}, {id:'owned', label:'已拥有'}, {id:'missing', label:'未拥有'}, {id:'fusible', label:'可合成'}];
  var filterW = (layout.innerW(vp) - 18) / 4;
  for (var fi = 0; fi < filters.length; fi++) {
    var fr = {x:PAD + fi * (filterW + 6), y:top + 28, w:filterW, h:32};
    var active = (state.collectionFilter || 'all') === filters[fi].id;
    fill(fr, active ? '#0e7c7b' : '#ffffff', 16);
    stroke(fr, 'rgba(14,124,123,.24)', 16, 1);
    draw.text(filters[fi].label, fr.x + fr.w/2, fr.y + 21, {size:12, color:active ? '#ffffff' : theme.text, align:'center'});
    zones.push({id:'collection-filter-' + filters[fi].id, filter:filters[fi].id, rect:fr});
  }
  var searching = Boolean(state.collectionQuery);
  var search = {x:PAD, y:top + 68, w:layout.innerW(vp) - 60, h:36};
  fill(search, '#ffffff', 10); stroke(search, 'rgba(14,124,123,.24)', 10, 1);
  var queryLabel = searching ? state.collectionQuery : '搜索卡名 / 编号';
  draw.text(queryLabel, search.x + 12, search.y + 23, {size:fitSingleLineSize(queryLabel, search.w - 24, 12, 10, '400', false), color:theme.muted});
  zones.push({id:'collection-search', rect:search});
  var clear = {x:W - PAD - 54, y:search.y, w:54, h:36};
  draw.text('重置', clear.x + 27, clear.y + 23, {size:12, color:'#0e7c7b', align:'center'});
  zones.push({id:'collection-clear', rect:clear});
  var listTop = top + 120;
  var listBottom = top + layout.contentH(vp);
  draw.clipRect(0, listTop, W, listBottom - listTop);
  for (var i = 0; i < visibleCards.length; i++) {
    var card = visibleCards[i];
    var r = layout.collectionCardRect(i, gridVp);
    r.x += (W - gridVp.width) / 2;
    r.y += top + 84 - scroll;

    // Do not decode offscreen/locked portraits; scroll clipping also bounds hit zones.
    if (r.y + r.h + 42 <= listTop || r.y >= listBottom) continue;
    if (card.owned) {
      var hasFusionInv = Boolean(state && state.fusion);
      var colCounts = hasFusionInv ? fusion.getRoleCounts(state.fusion, card.id) : card.fusionCounts;
      var colTier = hasFusionInv ? (fusion.displayTierOf(state.fusion, card.id) || 1) : 0;
      if (!colTier) {
        colTier = typeof card.displayTier === "number" && card.displayTier > 0
          ? card.displayTier
          : (typeof card.tier === "number" && card.tier > 0
            ? card.tier
            : (typeof card.level === "number" && card.level > 0 ? card.level : 1));
      }
      roleArt.paint(r, card, { showLevel: true, showBadgeCount: true, caption: false, tier: colTier, counts: colCounts });
    } else {
      paintLockedPortrait(r);
    }
    var anchor = state.collectionAnchor;
    var highlighted = anchor && anchor.roleId === card.id && animation.now() - anchor.at < 4000;
    if (highlighted) stroke({x:r.x-2,y:r.y-2,w:r.w+4,h:r.h+4}, '#c59436', r.r, 2);
    var badgeY = card.owned ? r.y+r.h-25 : r.y+5;
    fill({x:r.x+5,y:badgeY,w:Math.min(r.w-10,72),h:20}, card.owned ? '#eff8f3' : '#e5eeeb', 10);
    draw.text(highlighted ? '刚刚查看' : card.owned ? '已拥有 ✓' : '未拥有 · 锁定', r.x + 10, badgeY+14, {size:Math.min(10,r.w/8.5),color:card.owned ? '#176344' : '#425b54'});
    draw.text(card.name || card.id, r.x + r.w / 2, r.y + r.h + 18, {
      size: fitSingleLineSize(card.name || card.id, r.w, 13, gridColumns > 2 ? 7.5 : 10, "600", true),
      weight: "600", serif: true, color: theme.text, align: "center",
    });
    var caption = gridColumns > 2 ? '希腊神话 · 第一弹' : "希腊神话 · 第一弹 · " + (card.owned ? "已拥有" : "未拥有");
    draw.text(caption, r.x + r.w / 2, r.y + r.h + 34, {
      size: 10.5, color: theme.muted, align: "center",
    });
    // Invisible parts of cards must not capture clicks on the summary or navigation.
    var hitTop = Math.max(listTop, r.y);
    var hitBottom = Math.min(listBottom, r.y + r.h + 42);
    if (hitBottom > hitTop) {
      zones.push({ id: "card", card: card, rect: { x: r.x, y: hitTop, w: r.w, h: hitBottom - hitTop }, radius: r.r });
    }
  }

  if (!visibleCards.length) {
    var fusibleEmpty = state.collectionFilter === 'fusible' && !state.collectionQuery;
    draw.text(fusibleEmpty ? '暂时没有可合成的卡牌' : '没有匹配的卡牌', W / 2, listTop + 42, {size:14, color:theme.muted, align:'center'});
    if (fusibleEmpty) {
      draw.text('同角色 2 张普卡合成彩光，2 张彩光合成特效', W / 2, listTop + 69,
        {size:fitSingleLineSize('同角色 2 张普卡合成彩光，2 张彩光合成特效', W-PAD*2, 12, 10, '400', false),color:theme.muted,align:'center'});
      var emptyAction = {x:W/2-90,y:listTop+90,w:180,h:36};
      fill(emptyAction, '#0e7c7b', 18);
      draw.text('查看合成材料 ›',W/2,emptyAction.y+24,{size:13,color:'#ffffff',align:'center'});
      zones.push({id:'collection-empty-fusion',rect:emptyAction});
      var allAction = {x:W/2-90,y:listTop+138,w:180,h:32};
      draw.text('查看全部卡牌',W/2,allAction.y+21,{size:12,color:'#0e7c7b',align:'center'});
      zones.push({id:'collection-filter-all',filter:'all',rect:allAction});
    }
  }
  draw.restore();

  return { zones: zones, contentH: colContentH };
}


/* ==================== 合成（独立模块） ==================== */
/** 合成页一屏讲清：选卡 -> 大卡焦点 -> 库存/还差几张 -> 档位选择与合成按钮。长卡名完整不截断。 */
function renderFusion(vp, state) {
  var wide = vp.width >= env.WIDE_LAYOUT_MIN_WIDTH;
  var ws = wide ? layout.workspace(vp) : null;
  var W = ws ? ws.laneW : layout.W, originX = ws ? ws.x : 0;
  var zones = [];
  var top = layout.contentTop(vp);
  var col = state.collection || { cards: [], loading: true };
  if (col.loading || col.error || !col.cards.length) {
    draw.text(col.error ? "合成没加载出来，点这儿重试" : "数库存呢，稍等…", originX + W / 2, top + 60, {
      size: 14, color: col.error ? theme.bodyBright : theme.muted, align: "center",
    });
    if (col.error) zones.push({ id: "retry-collection", rect: { x: PAD, y: top + 30, w: layout.innerW(), h: 70 } });
    return { zones: zones, contentH: layout.contentH(vp) };
  }
  var selection = catalog.fusionSelection(state);
  var cards = selection.cards, sel = selection.card;
  var availH = layout.contentH(vp);
  var compact = !wide && availH < 380;
  var compactCardH = Math.max(60, Math.min(144, availH - 198));
  var compactTextLeft = PAD + 44 + Math.round(compactCardH * 2 / 3) + 12;
  var compactTextW = W - PAD - 44 - compactTextLeft;
  var compactTextX = compactTextLeft + compactTextW / 2;
  var scroll = state.scroll || 0;
  var y = top - scroll;
  {
    // 所有目录统一使用箭头与序号，卡数不再切回旧 chips 布局。
    var selectedIndex = selection.index;
    var arrowW = 34, selectorH = 44;
    var prevCard = cards[selectedIndex - 1];
    var nextCard = cards[selectedIndex + 1];
    var arrows = [{x: originX + PAD, label: "‹", card: prevCard}, {x: originX + W - PAD - arrowW, label: "›", card: nextCard}];
    for (var ai = 0; ai < arrows.length; ai++) {
      var arrow = arrows[ai];
      fill({x: arrow.x, y: y + 5, w: arrowW, h: 34}, "#ffffff", 17);
      stroke({x: arrow.x + .5, y: y + 5.5, w: arrowW - 1, h: 33}, "rgba(14,42,46,0.18)", 16.5, 1);
      draw.text(arrow.label, arrow.x + arrowW / 2, y + 28, {
        size: 24, color: arrow.card ? theme.text : theme.muted, alpha: arrow.card ? 1 : .65, align: "center",
      });
      if (arrow.card && y + selectorH > top && y < top + layout.contentH(vp)) {
        zones.push({id: "fusion-select", roleId: arrow.card.id, rect: {x: arrow.x, y: y, w: arrowW, h: selectorH}, radius: 17});
      }
    }
    draw.text(compact ? sel.name : "希腊神话 · 第一弹", compact ? compactTextX : originX + W / 2, y + 18, {
      size: compact ? fitSingleLineSize(sel.name, compactTextW, 13, 11, '600', true) : 13,
      weight: "600", serif: true, color: theme.text, align: "center",
    });
    draw.text((selectedIndex + 1) + " / " + cards.length + (selectedIndex === 0 ? " · 第一张" : selectedIndex === cards.length - 1 ? " · 最后一张" : ""), compact ? compactTextX : originX + W / 2, y + 36, {
      size: 12, color: theme.muted, align: "center",
    });
    if (compact) {
      draw.text(sel.owned ? "已拥有 · 左右滑动切卡" : "未拥有", compactTextX, y + 54, {size:12,color:theme.body,align:'center'});
      if (!sel.owned && compactCardH >= 96) draw.text("抽到后累计材料", compactTextX, y + 74, {size:12,color:theme.muted,align:'center'});
    }
    if (!compact) y += selectorH + 14;
  }
  var fInfo = resolveSheetFusion(state, sel);
  // #221/#226：短屏把缩略图与完整卡名并排，首屏留足材料面板与抽卡入口。
  var cardH = wide ? Math.max(120, Math.min(600, availH - 126, (W - 88) * 1.5))
    : (compact ? compactCardH : Math.max(60, Math.min(300, availH - 328)));
  var cardW = Math.round(cardH * 2 / 3);
  var cardRect = { x: originX + (compact ? PAD + 44 : Math.round((W - cardW) / 2)) + (state.fusionSwipeOffset || 0), y: y, w: cardW, h: cardH, r: compact ? 6 : 16 };
  // #223：留白与面板标题都能拖；箭头、档位和合成按钮优先命中。
  var swipeTop = top, swipeBottom = top + availH;
  if (swipeBottom > swipeTop) zones.unshift({id: 'fusion-swipe', roleId: sel.id,
    cardWidth: cardW, rect: {x: originX, y: swipeTop, w: W, h: swipeBottom - swipeTop}});
  if (sel.owned) {
    roleArt.paint(cardRect, sel, { showLevel: true, showBadgeCount: false, caption: false, tier: fInfo.displayTier || 1, counts: fInfo.counts });
  } else {
    cardback.paint(cardRect.x, cardRect.y, cardRect.w, cardRect.h, cardRect.r);
  }
  var hitTop = Math.max(top, cardRect.y), hitBottom = Math.min(top + availH, cardRect.y + cardRect.h);
  if (hitBottom > hitTop) zones.push({id: "fusion-card", roleId: sel.id, rect: {x: cardRect.x, y: hitTop, w: cardW, h: hitBottom - hitTop}});
  y += cardH + (compact ? 8 : 24);
  if (!compact) {
    draw.text(sel.name || "", originX + W / 2, y, {
      size: fitSingleLineSize(sel.name || "", layout.innerW(), 17, 12, "600", true),
      weight: "600", serif: true, color: theme.text, align: "center",
    });
    draw.text(sel.owned ? "已拥有 · 左右滑动切卡" : "未拥有 · 抽到后累计材料", originX + W / 2, y + 18, {size: 12, color: theme.muted, align: "center"});
    y += 30;
  }
  var panelH = compact ? 174 : 200;
  if (wide) y = top + Math.max(16, (availH - panelH) / 2);
  var panelZones = paintSheetFusionPanel(draw.getCtx(), y, panelH, fInfo, top, top + availH, {
    interactiveTiers: true, tierZoneId: "fusion-tier", onDark: false, compact: compact,
    x: wide ? originX + W + 24 : PAD, width: wide ? W : layout.innerW(),
    recovery: materialRecovery(state),
  });
  for (var zi = 0; zi < panelZones.length; zi++) zones.push(panelZones[zi]);
  var contentH = (y + panelH + 16) - (top - scroll);
  return { zones: zones, contentH: Math.max(layout.contentH(vp), contentH) };
}

function collectionHintText(scrollable, desktop) {
  if (!scrollable) return "点开卡片看详情";
  var isDesktop = typeof desktop === "boolean"
    ? desktop
    : (typeof env.inputMode === "function" && env.inputMode() === "desktop");
  return isDesktop ? "滚轮浏览图鉴 · 点开看详情" : "往下划浏览图鉴 · 点开看详情";
}

/* ==================== 详情弹层 ==================== */

/** Interactive holo appreciation card inside the detail sheet. */
var SHEET_CARD_W = 200, SHEET_CARD_H = 300;
var sheetHolo = holoCard.createHoloState();
var sheetMaterial = holoCard.createRenderer({width: SHEET_CARD_W, height: SHEET_CARD_H});
var sheetParallax = parallaxCard.createRenderer({width: SHEET_CARD_W, height: SHEET_CARD_H, radius: 18});
var sheetProjector = typeof todayCard.createProjector === "function" ? todayCard.createProjector() : null;
var sheetAthenaSurface = athenaFx.createRenderer();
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
var SHEET_DRAG_DEADZONE = 5;
var SHEET_DRAG_PITCH_MAX_DEG = 22;
var SHEET_DRAG_PITCH_MAX = SHEET_DRAG_PITCH_MAX_DEG * Math.PI / 180;
var SHEET_RETURN_MS = pack.PACK_FLIP_MS;
var sheetYaw = 0;
var sheetPitch = 0;
var sheetPitchAnim = null;
var sheetDragPoseActive = false;
var sheetFlipLastP = 0;
var sheetFlipState = pack.createFlipState();
var sheetBack = null, sheetBackKey = "", sheetBackDpr = 0, sheetBackImage = null;
var storyLayoutCache = { key: "", data: null };
var VIEWER_SHADOW_STOPS = [[0, "rgba(18,15,22,.13)"], [0.55, "rgba(18,15,22,.06)"], [1, "rgba(18,15,22,0)"]];
var viewerOpen = false;
var viewerItems = [];
var viewerIndex = 0;
var viewerSwipeOffsetX = 0;
var viewerSwipeRebound = null;
var VIEWER_SWIPE_REBOUND_MS = 180;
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
        border: "rgba(180,174,162,0.32)", borderWidth: 1,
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

function softClampUnit(u) {
  if (!isFinite(u) || u === 0) return 0;
  return u / Math.sqrt(1 + u * u);
}

/** 复用 pack.js 共享拖翻状态机，推进详情卡 3D 翻面与纵向倾斜回正进度。 */
function sheetFlipProgressNow(time) {
  var t = time == null ? animation.now() : time;
  return pack.sampleFlip(sheetFlipState, t, sheetFlipState.flipMs || SHEET_RETURN_MS, sheetReducedMotion());
}

function isSheetFlipAnimating(time) {
  var t = time == null ? animation.now() : time;
  return pack.isFlipAnimating(sheetFlipState, t, sheetFlipState.flipMs || SHEET_RETURN_MS, sheetReducedMotion());
}

function isSheetPitchAnimating(time) {
  if (!sheetPitchAnim || !sheetPitchAnim.active || sheetReducedMotion()) return false;
  var ms = sheetPitchAnim.ms || SHEET_RETURN_MS;
  if (!(ms > 0)) return false;
  var t = time == null ? animation.now() : time;
  return t - sheetPitchAnim.at < ms;
}

function startSheetPitchReturn(now, durationMs) {
  var ms = durationMs != null ? durationMs : (sheetReducedMotion() ? 0 : SHEET_RETURN_MS);
  if (!(ms > 0) || Math.abs(sheetPitch) <= 0.0005) {
    sheetPitch = 0;
    sheetPitchAnim = null;
    return;
  }
  sheetPitchAnim = {
    active: true,
    from: sheetPitch,
    at: now == null ? animation.now() : now,
    ms: ms,
  };
}

function sheetSample(time) {
  var t = time == null ? animation.now() : time;
  if (viewerSwipeRebound) {
    var vpSwipe = animation.progress(viewerSwipeRebound.at, viewerSwipeRebound.ms, t);
    var vkSwipe = 1 - animation.easing.outCubic(vpSwipe);
    viewerSwipeOffsetX = viewerSwipeRebound.from * vkSwipe;
    if (vpSwipe >= 1) {
      viewerSwipeOffsetX = 0;
      viewerSwipeRebound = null;
    }
  }
  var p = sheetFlipProgressNow(t);
  sheetFlipLastP = p;
  sheetYaw = pack.flipYawOf(sheetFlipState, p);
  if (sheetFlipState.flipAnimating && !isSheetFlipAnimating(t)) {
    var settled = sheetFlipState.flipTo ? 1 : 0;
    sheetFlipState.flipAnimating = false;
    sheetFlipState.flipAt = 0;
    sheetFlipState.flipFrom = settled;
    sheetFlipState.flipTo = settled;
    sheetFlipState.flipBase = settled;
    sheetFlipState.flipDir = 1;
    sheetFlipLastP = settled;
    sheetYaw = settled ? Math.PI : 0;
  }
  if (sheetPitchAnim && sheetPitchAnim.active) {
    if (sheetReducedMotion() || !(sheetPitchAnim.ms > 0) || !isSheetPitchAnimating(t)) {
      sheetPitch = 0;
      sheetPitchAnim = null;
    } else {
      sheetPitch = animation.tween(sheetPitchAnim.from, 0, sheetPitchAnim.at, sheetPitchAnim.ms, "outCubic", t);
    }
  }
  if (
    sheetDragPoseActive &&
    !sheetGesture &&
    !sheetFlipState.flipAnimating &&
    !(sheetPitchAnim && sheetPitchAnim.active) &&
    !holoCard.busy(sheetHolo)
  ) {
    sheetDragPoseActive = false;
  }
}

function sheetSnapFlipToTarget() {
  var t = animation.now();
  var p = sheetFlipProgressNow(t);
  var settled = sheetFlipState.flipP != null
    ? (sheetFlipState.flipDragFrom === 0 ? (p > 0.5 ? 1 : 0) : (p < 0.5 ? 0 : 1))
    : (sheetFlipState.flipTo ? 1 : 0);
  sheetFlipState.flipP = null;
  sheetFlipState.flipDragFrom = null;
  sheetFlipState.flipAnimating = false;
  sheetFlipState.flipAt = 0;
  sheetFlipState.flipFrom = settled;
  sheetFlipState.flipTo = settled;
  sheetFlipState.flipBase = settled;
  sheetFlipState.flipDir = 1;
  sheetFlipLastP = settled;
  sheetYaw = settled ? Math.PI : 0;
  sheetPitch = 0;
  sheetPitchAnim = null;
  sheetDragPoseActive = false;
}

function sheetFlip() {
  var now = animation.now();
  if (isSheetFlipAnimating(now) || sheetFlipState.flipP != null) return;
  sheetDeviceTilt = false;
  sheetDragPoseActive = false;
  sheetPitch = 0;
  sheetPitchAnim = null;
  holoCard.release(sheetHolo);
  var cur = sheetFlipProgressNow(now);
  var from = cur >= 0.5 ? 1 : 0;
  var to = from ? 0 : 1;
  var ms = sheetReducedMotion() ? 0 : SHEET_TURN_MS;
  sheetFlipState.flipP = null;
  sheetFlipState.flipDragFrom = null;
  sheetFlipState.flipBase = from;
  sheetFlipState.flipDir = 1;
  sheetFlipState.flipFrom = cur;
  sheetFlipState.flipTo = to;
  sheetFlipState.flipMs = ms;
  sheetFlipState.flipAt = ms > 0 ? now : 0;
  sheetFlipState.flipAnimating = ms > 0;
  sheetSample(now);
}

/** Draw fn(x, y) with the card's width/height squashed by 3D tilt/flip (fallback when no offscreen canvas exists). */
function sheetDrawSquashed(c, card, squash, scaleY, fn) {
  var sy = typeof scaleY === "number" ? scaleY : 1;
  var drawFn = typeof scaleY === "function" ? scaleY : fn;
  if (squash > 0.995 && sy > 0.995) { drawFn(card.x, card.y); return; }
  var sx = Math.max(squash, 0.02);
  var clampedSy = Math.max(sy, 0.5);
  c.save();
  c.translate(card.x + card.w / 2, card.y + card.h / 2);
  c.scale(sx, clampedSy);
  drawFn(-card.w / 2, -card.h / 2);
  c.restore();
}

function sheetCardRectNow() {
  if (sheetCardRectLast) return sheetCardRectLast;
  try { return layout.sheetCardRect(env.viewport()); } catch (e) { return null; }
}

function sheetHoloPoint(x, y, clampOutside) {
  var r = sheetCardRectNow();
  if (!r || !r.w || !r.h) return null;
  if (!clampOutside && (x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h)) return null;
  var nx = (x - (r.x + r.w / 2)) / (r.w / 2);
  var ny = (y - (r.y + r.h / 2)) / (r.h / 2);
  if (clampOutside) {
    if (nx < -1) nx = -1; else if (nx > 1) nx = 1;
    if (ny < -1) ny = -1; else if (ny > 1) ny = 1;
  }
  return {nx: nx, ny: ny};
}

function isViewerCardLocked(card) {
  if (!card || !card.id) return true;
  return card.owned === false;
}

function sheetSelKeyOf(sel) {
  if (!sel || !sel.id) return "";
  return sel.id + ":" + (sel.owned === false ? "0" : "1");
}

function sheetEffRoleIdOf(sel) {
  if (isViewerCardLocked(sel)) return "";
  return sel.id || "";
}

function ownedViewerCards(state, fallbackSel) {
  var list = [];
  var seen = Object.create(null);
  var rawCards = state && state.collection && Array.isArray(state.collection.cards)
    ? (state.tab === 'collection' ? catalog.collectionCards(state) : state.collection.cards)
    : [];
  for (var i = 0; i < rawCards.length; i++) {
    var c = rawCards[i];
    if (!c || !c.id || c.owned !== true || seen[c.id]) continue;
    seen[c.id] = true;
    list.push(c);
  }
  if (fallbackSel && fallbackSel.id && !isViewerCardLocked(fallbackSel) && !seen[fallbackSel.id]) {
    list.unshift(fallbackSel);
  }
  return list;
}

function viewerLayout(vp) {
  var v = vp || env.viewport();
  var W = v.width || layout.W;
  var PAD = W >= env.WIDE_LAYOUT_MIN_WIDTH ? Math.max(32,(W-1120)/2) : layout.PAD;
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
  var selectorH = 34;
  var selectorY = hintY - 14 - selectorH;
  var tierSelector = layout.tierSelectorRects(PAD, selectorY, W - PAD * 2, selectorH);

  var availTop = close.y + close.h + 14;
  var availBottom = hintY - 16;
  var availH = Math.max(150, availBottom - availTop);
  // #131 详情大图左右切换箭头严格在安全区内且与卡面保持 >=8px 净空，不压卡、不贴边
  var safeL = Math.max(10, v.safeLeft || 0, W>=env.WIDE_LAYOUT_MIN_WIDTH ? PAD : 0);
  var safeR = Math.max(10, v.safeRight || 0, W>=env.WIDE_LAYOUT_MIN_WIDTH ? PAD : 0);
  var arrowW = 32, arrowH = 38, arrowGap = 8;
  var maxW = Math.min(W >= env.WIDE_LAYOUT_MIN_WIDTH ? 480 : 272, Math.max(160, W - 2 * (Math.max(safeL, safeR) + arrowW + arrowGap)));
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
  var arrowY = Math.round(card.y + card.h / 2 - arrowH / 2);
  var prevEnd = card.x - arrowGap;
  var prevX = Math.round((safeL + prevEnd - arrowW) / 2);
  if (prevX + arrowW > prevEnd) prevX = Math.floor(prevEnd - arrowW);
  if (prevX < safeL) prevX = safeL;
  var nextStart = card.x + card.w + arrowGap;
  var nextEnd = W - safeR;
  var nextX = Math.round((nextStart + nextEnd - arrowW) / 2);
  if (nextX < nextStart) nextX = Math.ceil(nextStart);
  if (nextX + arrowW > nextEnd) nextX = nextEnd - arrowW;
  var prev = {
    x: prevX,
    y: arrowY,
    w: arrowW,
    h: arrowH,
    r: arrowW / 2,
  };
  var next = {
    x: nextX,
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
    tierSelector: tierSelector,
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
  viewerSwipeRebound = null;
  viewerCardRectLast = null;
  viewerGesture = null;
  viewerOriginId = "";
  viewerOriginScroll = 0;
}

function resetSheetCardForViewerSwitch(card) {
  viewerSwipeOffsetX = 0;
  viewerSwipeRebound = null;
  viewerGesture = null;
  sheetDeviceTilt = false;
  sheetParallaxActive = false;
  sheetAllowParallax = false;
  sheetAthenaFxActive = false;
  holoCard.reset(sheetHolo);
  sheetMaterial.release(); sheetAthenaSurface.release();
  sheetParallax.release();
  sheetFace = null; sheetFaceKey = ""; sheetFaceDpr = 0;
  sheetYaw = 0; sheetPitch = 0; sheetPitchAnim = null; sheetDragPoseActive = false; sheetFlipLastP = 0; pack.resetFlipState(sheetFlipState);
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
    var effId = sel ? sheetEffRoleIdOf(sel) : sheetRoleKey;
    var locked = sel ? isViewerCardLocked(sel) : sheetLocked;
    if (locked || !effId) return false;
    if (viewerOpen) return true;
    var items = ownedViewerCards(st, sel);
    if (!items.length && sel && !isViewerCardLocked(sel)) items = [sel];
    var targetId = (sel && sel.id) || effId;
    var idx = 0;
    for (var i = 0; i < items.length; i++) {
      if (items[i] && items[i].id === targetId) {
        idx = i;
        break;
      }
    }
    if (sel) {
      sheetRoleKey = effId;
      sheetSelKey = sheetSelKeyOf(sel);
      sheetLocked = false;
    }
    viewerLastState = st || viewerLastState;
    viewerItems = items;
    viewerIndex = idx;
    viewerOriginId = (items[idx] && items[idx].id) || targetId || "";
    viewerOriginScroll = (st && typeof st.sheetScroll === "number") ? st.sheetScroll : 0;
    viewerOpen = true;
    viewerSwipeOffsetX = 0;
    viewerGesture = null;
    sheetGesture = null;
    sheetDeviceTilt = false;
    // 打开全屏欣赏时将详情卡可能残留的拖翻回弹归整，隔离全屏欣赏手势
    sheetSnapFlipToTarget();
    holoCard.release(sheetHolo);
    return true;
  },
  close: function () {
    if (!viewerOpen) return false;
    resetCardViewerState();
    sheetYaw = 0;
    sheetPitch = 0;
    sheetPitchAnim = null;
    sheetDragPoseActive = false;
    sheetFlipLastP = 0;
    pack.resetFlipState(sheetFlipState);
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
    if (!viewerOpen || sheetLocked || isSheetFlipAnimating(animation.now())) return false;
    sheetFlip();
    return true;
  },
  setSwipeOffset: function (dx) {
    if (!viewerOpen) return;
    viewerSwipeRebound = null;
    var n = Number(dx);
    viewerSwipeOffsetX = isFinite(n) ? Math.max(-150, Math.min(150, n)) : 0;
  },
  clearSwipeOffset: function () {
    viewerSwipeRebound = null;
    viewerSwipeOffsetX = 0;
  },
  reboundSwipeOffset: function () {
    if (!viewerOpen || Math.abs(viewerSwipeOffsetX) <= 0.5 || sheetReducedMotion()) {
      viewerSwipeRebound = null;
      viewerSwipeOffsetX = 0;
      return false;
    }
    viewerSwipeRebound = { from: viewerSwipeOffsetX, at: animation.now(), ms: VIEWER_SWIPE_REBOUND_MS };
    return true;
  },
  begin: function (x, y) {
    if (!viewerOpen || sheetLocked || isSheetFlipAnimating(animation.now())) return false;
    var p = viewerHoloPoint(x, y, false);
    if (!p) return false;
    sheetDeviceTilt = false;
    viewerGesture = { active: true, at: animation.now() };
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
    tapped = Boolean(tapped && todayCard.isTapRelease(viewerGesture.at));
    viewerGesture = null;
    holoCard.release(sheetHolo);
    if (tapped && !cancelled && !sheetLocked && !isSheetFlipAnimating(animation.now())) sheetFlip();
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
    viewerSwipeRebound = null;
    sheetDeviceTilt = false;
    holoCard.reset(sheetHolo);
    sheetSnapFlipToTarget();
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
      glareAlpha: base.glareAlpha,
      athenaFx: base.athenaFx,
      parallax: base.parallax,
      level: base.level,
      tier: base.tier,
      swipeOffsetX: viewerSwipeOffsetX,
      dragging: Boolean(viewerGesture),
      busy: Boolean(base.busy || viewerSwipeRebound),
    };
  },
};

function sheetGlareAlphaNow(back, flipping) {
  if (sheetLocked || (!back && sheetRoleLevel >= 2)) return 0;
  var tilt = Math.min(1, Math.sqrt(sheetHolo.nx * sheetHolo.nx + sheetHolo.ny * sheetHolo.ny));
  return todayCard.plainGlareAlpha(Boolean(sheetGesture || viewerGesture), tilt, holoCard.busy(sheetHolo), back, flipping);
}
var sheetHoloController = {
  begin: function (x, y) {
    if (viewerOpen || sheetLocked) return false;
    var r = sheetCardRectNow();
    var p = sheetHoloPoint(x, y, false);
    if (!p || !r) return false;
    sheetDeviceTilt = false;
    // 允许在拖翻/倾斜回正中途重新按住接管，手感与卡包一致且不阻塞紧随其后的轻点
    sheetSample(animation.now());
    sheetGesture = {
      active: true,
      at: animation.now(),
      startX: x,
      startY: y,
      cardW: r.w,
      cardH: r.h,
      startPitch: sheetPitch,
      engaged: false,
    };
    holoCard.setTarget(sheetHolo, p.nx, p.ny);
    return true;
  },
  move: function (x, y) {
    if (!sheetGesture) return;
    var r = sheetCardRectNow();
    var spanW = (r && r.w) || sheetGesture.cardW || SHEET_CARD_W;
    var spanH = (r && r.h) || sheetGesture.cardH || SHEET_CARD_H;
    var dx = x - sheetGesture.startX;
    var dy = y - sheetGesture.startY;
    var now = animation.now();
    if (!sheetGesture.engaged) {
      if (Math.abs(dx) > SHEET_DRAG_DEADZONE || Math.abs(dy) > SHEET_DRAG_DEADZONE) {
        pack.beginDragFlip(sheetFlipState, now, sheetFlipState.flipMs || SHEET_RETURN_MS, sheetReducedMotion());
        sheetPitchAnim = null;
        sheetGesture.engaged = true;
        sheetDragPoseActive = true;
      }
    }
    if (sheetGesture.engaged) {
      pack.updateDragFlip(sheetFlipState, dx, spanW);
      var normY = softClampUnit(dy / Math.max(1, spanH * 0.38));
      var nextPitch = sheetGesture.startPitch - normY * SHEET_DRAG_PITCH_MAX;
      if (nextPitch > SHEET_DRAG_PITCH_MAX) nextPitch = SHEET_DRAG_PITCH_MAX;
      else if (nextPitch < -SHEET_DRAG_PITCH_MAX) nextPitch = -SHEET_DRAG_PITCH_MAX;
      sheetPitch = nextPitch;
      sheetSample(now);
      var dragNx = Math.max(-1, Math.min(1, dx / Math.max(1, spanW * 0.45)));
      var dragNy = Math.max(-1, Math.min(1, normY));
      holoCard.setTarget(sheetHolo, dragNx, dragNy);
      return;
    }
    var p = sheetHoloPoint(x, y, true);
    if (p) holoCard.setTarget(sheetHolo, p.nx, p.ny);
  },
  end: function (cancelled, tapped) {
    if (!sheetGesture) return;
    tapped = Boolean(tapped && todayCard.isTapRelease(sheetGesture.at));
    var wasEngaged = sheetGesture.engaged;
    sheetGesture = null;
    holoCard.release(sheetHolo);
    if (wasEngaged) {
      var now = animation.now();
      var dur = sheetReducedMotion() ? 0 : SHEET_RETURN_MS;
      var res = pack.endDragFlip(sheetFlipState, now, {
        cancel: Boolean(cancelled),
        durationMs: dur,
      });
      startSheetPitchReturn(now, dur);
      sheetSample(now);
      if (res.flipped && !cancelled) sfx.play("flip");
      return;
    }
    // 点击策略：未越过拖动死区的轻点进入全屏大图欣赏（欣赏页内支持点按翻面与左右滑切卡）
    if (tapped && !cancelled && !sheetLocked) {
      sheetSnapFlipToTarget();
      cardViewerController.open();
      return;
    }
    if (Math.abs(sheetPitch) > 0.0005) {
      var now2 = animation.now();
      startSheetPitchReturn(now2, sheetReducedMotion() ? 0 : SHEET_RETURN_MS);
      sheetSample(now2);
    }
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
    sheetSnapFlipToTarget();
  },
  hover: function (x, y) {
    if (viewerOpen) return cardViewerController.hover(x, y);
    if (sheetGesture) return false;
    if (!sheetFlipState.flipAnimating && !(sheetPitchAnim && sheetPitchAnim.active)) {
      sheetDragPoseActive = false;
    }
    var p = sheetHoloPoint(x, y, false);
    if (!p) return holoCard.release(sheetHolo);
    return holoCard.setTarget(sheetHolo, p.nx, p.ny);
  },
  leave: function () {
    if (viewerOpen) return cardViewerController.leave();
    if (sheetGesture) return false;
    return holoCard.release(sheetHolo);
  },
  setTilt: function (nx, ny) {
    var now = animation.now();
    if (sheetGesture || viewerGesture || isSheetFlipAnimating(now) || isSheetPitchAnimating(now) || Math.cos(sheetYaw) < 0 || roleVideo.isActive()) return false;
    if (!sheetAllowParallax || !sheetRoleKey || !parallaxCard.hasRole({id: sheetRoleKey})) return false;
    sheetDragPoseActive = false;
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
    var flipP = sheetFlipState.flipP != null ? sheetFlipState.flipP : sheetFlipLastP;
    var isFlipping = Boolean(sheetFlipState.flipAnimating);
    var isPitchAnimating = Boolean(sheetPitchAnim && sheetPitchAnim.active);
    var isDragFlipping = Boolean(sheetGesture && sheetGesture.engaged);
    var isBack = Math.cos(sheetYaw) < 0;
    var hasPar = Boolean(sheetAllowParallax && sheetRoleKey && parallaxCard.hasRole({id: sheetRoleKey}));
    var pReady = Boolean(hasPar && typeof assets.peekParallax === "function" && assets.peekParallax(sheetRoleKey));
    var pActive = Boolean(pReady && !isBack && !roleVideo.isActive());
    var r = viewerOpen ? (viewerCardRectLast || sheetCardRectNow()) : sheetCardRectNow();
    var pOff = parallaxCard.computeOffsets(pActive ? sheetHolo.nx : 0, pActive ? sheetHolo.ny : 0, r ? r.w : SHEET_CARD_W, r ? r.h : SHEET_CARD_H);
    var fxBusy = Boolean(sheetAthenaFxActive && !isBack && !sheetLocked && !sheetReducedMotion() && !roleVideo.isActive());
    var useFreePose = !viewerOpen && Boolean(sheetDragPoseActive || isDragFlipping || isFlipping || isPitchAnimating);
    var effPitch = (useFreePose ? sheetPitch : (sheetHolo.tiltX * Math.PI / 180)) || 0;
    return {nx: sheetHolo.nx, ny: sheetHolo.ny, holoOpacity: sheetHolo.holoOpacity,
      holoAngle: sheetHolo.holoAngle, active: sheetHolo.target.active, level: sheetRoleLevel, tier: sheetRoleLevel,
      holoMaterial: Boolean(!isBack && !sheetLocked && sheetRoleLevel >= 2),
      glareAlpha: sheetGlareAlphaNow(isBack, isFlipping),
      athenaFx: Boolean(sheetAthenaFxActive && !isBack),
      dragging: Boolean(sheetGesture || viewerGesture),
      dragFlipping: isDragFlipping,
      flipP: flipP,
      busy: holoCard.busy(sheetHolo) || isFlipping || isPitchAnimating || isDragFlipping || fxBusy,
      back: isBack, yaw: sheetYaw || 0, pitch: effPitch,
      rx: (effPitch * 180 / Math.PI) || 0, ry: (sheetYaw * 180 / Math.PI) || 0,
      flipping: isFlipping,
      returning: Boolean(isFlipping || isPitchAnimating),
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
    sheetMaterial.release(); sheetAthenaSurface.release();
    sheetParallax.release();
    sheetFace = null; sheetFaceKey = ""; sheetFaceDpr = 0;
    sheetYaw = 0; sheetPitch = 0; sheetPitchAnim = null; sheetDragPoseActive = false;
    sheetFlipLastP = 0; pack.resetFlipState(sheetFlipState);
    sheetBack = null; sheetBackKey = ""; sheetBackDpr = 0; sheetBackImage = null;
  },
};

var sheetCache = null;
assets.onLoad(function () {
  if (sheetCache) sheetCache.key = "";
  sheetFace = null;
  sheetBack = null;
  sheetBackImage = null;
  if (sheetRoleKey) sheetMaterial.release(); sheetAthenaSurface.release();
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

/** 根据当前选中卡与状态解析各卡自己的故事解锁态。 */
function resolveSheetStory(state) {
  var sel = state && state.selected;
  if (!sel || !sel.id || typeof story.storyUnlockState !== "function") return null;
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
    ? "完整故事 · 共 " + unlock.totalCount + " 章" + (unlock.totalSections > unlock.totalCount ? "+尾声" : "")
    : "未解锁 · 抽到" + unlock.unlockName + "后解锁全文（" + unlock.progressText + "）";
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

function paintStoryBlocks(c, storyLayout, originY, bodyTop, bodyBottom, onDark, bounds) {
  if (!storyLayout || !storyLayout.blocks || !storyLayout.blocks.length) return [];
  var blocks = storyLayout.blocks;
  var x = bounds ? bounds.x : PAD;
  var maxW = bounds ? bounds.w : W - PAD * 2;
  var zones = [];
  var dark = Boolean(onDark);
  var lineCol = dark ? "rgba(238,200,112,0.28)" : theme.line;
  var titleCol = dark ? (theme.stageGoldText || "#ffe69e") : theme.text;
  var subCol = dark ? (theme.stageMutedText || "#cde2e0") : theme.muted;
  var accentCol = dark ? (theme.stageKickerText || "#f5d88a") : theme.gold;
  var bodyCol = dark ? (theme.stageBodyText || "#f5f3ec") : theme.body;

  for (var i = 0; i < blocks.length; i++) {
    var b = blocks[i];
    var topY = originY + b.y;
    var botY = topY + b.h;
    // 严格视口裁剪：完全在可见区外直接跳过，长文滚动只画屏幕内条目
    if (botY < bodyTop - 4 || topY > bodyBottom + 4) continue;

    if (b.kind === "storyHeader") {
      draw.fillRect(x, topY, maxW, 1, lineCol);
      draw.text(b.title, x, topY + 26, {
        size: 18,
        weight: "600",
        serif: true,
        color: titleCol,
      });
      if (b.subtitle) {
        draw.text(b.subtitle, x, topY + 44, {
          size: 12,
          weight: "500",
          color: subCol,
        });
      }
      draw.text(b.statusText, x, topY + 62, {
        size: 12,
        weight: "600",
        color: b.allUnlocked ? accentCol : subCol,
      });
      draw.fillRect(x, topY + 72, maxW, 1, lineCol);
    } else if (b.kind === "chapterTitle") {
      fill({ x: x, y: topY + 3, w: 3, h: 16, r: 1.5 }, accentCol, 1.5);
      for (var ti = 0; ti < b.lines.length; ti++) {
        var ly = topY + 17 + ti * b.lineH;
        if (ly >= bodyTop - b.lineH && ly <= bodyBottom + b.lineH) {
          draw.text(b.lines[ti], x + 10, ly, {
            size: b.size,
            weight: "600",
            serif: true,
            color: titleCol,
          });
        }
      }
    } else if (b.kind === "paragraph") {
      for (var li = 0; li < b.lines.length; li++) {
        var py = topY + 15 + li * b.lineH;
        if (py < bodyTop - b.lineH || py > bodyBottom + b.lineH) continue;
        draw.text(b.lines[li], x, py, {
          size: b.size,
          color: bodyCol,
        });
      }
    } else if (b.kind === "lockedChapter") {
      fill({ x: x, y: topY, w: maxW, h: b.h, r: 10 }, dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.035)", 10);
      stroke({ x: x, y: topY, w: maxW, h: b.h }, dark ? "rgba(238,200,112,0.24)" : theme.softBorder, 10, 0.85);
      draw.text(b.title, x + 12, topY + 25, {
        size: fitSingleLineSize(b.title, maxW-90, 13, 10, '500', true),
        weight: "500",
        serif: true,
        color: dark ? "#d8e9e7" : theme.muted,
      });
      draw.text("未解锁", x + maxW - 12, topY + 24.5, {
        size: 11.5,
        weight: "600",
        color: dark ? "#c6dfdd" : theme.faint,
        align: "right",
      });
      var hitTop = Math.max(bodyTop, topY), hitBottom = Math.min(bodyBottom, botY);
      if (hitBottom > hitTop) zones.push({id:'sheet-locked-chapter',
        rect:{x:x,y:hitTop,w:maxW,h:hitBottom-hitTop},radius:10});
    }
  }
  return zones;
}

function resolveSheetFusion(state, sel) {
  if (!sel || !sel.id) return null;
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
  var maxTier = 0;
  var displayTier = 0;
  if (!isLocked) {
    if (inv) {
      maxTier = fusion.tierOf(inv, sel.id) || 1;
      displayTier = fusion.displayTierOf(inv, sel.id) || maxTier;
    } else {
      if (typeof sel.maxTier === "number" && sel.maxTier > 0) maxTier = Math.floor(sel.maxTier);
      else if (typeof sel.tier === "number" && sel.tier > 0) maxTier = Math.floor(sel.tier);
      else if (typeof sel.level === "number" && sel.level > 0) maxTier = Math.floor(sel.level);
      else maxTier = counts.effect >= 1 ? 3 : (counts.holo >= 1 ? 2 : 1);
      if (typeof sel.displayTier === "number" && sel.displayTier >= 1 && sel.displayTier <= maxTier) {
        displayTier = Math.floor(sel.displayTier);
      } else {
        displayTier = maxTier;
      }
    }
  }
  var synthInv = inv || { version: 1, roles: {} };
  if (!inv) {
    synthInv.roles[sel.id] = counts;
  }
  return {
    roleId: sel.id,
    roleName: sel.name || "",
    isLocked: isLocked,
    counts: counts,
    maxTier: maxTier,
    displayTier: displayTier,
    tier: displayTier,
    unlockedTiers: {
      1: maxTier >= 1,
      2: maxTier >= 2,
      3: maxTier >= 3,
    },
    holoCheck: fusion.canFuse(synthInv, sel.id, "holo"),
    effectCheck: fusion.canFuse(synthInv, sel.id, "effect"),
  };
}

/**
 * 绘制三档（普卡/彩光/特效）展示档位选择器并返回与绘制位置完全一致的命中区（零 shadowBlur）。
 * - 已解锁且当前选中：高亮边框与底色 + 「展示中」
 * - 已解锁未选中：清晰可点 + 「可切换」
 * - 未解锁：灰显 + 「合成解锁」（点击仍命中以提示不可切换）
 */
function fitSingleLineSize(text, maxW, baseSize, minSize, weight, serif) {
  var str = String(text || "");
  var size = baseSize;
  var floor = minSize || 10;
  if (!str || !(maxW > 0) || typeof draw.measure !== "function") return size;
  while (size > floor && draw.measure(str, size, weight, serif) > maxW) {
    size = Math.max(floor, Math.round((size - 0.5) * 10) / 10);
  }
  return size;
}

function paintTierSelector(rects, fInfo, opts) {
  var zones = [];
  if (!rects || !rects.length || !fInfo || fInfo.isLocked) return zones;
  var o = opts || {};
  var zoneId = o.zoneId || "sheet-tier";
  var hasClip = typeof o.clipTop === "number" && typeof o.clipBottom === "number";
  var clipTop = hasClip ? o.clipTop : -1e9;
  var clipBottom = hasClip ? o.clipBottom : 1e9;
  var offsetY = typeof o.offsetY === "number" ? o.offsetY : 0;
  var dark = Boolean(o.onDark);

  for (var i = 0; i < rects.length; i++) {
    var base = rects[i];
    var y = base.y + offsetY;
    var r = { x: base.x, y: y, w: base.w, h: base.h, r: base.r };
    if (r.y + r.h <= clipTop || r.y >= clipBottom) continue;

    var unlocked = Boolean(fInfo.unlockedTiers && fInfo.unlockedTiers[base.tier]);
    var active = unlocked && fInfo.displayTier === base.tier;
    var bgColor = dark
      ? (active
        ? (base.tier >= 3 ? "rgba(197,148,54,0.30)" : (base.tier === 2 ? "rgba(20,148,146,0.32)" : "rgba(255,255,255,0.16)"))
        : (unlocked ? "rgba(255,255,255,0.09)" : "rgba(7,24,31,0.62)"))
      : (active
        ? (base.tier >= 3 ? "rgba(255,247,224,0.96)" : (base.tier === 2 ? "rgba(232,247,246,0.96)" : "rgba(255,255,255,0.96)"))
        : (unlocked ? "rgba(255,255,255,0.86)" : (theme.disabledFill || "rgba(120,120,128,0.12)")));
    var borderColor = dark
      ? (active
        ? (base.tier >= 3 ? (theme.ritualGoldBright || "#e5be67") : (base.tier === 2 ? "#4ed2cc" : "rgba(244,210,126,0.74)"))
        : (unlocked ? "rgba(198,224,222,0.32)" : "rgba(164,186,188,0.26)"))
      : (active
        ? (base.tier >= 3 ? (theme.ritualGold || "#c59436") : theme.gold)
        : (unlocked ? (theme.secondaryBorder || "rgba(14,124,123,0.18)") : (theme.disabledBorder || "rgba(60,60,67,0.16)")));
    var labelColor = dark
      ? (active
        ? (base.tier >= 3 ? "#ffe69e" : "#ffffff")
        : (unlocked ? "#eef6f5" : "#c4dada"))
      : (active
        ? theme.text
        : (unlocked ? theme.body : (theme.disabledText || "#2e3e44")));
    var subText = active ? "展示中" : (unlocked ? "可切换" : "合成解锁");
    var subColor = dark
      ? (active
        ? (base.tier >= 3 ? "#fff2c4" : (base.tier === 2 ? "#9cf0ea" : "#f5d88a"))
        : (unlocked ? "#d2e8e6" : "#b8d1d3"))
      : (active
        ? (base.tier >= 3 ? (theme.ritualGoldInk || "#4a2d02") : theme.gold)
        : (unlocked ? theme.muted : (theme.disabledText || "#3f4d52")));

    fill(r, bgColor, r.r);
    stroke(r, borderColor, r.r, active ? 1.45 : 0.9);

    var showCounts = Boolean(o.showCounts && fInfo.counts);
    var countSuffix = "";
    if (showCounts) {
      countSuffix = base.tier === 1
        ? (" ×" + (fInfo.counts.plain || 0))
        : (base.tier === 2 ? (" ×" + (fInfo.counts.holo || 0)) : (" " + (fInfo.counts.effect || 0) + "/1"));
    }
    var displayLabel = showCounts ? (base.label + countSuffix) : base.label;
    var labelWeight = active || unlocked ? "600" : "500";
    var labelY = r.y + Math.round(r.h * 0.44);
    var subY = r.y + Math.round(r.h * 0.84);
    if (labelY >= clipTop && labelY <= clipBottom - 2) {
      draw.text(displayLabel, r.x + r.w / 2, labelY, {
        size: fitSingleLineSize(displayLabel, r.w - 8, 12, 9.5, labelWeight, false),
        weight: labelWeight,
        color: labelColor,
        align: "center",
      });
    }
    if (subY >= clipTop && subY <= clipBottom - 2) {
      draw.text(subText, r.x + r.w / 2, subY, {
        size: 11,
        weight: active ? "600" : "500",
        color: subColor,
        align: "center",
      });
    }

    var hitTop = Math.max(clipTop, r.y);
    var hitBot = Math.min(clipBottom, r.y + r.h);
    if (hitBot > hitTop) {
      zones.push({
        id: zoneId,
        roleId: fInfo.roleId,
        tier: base.tier,
        unlocked: unlocked,
        active: active,
        rect: { x: r.x, y: hitTop, w: r.w, h: hitBot - hitTop },
        radius: r.r,
      });
    }
  }
  return zones;
}

function materialRecovery(state) {
  var quota = state && state.quota;
  if (!quota || Number(quota.remaining) > 0) return {label:'材料不足 · 去抽卡 ›', action:'draw'};
  if (layout.canWatchAd(quota, state.drawsToday)) return {label:'看视频得抽卡机会 ›', action:'ad'};
  return {label:'今日次数已用完 · 看图鉴 ›', action:'collection'};
}

function paintSheetFusionPanel(c, panelY, panelH, fInfo, bodyTop, bodyBottom, opts) {
  var zones = [];
  if (!fInfo) return zones;
  var o = opts || {};
  // interactiveTiers=true（合成直达视图）：3 格同时承担档位切换与库存展示，上方不再叠加第二排档位选择器（#40 去重）
  // interactiveTiers=false（常规详情下滑）：上方已有独立三档选择器，此处改为单行库存摘要，绝不重复画第二排三档卡片
  var interactiveTiers = Boolean(o.interactiveTiers);
  var compact = Boolean(o.compact);
  var dark = Boolean(o.onDark);
  var x = typeof o.x === 'number' ? o.x : PAD;
  var w = typeof o.width === 'number' ? o.width : W - PAD * 2;
  if (panelY + panelH < bodyTop - 4 || panelY > bodyBottom + 4) return zones;

  // 面板底框（零 shadowBlur，深青金舞台琉璃质感 / 浅色暖瓷质感）
  fill({ x: x, y: panelY, w: w, h: panelH, r: 12 }, dark ? "rgba(11,38,46,0.88)" : "rgba(247,250,249,0.95)", 12);
  stroke({ x: x, y: panelY, w: w, h: panelH }, dark ? "rgba(238,200,112,0.42)" : (theme.softBorder || "rgba(14,124,123,0.14)"), 12, dark ? 1.05 : 0.9);

  // #133 标题行明确归属当前角色卡名（如「雅典娜 · 卡牌合成」），避免看起来像全局合成面板
  var titleY = panelY + 19;
  var fusionTitle = fInfo.roleName ? (fInfo.roleName + " · 卡牌合成") : "卡牌合成";
  if (titleY >= bodyTop - 12 && titleY <= bodyBottom - 2) {
    var hasEffectTop = fInfo.counts.effect >= 1;
    var noteLabel = hasEffectTop || draw.measure(fusionTitle, 11, "600", true) > w - 136 ? "" : "特效卡只能合成获得";
    var noteMaxW = noteLabel ? 112 : 0;
    var titleMaxW = Math.max(110, w - 24 - noteMaxW);
    draw.text(fusionTitle, x + 12, titleY, {
      size: fitSingleLineSize(fusionTitle, titleMaxW, 13.5, 11, "600", true),
      weight: "600",
      serif: true,
      color: dark ? (theme.stageGoldText || "#ffe69e") : theme.text,
    });
    if (noteLabel) {
      draw.text(noteLabel, x + w - 12, titleY - 0.5, {
        size: 11.5,
        weight: "600",
        color: dark
          ? (theme.stageMutedText || "#cde2e0")
          : theme.muted,
        align: "right",
      });
    }
  }
  var hasEffect = fInfo.counts.effect >= 1;
  var tierDesc = fusion.TIER_PLAIN_DESC || { 1: "静态原画", 2: "晃动泛彩", 3: "专属动态" };
  var recipeCopy = typeof fusion.recipeText === "function"
    ? fusion.recipeText()
    : (fusion.COST_HOLO + " 张普卡合 1 张彩光，" + fusion.COST_EFFECT + " 张彩光合 1 张特效");
  var btnY;

  if (interactiveTiers) {
    // 合成直达视图：唯一一套三档卡片（合并「库存 + 档位切换 + 区别说明」，零重复）
    var colGap = 8;
    var colW = (w - 24 - colGap * 2) / 3;
    var colY = panelY + 27;
    var colH = compact ? 42 : 54;
    var slots = [
      { tier: 1, name: "普卡", val: "×" + fInfo.counts.plain, desc: tierDesc[1] || "静态原画" },
      { tier: 2, name: "彩光", val: "×" + fInfo.counts.holo, desc: tierDesc[2] || "晃动泛彩" },
      { tier: 3, name: "特效", val: fInfo.counts.effect + "/1", desc: tierDesc[3] || "专属动态" },
    ];
    if (colY + colH >= bodyTop && colY <= bodyBottom - 2) {
      for (var si = 0; si < slots.length; si++) {
        var s = slots[si];
        var sx = x + 12 + si * (colW + colGap);
        var unlocked = Boolean(fInfo.unlockedTiers && fInfo.unlockedTiers[s.tier]);
        var active = unlocked && fInfo.displayTier === s.tier;
        var slotBg = dark
          ? (active
            ? (s.tier >= 3 ? "rgba(197,148,54,0.30)" : (s.tier === 2 ? "rgba(20,148,146,0.32)" : "rgba(255,255,255,0.16)"))
            : (unlocked ? "rgba(255,255,255,0.09)" : "rgba(7,24,31,0.62)"))
          : (active
            ? (s.tier >= 3 ? "rgba(255,247,224,0.98)" : (s.tier === 2 ? "rgba(232,247,246,0.96)" : "rgba(255,255,255,0.96)"))
            : (unlocked ? "rgba(255,255,255,0.90)" : (theme.disabledFill || "rgba(120,120,128,0.12)")));
        var slotBorder = dark
          ? (active
            ? (s.tier >= 3 ? (theme.ritualGoldBright || "#e5be67") : (s.tier === 2 ? "#4ed2cc" : "rgba(244,210,126,0.74)"))
            : (unlocked ? "rgba(198,224,222,0.32)" : "rgba(164,186,188,0.26)"))
          : (active
            ? (s.tier >= 3 ? (theme.ritualGold || "#c59436") : theme.gold)
            : (unlocked ? (theme.secondaryBorder || "rgba(14,124,123,0.18)") : (theme.disabledBorder || "rgba(60,60,67,0.16)")));
        fill({ x: sx, y: colY, w: colW, h: colH, r: 8 }, slotBg, 8);
        stroke({ x: sx, y: colY, w: colW, h: colH }, slotBorder, 8, active ? 1.45 : 0.85);
        if (colY + 15 >= bodyTop && colY + 15 <= bodyBottom - 2) {
          var slotCountText = s.name + " " + s.val;
          draw.text(slotCountText, sx + colW / 2, colY + 15, {
            size: fitSingleLineSize(slotCountText, colW - 8, 11.5, 9.5, "600", false),
            weight: "600",
            color: dark
              ? (active ? (s.tier >= 3 ? "#ffe69e" : "#ffffff") : (unlocked ? "#eef6f5" : "#adc4c6"))
              : (active ? theme.text : (unlocked ? theme.body : (theme.disabledText || "#3f4d52"))),
            align: "center",
          });
        }
        if (colY + 31 >= bodyTop && colY + 31 <= bodyBottom - 2) {
          draw.text(s.desc, sx + colW / 2, colY + 31, {
            size: 10.5,
            weight: active ? "600" : "500",
            color: dark
              ? (active ? (s.tier >= 3 ? "#fff2c4" : "#9cf0ea") : "#c6dfdd")
              : (active ? (s.tier >= 3 ? (theme.ritualGoldInk || "#4a2d02") : theme.gold) : theme.muted),
            align: "center",
          });
        }
        if (!compact && colY + 46 >= bodyTop && colY + 46 <= bodyBottom - 2) {
          var statusTag = active ? "展示中" : (unlocked ? "可切换" : "合成解锁");
          draw.text(statusTag, sx + colW / 2, colY + 46, {
            size: 10.5,
            weight: active ? "600" : "500",
            color: dark
              ? (active ? (s.tier >= 3 ? "#ffe69e" : (s.tier === 2 ? "#9cf0ea" : "#f5d88a")) : (unlocked ? "#c6dfdd" : "#9db8ba"))
              : (active ? (s.tier >= 3 ? (theme.ritualGoldInk || "#4a2d02") : theme.gold) : (unlocked ? theme.muted : (theme.disabledText || "#3f4d52"))),
            align: "center",
          });
        }
        var sHitTop = Math.max(bodyTop, colY);
        var sHitBot = Math.min(bodyBottom, colY + colH);
        if (sHitBot > sHitTop) {
          zones.push({
            id: o.tierZoneId || "sheet-tier",
            roleId: fInfo.roleId,
            tier: s.tier,
            unlocked: unlocked,
            active: active,
            rect: { x: sx, y: sHitTop, w: colW, h: sHitBot - sHitTop },
            radius: 8,
          });
        }
      }
    }
    var pathYFocus = panelY + (compact ? 85 : 97);
    if (pathYFocus >= bodyTop - 10 && pathYFocus <= bodyBottom - 2) {
      draw.text(recipeCopy, x + w / 2, pathYFocus, {
        size: 12,
        weight: "500",
        color: dark ? (theme.stageMutedText || "#cde2e0") : theme.body,
        align: "center",
      });
    }
    btnY = panelY + (compact ? 99 : 111);
  } else {
    // #57/#133 常规详情页：上方三档选择器已标明各档位名与数量，此处摘要明确归属当前角色卡与总库存/合成进度，不重复列出「普卡/彩光/特效」档位名
    var totalStock = (fInfo.counts.plain || 0) + (fInfo.counts.holo || 0) + (fInfo.counts.effect || 0);
    var ownerTag = fInfo.roleName ? (fInfo.roleName + " ") : "";
    var invText = fInfo.isLocked
      ? ("材料库存：" + ownerTag + "未拥有（抽到后可累计合成）")
      : ("材料库存：" + ownerTag + "共 " + totalStock + " 张（" +
        (fInfo.counts.effect >= 1
          ? "已集齐全部档位"
          : (fInfo.effectCheck.ok
            ? ("可升最高档 " + fInfo.effectCheck.have + "/" + fInfo.effectCheck.cost)
            : (fInfo.holoCheck.ok
              ? ("可升下一档 " + fInfo.holoCheck.have + "/" + fInfo.holoCheck.cost)
              : ("升下一档 " + fInfo.holoCheck.have + "/" + fInfo.holoCheck.cost)))) + "）");
    var invY = panelY + 41;
    if (invY >= bodyTop - 10 && invY <= bodyBottom - 2) {
      draw.text(invText, x + w / 2, invY, {
        size: fitSingleLineSize(invText, w - 20, 11.5, 9.5, "600", false),
        weight: "600",
        color: dark ? (theme.stageBodyText || "#f5f3ec") : theme.text,
        align: "center",
      });
    }
    var pathY = panelY + 60;
    if (pathY >= bodyTop - 10 && pathY <= bodyBottom - 2) {
      draw.text(recipeCopy, x + w / 2, pathY, {
        size: 12,
        weight: "500",
        color: dark ? (theme.stageMutedText || "#cde2e0") : theme.body,
        align: "center",
      });
    }
    btnY = panelY + 76;
  }

  // 两个合成按钮（#133 显示当前库存/所需进度；可合成高亮可点，禁用态保持清晰可读对比度，锁定态置灰不可合成）
  var btnGap = 10;
  var btnW = (w - 24 - btnGap) / 2;
  var btnH = compact ? 32 : 34;

  var holoEnabled = !fInfo.isLocked && fInfo.holoCheck.ok;
  var holoLabel = holoEnabled
      ? ("合成1张彩光")
      : ("缺" + fInfo.holoCheck.missing + "张普卡 → 彩光");

  var effectEnabled = !fInfo.isLocked && fInfo.effectCheck.ok;
  var effectLabel = hasEffect
      ? "已拥有特效"
      : (effectEnabled
        ? ("合成1张特效")
        : ("缺" + fInfo.effectCheck.missing + "张彩光 → 特效"));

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
        ? (b.target === "effect" ? (theme.ritualGold || "#c59436") : (theme.primaryFill || "#0e7c7b"))
        : (dark
          ? (b.ownedEffect ? "rgba(238,200,112,0.22)" : "rgba(255,255,255,0.09)")
          : (b.ownedEffect ? (theme.ritualGoldSoft || "rgba(197,148,54,0.14)") : (theme.disabledFill || "rgba(120,120,128,0.12)")));
      var borderColor = b.enabled
        ? (b.target === "effect" ? "rgba(255,244,210,0.82)" : (dark ? "rgba(244,210,126,0.78)" : (theme.primaryBorder || "rgba(197,148,54,0.42)")))
        : (dark
          ? (b.ownedEffect ? (theme.ritualGoldBright || "#e5be67") : "rgba(186,208,210,0.34)")
          : (b.ownedEffect ? (theme.ritualGoldBorder || "rgba(197,148,54,0.42)") : (theme.disabledBorder || "rgba(60,60,67,0.16)")));
      var textColor = b.enabled
        ? "#ffffff"
        : (dark
          ? (b.ownedEffect ? (theme.stageGoldText || "#ffe69e") : "#c8dcde")
          : (b.ownedEffect ? (theme.ritualGoldInk || "#4a2d02") : (theme.disabledText || "#3f4d52")));
      var warning = !b.enabled && !b.ownedEffect;
      if (warning) { bgColor = dark ? '#51391d' : '#fff5e5'; borderColor = '#bc7c27'; textColor = dark ? '#ffe0a4' : '#8a4b08'; }
      fill({ x: b.x, y: btnY, w: btnW, h: btnH, r: 17 }, bgColor, 17);
      stroke({ x: b.x, y: btnY, w: btnW, h: btnH }, borderColor, 17, b.enabled ? 1.15 : 0.9);
      var btnTextY = btnY + btnH / 2 + 4.2;
      if (btnTextY >= bodyTop && btnTextY <= bodyBottom - 2) {
        var btnWeight = b.enabled || b.ownedEffect ? "600" : "500";
        draw.text(b.label, b.x + btnW / 2, btnTextY, {
          size: fitSingleLineSize(b.label, btnW - 10, 12.5, 12, btnWeight, false),
          weight: btnWeight,
          color: textColor,
          align: "center",
        });
      }

      if (!fInfo.isLocked || !b.ownedEffect) {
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
  if (!hasEffect && (!fInfo.holoCheck.ok || fInfo.isLocked)) {
    var getY = btnY + btnH + (compact ? 6 : 8), getH = 32;
    if (getY >= bodyTop && getY + getH <= bodyBottom) {
      var getRect = {x:x+12, y:getY, w:w-24, h:getH};
      fill(getRect, '#fff5e5', 16); stroke(getRect, '#bc7c27', 16, 1);
      var recovery = o.recovery || {label:'材料不足 · 去抽卡 ›',action:'draw'};
      draw.text(recovery.label, x+w/2, getY+21, {size:12,color:'#8a4b08',align:'center'});
      zones.push({id:'fusion-get-cards', action:recovery.action, rect:getRect});
    }
  }
  return zones;
}

function cleanTrailingPeriod(str) {
  return String(str || "").replace(/。{2,}$/, "。");
}

function formatEncounter(sel) {
  if (roleArt && typeof roleArt.encounterText === "function") {
    return roleArt.encounterText(sel);
  }
  var times = Math.max(0, Math.floor(Number(sel && sel.times) || 0));
  var days = (sel && typeof sel.days === "number" && isFinite(sel.days) && sel.days >= 0)
    ? Math.floor(sel.days)
    : (times > 0 ? 1 : 0);
  if (times > 0) return "当过 " + Math.max(1, Math.min(days, times)) + " 天 · 抽到 " + times + " 次";
  return "当过 0 天";
}

// #220：微信字体不一定包含三角字形，展开指示直接画路径。
function paintSheetDisclosure(x, y, expanded, color, centered) {
  var label = expanded ? "收起" : "展开全文";
  draw.text(label, x, y, {size: 11.5, weight: "600", color: color, align: centered ? "center" : "left"});
  var width = draw.measure(label, 11.5, "600", false);
  var arrowX = x + (centered ? width / 2 : width) + 7;
  var c = draw.getCtx();
  c.save(); c.fillStyle = color; c.beginPath();
  c.moveTo(arrowX - 3, y - (expanded ? 3 : 7));
  c.lineTo(arrowX + 3, y - (expanded ? 3 : 7));
  c.lineTo(arrowX, y - (expanded ? 7 : 3)); c.closePath(); c.fill(); c.restore();
}

function measureSheetIntro(text, maxW, expanded, maxCollapsedLines, fontSize) {
  var size=fontSize || 12.5;
  var cleaned = cleanTrailingPeriod(text);
  if (!cleaned) return null;
  var allLines = wrapStoryText(cleaned, maxW, size, "400", false);
  if (!allLines.length) return null;
  var limit = Math.max(1, Math.floor(Number(maxCollapsedLines) || 2));
  var needsExpand = allLines.length > limit;
  if (!needsExpand || expanded) {
    return {
      lines: allLines,
      allLines: allLines,
      truncated: false,
      needsExpand: needsExpand,
    };
  }
  var preview = allLines.slice(0, limit);
  var c = draw.getCtx();
  c.save();
  try {
    c.font = draw.font(size, "400", false);
    var lastIdx = preview.length - 1;
    var lastChars = Array.from(preview[lastIdx]);
    while (lastChars.length && c.measureText(lastChars.join("") + "…").width > maxW) {
      lastChars.pop();
    }
    preview[lastIdx] = lastChars.join("") + "…";
  } finally {
    c.restore();
  }
  return {
    lines: preview,
    allLines: allLines,
    truncated: true,
    needsExpand: true,
  };
}

function sheetMetricsFor(vp, state) {
  var wide = vp.width >= env.WIDE_LAYOUT_MIN_WIDTH;
  var contentW = wide ? Math.min(1080, vp.width-80) : W-PAD*2;
  var contentX = wide ? (vp.width-contentW)/2 : PAD;
  var sheet = layout.sheetRect(vp);
  var close = { x: contentX + contentW - 64, y: sheet.y + sheet.h - 46, w: 64, h: 30, r: 15 };
  var bodyTop = sheet.y + 4;
  var bodyBottom = close.y - 8;
  var sel = state && state.selected;
  var unlock = resolveSheetStory(state);
  var fInfo = sel ? resolveSheetFusion(state, sel) : null;
  var baseCard = layout.sheetCardRect(vp);
  var textX = wide ? baseCard.x+baseCard.w+56 : PAD;
  var textW = wide ? contentX+contentW-textX : W-PAD*2;
  var storyW = wide ? Math.min(760,contentW) : W-PAD*2;
  var storyX = wide ? (vp.width-storyW)/2 : PAD;
  var storyLayout = unlock ? measureStoryLayout(unlock, storyW) : null;
  var baseCardBottom = baseCard.y + baseCard.h;
  var tierSelectorY = 0;
  var tierSelectorH = 0;
  var tierSelectorRects = null;
  var fusionY = 0;
  var fusionH = 0;
  var videoHintY = 0;
  var infoTop = 0;
  var encounterY = 0;
  var introStart = 0;
  var contentLocked = Boolean(sel && sel.owned === false);
  var introExpanded = Boolean(!contentLocked && state && state.sheetIntroExpanded);
  var introSize = wide ? 16 : 12.5;
  var introLineH = wide ? 25 : introExpanded ? 19 : 17;
  var introLayout = null;
  var introTextBottom = 0;
  var actionRowTop = 0;
  var actionRowH = 36;
  var actionRowBottom = 0;
  var hasStoryJump = Boolean(unlock && unlock.allUnlocked);
  if (sel && sel.id) {
    // 图鉴详情只鉴赏：无档位选择、无合成面板，信息紧跟大卡上移
    var canVid = roleVideo.canPlay(sel);
    if (canVid) videoHintY = baseCardBottom + 32;
    infoTop = wide ? baseCard.y+24 : baseCardBottom + (sel.owned === false ? 64 : canVid ? 50 : 38);
    encounterY = infoTop + 20;
    introStart = contentLocked ? (wide ? encounterY+26 : infoTop+24) : encounterY+24;
    var collapsedLimit = (bodyBottom - introStart < 38) ? 1 : 2;
    introLayout = sel.intro ? measureSheetIntro(sel.intro, textW, introExpanded, wide ? 3 : collapsedLimit,introSize) : null;
    // 未拥有只留折叠预览；旧的展开状态也不能露出全文或生成展开命中区。
    if (contentLocked && introLayout) {
      introLayout = {lines: introLayout.lines, truncated: introLayout.truncated, needsExpand: false};
    }
    var showActionRow = Boolean((introLayout && introLayout.needsExpand) || hasStoryJump);
    var introLinesCount = introLayout ? introLayout.lines.length : 0;
    introTextBottom = introLinesCount ? (introStart + (introLinesCount - 1) * introLineH + 4) : (encounterY + 4);
    actionRowTop = introLinesCount ? (introTextBottom + (introExpanded ? 8 : 3)) : (encounterY + 6);
    actionRowH = hasStoryJump && introLayout && introLayout.needsExpand ? 70 : 36;
    actionRowBottom = showActionRow ? (actionRowTop + actionRowH) : introTextBottom;
  }
  var seriesText = sel && sel.id ? (sel.series || "希腊神话") + " · " +
    String(catalog.numberOf(sel)).padStart(2, "0") + "/18" : "";
  var motto = !contentLocked && sel && (sel.motto || roleLines.mottoOf(sel.id));
  var mottoSize = wide ? 15.5 : 12.5;
  var mottoLineH = wide ? 24 : 19;
  var mottoLayout = motto ? {lines: wrapStoryText(motto, textW, mottoSize, "400", false)} : null;
  var mottoStart = actionRowBottom + 28;
  var mottoBottom = mottoLayout ? mottoStart + 22 + (mottoLayout.lines.length - 1) * mottoLineH : actionRowBottom;
  // Existing chapter text gives the wide detail column a useful reading preview.
  // Locked roles never supply paragraphs, and the full reader keeps its own scroll/bookmark.
  var detailPreview = null;
  if(wide && !contentLocked && storyLayout) {
    var previewY=mottoBottom+36, previewMax=Math.floor((bodyBottom-previewY-32)/23);
    var firstChapter=unlock.chapters.filter(function(ch){return ch.unlocked && ch.paragraphs && ch.paragraphs.length;})[0];
    if(firstChapter && previewMax>0) detailPreview={y:previewY,title:firstChapter.title,
      lines:firstChapter.paragraphs.reduce(function(lines,paragraph){
        return lines.concat(wrapStoryText(paragraph,textW,15,'400',false));
      },[]).slice(0,Math.min(12,previewMax))};
  }
  var storyStartY = Math.max(bodyBottom + 14, Math.max(wide ? baseCardBottom : 0, mottoBottom || baseCardBottom + 56) + 24);
  var contentBottomY = Math.max(bodyBottom, (mottoBottom || 0) + 20);
  if (storyLayout) contentBottomY = Math.max(contentBottomY, storyStartY + storyLayout.totalH);
  if (wide && storyLayout) contentBottomY=Math.max(contentBottomY,storyStartY+bodyBottom-bodyTop+64);
  var maxScroll = Math.max(0, Math.ceil(contentBottomY - bodyBottom));
  // #193：故事入口之前的卡面、简介和寄语不计入阅读进度。
  // 短故事的全文会先于标题到顶而全部可见，阅读区间必须保留可滚动距离。
  var lastStoryLine = storyLayout && storyLayout.blocks.filter(function (b) { return b.kind === 'paragraph'; }).pop();
  // Paragraph baselines are 15px below their block origin; include the descender.
  var storyScrollEnd = lastStoryLine ? Math.max(0, Math.min(maxScroll,
    storyStartY + lastStoryLine.y + 15 + (lastStoryLine.lines.length - 1) * lastStoryLine.lineH + 4 - bodyBottom)) : maxScroll;
  var storyScrollStart = Math.max(0, Math.min(Math.max(0, storyScrollEnd - 48), storyStartY - bodyTop - 4));
  if(wide && storyLayout) {
    storyScrollStart=Math.max(0,storyStartY-bodyTop-4);
    storyScrollEnd=Math.max(storyScrollStart+48,storyScrollEnd);
  }
  var rawScroll = (state && typeof state.sheetScroll === "number") ? state.sheetScroll : 0;
  // Resolve against the current layout, including expanded text and viewport changes.
  if (state && state.sheetStoryPending) {
    var bookmark = state.storyBookmarks && sel && state.storyBookmarks[sel.id];
    rawScroll = storyScrollStart + (bookmark ? bookmark.progress : 0) * (storyScrollEnd - storyScrollStart);
    state.sheetStoryPending = false;
  }
  var didIntroAutoScroll = false;
  if (state && state.sheetAutoScrollTo === "intro" && introLayout && maxScroll > 0) {
    var introScrollBottom = Math.max(actionRowBottom + 12, mottoBottom + 14);
    // 展开只增加正文，保留当前卡图；卡图已滚出时才自动露出正文末尾。
    if (baseCardBottom - rawScroll <= bodyTop && introScrollBottom > bodyBottom + rawScroll) {
      var desired = Math.ceil(introScrollBottom - bodyBottom);
      var maxStartScroll = Math.max(0, Math.floor(introStart - 16 - bodyTop));
      rawScroll = Math.max(rawScroll, Math.min(desired, maxStartScroll));
      didIntroAutoScroll = true;
    }
    state.sheetAutoScrollTo = "";
  } else if (state && state.sheetAutoScrollTo === "fusion") {
    state.sheetAutoScrollTo = "";
  }
  var sheetScroll = Math.max(0, Math.min(rawScroll, maxScroll));
  if (didIntroAutoScroll && state && typeof state === "object") {
    state.sheetScrollAfterExpand = sheetScroll;
  }
  if (state && typeof state === "object") {
    state.sheetScrollMax = maxScroll;
    if (state.sheetScroll !== sheetScroll) {
      state.sheetScroll = sheetScroll;
    }
  }
  if (state && sel && sel.owned !== false && storyLayout && sheetScroll >= storyScrollStart) {
    require('./store.js').saveStoryProgress(sel.id, Math.min(1, Math.max(0,
      (sheetScroll - storyScrollStart) / (storyScrollEnd - storyScrollStart))), state);
  }
  var fusionFocus = false;
  var focusCard = null;
  var focusTierRects = null;
  var focusFusionY = 0;
  var focusFusionH = 0;
  return {
    wide:wide, textX:textX, textW:textW, contentX:contentX, contentW:contentW, storyX:storyX, storyW:storyW,
    sheet: sheet,
    close: close,
    bodyTop: bodyTop,
    bodyBottom: bodyBottom,
    unlock: unlock,
    storyLayout: storyLayout,
    storyStartY: storyStartY,
    storyScrollStart: storyScrollStart,
    storyScrollEnd: storyScrollEnd,
    fusion: fInfo,
    fusionFocus: fusionFocus,
    focusCard: focusCard,
    focusTierRects: focusTierRects,
    focusFusionY: focusFusionY,
    focusFusionH: focusFusionH,
    tierSelectorY: tierSelectorY,
    tierSelectorH: tierSelectorH,
    tierSelectorRects: tierSelectorRects,
    videoHintY: videoHintY,
    seriesText: seriesText,
    mottoLayout: mottoLayout,
    mottoSize:mottoSize, mottoLineH:mottoLineH, introSize:introSize, detailPreview:detailPreview,
    mottoStart: mottoStart,
    infoTop: infoTop,
    encounterY: encounterY,
    introStart: introStart,
    introLineH: introLineH,
    introLayout: introLayout,
    introTextBottom: introTextBottom,
    actionRowTop: actionRowTop,
    actionRowH: actionRowH,
    actionRowBottom: actionRowBottom,
    introExpanded: introExpanded,
    hasStoryJump: hasStoryJump,
    fusionY: fusionY,
    fusionH: fusionH,
    maxScroll: maxScroll,
    sheetScroll: sheetScroll,
  };
}

var SHEET_EDGE_SHADOW_STOPS = [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0.28)"]];
var SHEET_STAGE_SPOTLIGHT_STOPS = [[0, "rgba(244,210,126,0.16)"], [0.46, "rgba(28,140,140,0.11)"], [1, "rgba(9,32,40,0)"]];

/** Cache the static opaque sheet backdrop separately from the interactive card layer. */
function renderSheet(vp, state) {
  if (!state.selected) {
    viewerLastState = null;
    if (sheetCache || sheetRoleKey || sheetSelKey || sheetFace || sheetBack || sheetGesture || sheetFlipState.flipAnimating || sheetFlipState.flipP != null || sheetYaw || sheetPitch || (sheetPitchAnim && sheetPitchAnim.active) || sheetDragPoseActive || sheetLocked || viewerOpen) {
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
    clearSheetCache();
    if (viewerOpen && viewerCurKey && selKey === viewerCurKey) {
      var nextViewerRoleId = sheetEffRoleIdOf(viewerCur);
      if (nextViewerRoleId !== sheetRoleKey) {
        sheetMaterial.release(); sheetAthenaSurface.release();
        sheetParallax.release();
      }
      sheetSelKey = selKey;
      sheetRoleKey = nextViewerRoleId;
    } else {
      sheetHoloController.reset();
      sheetSelKey = selKey;
      sheetRoleKey = effRoleId;
    }
  } else if (!viewerOpen && effRoleId !== sheetRoleKey) {
    clearSheetCache();
    sheetMaterial.release(); sheetAthenaSurface.release();
    sheetParallax.release();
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
  if (metrics.wide) {
    if (viewerOpen && !sheetLocked) return paintCardViewer(vp, sel, metrics, state);
    return paintWideSheet(vp,state,metrics);
  }
  var main = draw.getCanvas(), c = draw.getCtx();
  if (!main || !main.width || !main.height) return paintSheet(vp, state, metrics);
  var unlockSig = metrics.unlock ? metrics.unlock.storyId + ":" + metrics.unlock.unlockedSections : "";
  var fusionSig = metrics.fusion
    ? [metrics.fusion.displayTier, metrics.fusion.maxTier, metrics.fusion.counts.plain, metrics.fusion.counts.holo, metrics.fusion.counts.effect].join(",")
    : "";
  var colCount = state.collection && Array.isArray(state.collection.cards) ? state.collection.cards.length : 0;
  var colLoading = Boolean(state.collection && state.collection.loading);
  var key = JSON.stringify([state.tab || "", colLoading, colCount, Boolean(metrics.fusionFocus), isDesktopInputMode(),
    state.selected, unlockSig, fusionSig, Boolean(state.sheetIntroExpanded), Boolean(state.sheetStoryReturn), vp.width, vp.height, vp.safeTop, vp.safeBottom,
    metrics.sheetScroll, theme.phase, theme.sheetFill, theme.stageDeepTop, theme.stageDeepMid, theme.stageDeepBottom, theme.scrim,
    theme.frame, theme.softBorder, theme.line, theme.text, theme.muted, theme.body, theme.faint, theme.closeFill,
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
    // 详情 sheet 全不透明，严禁采样/叠加底层页面（根除图鉴网格与底栏透出/残影）。
    sheetCache.zones = draw.withCanvas(sheetCache.img, function (offCtx) {
      offCtx.setTransform(1,0,0,1,0,0);offCtx.clearRect(0,0,main.width,main.height);
      offCtx.setTransform(main.width/env.DESIGN_WIDTH,0,0,main.width/env.DESIGN_WIDTH,0,0);
      return paintSheetBackdrop(vp, state, metrics);
    });
    sheetCache.key = key;
  }
  if (sel.id && viewerOpen && !sheetLocked) {
    return paintCardViewer(vp, sel, metrics, state);
  }
  try {
    c.save();
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    c.drawImage(sheetCache.img,0,0,W,vp.height);
    c.restore();
  }
  catch (e) { clearSheetCache(); return paintSheet(vp, state, metrics); }
  if (sel.id) {
    var cardZone = paintSheetCard(vp, sel, metrics, state);
    return cardZone ? [cardZone].concat(sheetCache.zones) : sheetCache.zones;
  }
  sheetCardRectLast = null;
  return sheetCache.zones;
}

/** Wide appreciation uses the same story state and card renderer as the mini game. */
function paintWideSheet(vp, state, m) {
  var c=draw.getCtx(), sel=state.selected, scroll=m.sheetScroll, zones=[];
  fill({x:0,y:0,w:vp.width,h:vp.height},theme.sheetFill || '#fffdf8');
  draw.clipRect(0,m.bodyTop,vp.width,m.bodyBottom-m.bodyTop);
  var card=layout.sheetCardRect(vp), titleY=card.y-scroll-18;
  draw.text(sel.name || '',card.x+card.w/2,titleY,{size:fitSingleLineSize(sel.name || '',card.w+16,22,15,'600',true),
    weight:'600',serif:true,color:theme.text,align:'center'});
  var x=m.textX, y=m.infoTop-scroll, textW=m.textW;
  draw.text(m.seriesText,x,y,{size:12.5,color:theme.muted});
  if(sel.owned!==false) draw.text(formatEncounter(sel),x,m.encounterY-scroll,{size:12,color:theme.muted});
  else draw.text('抽到后解锁立绘、故事全文与寄语',x,m.encounterY-scroll,{size:12,color:theme.muted});
  var lines=m.introLayout ? m.introLayout.lines : [];
  for(var i=0;i<lines.length;i++) draw.text(lines[i],x,m.introStart-scroll+i*m.introLineH,{size:m.introSize,color:theme.body});
  function action(id,label,ay,target) {
    draw.text(label,x,ay+21,{size:12.5,weight:'600',color:theme.gold});
    var a=Math.max(m.bodyTop,ay),b=Math.min(m.bodyBottom,ay+34);
    if(b>a) zones.push({id:id,targetScroll:target,rect:{x:x,y:a,w:textW,h:b-a},radius:6});
  }
  var ay=m.actionRowTop-scroll;
  if(m.introLayout && m.introLayout.needsExpand) {
    action('sheet-intro-toggle',m.introExpanded ? '收起简介 ↑' : '展开简介 ↓',ay);
    ay+=34;
  }
  if(m.hasStoryJump) action('sheet-story-jump','阅读完整故事 · '+m.unlock.totalCount+'章 ↓',ay,m.storyScrollStart);
  if(m.mottoLayout) {
    draw.text('寄语',x,m.mottoStart-scroll,{size:11,weight:'600',color:theme.gold});
    for(var j=0;j<m.mottoLayout.lines.length;j++) draw.text(m.mottoLayout.lines[j],x,m.mottoStart-scroll+22+j*m.mottoLineH,{size:m.mottoSize,color:theme.body});
  }
  if(m.detailPreview) {
    var preview=m.detailPreview;
    draw.fillRect(x,preview.y-scroll-16,textW,1,theme.line);
    draw.text('故事片段',x,preview.y-scroll,{size:12,weight:'600',color:theme.gold});
    for(var p=0;p<preview.lines.length;p++) draw.text(preview.lines[p],x,preview.y-scroll+27+p*23,{size:15,color:theme.body});
  }
  var hintY=card.y+card.h-scroll+22;
  draw.text(sel.owned===false ? '未拥有 · 抽到后解锁' : roleLines.DETAIL_HINT,card.x+card.w/2,hintY,
    {size:12,color:theme.muted,align:'center'});
  zones=zones.concat(paintStoryBlocks(c,m.storyLayout,m.storyStartY-scroll,m.bodyTop,m.bodyBottom,false,{x:m.storyX,w:m.storyW}));
  draw.restore();
  var cardZone=paintSheetCard(vp,sel,m,state); if(cardZone) zones.push(cardZone);
  draw.fillRect(m.contentX,m.close.y-8,m.contentW,1,theme.line);
  var reading=state.sheetStoryReturn || scroll>=m.storyScrollStart;
  var saved=state.storyBookmarks && state.storyBookmarks[sel.id];
  var progress=saved ? Math.round(saved.progress*100) : 0;
  draw.text(reading ? (m.unlock && !m.unlock.allUnlocked ? '章节目录 · 点锁定章节查看解锁条件' : '阅读进度 '+progress+'% · 滚轮继续阅读') : '滚轮看详情与故事 ↓',
    m.contentX,m.close.y+20,{size:12,color:theme.muted});
  if(scroll>180) {
    var topRect={x:m.close.x-80,y:m.close.y,w:68,h:30};
    fill(topRect,'#ffffff',15);stroke(topRect,theme.line,15,1);
    draw.text('回顶部',topRect.x+34,topRect.y+20,{size:12,color:theme.text,align:'center'});
    zones.push({id:'sheet-top',rect:topRect,radius:15});
  }
  fill(m.close,'#ffffff',15);stroke(m.close,theme.line,15,1);
  draw.text(reading ? '回详情' : '关闭',m.close.x+32,m.close.y+20,{size:12.5,weight:'600',color:theme.text,align:'center'});
  zones.push({id:'sheet-close',rect:m.close,radius:15});
  return zones;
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

  // SE128/#125 详情弹层回到纯净明亮画廊底（100% 不透明 sheetFill 铺底，去掉灰罩接缝、深青舞台、聚光与 motif）
  var sheetBaseFill = theme.sheetFill || "#fffdf8";
  var sheetFullH = Math.max(0, vp.height - sheet.y + 1);
  c.save();
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-over";
  fill({ x: 0, y: sheet.y, w: W, h: sheetFullH }, sheetBaseFill, 0);
  draw.fillRect(0, sheet.y, W, 1, "rgba(14,42,46,0.08)");
  c.restore();

  var sheetGoldText = theme.text || "#182226";
  var sheetKickerText = theme.gold || "#0e7c7b";
  var sheetBodyText = theme.body || "#2c3a3f";
  var sheetMutedText = theme.muted || "#27383e";
  var sheetLineCol = theme.line || "rgba(14,42,46,0.08)";
  var scrollVerb = isDesktopInputMode() ? "滚轮" : "往下划";
  var atScrollEnd = m.maxScroll > 0 && m.maxScroll - scrollY <= 1;
  var scrollCue = atScrollEnd
    ? (isDesktopInputMode() ? "滚轮向上看详情 ↑" : "往上划看详情 ↑")
    : scrollVerb + "看详情 ↓";
  var hasCardHint = false;

  // 可滚动主体区严格裁在底部操作栏上方，绝不遮挡「关闭」按钮
  draw.clipRect(0, bodyTop, W, Math.max(0, bodyBottom - bodyTop));
  if (sel.id) {
    var baseCard = layout.sheetCardRect(vp);
    var cardY = baseCard.y - scrollY;
    var cardBottom = cardY + baseCard.h;
    var isLocked = Boolean(sel.owned === false);

    // #153: 原画无印刷卡名，已拥有详情在卡上方独立显示完整名称。
    var titleY = cardY - 18;
    if (!isLocked && titleY >= bodyTop + 16 && titleY <= bodyBottom - 2) {
      draw.text(sel.name || "", W / 2, titleY, {
        size: fitSingleLineSize(sel.name || "", W - PAD * 2, 19, 15, "600", true),
        weight: "600", serif: true, color: sheetGoldText, align: "center",
      });
    }

    var upperBlockBottom = ((m.actionRowBottom || baseCard.y + baseCard.h + 120)) - scrollY;
    if (cardBottom < bodyBottom + 240 && upperBlockBottom > bodyTop - 40) {
      if (isLocked) {
        var lHintY = cardBottom + 18;
        if (lHintY >= bodyTop - 16 && lHintY <= bodyBottom - 2) {
          draw.text(sel.name || "", W / 2, lHintY, {
            size: fitSingleLineSize(sel.name || "", W - PAD * 2, 16, 13, "600", true),
            weight: "600", serif: true, color: sheetGoldText, align: "center",
          });
        }
        var lSubY = lHintY + 20;
        if (lSubY >= bodyTop - 16 && lSubY <= bodyBottom - 2) {
          var lockCopy = "抽到后解锁立绘、故事全文与寄语";
          draw.text(lockCopy, W / 2, lSubY, {
            size: 12, weight: "500", color: sheetMutedText, align: "center",
          });
        }
      }
      {
        var canVideo = roleVideo.canPlay(sel);
        // #130/#132 一屏最多一处操作提示 + 统一「按住看反光 · 点一下看大图」口径
        var flipHintY = cardBottom + 16;
        if (!isLocked && flipHintY >= bodyTop + 14 && flipHintY <= bodyBottom - 2) {
          hasCardHint = true;
          var cardHint = roleLines.DETAIL_HINT + (m.maxScroll > 0 ? " · " + scrollCue : "");
          draw.text(cardHint, W / 2, flipHintY, {
            size: fitSingleLineSize(cardHint, W - PAD * 2, 12.5, 10.5, "500", false),
            weight: "500", color: sheetMutedText, align: "center",
          });
        }
        var selectorBottom = cardBottom + 24;
        var hasInfoTop = m.infoTop > 0;
        var infoTop = hasInfoTop ? (m.infoTop - scrollY) : 0;
        var encounterDrawY = (m.encounterY || ((m.infoTop || (selectorBottom + 13 + scrollY)) + 15)) - scrollY;
        if (canVideo) {
          var vY = (m.videoHintY || (cardBottom + 32 + scrollY)) - scrollY;
          if (vY >= bodyTop - 16 && vY <= bodyBottom - 2) {
            draw.text(roleLines.videoHintOf(sel), W / 2, vY, {
              size: 11.5, weight: "600", color: sheetKickerText, align: "center",
            });
          }
        }
        if (hasInfoTop && infoTop >= bodyTop - 16 && infoTop <= bodyBottom - 2) {
          draw.text(m.seriesText, W / 2, infoTop, {
            size: 12.5, weight: "500", color: sheetBodyText, align: "center",
          });
        }
        if (!isLocked && encounterDrawY >= bodyTop - 16 && encounterDrawY <= bodyBottom - 2) {
          var encounterCopy = formatEncounter(sel);
          draw.text(encounterCopy, W / 2, encounterDrawY, {
            size: fitSingleLineSize(encounterCopy, W - PAD * 2, 12, 10.5, "500", false),
            weight: "500",
            color: sheetMutedText,
            align: "center",
          });
        }
        var hasIntroStart = m.introStart > 0;
        var introStartY = hasIntroStart ? (m.introStart - scrollY) : 0;
        var introLineH = m.introLineH || 19;
        var introLines = (hasIntroStart && m.introLayout && m.introLayout.lines) || [];
        for (var ili = 0; ili < introLines.length; ili++) {
          var lineY = introStartY + ili * introLineH;
          if (lineY >= bodyTop + 8 && lineY <= bodyBottom - 2) {
            draw.text(introLines[ili], PAD, lineY, {
              size: 12.5, color: sheetBodyText,
            });
          }
        }
        var needsExpand = Boolean(m.introLayout && m.introLayout.needsExpand);
        var introBotY = (m.introTextBottom || (introStartY + scrollY + Math.max(0, introLines.length - 1) * introLineH + 4)) - scrollY;
        var actTopY = (m.actionRowTop || (m.introTextBottom + (m.introExpanded ? 8 : 3))) - scrollY;
        var actBotY = (m.actionRowBottom || (actTopY + scrollY + (m.actionRowH || 22))) - scrollY;
        var actionTextY = m.introExpanded ? (actTopY + 15.5) : (actTopY + (m.actionRowH && m.actionRowH <= 16 ? 10.5 : 12));
        if (needsExpand && introLines.length) {
          // 点击简介正文区域本身也可展开/收起全文，且命中区严格收在文本底线内不与下方操作行重叠
          var textTop = Math.max(bodyTop, introStartY - 12);
          var textBot = Math.min(bodyBottom, introBotY);
          if (textBot > textTop) {
            zones.push({
              id: "sheet-intro-toggle",
              rect: { x: PAD, y: textTop, w: W - PAD * 2, h: textBot - textTop },
              radius: 6,
            });
          }
        }
        if ((needsExpand || m.hasStoryJump) && actTopY < bodyBottom - 2 && actBotY > bodyTop + 2) {
          var actHitTop = Math.max(bodyTop, actTopY);
          var actHitBot = Math.min(bodyBottom, actTopY + 34);
          if (needsExpand) {
            if (m.introExpanded) {
              var pillW = 68;
              var pillH = 22;
              var pillY = actTopY + 1;
              if (pillY + pillH >= bodyTop + 2 && pillY <= bodyBottom - 2) {
                fill({ x: PAD, y: pillY, w: pillW, h: pillH, r: 11 }, "rgba(14,124,123,0.10)", 11);
                stroke({ x: PAD, y: pillY, w: pillW, h: pillH }, "rgba(14,124,123,0.34)", 11, 0.95);
                paintSheetDisclosure(PAD + pillW / 2, pillY + 14.5, true, sheetKickerText, true);
              }
            } else if (actionTextY >= bodyTop + 8 && actionTextY <= bodyBottom - 2) {
              paintSheetDisclosure(PAD, actionTextY, false, sheetKickerText, false);
            }
            if (actHitBot > actHitTop) {
              zones.push({
                id: "sheet-intro-toggle",
                rect: { x: PAD, y: actHitTop, w: m.hasStoryJump ? 120 : (W - PAD * 2), h: actHitBot - actHitTop },
                radius: 11,
              });
            }
          }
          if (m.hasStoryJump) {
            var jumpLabel = "阅读完整故事 · " + m.unlock.totalCount + "章 ↓";
            var jumpY = actTopY + (needsExpand ? 34 : 0);
            var jumpTop = Math.max(bodyTop, jumpY), jumpBottom = Math.min(bodyBottom, jumpY + 34);
            if (jumpY + 22 >= bodyTop + 8 && jumpY + 22 <= bodyBottom - 2) {
              draw.text(jumpLabel, W / 2, jumpY + 22, {
                size: 12, weight: "600", color: sheetKickerText, align: "center",
              });
            }
            if (jumpBottom > jumpTop) {
              var jumpW = W - PAD * 2;
              zones.push({
                id: "sheet-story-jump",
                targetScroll: m.storyScrollStart,
                rect: { x: PAD, y: jumpTop, w: jumpW, h: jumpBottom - jumpTop },
                radius: 6,
              });
            }
          }
        }
      }
    }

    if (m.mottoLayout) {
      var mottoY = m.mottoStart - scrollY;
      if (mottoY >= bodyTop + 8 && mottoY <= bodyBottom - 2) {
        draw.text("寄语", PAD, mottoY, {size: 11, weight: "600", color: sheetKickerText});
      }
      for (var mi = 0; mi < m.mottoLayout.lines.length; mi++) {
        var my = mottoY + 22 + mi * 19;
        if (my >= bodyTop + 8 && my <= bodyBottom - 2) {
          draw.text(m.mottoLayout.lines[mi], PAD, my, {size: 12.5, color: sheetBodyText});
        }
      }
    }
    if (m.storyLayout) {
      zones = zones.concat(paintStoryBlocks(c, m.storyLayout, m.storyStartY - scrollY, bodyTop, bodyBottom, false));
    }
  } else {
    draw.text(sel.emoji || "", sheet.x + PAD, sheet.y + 56, { size: 30 });
    draw.text(sel.name || "", sheet.x + PAD + 44, sheet.y + 46, {
      size: 20,
      weight: "600",
      serif: true,
      color: sheetGoldText,
    });
    draw.text(sel.tagline || "", sheet.x + PAD + 44, sheet.y + 66, {
      size: 11.5,
      color: sheetMutedText,
    });

    var introLines = draw.wrapText(cleanTrailingPeriod(sel.intro || ""), sheet.x + PAD, sheet.y + 100, sheet.w - PAD * 2, 19, {
      size: 12.5,
      color: sheetBodyText,
      maxLines: 5,
    });
    var metaY = introLines ? sheet.y + 100 + introLines * 19 + 12 : sheet.y + 100;

    if (typeof sel.times === "number") {
      draw.text(formatEncounter(sel), sheet.x + PAD, metaY, {
        size: 11.5,
        color: sheetMutedText,
      });
    } else if (sel.roleId) {
      draw.text("那天当的是这位", sheet.x + PAD, metaY, {
        size: 12,
        color: sheetMutedText,
      });
    }
  }
  draw.restore();

  // 底部固定操作栏：安静浅色控件
  var footerRightEdge = close.x - 8;
  var darkPillBg = "#ffffff";
  var darkPillBorder = "rgba(14,42,46,0.14)";
  // #174：卡下合并提示滚出视口后，由固定底栏接替，Canvas 内始终可见且不重复。
  // 居中大卡之后，简介入口可能在首屏之外；固定底栏仍可直接展开/读故事。
  var pinActions = Boolean(sel.id && sel.owned !== false && !state.sheetStoryReturn &&
    m.actionRowTop + 12 - scrollY > bodyBottom - 2 &&
    ((m.introLayout && m.introLayout.needsExpand) || m.hasStoryJump));
  if (pinActions) {
    if (m.introLayout && m.introLayout.needsExpand) {
      paintSheetDisclosure(PAD, close.y + 19.5, m.introExpanded, sheetKickerText, false);
      zones.push({ id: "sheet-intro-toggle", rect: { x: PAD, y: close.y, w: m.hasStoryJump ? 88 : 132, h: 30 }, radius: 8 });
    }
    if (m.hasStoryJump) {
      var pinnedJumpW = 168;
      var pinnedJumpLabel = m.introExpanded ? "寄语在下方 · 完整故事 ↓" : "阅读完整故事 · " + (hasCardHint ? m.unlock.totalCount + "章 ↓" : scrollCue);
      draw.text(pinnedJumpLabel, footerRightEdge, close.y + 19.5,
        { size: fitSingleLineSize(pinnedJumpLabel, pinnedJumpW, 11.5, 10, "600", false),
          weight: "600", color: sheetKickerText, align: "right" });
      zones.push({ id: "sheet-story-jump", targetScroll: m.storyScrollStart,
        rect: { x: footerRightEdge - pinnedJumpW, y: close.y, w: pinnedJumpW, h: 30 }, radius: 8 });
    } else if (m.maxScroll > 0 && !hasCardHint) {
      draw.text(scrollCue, footerRightEdge, close.y + 19.5,
        {size: 11.5, weight: "500", color: sheetMutedText, align: "right"});
    }
  } else if (m.maxScroll > 0 && (!hasCardHint || scrollY > 0 || m.introExpanded)) {
    draw.fillRect(0, close.y - 7, W, 1, sheetLineCol);
    var storyRange = m.storyScrollEnd - m.storyScrollStart;
    var savedProgress = state.storyBookmarks && state.storyBookmarks[sel.id];
    var storyProgress = Math.max(savedProgress ? savedProgress.progress : 0, storyRange > 0 ? Math.max(0, (scrollY - m.storyScrollStart) / storyRange) : 0);
    var storyAtEnd = Boolean(m.storyLayout && scrollY >= m.storyScrollEnd - .01);
    var pct = storyAtEnd ? 100 : Math.min(99, Math.round(storyProgress * 100));
    var inStory = Boolean(m.storyLayout && scrollY >= m.storyScrollStart);
    var hiddenMotto = m.mottoLayout && m.mottoStart + 22 + (m.mottoLayout.lines.length - 1) * 19 - scrollY > bodyBottom - 2;
    var progLabel = hiddenMotto ? (hasCardHint ? "寄语在下方 ↓" : scrollCue + " · 寄语在下方") : m.unlock
      ? (!m.unlock.allUnlocked
        ? (hasCardHint ? "章节目录" : scrollCue + " · 章节目录")
        : (hasCardHint ? (storyAtEnd ? "故事已读完" : "阅读进度 " + pct + "%")
          : (storyAtEnd ? "故事已读完 · " + scrollCue : scrollCue + (inStory ? " · 阅读进度 " + pct + "%" : ""))))
      : (hasCardHint ? "详情" : scrollCue);
    var hasTopBtn = scrollY > 180;
    if (hasTopBtn) {
      var topBtn = { x: close.x - 68, y: close.y, w: 60, h: 30, r: 15 };
      footerRightEdge = topBtn.x - 8;
      fill(topBtn, darkPillBg, topBtn.r);
      stroke(topBtn, darkPillBorder, topBtn.r, 0.9);
      draw.text("回顶部", topBtn.x + topBtn.w / 2, topBtn.y + 20, {
        size: 12,
        weight: "500",
        color: sheetBodyText,
        align: "center",
      });
      zones.push({ id: "sheet-top", rect: topBtn, radius: topBtn.r });
    }
    draw.text(progLabel, PAD, close.y + 19.5, {
      size: fitSingleLineSize(progLabel, footerRightEdge - PAD, 12, 10, "500", false),
      weight: "500",
      color: sheetMutedText,
    });
  } else if (sel.id && state && state.collection && Array.isArray(state.collection.cards) && state.collection.cards.length > 0) {
    // 不可滚动时底部仅此一处单行展示图鉴位次计数，不重复、不换行
    var colCardsAll = state.collection.cards;
    var colIdx = -1;
    for (var sci = 0; sci < colCardsAll.length; sci++) {
      if (colCardsAll[sci] && colCardsAll[sci].id === sel.id) { colIdx = sci; break; }
    }
    if (colIdx >= 0) {
      draw.fillRect(0, close.y - 7, W, 1, sheetLineCol);
      var idxLabel = "第 " + (colIdx + 1) + " / " + colCardsAll.length + " 张";
      draw.text(idxLabel, PAD, close.y + 19.5, {
        size: fitSingleLineSize(idxLabel, footerRightEdge - PAD, 12, 10, "500", false),
        weight: "500",
        color: sheetMutedText,
      });
    }
  }

  fill(close, "#ffffff", close.r);
  stroke(close, "rgba(14,42,46,0.16)", close.r, 1.0);
  var readingStory = state.sheetStoryReturn || (m.storyLayout && scrollY >= m.storyScrollStart);
  draw.text(readingStory ? "回详情" : "关闭", close.x + close.w / 2, close.y + 20, {
    size: 12.5,
    weight: "600",
    color: theme.text,
    align: "center",
  });
  zones.push({ id: "sheet-close", rect: close, radius: close.r });
  return zones;
}

function paintSheetCardBody(card, sel, metrics, state, opts) {
  var c = draw.getCtx();
  var o = opts || {};
  var m = metrics || {};
  var displayRole = sel;
  var radius = card.r || 18;
  var back = Math.cos(sheetYaw) < 0;
  var squash = Math.abs(Math.cos(sheetYaw));
  var selTimes = typeof displayRole.times === "number" ? displayRole.times : 0;
  var selLevel = m.fusion
    ? (m.fusion.displayTier || 1)
    : (typeof sel.displayTier === "number" && sel.displayTier > 0
      ? sel.displayTier
      : (typeof sel.tier === "number" && sel.tier > 0
        ? sel.tier
        : (typeof sel.level === "number" && sel.level > 0 ? sel.level : 1)));
  var effLevel = selLevel || 1;
  if (effLevel !== sheetRoleLevel) {
    sheetMaterial.release(); sheetAthenaSurface.release();
  }
  sheetRoleLevel = effLevel;
  var pBoost = cardLevel.parallaxBoostOf(effLevel);
  // 普绪克只有展示档位为特效（tier 3）时才启用 2.5D 视差
  var allowParallax = fusion.shouldUseParallax(displayRole, effLevel, "sheet");
  sheetAllowParallax = allowParallax;
  var parallaxLayers = (!back && allowParallax) ? parallaxCard.layersFor(displayRole) : null;
  var useParallax = Boolean(parallaxLayers);
  if (useParallax !== sheetParallaxActive) {
    sheetParallaxActive = useParallax;
    sheetMaterial.release(); sheetAthenaSurface.release();
  }
  var useAthenaFx = Boolean(!back && fusion.shouldUseAthenaFx(displayRole, effLevel, "sheet"));
  sheetAthenaFxActive = useAthenaFx;
  var now = animation.now();
  var isFlipSettling = isSheetFlipAnimating(now);
  var isPitchSettling = isSheetPitchAnimating(now);
  var pActive = useParallax && !roleVideo.isActive();
  var parX = pActive ? sheetHolo.nx : 0;
  var parY = pActive ? sheetHolo.ny : 0;
  var side = back
    ? sheetBackCanvas(displayRole)
    : (useParallax
      ? sheetParallax.surface(displayRole, parallaxLayers, parX, parY, {border: "rgba(180,174,162,0.32)", borderWidth: 1, level: effLevel, parallaxBoost: pBoost})
      : sheetFaceCanvas(displayRole));
  // 复用 today-card 共享 3D 透视投影；详情卡自由拖动/回正期间直接驱动 ry(sheetYaw) 与 rx(sheetPitch)，边缘处适度衰减 rx 防止翻面过半露边或裁切
  var useFreeDragPose = !viewerOpen && Boolean(sheetDragPoseActive || (sheetGesture && sheetGesture.engaged) || isFlipSettling || isPitchSettling);
  var sinYaw = Math.abs(Math.sin(sheetYaw));
  var yawTiltDamp = isFlipSettling ? 0 : Math.max(0, 1 - sinYaw * 4);
  var pYaw = useFreeDragPose
    ? sheetYaw
    : sheetYaw + (sheetHolo.tiltY * Math.PI / 180) * yawTiltDamp;
  var pitchEdgeDamp = 0.35 + 0.65 * Math.abs(Math.cos(sheetYaw));
  var pPitch = useFreeDragPose
    ? sheetPitch * pitchEdgeDamp
    : (isFlipSettling ? 0 : (sheetHolo.tiltX * Math.PI / 180));
  var hasHoloFoil = Boolean(!back && !sheetLocked && effLevel >= 2);
  var sheetGlareAlpha = sheetGlareAlphaNow(back, isFlipSettling);
  function paintFallbackGlare(x, y) {
    if (sheetProjector) sheetProjector.paintGlare(c, {x:x,y:y,w:card.w,h:card.h}, {
      radius:radius,glareX:sheetHolo.glareX,glareY:sheetHolo.glareY,glareAlpha:sheetGlareAlpha,
    });
  }
  var drawn = false;
  if (side) {
    var img = side;
    // 只有彩光/特效（tier >= 2）启用彩虹 holo 材质；普卡（tier 1）保持无彩光
    if (hasHoloFoil) {
      try { img = sheetMaterial.surface(side, sheetHolo, effLevel); } catch (e) { img = null; }
    }
    if (img) {
      var projectedAthena = false;
      if (useAthenaFx && squash > 0.25) {
        var fxImage = sheetAthenaSurface.surface(img, now, {reduced: sheetReducedMotion(), nx: sheetHolo.nx, ny: sheetHolo.ny});
        if (fxImage) { img = fxImage; projectedAthena = true; }
      } else sheetAthenaSurface.release();
      var proj = sheetProjector ? sheetProjector.paintSurface(c, card, img, {
        yaw: sheetYaw,
        pitch: pPitch,
        pYaw: pYaw,
        pPitch: pPitch,
        lightYaw: pYaw,
        lightPitch: pPitch,
        glareX: sheetHolo.glareX,
        glareY: sheetHolo.glareY,
        glareAlpha: sheetGlareAlpha,
        back: back,
        radius: radius,
        hasHoloFoil: hasHoloFoil,
        showingHolo: hasHoloFoil,
        reducedMesh: hasHoloFoil && sheetHolo.quality === "reduced",
        afterFace: !projectedAthena && useAthenaFx && squash > 0.25 ? function (ctx, rectNow, pose) {
          ctx.save();
          ctx.translate(pose.midX, pose.midY);
          ctx.scale(Math.max(0.02, Math.abs(pose.cy)), Math.max(0.5, pose.cx));
          athenaFx.paint(ctx, { x: -rectNow.w / 2, y: -rectNow.h / 2, w: rectNow.w, h: rectNow.h, r: radius }, now, {
            radius: radius,
            reduced: sheetReducedMotion(),
            nx: sheetHolo.nx,
            ny: sheetHolo.ny,
            skipClip: true,
          });
          ctx.restore();
        } : null,
      }) : { drawn: false };
      if (proj.drawn) {
        drawn = true;
        if (proj.outline && proj.outline.length) {
          c.save();
          c.beginPath();
          c.moveTo(proj.outline[0].x, proj.outline[0].y);
          for (var poi = 1; poi < proj.outline.length; poi++) c.lineTo(proj.outline[poi].x, proj.outline[poi].y);
          c.closePath();
          c.strokeStyle = effLevel >= 2 ? "rgba(197,148,54,0.48)" : "rgba(14,42,46,0.12)";
          c.lineWidth = effLevel >= 2 ? 1.5 : 1.0;
          c.stroke();
          c.restore();
        }
      } else {
        sheetDrawSquashed(c, card, Math.abs(Math.cos(pYaw)), Math.cos(pPitch), function (x, y) {
          c.drawImage(img, x, y, card.w, card.h);
          paintFallbackGlare(x, y);
          if (!projectedAthena && useAthenaFx && squash > 0.25) {
            athenaFx.paint(c, { x: x, y: y, w: card.w, h: card.h, r: radius }, now, {
              radius: radius,
              reduced: sheetReducedMotion(),
              nx: sheetHolo.nx,
              ny: sheetHolo.ny,
            });
          }
          draw.strokeRoundRect(x + 0.5, y + 0.5, card.w - 1, card.h - 1, radius, "rgba(14,42,46,0.12)", 1.0);
        });
        drawn = true;
      }
    }
  }
  if (!drawn) {
    sheetDrawSquashed(c, card, Math.abs(Math.cos(pYaw)), Math.cos(pPitch), function (x, y) {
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
      paintFallbackGlare(x, y);
    });
  }
  // 合成成功轻扫光反馈（零 shadowBlur）
  if (o.showFusionFx !== false && state && state.fusionFx && state.fusionFx.roleId === sel.id && !back) {
    var fxElapsed = now - (state.fusionFx.at || 0);
    if (fxElapsed >= 0 && fxElapsed < 580 && typeof effects.sweep === "function") {
      effects.sweep(card, fxElapsed / 580);
    }
  }
  // #40 详情与大图欣赏页卡下方已有唯一档位选择器，卡面右上角不再重复叠画第二个档位角标
  if (o.showTierBadge === true && !back && squash > 0.5 && selLevel >= 1) {
    if (selLevel >= 2) cardLevel.paintBadge(card.x + card.w - 10, card.y + 10, selLevel, selTimes, {
      align: "right",
      showTimes: false,
    });
  }
}

function paintSheetCard(vp, sel, metrics, state) {
  var m = metrics || sheetMetricsFor(vp, state || { selected: sel });
  var baseCard = layout.sheetCardRect(vp);
  var card = (m.fusionFocus && m.focusCard)
    ? m.focusCard
    : { x: baseCard.x, y: baseCard.y - m.sheetScroll, w: baseCard.w, h: baseCard.h, r: baseCard.r };
  if (card.y + card.h <= m.bodyTop || card.y >= m.bodyBottom) {
    sheetCardRectLast = null;
    sheetAthenaFxActive = false;
    return null;
  }
  sheetCardRectLast = card;
  var isLocked = Boolean(sel.owned === false);

  draw.clipRect(0, m.bodyTop, vp.width || W, Math.max(0, m.bodyBottom - m.bodyTop));
  if (isLocked) {
    sheetAllowParallax = false;
    sheetAthenaFxActive = false;
    // 未拥有角色：只画统一卡背，绝不请求或露出角色立绘
    cardback.paint(card.x, card.y, card.w, card.h, card.r);
    var lockTag = "未拥有";
    var lw = 52;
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
  var W=vp.width || layout.W;
  var PAD=W>=env.WIDE_LAYOUT_MIN_WIDTH ? Math.max(32,(W-1120)/2) : layout.PAD;
  var activeSel = (viewerItems[viewerIndex]) || sel;
  var activeFusion = resolveSheetFusion(state, activeSel);
  var cardMetrics = { fusion: activeFusion };
  var vl = viewerLayout(vp);
  var baseCard = vl.card;
  viewerCardRectLast = baseCard;
  var viewerFlipping = isSheetFlipAnimating(animation.now());
  var tiltDx = !viewerFlipping ? sheetHolo.nx * 3 : 0;
  var tiltDy = !viewerFlipping ? sheetHolo.ny * 2 : 0;
  var card = {
    x: baseCard.x + viewerSwipeOffsetX + tiltDx,
    y: baseCard.y + tiltDy,
    w: baseCard.w,
    h: baseCard.h,
    r: baseCard.r,
  };

  var c = draw.getCtx();
  // The dimmed canvas is also the outside-tap target; the gallery stays bounded.
  c.save();
  c.fillStyle = 'rgba(9,24,28,.62)';
  c.fillRect(0, 0, W, vp.height);
  var galleryX=W>=env.WIDE_LAYOUT_MIN_WIDTH ? PAD-12 : 12;
  fill({x:galleryX,y:Math.max(8,vp.safeTop || 0),w:W-galleryX*2,
    h:vp.height-Math.max(8,vp.safeTop || 0)-Math.max(8,vp.safeBottom || 0)},theme.sheetFill || '#f8f9f8',18);
  c.restore();

  // The catalog number stays stable across ownership filters and browsing order.
  var titleName = activeSel.name || "";
  var totalCount = Math.max(1, viewerItems.length);
  var headerMaxW = vl.close.x - PAD - 12;
  draw.text(titleName, PAD, vl.headerY, {
    size: fitSingleLineSize(titleName, headerMaxW, 17, 12, "600", false),
    weight: "600",
    color: theme.text,
    align: "left",
  });

  var filtered = state.tab === 'collection' && ((state.collectionFilter || 'all') !== 'all' || state.collectionQuery);
  var scopeText = filtered ? '当前筛选' : '已拥有';
  var catalogText = '图鉴 ' + String(catalog.numberOf(activeSel)).padStart(2, '0') + ' / 18';
  var indexText = catalogText + ' · ' + scopeText;
  draw.text(indexText, W / 2, vl.headerY + 24, {size:fitSingleLineSize(indexText, W-PAD*2, 10.5, 9.5, '400', false),color:theme.muted,align:'center'});

  // 右上角安静关闭按钮 ×
  fill(vl.close, "#ffffff", vl.close.r);
  stroke(vl.close, "rgba(14,42,46,0.14)", vl.close.r, 1.0);
  draw.text("×", vl.close.x + vl.close.w / 2, vl.close.y + vl.close.h / 2 + 8, {
    size: 22,
    color: theme.text,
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

  // 复用 sheet 卡面/卡背/holo/视差/雅典娜FX 与所选展示档位规则
  paintSheetCardBody(card, activeSel, cardMetrics, state, {
    showFusionFx: false,
  });

  // 多张已拥有卡时显示安静左右切换箭头（#131 安全区内、不压卡、高清晰样式与今日页统一）
  if (totalCount > 1) {
    var arrowSt = (todayCard.SIDE_ARROW_STYLE && todayCard.SIDE_ARROW_STYLE.enabled) || {
      fill: "#ffffff", border: "rgba(14,124,123,0.42)", borderWidth: 1.2, symbolColor: theme.text,
    };
    fill(vl.prev, arrowSt.fill, vl.prev.r);
    stroke(vl.prev, arrowSt.border, vl.prev.r, arrowSt.borderWidth);
    draw.text("‹", vl.prev.x + vl.prev.w / 2, vl.prev.y + vl.prev.h / 2 + 8, {
      size: 22,
      weight: "600",
      color: arrowSt.symbolColor,
      align: "center",
    });
    fill(vl.next, arrowSt.fill, vl.next.r);
    stroke(vl.next, arrowSt.border, vl.next.r, arrowSt.borderWidth);
    draw.text("›", vl.next.x + vl.next.w / 2, vl.next.y + vl.next.h / 2 + 8, {
      size: 22,
      weight: "600",
      color: arrowSt.symbolColor,
      align: "center",
    });
  }

  var viewerTierZones = [];
  // #130 底部交互提示文案（一屏唯一一处提示，与今日页同手势同说法）
  var isBack = Math.cos(sheetYaw) < 0;
  var hintText = isBack
    ? (totalCount > 1 ? "左右滑切卡（首尾循环）· 点一下翻回正面" : "点一下翻回正面")
    : (totalCount > 1 ? "左右滑切卡（首尾循环）· 按住看反光 · 点一下翻面" : "按住看反光 · 点一下翻面");
  draw.text(hintText, W / 2, vl.hintY, {
    size: fitSingleLineSize(hintText, W-PAD*2, 12.5, 10, '500', false),
    weight: "500",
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
  for (var vti = 0; vti < viewerTierZones.length; vti++) {
    out.push(viewerTierZones[vti]);
  }
  out.push({ id: "viewer-close", rect: vl.close, radius: vl.close.r });
  return out;
}

function paintSheet(vp, state, metrics) {
  var sel = state.selected;
  if (!sel) return [];
  var m = metrics || sheetMetricsFor(vp, state);
  if (sel.id && viewerOpen && !sheetLocked) {
    return paintCardViewer(vp, sel, m, state);
  }
  var zones = paintSheetBackdrop(vp, state, m);
  if (sel.id) {
    var cardZone = paintSheetCard(vp, sel, m, state);
    return cardZone ? [cardZone].concat(zones) : zones;
  }
  sheetCardRectLast = null;
  return zones;
}

/* ==================== 确认弹窗（Canvas 层，小游戏与 Web 预览通用） ==================== */

function renderConfirmModal(vp, state) {
  var W = vp.width || layout.W;
  var modal = state && state.confirmModal;
  if (!modal) return [];
  var c = draw.getCtx();
  var zones = [];

  // 全屏暗幕，阻断底层交互（零 shadowBlur）
  c.save();
  c.globalAlpha = 0.48;
  c.fillStyle = theme.scrim;
  c.fillRect(0, 0, W, vp.height);
  c.restore();
  zones.push({ id: "confirm-backdrop", rect: { x: 0, y: 0, w: W, h: vp.height } });

  var boxW = Math.min(308, W - PAD * 2);
  var textMaxW = boxW - 40;
  var msgLines = modal.message ? wrapStoryText(modal.message, textMaxW, 13, "400", false) : [];
  var lineH = 20;
  var titleTop = 28;
  var msgTop = 56;
  var btnH = 40;
  var boxH = Math.max(164, msgTop + msgLines.length * lineH + 22 + btnH + 20);
  var boxX = Math.round((W - boxW) / 2);
  var boxY = Math.round((vp.height - boxH) / 2);

  if (typeof draw.paintLightSurface === "function") {
    draw.paintLightSurface(boxX, boxY, boxW, boxH, 18, {
      colors: [theme.surfaceTop || "#fffdf7", theme.surfaceMid || "#f6faf9", theme.surfaceBot || "#ebf4f2"],
      angle: 155,
      borderColor: theme.ritualGoldBorder || theme.surfaceBorder || "rgba(197,148,54,0.42)",
      borderWidth: 1.15,
      innerGlow: theme.surfaceInnerGlow || "rgba(255,254,248,0.88)",
    });
  } else {
    gradientFill({ x: boxX, y: boxY, w: boxW, h: boxH }, [theme.shareSheetTop || "#fffdf7", theme.shareSheetMid || "#f5faf9"], 155, 18);
    stroke({ x: boxX, y: boxY, w: boxW, h: boxH }, theme.ritualGoldBorder || "rgba(197,148,54,0.42)", 18, 1.1);
  }
  zones.push({ id: "confirm-card", rect: { x: boxX, y: boxY, w: boxW, h: boxH }, radius: 18 });

  draw.text(modal.title || "确认操作", W / 2, boxY + titleTop, {
    size: 16.5,
    weight: "600",
    serif: true,
    color: theme.text,
    align: "center",
  });

  for (var i = 0; i < msgLines.length; i++) {
    draw.text(msgLines[i], W / 2, boxY + msgTop + i * lineH, {
      size: 13,
      color: theme.body,
      align: "center",
    });
  }

  var btnGap = 12;
  var btnW = (boxW - 36 - btnGap) / 2;
  var btnY = boxY + boxH - btnH - 18;
  var cancelRect = { x: boxX + 18, y: btnY, w: btnW, h: btnH, r: 12 };
  var okRect = { x: boxX + 18 + btnW + btnGap, y: btnY, w: btnW, h: btnH, r: 12 };

  if (typeof draw.paintLightSurface === "function") {
    draw.paintLightSurface(cancelRect.x, cancelRect.y, cancelRect.w, cancelRect.h, cancelRect.r, {
      colors: [theme.pillLightTop || "rgba(255,254,249,0.96)", theme.pillLightBot || "rgba(241,249,247,0.92)"],
      borderColor: theme.surfaceBorder || "rgba(197,148,54,0.34)",
      borderWidth: 1,
      innerGlow: theme.surfaceInnerGlow || "rgba(255,254,248,0.88)",
      shadowSoft: theme.surfaceShadowSoft || "rgba(14,52,58,0.055)",
      shadowAmbient: theme.surfaceShadowAmbient || "rgba(14,52,58,0.028)",
      shadow: true,
    });
  } else {
    fill(cancelRect, theme.closeFill, cancelRect.r);
    stroke(cancelRect, theme.line, cancelRect.r, 0.9);
  }
  draw.text(modal.cancelText || "取消", cancelRect.x + cancelRect.w / 2, cancelRect.y + 25, {
    size: 13.5,
    weight: "600",
    color: theme.body,
    align: "center",
  });
  zones.push({ id: "confirm-cancel", rect: cancelRect, radius: cancelRect.r });

  fill(okRect, modal.danger ? "#d93025" : theme.gold, okRect.r);
  draw.text(modal.confirmText || "确认", okRect.x + okRect.w / 2, okRect.y + 25, {
    size: 13.5,
    weight: "600",
    color: "#ffffff",
    align: "center",
  });
  zones.push({ id: "confirm-ok", rect: okRect, radius: okRect.r });

  return zones;
}


/* ==================== 分享预览 sheet（#45 实际卡图 + 保存/分享，非 toast；#54 平衡断行大字排版） ==================== */
function centeredOverlay(vp, state, paint) {
  var c = draw.getCtx(), x = (vp.width-W)/2;
  // Cover the entire expanded canvas before translating the bounded content.
  c.save();c.globalAlpha=.5;c.fillStyle=theme.scrim;c.fillRect(0,0,x,vp.height);c.fillRect(x+W,0,x,vp.height);c.restore();
  c.save();c.translate(x,0);
  var zones = paint(Object.assign({},vp,{width:W}),state);
  c.restore();
  return zones.map(function (z) {
    var backdrop = /backdrop$/.test(z.id);
    return Object.assign({},z,{rect:Object.assign({},z.rect,{x:backdrop ? 0 : z.rect.x+x,w:backdrop ? vp.width : z.rect.w})});
  });
}

function renderWideSharePreview(vp,state) {
  var prev=state.sharePreview; if(!prev || !prev.role) return [];
  var c=draw.getCtx(), content=shareCard.shareContentOf(prev.role,prev.date);
  var bw=Math.min(1040,vp.width-80), bx=(vp.width-bw)/2;
  var bh=Math.min(vp.height-64,660), by=(vp.height-bh)/2;
  var bodyTop=by+58, bodyBottom=by+bh-120;
  var cardH=Math.max(156,Math.min(470,bodyBottom-bodyTop-8)), cardW=cardH*2/3;
  var cardX=bx+36, tx=cardX+cardW+48, tw=bx+bw-36-tx;
  var nameLines=wrapStoryText(content.roleName,tw,22,'700',true);
  var taskLines=wrapStoryText(content.taskText,tw-32,17,'600',false);
  var mottoLines=content.hasMotto ? wrapStoryText(content.mottoZh,tw,20,'700',true) : [];
  var enLines=content.hasMotto ? wrapStoryText(content.mottoEn,tw,11,'400',true) : [];
  var taskY=bodyTop+nameLines.length*29+24+mottoLines.length*26+enLines.length*16+(content.hasMotto ? 20 : 0);
  var taskH=48+taskLines.length*25;
  prev.scrollMax=Math.max(0,Math.max(bodyTop+cardH,taskY+taskH)-bodyBottom);
  prev.scroll=Math.max(0,Math.min(prev.scroll || 0,prev.scrollMax));
  fill({x:0,y:0,w:vp.width,h:vp.height},'rgba(9,24,28,.55)');
  fill({x:bx,y:by,w:bw,h:bh},theme.sheetFill || '#fffdf8',22);
  draw.text('卡图预览',bx+28,by+30,{size:14,weight:'600',color:theme.muted});
  draw.text(content.dateDisplay,bx+bw-28,by+30,{size:13,weight:'600',color:theme.muted,align:'right'});
  draw.clipRect(bx,bodyTop,bw,bodyBottom-bodyTop);c.translate(0,-prev.scroll);
  cardface.paint(cardX,bodyTop,cardW,cardH,16,prev.role,{border:'rgba(14,42,46,.14)'});
  var y=bodyTop+24;
  nameLines.forEach(function(line){draw.text(line,tx,y,{size:22,weight:'700',serif:true,color:theme.text});y+=29;});
  y+=14;
  mottoLines.forEach(function(line){draw.text(line,tx,y,{size:20,weight:'700',serif:true,color:theme.text});y+=26;});
  enLines.forEach(function(line){draw.text(line,tx,y,{size:11,color:theme.muted});y+=16;});
  fill({x:tx,y:taskY,w:tw,h:taskH},'rgba(14,124,123,.055)',12);
  draw.text('今日任务',tx+16,taskY+24,{size:12,weight:'600',color:'#096362'});
  taskLines.forEach(function(line,i){draw.text(line,tx+16,taskY+51+i*25,{size:17,weight:'600',color:theme.text});});
  draw.restore();
  draw.text(shareCard.BRAND_FOOTER,bx+36,by+bh-52,{size:14,weight:'600',color:theme.muted});
  var save={x:bx+bw-342,y:by+bh-80,w:188,h:46}, close={x:bx+bw-138,y:save.y,w:102,h:46};
  fill(save,theme.primaryFill,23);fill(close,'#ffffff',23);stroke(close,theme.line,23,1);
  draw.text('保存 / 分享',save.x+94,save.y+29,{size:14,weight:'600',color:theme.primaryText || '#fff',align:'center'});
  draw.text('关闭',close.x+51,close.y+29,{size:14,color:theme.text,align:'center'});
  return [{id:'share-backdrop',rect:{x:0,y:0,w:vp.width,h:vp.height}},
    {id:'share-sheet',rect:{x:bx,y:by,w:bw,h:bh}},
    {id:'share-save',role:prev.role,date:prev.date,rect:save,radius:23},{id:'share-close',rect:close,radius:23}];
}

function renderSharePreview(vp, state) {
  if(vp.width>=env.WIDE_LAYOUT_MIN_WIDTH) return renderWideSharePreview(vp,state);
  if (vp.width > W) return centeredOverlay(vp, state, renderSharePreview);
  var prev = state && state.sharePreview;
  if (!prev || !prev.role) return [];
  var c = draw.getCtx();
  var content = shareCard && typeof shareCard.shareContentOf === "function"
    ? shareCard.shareContentOf(prev.role, prev.date)
    : (function () {
      var m = roleLines.mottoOf(prev.role.id) || "";
      return {
        roleName: prev.role.name || "今日角色",
        dateDisplay: String(prev.date || "").replace(/-/g, " · "),
        hasMotto: Boolean(m),
        sectionLabel: m ? "专属金句" : "今日任务",
        bodyText: m || roleLines.taskOf(prev.role.id) || roleLines.lineOf(prev.role.id) || "",
        taskText: roleLines.taskOf(prev.role.id) || "",
        mottoEn: "",
        mottoZh: m,
      };
    })();
  function wrapPreview(text, maxW, size, weight, serif) {
    if (shareCard && typeof shareCard.wrapPosterText === "function") {
      return shareCard.wrapPosterText(c, text, maxW, draw.font(size, weight, serif));
    }
    return wrapStoryText(text, maxW, size, weight, serif);
  }
  c.save(); c.globalAlpha = 0.50; c.fillStyle = theme.scrim; c.fillRect(0, 0, W, vp.height); c.restore();
  // #87/#91/#94 分享预览 sheet：卡图占主导（87 不回归）+ 先测内容反算贴合高度，彻底消除大块无内容白空；柔和暖瓷渐变与全站 surface 一致
  var topScrimMin = Math.max(24, ((vp && vp.safeTop) || 0) + 6);
  var maxSheetH = Math.max(0, vp.height - topScrimMin);
  var safeBot = Math.max(0, (vp && vp.safeBottom) || 0);
  var compactSheet = maxSheetH < 600;
  // #109 分享预览底部操作区与主按钮更大更稳，底部留白与安全区舒展平衡
  var btnPadBot = Math.max(safeBot + 12, compactSheet ? 18 : 22);
  var btnH = compactSheet ? 44 : 48, gap = 10;
  var textMaxW = W - PAD * 2 - 8;
  var taskTextMaxW = W - PAD * 2 - 32;
  var hasMottoAndTask = Boolean(content.hasMotto && content.taskText);

  // 先测量下方文案实际占用高度，再给主卡图充足主导高度，最后按实际内容紧凑收口 sheet 高度（杜绝大片空白）
  // #103 底部任务/品牌大字可读，普绪克金句英文弱化（更小更淡、中文为主，定稿内容一字不改）；其余角色任务大字不挤小字
  var zhSize = 19.5, zhLineH = 23, zhLines = [];
  var enSize = 9.5, enLineH = 12, enGap = 0, enLines = [];
  var peTaskSize = 15, peTaskLineH = 19.5, peTaskLines = [], peTaskBlockH = 0;
  var taskSize = 17, taskLineH = 23, taskLines = [];
  var pillHNoMotto = 21;
  var measuredTextH = 0;
  if (content.hasMotto) {
    var zhText = content.mottoZh || content.bodyText;
    var enText = content.mottoEn || "";
    zhSize = compactSheet ? 18.5 : (hasMottoAndTask ? 19.5 : 20.5);
    zhLineH = compactSheet ? 21.5 : (hasMottoAndTask ? 23 : 25);
    zhLines = wrapPreview(zhText, textMaxW, zhSize, "700", true);
    // #124 分享预览英文清晰可读（10.5–11px 单行不折行、高对比温润灰），仍次于粗体中文主句
    enSize = compactSheet ? 10.5 : 11;
    enLineH = compactSheet ? 13.5 : 14.5;
    enLines = enText ? wrapPreview(enText, textMaxW, enSize, "400", true) : [];
    enGap = enLines.length ? 4 : 0;
    var peTaskStr = String(content.taskText || "").trim();
    peTaskSize = compactSheet ? 14.5 : 15;
    peTaskLines = peTaskStr ? wrapPreview(peTaskStr, taskTextMaxW, peTaskSize, "600", false) : [];
    if (peTaskLines.length > 3) {
      peTaskSize = 14;
      peTaskLines = wrapPreview(peTaskStr, taskTextMaxW, peTaskSize, "600", false);
    }
    peTaskLineH = compactSheet ? 18.5 : 19.5;
    peTaskBlockH = peTaskLines.length ? (12 + 30 + peTaskLines.length * peTaskLineH) : 0;
    measuredTextH = zhLines.length * zhLineH + enGap + enLines.length * enLineH + peTaskBlockH;
  } else {
    taskSize = compactSheet ? 16 : 17;
    taskLines = wrapPreview(content.bodyText, taskTextMaxW, taskSize, "600", false);
    if (taskLines.length > 3) {
      taskSize = 15.5;
      taskLines = wrapPreview(content.bodyText, taskTextMaxW, taskSize, "600", false);
    }
    taskLineH = taskSize >= 17 ? 23 : 21;
    measuredTextH = pillHNoMotto + 13 + taskLines.length * taskLineH;
  }

  var headerToCard = 34;
  var nameGap = compactSheet ? 26 : 28;
  var nameToTextGap = 10;
  var textToFooterGap = 19;
  var footerToBtnGap = compactSheet ? 24 : 26;
  var nonCardH = headerToCard + nameGap + nameToTextGap + measuredTextH + textToFooterGap + footerToBtnGap + btnH + btnPadBot;
  var maxCardW = Math.min(246, W - PAD * 2 - 20);
  var idealCardH = Math.min(368, Math.floor(maxCardW * 3 / 2));
  var availCardH = maxSheetH - nonCardH;
  var cardH = Math.max(156, Math.min(idealCardH, availCardH));
  var cardW = Math.round(cardH * 2 / 3);
  var cardX = Math.round((W - cardW) / 2);

  // 紧凑贴合内容的 sheet 高度：零多余大白空，卡图占比更大更突出
  var sheetH = Math.min(maxSheetH, Math.ceil(nonCardH + cardH));
  var sheetY = vp.height - sheetH;
  var btnY = vp.height - btnH - btnPadBot;
  var footerY = btnY - footerToBtnGap;
  var textZoneBot = footerY - textToFooterGap;
  var cardY = sheetY + headerToCard;

  gradientFill(
    { x: 0, y: sheetY, w: W, h: sheetH + 24 },
    [theme.shareSheetTop || "#fffdf7", theme.shareSheetMid || "#f5faf9", theme.shareSheetBot || "#e8f3f1"],
    160,
    22
  );
  // SE128/#124 分享预览去掉 motif 装饰线与角饰，杜绝任何元素压字或干扰卡面
  stroke({ x: 0.5, y: sheetY + 0.5, w: W - 1, h: sheetH + 24 }, "rgba(14,42,46,0.10)", 22, 1.0);
  draw.text("卡图预览", PAD, sheetY + 24, { size: 13.5, weight: "600", serif: true, color: theme.muted, align: "left" });
  draw.text(content.dateDisplay, W - PAD, sheetY + 24, { size: 13.5, weight: "700", color: theme.text, align: "right" });

  // 卡图与完整文案共用可滚动主体，固定页脚不再盖住内容。
  var dockY = footerY - 19;
  var previewBodyTop = sheetY + headerToCard;
  var previewBodyBottom = dockY - 18;
  var previewContentBottom = cardY + cardH + nameGap + nameToTextGap + measuredTextH + 20;
  prev.scrollMax = Math.max(0, Math.ceil(previewContentBottom - previewBodyBottom));
  prev.scroll = Math.max(0, Math.min(prev.scroll || 0, prev.scrollMax));
  draw.clipRect(0, previewBodyTop, W, Math.max(0, previewBodyBottom - previewBodyTop));
  c.translate(0, -prev.scroll);

  // 卡图柔和单层投影 + 细框衬托大卡图主体
  fill({ x: cardX, y: cardY + 2.5, w: cardW, h: cardH }, "rgba(14,52,58,0.065)", 16);
  cardface.paint(cardX, cardY, cardW, cardH, 16, prev.role, { border: "rgba(14,42,46,0.14)", borderWidth: 1.2 });

  // #99/#103 分享预览底部任务与品牌大标题层级清晰、大字可读（同时保住 #87 主卡图占比 >= 55% 与 #91 无大片白空）
  var nameY = cardY + cardH + nameGap;
  draw.text(content.roleName, W / 2, nameY, { size: fitSingleLineSize(content.roleName, W-PAD*2, compactSheet ? 20 : 22, 15, "700", true), weight: "700", serif: true, color: "#10191c", align: "center" });

  // #80/#91/#99/#103 文案块紧贴角色名下方紧凑排布，任务放柔瓷框内大字可读；普绪克中文为主、英文弱化（更小更淡）
  var textZoneTop = nameY + nameToTextGap;
  var extraSlack = Math.max(0, Math.min(4, Math.round((textZoneBot - textZoneTop - measuredTextH) / 2)));

  if (content.hasMotto) {
    var startY = textZoneTop + extraSlack + zhSize;
    for (var zi = 0; zi < zhLines.length; zi++) {
      draw.text(zhLines[zi], W / 2, startY + zi * zhLineH, { size: zhSize, weight: "700", serif: true, color: "#10191c", align: "center" });
    }
    var afterPreviewMottoY = startY + (zhLines.length - 1) * zhLineH;
    if (enLines.length) {
      var enY = afterPreviewMottoY + enGap + enSize;
      for (var ei = 0; ei < enLines.length; ei++) {
        draw.text(enLines[ei], W / 2, enY + ei * enLineH, { size: enSize, weight: "400", serif: true, color: "rgba(36, 46, 50, 0.80)", align: "center" });
      }
      afterPreviewMottoY = enY + (enLines.length - 1) * enLineH;
    }
    if (peTaskLines.length) {
      var tpBoxX = PAD, tpBoxW = W - PAD * 2;
      var tpBoxY = afterPreviewMottoY + 4;
      var tpBoxH = 30 + peTaskLines.length * peTaskLineH;
      if (typeof draw.paintLightSurface === "function") {
        draw.paintLightSurface(tpBoxX, tpBoxY, tpBoxW, tpBoxH, 12, {
          colors: [theme.surfaceTop || "#fffdf7", theme.surfaceMid || "#f6faf9"],
          borderColor: theme.surfaceBorder || "rgba(197,148,54,0.34)",
          borderWidth: 1,
          innerGlow: theme.surfaceInnerGlow || "rgba(255,254,248,0.88)",
        });
      } else {
        fill({ x: tpBoxX, y: tpBoxY, w: tpBoxW, h: tpBoxH }, "rgba(255,253,248,0.88)", 12);
        stroke({ x: tpBoxX, y: tpBoxY, w: tpBoxW, h: tpBoxH }, "rgba(197,148,54,0.34)", 12, 1);
      }
      var tpW = 66, tpH = 18;
      var tpX = (W - tpW) / 2, tpY = tpBoxY + 4;
      fill({ x: tpX, y: tpY, w: tpW, h: tpH }, "rgba(14,124,123,0.14)", tpH / 2);
      stroke({ x: tpX, y: tpY, w: tpW, h: tpH }, "rgba(14,124,123,0.36)", tpH / 2, 0.9);
      draw.text("今日任务", W / 2, tpY + 13, { size: 11.5, weight: "700", color: "#074e4d", align: "center" });
      var peTaskY = tpY + tpH + 15.5;
      for (var pti = 0; pti < peTaskLines.length; pti++) {
        draw.text(peTaskLines[pti], W / 2, peTaskY + pti * peTaskLineH, { size: peTaskSize, weight: "600", color: "#10191c", align: "center" });
      }
    }
  } else {
    var tBoxX = PAD, tBoxW = W - PAD * 2;
    var tBoxY = textZoneTop + extraSlack;
    var tBoxH = pillHNoMotto + 7 + taskLines.length * taskLineH + 6;
    if (typeof draw.paintLightSurface === "function") {
      draw.paintLightSurface(tBoxX, tBoxY, tBoxW, tBoxH, 12, {
        colors: [theme.surfaceTop || "#fffdf7", theme.surfaceMid || "#f6faf9"],
        borderColor: theme.surfaceBorder || "rgba(197,148,54,0.34)",
        borderWidth: 1,
        innerGlow: theme.surfaceInnerGlow || "rgba(255,254,248,0.88)",
      });
    } else {
      fill({ x: tBoxX, y: tBoxY, w: tBoxW, h: tBoxH }, "rgba(255,253,248,0.88)", 12);
      stroke({ x: tBoxX, y: tBoxY, w: tBoxW, h: tBoxH }, "rgba(197,148,54,0.34)", 12, 1.0);
    }
    var pillW = 76, pillH = pillHNoMotto;
    var pillX = (W - pillW) / 2, pillY = tBoxY + 4;
    fill({ x: pillX, y: pillY, w: pillW, h: pillH }, "rgba(14,124,123,0.14)", pillH / 2);
    stroke({ x: pillX, y: pillY, w: pillW, h: pillH }, "rgba(14,124,123,0.36)", pillH / 2, 1);
    draw.text(content.sectionLabel, W / 2, pillY + 14.5, { size: 11.5, weight: "700", color: "#095e5d", align: "center" });

    var taskStartY = pillY + pillH + 6 + taskSize;
    for (var ti = 0; ti < taskLines.length; ti++) {
      draw.text(taskLines[ti], W / 2, taskStartY + ti * taskLineH, { size: taskSize, weight: "600", color: "#10191c", align: "center" });
    }
  }

  // SE128 分享 sheet 极简浅色底栏（零 glass.capture / 零多余菱星与多层边线）
  draw.restore();
  var dockH = Math.max(0, vp.height - dockY);
  draw.fillRect(0, dockY, W, dockH, "#fafbfa");
  draw.fillRect(0, dockY, W, 1, "rgba(14,42,46,0.08)");

  // 预览底部简洁品牌标题（日期仅顶部保留一处不再重复）
  var previewFooter = content.brandFooter || "每日角色 · 希腊神话";
  draw.text(previewFooter, W / 2, footerY, {
    size: compactSheet ? 15 : 16,
    weight: "700",
    serif: true,
    color: "#0b2429",
    align: "center",
  });
  if (prev.scrollMax > 0) draw.text(prev.scroll >= prev.scrollMax ? "向上查看卡图 ↑" : "下滑查看完整文案 ↓", W / 2, dockY - 3,
    {size: 10, color: '#425b54', align: 'center'});

  // #107/#109/#110 分享底部主按钮加大加稳（48px 高、65% 主宽），次按钮统一浅瓷 surface
  var hasShareGrad = Boolean(c && typeof c.createLinearGradient === "function" && typeof draw.gradient === "function");
  var priW = Math.round((W - PAD * 2 - gap) * 0.65), secW = W - PAD * 2 - gap - priW;
  var pressed = state.pressedZoneId;
  var btnR = btnH / 2;
  var pri = { x: PAD, y: btnY, w: priW, h: btnH, r: btnR };
  var priPy = pressed === "share-save" ? btnY + 1 : btnY;
  if (pressed !== "share-save") {
    fill({ x: pri.x, y: priPy + 1.8, w: pri.w, h: pri.h }, "rgba(10,74,74,0.16)", btnR);
  }
  if (pressed !== "share-save" && hasShareGrad) {
    gradientFill({ x: pri.x, y: priPy, w: pri.w, h: pri.h }, ["#118a89", theme.primaryFill || "#0e7c7b", "#0a6968"], 180, btnR);
  } else {
    fill({ x: pri.x, y: priPy, w: pri.w, h: pri.h }, pressed === "share-save" ? theme.primaryPressed : theme.primaryFill, btnR);
  }
  stroke({ x: pri.x + 1.5, y: priPy + 1.5, w: pri.w - 3, h: pri.h - 3 }, "rgba(255,250,234,0.24)", Math.max(0, btnR - 1.5), 0.9);
  stroke({ x: pri.x + 0.5, y: priPy + 0.5, w: pri.w - 1, h: pri.h - 1 }, theme.primaryBorder || "rgba(197,148,54,0.52)", btnR - 0.5, 1.2);
  draw.text("保存并分享", pri.x + priW / 2, priPy + btnH / 2 + 5.5, {
    size: compactSheet ? 14.5 : 15.5,
    weight: "700",
    color: "#ffffff",
    align: "center",
  });
  var sec = { x: PAD + priW + gap, y: btnY, w: secW, h: btnH, r: btnR };
  var secPy = pressed === "share-close" ? btnY + 1 : btnY;
  if (pressed !== "share-close" && typeof draw.paintLightSurface === "function") {
    draw.paintLightSurface(sec.x, secPy, sec.w, sec.h, btnR, {
      colors: [theme.pillLightTop || "rgba(255,254,249,0.96)", theme.pillLightBot || "rgba(241,249,247,0.92)"],
      borderColor: theme.surfaceBorder || "rgba(197,148,54,0.34)",
      borderWidth: 1.05,
      innerGlow: theme.surfaceInnerGlow || "rgba(255,254,248,0.88)",
      shadow: true,
    });
  } else {
    fill({ x: sec.x, y: secPy, w: sec.w, h: sec.h }, pressed === "share-close" ? theme.ghostPressed : "rgba(255,253,248,0.92)", btnR);
    stroke({ x: sec.x + 0.5, y: secPy + 0.5, w: sec.w - 1, h: sec.h - 1 }, theme.surfaceBorder || "rgba(197,148,54,0.34)", btnR - 0.5, 1.0);
  }
  draw.text("关闭", sec.x + secW / 2, secPy + btnH / 2 + 5.2, {
    size: compactSheet ? 14 : 14.5,
    weight: "600",
    color: theme.ghostText,
    align: "center",
  });
  return [
    { id: "share-backdrop", rect: { x: 0, y: 0, w: W, h: sheetY } },
    { id: "share-sheet", rect: { x: 0, y: sheetY, w: W, h: sheetH } },
    { id: "share-save", role: prev.role, date: prev.date, rect: pri, radius: btnR },
    { id: "share-close", rect: sec, radius: btnR },
  ];
}

/* ==================== 合成结果庆祝屏（#44 全屏大卡 + 庆祝光效 + 金色大字 + 确认按钮） ==================== */

function resolveCelebrationRole(state, roleId) {
  if (!roleId) return null;
  if (state && state.selected && state.selected.id === roleId) return state.selected;
  var cards = state && state.collection && Array.isArray(state.collection.cards) ? state.collection.cards : [];
  for (var i = 0; i < cards.length; i++) {
    if (cards[i] && cards[i].id === roleId) return cards[i];
  }
  try {
    var rolesMod = require("../data/roles.js");
    var list = (rolesMod && rolesMod.roles) || [];
    for (var j = 0; j < list.length; j++) {
      if (list[j] && list[j].id === roleId) return list[j];
    }
  } catch (_) {}
  return null;
}

function renderFusionCelebration(vp, state) {
  if (vp.width > W) return centeredOverlay(vp, state, renderFusionCelebration);
  var cel = state && state.fusionCelebration;
  if (!cel) return [];
  var role = resolveCelebrationRole(state, cel.roleId);
  var c = draw.getCtx();
  var now = animation.now();
  var reduced = sheetReducedMotion();
  var safeTop = Math.max(0, (vp && vp.safeTop) || 0);
  var safeBottom = Math.max(0, (vp && vp.safeBottom) || 0);
  var isEffect = cel.target === "effect" || cel.tier >= 3;
  var celTier = isEffect ? 3 : 2;
  var elapsed = Math.max(0, now - (cel.at || 0));
  var enterScale = reduced ? 1 : animation.tween(0.86, 1, cel.at || 0, 360, "outCubic", now);
  var fadeIn = animation.tween(0, 1, cel.at || 0, 220, "outCubic", now);
  var celP = reduced ? 0.35 : ((elapsed % 1800) / 1800);

  // 1. #62 合成庆祝深青色舞台底（仅限庆祝/揭晓时刻，整体明亮主题不推翻，让光线与卡图强对比 pop）
  c.save();
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-over";
  gradientFill(
    { x: 0, y: 0, w: W, h: vp.height },
    isEffect
      ? [theme.stageDeepTop || "#092028", "#133b44", theme.stageDeepBottom || "#071a22"]
      : [theme.stageDeepTop || "#092028", theme.stageDeepMid || "#0f3842", theme.stageDeepBottom || "#071a22"],
    155,
    0
  );
  if (typeof effects.paintMotif === "function") {
    effects.paintMotif(c, W, vp.height, {
      goldLine: theme.stageMotifGold || "rgba(238,200,112,0.48)",
      goldAccent: theme.stageKickerText || "#f5d88a",
      tealLine: theme.stageMotifTeal || "rgba(68,198,194,0.34)",
    });
  }
  c.restore();

  var topY = safeTop + 34;
  var kickerY = topY + 14;
  var headlineY = kickerY + 34;
  var btnH = 44;
  var btnW = 220;
  var btnY = vp.height - Math.max(24, safeBottom + 24) - btnH;
  var subCopyY = btnY - 22;
  var roleNameY = subCopyY - 24;

  var availTop = headlineY + 20;
  var availBottom = roleNameY - 24;
  var availH = Math.max(150, availBottom - availTop);
  var cardH = Math.min(availH, Math.round((W - 56) * 1.5));
  var cardW = Math.round(cardH * 2 / 3);
  var cardR = Math.max(14, Math.round(18 * (cardH / 300)));
  var cx = W / 2;
  var cy = availTop + availH / 2;
  var localRect = { x: -cardW / 2, y: -cardH / 2, w: cardW, h: cardH, r: cardR };
  var accent = isEffect ? (theme.ritualGold || "#c59436") : (theme.gold || "#0e7c7b");

  // 2. 金色大字时刻（#43 + #44 + #60 + #62 深青舞台高对比暖金字）
  draw.text(isEffect ? "终于合出来啦" : "升级成功啦", W / 2, kickerY, {
    size: 12.5,
    weight: "600",
    color: theme.stageKickerText || "#f5d88a",
    align: "center",
    alpha: fadeIn,
  });
  var bigTitle = isEffect ? "特效卡合好啦！" : "彩光卡合好啦！";
  draw.text(bigTitle, W / 2, headlineY, {
    size: 25,
    weight: "600",
    serif: true,
    color: isEffect ? (theme.stageGoldText || "#ffe69e") : "#8cf0ea",
    align: "center",
    alpha: fadeIn,
  });

  // 3. 统一居中变换：庆祝光线/粉色与暖金光晕 + 升级后大卡面 + 扫光 + 粒子（零错位零残影）
  c.save();
  c.globalAlpha *= fadeIn;
  c.translate(cx, cy);
  c.scale(enterScale, enterScale);
  if (typeof effects.revealCelebrate === "function") {
    effects.revealCelebrate(localRect, celP, accent, reduced);
  }
  if (typeof effects.halo === "function") {
    effects.halo(localRect, isEffect ? "#d89c2e" : "#22a6a3", 0.92);
  }
  if (role) {
    var usePar = isEffect && fusion.shouldUseParallax(role, celTier, "sheet");
    var parLayers = usePar ? parallaxCard.layersFor(role) : null;
    if (!parLayers || !parallaxCard.paint(
      localRect.x, localRect.y, localRect.w, localRect.h, localRect.r,
      role, parLayers, 0, 0,
      { border: isEffect ? (theme.ritualGold || "#c59436") : (theme.gold || "#0e7c7b"), borderWidth: 1.8, level: celTier },
      sheetParallax.glowCanvasFor(role, parLayers)
    )) {
      cardface.paint(localRect.x, localRect.y, localRect.w, localRect.h, localRect.r, role, {
        nameSize: 30,
        tagline: false,
        border: isEffect ? (theme.ritualGold || "#c59436") : (theme.gold || "#0e7c7b"),
        borderWidth: 1.8,
      });
    }
    if (isEffect && fusion.shouldUseAthenaFx(role, celTier, "sheet")) {
      athenaFx.paint(c, localRect, now, {
        radius: localRect.r,
        reduced: reduced,
        nx: 0,
        ny: 0,
      });
    }
    cardLevel.paintBorder(localRect.x, localRect.y, localRect.w, localRect.h, localRect.r, celTier);
    cardLevel.paintBadge(localRect.x + localRect.w - 10, localRect.y + 10, celTier, 1, {
      align: "right",
      showTimes: false,
    });
  }
  if (typeof effects.sweep === "function") {
    effects.sweep(localRect, animation.progress((cel.at || 0) + 120, 560, now));
  }
  if (typeof effects.burst === "function") {
    effects.burst(localRect, animation.progress((cel.at || 0) + 40, 1050, now), isEffect ? "#d89c2e" : "#e67c9a", (cel.roleId || "").length + celTier, 24);
  }
  c.restore();

  // 4. #60/#62 角色与档位说明（深青舞台高亮文字，自然用户人话）
  var tierLabel = isEffect ? "专属动态特效卡" : "晃动泛彩的彩光卡";
  var roleLine = role && role.name ? (role.name + " · " + tierLabel) : tierLabel;
  draw.text(roleLine, W / 2, roleNameY, {
    size: fitSingleLineSize(roleLine, W - PAD * 2, 15.5, 12, "600", true),
    weight: "600",
    serif: true,
    color: theme.stageBodyText || "#f5f3ec",
    align: "center",
    alpha: fadeIn,
  });
  var subCopy = isEffect
    ? "已经帮你换上这张特效卡，点开就能看专属动态"
    : "已经帮你换上这张彩光卡，晃一晃就能看流光";
  draw.text(subCopy, W / 2, subCopyY, {
    size: fitSingleLineSize(subCopy, W - PAD * 2, 12.5, 10.5, "400", false),
    color: "rgba(235,244,242,0.88)",
    align: "center",
    alpha: fadeIn,
  });

  // 5. 确认主按钮（恒为实心 primary）
  var btnX = Math.round((W - btnW) / 2);
  var pressed = state.pressedZoneId === "fusion-celebrate-close";
  var py = pressed ? btnY + 1 : btnY;
  var r = btnH / 2;
  c.save();
  c.globalAlpha *= fadeIn;
  draw.roundRect(btnX, py, btnW, btnH, r);
  c.fillStyle = pressed
    ? (theme.primaryPressed || "#0a5e5d")
    : (isEffect ? (theme.ritualGold || "#c59436") : (theme.primaryFill || "#0e7c7b"));
  c.fill();
  draw.strokeRoundRect(
    btnX + 0.5, py + 0.5, btnW - 1, btnH - 1, Math.max(0, r - 0.5),
    isEffect ? "rgba(255,244,210,0.85)" : (theme.primaryBorder || "rgba(197,148,54,0.52)"),
    1.2
  );
  draw.text("收下新卡", btnX + btnW / 2, py + btnH / 2 + 5, {
    size: 14.5,
    weight: "600",
    color: theme.primaryText || "#ffffff",
    align: "center",
  });
  c.restore();

  return [
    { id: "fusion-celebrate-backdrop", rect: { x: 0, y: 0, w: W, h: vp.height }, radius: 0 },
    { id: "fusion-celebrate-close", rect: { x: btnX, y: btnY, w: btnW, h: btnH }, radius: r },
  ];
}

/* ==================== #121 激励视频预览模拟层（Canvas 层，克制倒计时 + 明确提示 + 可取消不发奖） ==================== */

function renderAdMockOverlay(vp, state) {
  var W = vp.width || layout.W;
  var mock = state && state.adMock;
  if (!mock || !mock.active) return [];
  var c = draw.getCtx();
  var zones = [];

  c.save();
  c.globalAlpha = 0.48;
  c.fillStyle = theme.scrim;
  c.fillRect(0, 0, W, vp.height);
  c.restore();
  zones.push({ id: "ad-mock-backdrop", rect: { x: 0, y: 0, w: W, h: vp.height } });

  var boxW = Math.min(308, W - PAD * 2);
  var boxH = 216;
  var boxX = Math.round((W - boxW) / 2);
  var boxY = Math.round((vp.height - boxH) / 2);

  if (typeof draw.paintLightSurface === "function") {
    draw.paintLightSurface(boxX, boxY, boxW, boxH, 18, {
      colors: ["#ffffff", "#f6faf9"],
      angle: 180,
      borderColor: "rgba(14,124,123,0.22)",
      borderWidth: 1.1,
      innerGlow: "",
      shadow: false,
    });
  } else {
    fill({ x: boxX, y: boxY, w: boxW, h: boxH }, "#ffffff", 18);
    stroke({ x: boxX, y: boxY, w: boxW, h: boxH }, "rgba(14,124,123,0.22)", 18, 1.1);
  }
  zones.push({ id: "ad-mock-card", rect: { x: boxX, y: boxY, w: boxW, h: boxH }, radius: 18 });

  draw.text("激励视频（预览模拟）", W / 2, boxY + 32, {
    size: 16,
    weight: "600",
    serif: true,
    color: theme.text,
    align: "center",
  });

  var sec = Math.max(1, Math.ceil((typeof mock.remainingMs === "number" ? mock.remainingMs : (mock.remainingSec || 3) * 1000) / 1000));
  draw.text("模拟播放中 · 剩余 " + sec + " 秒", W / 2, boxY + 66, {
    size: 15,
    weight: "700",
    color: theme.gold || "#0e7c7b",
    align: "center",
  });

  var barX = boxX + 24;
  var barW = boxW - 48;
  var barY = boxY + 84;
  var barH = 5;
  var prog = Math.max(0, Math.min(1, Number(mock.progress) || 0));
  fill({ x: barX, y: barY, w: barW, h: barH }, "rgba(14,42,46,0.08)", barH / 2);
  if (prog > 0) {
    fill({ x: barX, y: barY, w: Math.max(barH, barW * prog), h: barH }, theme.gold || "#0e7c7b", barH / 2);
  }

  var noticeText = mock.notice || "预览模拟，正式版为微信激励视频";
  draw.text(noticeText, W / 2, boxY + 114, {
    size: fitSingleLineSize(noticeText, boxW - 32, 12.5, 10.5, "500", false),
    weight: "500",
    color: theme.body,
    align: "center",
  });
  draw.text("倒计时结束后发放 +1 次翻卡机会", W / 2, boxY + 136, {
    size: 12,
    weight: "400",
    color: theme.muted,
    align: "center",
  });

  var cancelW = 168;
  var cancelH = 36;
  var cancelRect = {
    x: Math.round((W - cancelW) / 2),
    y: boxY + boxH - cancelH - 20,
    w: cancelW,
    h: cancelH,
    r: cancelH / 2,
  };
  var pressed = state && state.pressedZoneId === "ad-mock-cancel";
  fill(cancelRect, pressed ? "rgba(14,124,123,0.10)" : "#ffffff", cancelRect.r);
  stroke(cancelRect, "rgba(14,42,46,0.22)", cancelRect.r, 1);
  draw.text("取消观看（不发放）", cancelRect.x + cancelRect.w / 2, cancelRect.y + cancelRect.h / 2 + 4.5, {
    size: 12.5,
    weight: "500",
    color: theme.body,
    align: "center",
  });
  zones.push({ id: "ad-mock-cancel", rect: cancelRect, radius: cancelRect.r });

  return zones;
}

/* ==================== 提示条 ==================== */

function toastRect(vp, state) {
  var textStr = (state && state.toast) || "";
  var safeTop = Math.max(0, (vp && vp.safeTop) || 0);
  var inSheet = Boolean(state && state.selected);
  var maxW = inSheet && viewerOpen ? Math.min(layout.innerW(), W - 124) : layout.innerW();
  var w = Math.min(maxW, draw.measure(textStr, 13) + 38);
  var h = 34;
  var y;
  if (inSheet) {
    if (viewerOpen) {
      y = safeTop + 14;
    } else {
      var sheet = layout.sheetRect(vp);
      // 详情弹层打开时，提示条落在弹层上方暗幕区，绝不遮挡卡面、档位、合成按钮和底部关闭键
      y = sheet.y >= safeTop + h + 16
        ? Math.max(safeTop + 10, Math.min(sheet.y - h - 10, safeTop + 52))
        : safeTop + 8;
    }
  } else {
    // 主页面提示条落在标题下方留白带，绝不遮挡主卡面、激励视频按钮或今日任务面板
    y = safeTop + 50;
  }
  return {
    x: (W - w) / 2,
    y: y,
    w: w,
    h: h,
    r: h / 2,
  };
}

function renderTaskUndo(vp, state) {
  var undo = state.taskUndo;
  if (!undo || animation.now() - undo.at > 5000 || state.tab !== 'today' || state.selected || state.sharePreview || state.confirmModal || state.adMock || state.fusionCelebration || (state.anim && state.anim.kind)) return [];
  var r = {x:PAD, y:vp.safeTop+50, w:layout.innerW(), h:34};
  fill(r, '#153b35', 14);
  draw.text(undo.done ? '今日任务已完成' : '已取消打勾', r.x+14, r.y+22, {size:12,color:'#ffffff'});
  draw.text('撤销', r.x+r.w-30, r.y+22, {size:13,weight:'600',color:'#ffdc93',align:'center'});
  return [{id:'task-feedback',rect:r}, {id:'task-undo', rect:{x:r.x+r.w-64,y:r.y,w:64,h:r.h}}];
}
function renderToast(vp, state) {
  if (!state.toast) return;
  if (state.fusionCelebration) return;
  var age = animation.now() - (state.toastAt || 0);
  if (age > 2000) return;
  var alpha = animation.tween(1, 0, (state.toastAt || 0) + 1700, 300);
  var r = toastRect(vp, state);

  var c = draw.getCtx();
  c.save();
  c.globalAlpha = alpha;
  // Liquid glass pill; falls back to the flat fill when unavailable.
  if (!glass.paint(r.x, r.y, r.w, r.h, r.r, { tint: "rgba(28,28,30,0.82)", hairline: "rgba(255,255,255,0.22)", shadowH: 6, shadowAlpha: 0.22 })) {
    fill(r, theme.toastFill, r.r);
    stroke(r, theme.frame, r.r, 1);
  }
  draw.text(state.toast, r.x + r.w / 2, r.y + 21.5, {
    size: 13,
    weight: "500",
    color: theme.toastText,
    align: "center",
  });
  c.restore();
}

module.exports = {
  renderTaskUndo: renderTaskUndo,
  header: header,
  renderTodayShareButton: renderTodayShareButton,
  tabbarRects: tabbarRects,
  renderTabbar: renderTabbar,
  renderToday: renderToday,
  renderIdle: renderIdle,
  renderDrawn: renderDrawn,
  renderCollection: renderCollection,
  renderFusion: renderFusion,
  resolvePreferredRoleId: resolvePreferredRoleId,
  collectionHintText: collectionHintText,
  stageHintText: stageHintText,
  renderSheet: renderSheet,
  sheetMetricsFor: sheetMetricsFor,
  renderFusionCelebration: renderFusionCelebration,
  renderConfirmModal: renderConfirmModal,
  renderAdMockOverlay: renderAdMockOverlay,
  renderSharePreview: renderSharePreview,
  sheetHolo: sheetHoloController,
  cardViewer: cardViewerController,
  toastRect: toastRect,
  renderToast: renderToast,
  fill: fill,
  stroke: stroke,
  gradientFill: gradientFill,
  TABS: TABS,
};
