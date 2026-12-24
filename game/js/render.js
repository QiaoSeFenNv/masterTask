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

/** 顶部状态栏 + 标题，返回标题基线 y（#82 象牙瓷白顶栏微釉 + 香槟金日期徽章，提升 chrome 质感而不抢卡面） */
function header(vp, title, sub) {
  var c = draw.getCtx();
  var glazeH = vp.safeTop + 62;
  if (c && typeof c.createLinearGradient === "function" && typeof draw.gradient === "function") {
    c.save();
    c.fillStyle = draw.gradient(0, 0, 0, glazeH, [
      [0, theme.headerGlazeTop || "rgba(255,253,246,0.68)"],
      [0.62, "rgba(255,253,246,0.28)"],
      [1, theme.headerGlazeBot || "rgba(255,253,246,0)"],
    ]);
    c.fillRect(0, 0, vp.width || W, glazeH);
    c.restore();
  }
  draw.text(title, PAD, vp.safeTop + 40, {
    size: 26,
    weight: "600",
    serif: true,
    color: theme.text,
  });
  if (title) {
    // #43/#66/#82 金青仪式眉饰（锐利渐变短条 + 双金青菱形，与全站 motif 一致）
    gradientFill(
      { x: PAD, y: vp.safeTop + 48, w: 34, h: 2.6 },
      [theme.ritualGold || "#c59436", theme.gold || "#0e7c7b"],
      0,
      1.3
    );
    paintGoldDiamond(c, PAD + 41, vp.safeTop + 49.3, 2.9, theme.ritualGold || "#c59436");
    paintGoldDiamond(c, PAD + 49, vp.safeTop + 49.3, 2.0, theme.gold || "#0e7c7b");
  }
  if (sub) {
    // 只有一个主题，没有「换背景」按钮，副标题以克制香槟金瓷白微章贴安全右沿
    var safeRight = Math.max(0, (vp && vp.safeRight) || 0);
    var rightEdge = (vp.width || W) - Math.max(PAD, safeRight + 16);
    var subW = typeof draw.measure === "function" ? draw.measure(sub, 12, "600", false) : (sub.length * 8);
    var chipW = Math.max(60, Math.ceil(subW + 18));
    var chipH = 22;
    var chipX = rightEdge - chipW;
    var chipY = vp.safeTop + 23;
    if (typeof draw.paintLightSurface === "function") {
      draw.paintLightSurface(chipX, chipY, chipW, chipH, chipH / 2, {
        colors: [theme.pillLightTop || "rgba(255,254,249,0.96)", theme.pillLightBot || "rgba(241,249,247,0.92)"],
        angle: 180,
        borderColor: theme.surfaceBorder || theme.chromePillBorder || "rgba(197,148,54,0.34)",
        borderWidth: 1,
        innerGlow: theme.surfaceInnerGlow || "rgba(255,254,248,0.88)",
        shadowSoft: theme.surfaceShadowSoft || "rgba(14,52,58,0.055)",
        shadowAmbient: theme.surfaceShadowAmbient || "rgba(14,52,58,0.028)",
        shadow: true,
      });
    } else {
      fill({ x: chipX, y: chipY, w: chipW, h: chipH }, theme.chromePillFill || "rgba(255,252,244,0.78)", chipH / 2);
      stroke({ x: chipX + 0.5, y: chipY + 0.5, w: chipW - 1, h: chipH - 1 }, theme.chromePillBorder || "rgba(197,148,54,0.36)", chipH / 2 - 0.5, 0.9);
    }
    draw.text(sub, chipX + chipW / 2, chipY + 15, {
      size: 12,
      weight: "600",
      color: theme.ritualGoldInk || theme.ritualGoldDeep || theme.muted,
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
  var w = W / TABS.length;
  return TABS.map(function (t, i) {
    return { id: t.id, label: t.label, x: i * w, y: y, w: w, h: h, r: 0 };
  });
}

function renderTabbar(vp, active, opts) {
  var rects = tabbarRects(vp);
  var top = rects[0].y;
  var barH = vp.safeBottom + layout.tabbarH();
  var onDarkStage = Boolean(opts && opts.onDarkStage);
  var c = draw.getCtx();
  var hasGrad = Boolean(c && typeof c.createLinearGradient === "function" && typeof draw.gradient === "function");

  // #88/#92/#102/#105 明亮屏底栏上方铺 18px 柔和微阴影带（玻璃与纯色回退共用），与外层浅青背景自然融合托起悬浮质感；
  // #86/#98 深青舞台下跳过暗阴影带，防止暗带压黑海瓷柔雾接缝。
  if (!onDarkStage && hasGrad) {
    var shadowH = 18;
    c.save();
    c.fillStyle = draw.gradient(0, top - shadowH, 0, top, TAB_SHADOW_LIGHT_STOPS);
    c.fillRect(0, top - shadowH, W, shadowH);
    c.restore();
  }

  // Liquid glass: frosted backdrop + warm porcelain-celadon glaze; skip built-in dark shadow so #86/#88/#102/#105 control contrast cleanly.
  var glassPainted = glass.paint(0, top, W, barH, 0, {
    tint: onDarkStage ? (theme.tabbarDarkFuseTint || "rgba(244,250,248,0.74)") : theme.glassTint,
    hairline: onDarkStage ? "rgba(14,124,123,0.14)" : (theme.tabbarBorder || theme.glassHairline),
    shadow: false,
    shine: onDarkStage ? 0.04 : 0.12,
  });
  if (glassPainted) {
    if (onDarkStage && hasGrad) {
      var veilH = Math.min(20, barH);
      c.save();
      c.fillStyle = draw.gradient(0, top, 0, top + veilH, TAB_DARK_TOP_VEIL_STOPS);
      c.fillRect(0, top, W, veilH);
      c.restore();
    } else if (!onDarkStage && hasGrad) {
      c.save();
      c.fillStyle = draw.gradient(0, top, 0, top + barH, TAB_GLASS_GLAZE_LIGHT_STOPS);
      c.fillRect(0, top, W, barH);
      c.restore();
    }
  } else if (hasGrad) {
    c.save();
    c.fillStyle = draw.gradient(0, top, 0, top + barH, onDarkStage ? TAB_SURFACE_DARK_FUSE_STOPS : TAB_SURFACE_LIGHT_STOPS);
    c.fillRect(0, top, W, barH);
    c.restore();
  } else {
    draw.fillRect(0, top, W, barH, theme.tabbarFill);
  }

  // #86/#88/#98/#102/#105 顶沿柔化接缝与金青渐变点缀（深舞台两端淡出至 0 保持 #98 融接，明亮屏加强金青细边+内高光）
  if (hasGrad) {
    c.save();
    c.fillStyle = draw.gradient(0, top, W, top, onDarkStage ? TAB_RIM_DARK_FUSE_STOPS : TAB_RIM_GOLD_TEAL_STOPS);
    c.fillRect(0, top, W, 1);
    if (!onDarkStage) {
      c.fillStyle = draw.gradient(0, top + 1, W, top + 1, TAB_INNER_GLOW_STOPS);
      c.fillRect(0, top + 1, W, 1);
    }
    c.restore();
  } else {
    draw.fillRect(0, top, W, 1, onDarkStage ? "rgba(14,124,123,0.10)" : (theme.tabbarBorder || "rgba(14,124,123,0.28)"));
  }

  // #113 白底栏外层 premium 悬浮托盘（与 #107/#110 浅 surface 语言一致：暖瓷渐变 + 柔和双层影 + 内高光 + 细金边，明亮不暗黑，不挡内容、不改 tabbarRects 命中区）
  var trayX = 12;
  var trayY = top + 4;
  var trayW = W - 24;
  var trayH = 50;
  var trayR = 16;
  if (typeof draw.paintLightSurface === "function") {
    draw.paintLightSurface(trayX, trayY, trayW, trayH, trayR, {
      colors: [theme.surfaceTop || "#fffdf7", theme.surfaceMid || "#f6faf9", theme.surfaceBot || "#ebf4f2"],
      angle: 162,
      borderColor: theme.ritualGoldBorder || theme.surfaceBorder || "rgba(197,148,54,0.44)",
      borderWidth: 1.1,
      innerGlow: theme.surfaceInnerGlow || "rgba(255,254,248,0.92)",
      shadowSoft: theme.surfaceShadowSoft || "rgba(14,52,58,0.055)",
      shadowAmbient: theme.surfaceShadowAmbient || "rgba(14,52,58,0.028)",
      shadow: true,
    });
  } else {
    fill({ x: trayX, y: trayY + 1.4, w: trayW, h: trayH }, theme.surfaceShadowSoft || "rgba(14,52,58,0.055)", trayR);
    gradientFill({ x: trayX, y: trayY, w: trayW, h: trayH }, [theme.surfaceTop || "#fffdf7", theme.surfaceMid || "#f6faf9", theme.surfaceBot || "#ebf4f2"], 162, trayR);
    stroke({ x: trayX + 0.5, y: trayY + 0.5, w: trayW - 1, h: trayH - 1 }, theme.ritualGoldBorder || "rgba(197,148,54,0.44)", trayR - 0.5, 1.1);
  }

  // #88/#102/#113 托盘内中轴分隔线 + 金青菱星 motif（提升辨识度与仪式存在感，保持 Apple 明亮不暗黑）
  if (rects.length === 2) {
    draw.fillRect(Math.round(W / 2) - 0.5, trayY + 12, 1, 26, "rgba(14,124,123,0.18)");
    paintGoldDiamond(c, W / 2, trayY + 25, 2.6, theme.ritualGold || "#c59436");
  }
  paintGoldDiamond(c, trayX + 9, trayY + 25, 1.9, "rgba(197,148,54,0.62)");
  paintGoldDiamond(c, trayX + trayW - 9, trayY + 25, 1.9, "rgba(197,148,54,0.62)");

  rects.forEach(function (r) {
    var on = r.id === active;
    var cx = r.x + r.w / 2;
    if (on) {
      var pillW = 128, pillH = 40;
      var pillX = cx - pillW / 2;
      var pillY = top + 9;
      // #107/#113 激活胶囊柔和悬浮层次 + 内瓷高光 + 细金边（零 shadowBlur）
      fill({ x: pillX, y: pillY + 1.4, w: pillW, h: pillH }, theme.surfaceShadowSoft || "rgba(14,52,58,0.06)", pillH / 2);
      gradientFill(
        { x: pillX, y: pillY, w: pillW, h: pillH },
        ["rgba(255,254,249,0.94)", "rgba(14,124,123,0.14)", "rgba(197,148,54,0.16)"],
        135,
        pillH / 2
      );
      stroke(
        { x: pillX + 1.5, y: pillY + 1.5, w: pillW - 3, h: pillH - 3 },
        theme.surfaceInnerGlow || "rgba(255,254,248,0.88)",
        pillH / 2 - 1.5,
        0.9
      );
      stroke(
        { x: pillX + 0.5, y: pillY + 0.5, w: pillW - 1, h: pillH - 1 },
        theme.tabActiveBorder || "rgba(197,148,54,0.62)",
        pillH / 2 - 0.5,
        1.25
      );
    }
    paintTabIcon(c, r.id, cx, top + 21, on);
    draw.text(r.label, cx, top + 43, {
      size: 12.5,
      color: on ? (theme.tabActiveText || "#085453") : (theme.tabInactiveText || "#1f333a"),
      align: "center",
      weight: on ? "700" : "600",
    });
    if (on) {
      gradientFill(
        { x: cx - 16, y: top + 50.5, w: 32, h: 2.8 },
        [theme.ritualGold || "#c59436", theme.gold || "#0e7c7b"],
        0,
        1.4
      );
    }
  });
  // #88/#100/#105 外层白底栏底沿克制金青收边细线（Apple 明亮不暗黑，零 shadowBlur）
  if (hasGrad && barH > 2) {
    c.save();
    c.fillStyle = draw.gradient(0, top + barH - 1, W, top + barH - 1, TAB_RIM_GOLD_TEAL_STOPS);
    c.fillRect(0, top + barH - 1, W, 1);
    c.restore();
  }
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
  var inReveal = Boolean(state && state.anim && state.anim.kind === "reveal");
  return todayCard.render(vp, state, {holoEnabled: state.tab === "today" &&
    state.status === "ready" && !inReveal && !(state.anim && state.anim.kind) && !state.selected && !roleVideo.isActive(),
    suppressHints: inReveal,
    videoHint: !inReveal && !roleVideo.isActive()});
}

/** #75 外层状态提示与画布同源：揭晓屏只留开始/继续语义，今日屏只留翻面提示，绝不同屏打架 */
function stageHintText(state, opts) {
  var o = opts || {};
  var st = state || {};
  if (st.confirmModal) return "请确认是否清空当前记录（点确认清空，或点取消返回）";
  if (st.sharePreview) return "分享预览：保存或分享今日卡图";
  if (st.fusionCelebration) return "合成成功！点收下新卡返回图鉴详情";
  if (st.status !== "ready") return "等一下，翻翻今天的包…";
  if (st.tab === "collection") {
    var viewerOpenNow = typeof o.viewerOpen === "boolean"
      ? o.viewerOpen
      : Boolean(cardViewerController && cardViewerController.isOpen());
    if (viewerOpenNow) {
      var vc = typeof o.viewerCount === "number"
        ? o.viewerCount
        : (cardViewerController ? (cardViewerController.snapshot().count || 1) : 1);
      return (vc > 1 ? "左右滑切卡 · " : "") + "划着看反光 · 点一下翻面";
    }
    if (st.selected && st.selected.id) {
      if (st.selected.owned === false) {
        return st.sheetScrollMax > 0 ? "未拥有 · 向下滑查看详情与章节" : "未拥有 · 抽到后解锁立绘与详情";
      }
      var sheetVid = Boolean(o.sheetVideo);
      return "自由拖动倾斜翻面 · 点一下大图欣赏" +
        (st.sheetScrollMax > 0 ? " · 往下划可以合成与读故事" : "") +
        (sheetVid ? " · 长按3秒看角色动起来" : "");
    }
    return collectionHintText(Boolean(o.colScrollable));
  }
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
    ? ("（还可翻 " + rem + " 次" + (holTag ? " · " + holTag : "") + "）")
    : (holTag ? ("（" + holTag + "）") : "");
  var hints = {
    pack: "点一下拿起来，看看今天轮到谁" + remSuffix,
    opening: "卡包就位，准备撕开",
    tear: "划一下，把包撕开",
    tearFinish: "开了，卡牌正在出来",
    ring: "左右拨一拨，看中哪张点哪张" + remSuffix,
    top: "就这张了",
    reveal: rem > 0 ? "点继续抽再翻一张，或看今日" : "点一下，开始今天",
  };
  if (stage && Object.prototype.hasOwnProperty.call(hints, stage)) {
    return hints[stage];
  }
  var multiToday = Boolean(o.multiToday);
  var todayVid = Boolean(o.todayVideo);
  return (multiToday ? "左右滑切卡 · " : "") + "按住划划看反光 · 点一下翻面" + (todayVid ? " · 长按3秒看角色动起来" : "");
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
  var baseColContentH = layout.collectionContentH(col.cards.length);
  var colScrollable = baseColContentH > layout.contentH(vp);
  var goalPanelH = 136;
  var colContentH = baseColContentH;
  if (total > 0) {
    var lastCardForH = layout.collectionCardRect(total - 1);
    var goalBottomInContent = lastCardForH.y + lastCardForH.h + 16 + goalPanelH + 14;
    if (colScrollable || goalBottomInContent > layout.contentH(vp)) {
      colContentH = Math.max(baseColContentH, goalBottomInContent);
    }
  }
  var sheetOpenBg = Boolean(state && state.selected && state.selected.id);
  // #104/#97 详情弹层打开时：顶部留白区完整呈现背景卡（2:3 等比缩放居中于顶栏与弹层上沿之间，不被顶部或弹层裁半；极短屏净空不足时不绘残片），
  // 同时保持 #97 去重：背景层不重复绘制「已收集 x/N」、×N 数量角标与底部计数。
  if (sheetOpenBg) {
    var sheetBg = layout.sheetRect(vp);
    var bgBandTop = ((vp && vp.safeTop) || 0) + 62;
    var bgBandBot = sheetBg.y - 12;
    var bgBandH = bgBandBot - bgBandTop;
    if (bgBandH >= 66 && col.cards.length > 0) {
      var showList = col.cards;
      if (col.cards.length > 4) {
        var selIdxBg = 0;
        for (var siBg = 0; siBg < col.cards.length; siBg++) {
          if (col.cards[siBg] && col.cards[siBg].id === state.selected.id) {
            selIdxBg = siBg;
            break;
          }
        }
        var sliceStart = Math.max(0, Math.min(col.cards.length - 4, selIdxBg - 1));
        showList = col.cards.slice(sliceStart, sliceStart + 4);
      }
      var bgGap = 14;
      var bgMaxH = Math.min(168, bgBandH - 6);
      var bgCardW = Math.round(bgMaxH * 2 / 3);
      var maxWByRow = Math.floor((layout.innerW() - (showList.length - 1) * bgGap) / showList.length);
      if (bgCardW > maxWByRow) bgCardW = Math.max(40, maxWByRow);
      var bgCardH = Math.round(bgCardW * 3 / 2);
      if (bgCardH > bgBandH - 4) {
        bgCardH = Math.max(60, Math.floor(bgBandH - 4));
        bgCardW = Math.round(bgCardH * 2 / 3);
      }
      var bgRowW = showList.length * bgCardW + (showList.length - 1) * bgGap;
      var bgStartX = Math.round((W - bgRowW) / 2);
      var bgRowY = Math.round(bgBandTop + (bgBandH - bgCardH) / 2);
      var bgRad = Math.max(8, Math.round(bgCardW * 0.09));
      draw.clipRect(0, bgBandTop - 4, W, bgBandH + 8);
      for (var bi = 0; bi < showList.length; bi++) {
        var bgCard = showList[bi];
        var bgRect = {
          x: bgStartX + bi * (bgCardW + bgGap),
          y: bgRowY,
          w: bgCardW,
          h: bgCardH,
          r: bgRad,
        };
        if (bgCard.owned) {
          var bgHasFusion = Boolean(state && state.fusion);
          var bgCounts = bgHasFusion ? fusion.getRoleCounts(state.fusion, bgCard.id) : bgCard.fusionCounts;
          var bgTier = bgHasFusion ? (fusion.displayTierOf(state.fusion, bgCard.id) || 1) : 0;
          if (!bgTier) {
            bgTier = typeof bgCard.displayTier === "number" && bgCard.displayTier > 0
              ? bgCard.displayTier
              : (typeof bgCard.tier === "number" && bgCard.tier > 0
                ? bgCard.tier
                : (typeof bgCard.level === "number" && bgCard.level > 0 ? bgCard.level : 1));
          }
          roleArt.paint(bgRect, bgCard, { showLevel: true, showBadgeCount: false, caption: false, tier: bgTier, counts: bgCounts });
        } else {
          cardback.paint(bgRect.x, bgRect.y, bgRect.w, bgRect.h, bgRect.r);
        }
        if (bgCard.id === state.selected.id) {
          stroke({ x: bgRect.x - 2, y: bgRect.y - 2, w: bgRect.w + 4, h: bgRect.h + 4 }, theme.ritualGoldBright || "#e5be67", bgRect.r + 2, 1.5);
        }
      }
      draw.restore();
    }
    return { zones: zones, contentH: colContentH };
  }

  // #40/#97 去重：整页图鉴仅在此处展示唯一一次 x/N 收集进度与进度条
  var progressText = "已收集 " + owned + "/" + total;
  draw.text(progressText, PAD, top + 16, {
    size: 13.5,
    weight: "600",
    color: allCollected ? (theme.ritualGoldDeep || theme.ritualGold || theme.text) : theme.text,
  });
  draw.text(colScrollable ? "向上滑浏览，点开看详情" : "点开角色看卡背与合成", W - PAD, top + 16, {
    size: 12.5,
    weight: "600",
    color: theme.muted,
    align: "right",
  });

  var ratio = col.cards.length ? owned / col.cards.length : 0;
  var bar = { x: PAD, y: top + 27, w: layout.innerW(), h: 4.5, r: 2.25 };
  fill(bar, "rgba(14,42,46,0.065)", bar.r);
  stroke({ x: bar.x + 0.25, y: bar.y + 0.25, w: bar.w - 0.5, h: bar.h - 0.5 }, "rgba(197,148,54,0.22)", bar.r, 0.7);
  if (ratio > 0) {
    fill({ x: bar.x, y: bar.y, w: bar.w * ratio, h: bar.h, r: bar.r }, allCollected ? (theme.ritualGold || theme.gold) : theme.gold, bar.r);
  }

  // Keep the summary fixed while the grid follows the scroll position.
  var scroll = state.scroll || 0;
  var listTop = top + 44;
  var listBottom = top + layout.contentH(vp);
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
      var colTier = hasFusionInv ? (fusion.displayTierOf(state.fusion, card.id) || 1) : 0;
      if (!colTier) {
        colTier = typeof card.displayTier === "number" && card.displayTier > 0
          ? card.displayTier
          : (typeof card.tier === "number" && card.tier > 0
            ? card.tier
            : (typeof card.level === "number" && card.level > 0 ? card.level : 1));
      }
      roleArt.paint(r, card, { showLevel: true, showBadgeCount: true, caption: true, tier: colTier, counts: colCounts });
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

  // #34 图鉴「集齐目标」面板 + #31 真「下一步」按钮（动态卡池总数，#40/#97 去重，#41 优先今日/最近角色，#43 集齐金色大字时刻）
  if (total > 0 && !sheetOpenBg) {
    var lastCardRect = layout.collectionCardRect(total - 1);
    var gridBottom = top + lastCardRect.y + lastCardRect.h - scroll;
    var availBelow = listBottom - gridBottom - 12;
    var panelY = (colScrollable || colContentH > layout.contentH(vp))
      ? (gridBottom + 16)
      : (gridBottom + Math.max(16, Math.min(28, Math.round((availBelow - goalPanelH) * 0.35))));
    var inView = panelY + goalPanelH > listTop && panelY < listBottom;
    if (inView) {
      var c = draw.getCtx();
      var panelRect = { x: PAD, y: panelY, w: layout.innerW(), h: goalPanelH, r: theme.surfaceRadiusPanel || 14 };
      if (allCollected) {
        // #59/#66/#107 集齐面板金色完成态：柔和悬浮影 + 鲜明暖金渐变 + 锐利金框内高光边（零 shadowBlur）
        if (typeof draw.paintLightSurface === "function") {
          draw.paintLightSurface(panelRect.x, panelRect.y, panelRect.w, panelRect.h, panelRect.r, {
            colors: ["#fff8df", "#fae6b2", "#f3d78e"],
            angle: 135,
            borderColor: theme.ritualGold || "#c59436",
            borderWidth: 1.5,
            innerGlow: "rgba(255,252,238,0.90)",
            shadowSoft: theme.surfaceShadowSoft || "rgba(14,52,58,0.055)",
            shadowAmbient: theme.surfaceShadowAmbient || "rgba(14,52,58,0.028)",
          });
        } else {
          gradientFill(panelRect, ["#fff8df", "#fae6b2", "#f3d78e"], 135, 14);
          stroke(panelRect, theme.ritualGold || "#c59436", 14, 1.6);
          stroke({ x: panelRect.x + 2.5, y: panelRect.y + 2.5, w: panelRect.w - 5, h: panelRect.h - 5 }, "rgba(255,252,238,0.88)", 12, 0.9);
        }
      } else if (typeof draw.paintLightSurface === "function") {
        draw.paintLightSurface(panelRect.x, panelRect.y, panelRect.w, panelRect.h, panelRect.r, {
          colors: [theme.surfaceTop || "#fffdf7", theme.surfaceMid || "#f6faf9", theme.surfaceBot || "#ebf4f2"],
          angle: 155,
          borderColor: theme.surfaceBorder || "rgba(197,148,54,0.34)",
          borderWidth: 1.1,
          innerGlow: theme.surfaceInnerGlow || "rgba(255,254,248,0.88)",
          shadowSoft: theme.surfaceShadowSoft || "rgba(14,52,58,0.055)",
          shadowAmbient: theme.surfaceShadowAmbient || "rgba(14,52,58,0.028)",
        });
      } else {
        gradientFill(panelRect, ["#fffdf8", "#f3faf8"], 150, 14);
        stroke(panelRect, theme.tealBorder || "rgba(14,124,123,0.24)", 14, 1.1);
      }

      // 标题行：集齐目标 + #90 计数去重（整页仅顶部「已收集 x/N」保留唯一一处收集计数，不再叠加多余「已集齐」徽章）
      // #67 金面板文字加深加大（深棕古金 #4a2d02 / 14.5px），确保在暖金渐变底上高对比可读
      var goldInk = theme.ritualGoldInk || "#4a2d02";
      paintGoldDiamond(c, PAD + 17, panelY + 19.5, 4.0, allCollected ? goldInk : (theme.gold || "#0e7c7b"));
      draw.text("集齐目标", PAD + 26, panelY + 24, {
        size: allCollected ? 14.5 : 13.5,
        weight: allCollected ? "700" : "600",
        serif: true,
        color: allCollected ? goldInk : theme.text,
      });

      // #41 优先检查今日/最近角色是否可合成，再遍历其余已拥有角色（不写死雅典娜）
      var fuseRoleId = "";
      if (state && state.fusion) {
        if (preferredOwnedCard && (
          fusion.canFuse(state.fusion, preferredOwnedCard.id, "holo").ok ||
          fusion.canFuse(state.fusion, preferredOwnedCard.id, "effect").ok
        )) {
          fuseRoleId = preferredOwnedCard.id;
        } else {
          for (var ci = 0; ci < col.cards.length; ci++) {
            var cc = col.cards[ci];
            if (!cc || !cc.id || !cc.owned) continue;
            if (fusion.canFuse(state.fusion, cc.id, "holo").ok || fusion.canFuse(state.fusion, cc.id, "effect").ok) {
              fuseRoleId = cc.id;
              break;
            }
          }
        }
      }

      if (missing > 0) {
        draw.text("距离集齐还差 " + missing + " 张", PAD + 14, panelY + 47, {
          size: 13,
          weight: "600",
          color: theme.text,
        });
      } else {
        // #43/#59/#67 集齐金色大字时刻（深棕古金高对比 + 金色双线衬托，无重复 x/N 计数）
        if (c && typeof c.fillRect === "function") {
          c.save();
          c.fillStyle = "rgba(122,82,12,0.48)";
          c.fillRect(PAD + 14, panelY + 43, 28, 1.2);
          c.fillRect(W - PAD - 42, panelY + 43, 28, 1.2);
          c.restore();
        }
        draw.text("✦ 本批角色全部集齐 ✦", W / 2, panelY + 48, {
          size: 17,
          weight: "700",
          serif: true,
          color: goldInk,
          align: "center",
        });
      }

      // #52/#67/#85/#90/#96 明日文案改自然温暖人话，主句固定「明天再来遇见新的自己」，不写系统味「明日目标：」
      var tomorrowText = missing > 0
        ? "明天再来遇见新的自己，点亮下一位角色"
        : (fuseRoleId ? "明天再来遇见新的自己，攒卡继续合成升级" : "明天再来遇见新的自己");
      draw.text(tomorrowText, PAD + 14, panelY + 71, {
        size: fitSingleLineSize(tomorrowText, layout.innerW() - 28, 13, 11.5, "600", false),
        weight: "600",
        color: allCollected ? "#3f2602" : (theme.ritualGoldDeep || "#5c3a04"),
      });

      // #31 & #39 & #85 & #96 下一步真按钮区：左主行动恒为实心 primary，右次行动恒为 ghost，不翻转主次；
      // 无可合成目标时不出现「去合成 / 去抽卡攒合成」：今日还有次数推抽卡，今日次数用完推去看今日卡 / 明天再来遇见新的自己；有可合成目标时保留去合成。
      var btnY = panelY + 88;
      var btnH = 36;
      var btnPad = 14;
      var btnAreaW = layout.innerW() - btnPad * 2;
      var btnGap = 10;
      var pressedId = state && state.pressedZoneId;
      var colPriVar = typeof theme.buttonVariant === "function" ? theme.buttonVariant("collection-primary") : "primary";
      var colSecVar = typeof theme.buttonVariant === "function" ? theme.buttonVariant("collection-secondary") : "ghost";
      var nextBtns = [];
      var hasQuotaInfo = Boolean(state && state.quota);
      var hasQuotaLeft = Boolean(hasQuotaInfo && state.quota.remaining > 0);
      var hasTodayDraw = Boolean(state && state.draw && state.draw.role);
      var exhaustedNextLabel = hasTodayDraw ? "下一步：去看今日卡" : "明天再来遇见新的自己";
      if (missing > 0) {
        if (fuseRoleId) {
          var priW1 = Math.round(btnAreaW * 0.58);
          var secW1 = btnAreaW - priW1 - btnGap;
          if (!hasQuotaInfo || hasQuotaLeft) {
            nextBtns.push({ id: "collection-next-draw", label: "下一步：去抽卡", variant: colPriVar, x: PAD + btnPad, w: priW1 });
            nextBtns.push({ id: "collection-next-fuse", roleId: fuseRoleId, label: "去合成", variant: colSecVar, x: PAD + btnPad + priW1 + btnGap, w: secW1 });
          } else {
            nextBtns.push({ id: "collection-next-fuse", roleId: fuseRoleId, label: "下一步：去合成", variant: colPriVar, x: PAD + btnPad, w: priW1 });
            nextBtns.push({ id: "collection-next-today", label: "看今日", variant: colSecVar, x: PAD + btnPad + priW1 + btnGap, w: secW1 });
          }
        } else if (!hasQuotaInfo || hasQuotaLeft) {
          nextBtns.push({ id: "collection-next-draw", label: "下一步：去抽卡", variant: colPriVar, x: PAD + btnPad, w: btnAreaW });
        } else if (targetInspectCard) {
          var priW1b = Math.round(btnAreaW * 0.62);
          var secW1b = btnAreaW - priW1b - btnGap;
          nextBtns.push({ id: "collection-next-today", label: exhaustedNextLabel, variant: colPriVar, x: PAD + btnPad, w: priW1b });
          nextBtns.push({ id: "collection-next-inspect", roleId: targetInspectCard.id, card: targetInspectCard, label: "欣赏角色", variant: colSecVar, x: PAD + btnPad + priW1b + btnGap, w: secW1b });
        } else {
          nextBtns.push({ id: "collection-next-today", label: exhaustedNextLabel, variant: colPriVar, x: PAD + btnPad, w: btnAreaW });
        }
      } else {
        var priW2 = Math.round(btnAreaW * 0.62);
        var secW2 = btnAreaW - priW2 - btnGap;
        if (fuseRoleId) {
          nextBtns.push({ id: "collection-next-fuse", roleId: fuseRoleId, label: "下一步：去合成", variant: colPriVar, x: PAD + btnPad, w: priW2 });
          nextBtns.push({ id: "collection-next-today", label: "看今日", variant: colSecVar, x: PAD + btnPad + priW2 + btnGap, w: secW2 });
        } else if (hasQuotaLeft) {
          nextBtns.push({ id: "collection-next-draw", label: "下一步：去抽卡", variant: colPriVar, x: PAD + btnPad, w: priW2 });
          nextBtns.push({ id: "collection-next-today", label: "看今日", variant: colSecVar, x: PAD + btnPad + priW2 + btnGap, w: secW2 });
        } else if (targetInspectCard) {
          nextBtns.push({ id: "collection-next-today", label: exhaustedNextLabel, variant: colPriVar, x: PAD + btnPad, w: priW2 });
          nextBtns.push({ id: "collection-next-inspect", roleId: targetInspectCard.id, card: targetInspectCard, label: "欣赏角色", variant: colSecVar, x: PAD + btnPad + priW2 + btnGap, w: secW2 });
        } else {
          nextBtns.push({ id: "collection-next-today", label: exhaustedNextLabel, variant: colPriVar, x: PAD + btnPad, w: btnAreaW });
        }
      }
      for (var nbi = 0; nbi < nextBtns.length; nbi++) {
        var nb = nextBtns[nbi];
        var hitRect = paintCollectionNextButton(c, nb.x, btnY, nb.w, btnH, nb.label, nb.variant, pressedId === nb.id, listTop, listBottom, allCollected);
        if (hitRect) {
          var zObj = { id: nb.id, rect: hitRect, radius: btnH / 2 };
          if (nb.roleId) zObj.roleId = nb.roleId;
          if (nb.card) zObj.card = nb.card;
          zones.push(zObj);
        }
      }
    }
  }
  draw.restore();

  return { zones: zones, contentH: colContentH };
}

function collectionHintText(scrollable) {
  return scrollable
    ? "向上滑浏览图鉴，点开角色看卡背与合成"
    : "点开角色看卡背、故事与合成";
}

/* ==================== 详情弹层 ==================== */

/** Interactive holo appreciation card inside the detail sheet. */
var SHEET_CARD_W = 200, SHEET_CARD_H = 300;
var sheetHolo = holoCard.createHoloState();
var sheetMaterial = holoCard.createRenderer({width: SHEET_CARD_W, height: SHEET_CARD_H});
var sheetParallax = parallaxCard.createRenderer({width: SHEET_CARD_W, height: SHEET_CARD_H, radius: 18});
var sheetProjector = typeof todayCard.createProjector === "function" ? todayCard.createProjector() : null;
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
    ? state.collection.cards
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
  var availBottom = selectorY - 12;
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
    var n = Number(dx);
    viewerSwipeOffsetX = isFinite(n) ? Math.max(-110, Math.min(110, n)) : 0;
  },
  clearSwipeOffset: function () {
    viewerSwipeOffsetX = 0;
  },
  begin: function (x, y) {
    if (!viewerOpen || sheetLocked || isSheetFlipAnimating(animation.now())) return false;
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
    if (viewerOpen || sheetLocked) return false;
    var r = sheetCardRectNow();
    var p = sheetHoloPoint(x, y, false);
    if (!p || !r) return false;
    sheetDeviceTilt = false;
    // 允许在拖翻/倾斜回正中途重新按住接管，手感与卡包一致且不阻塞紧随其后的轻点
    sheetSample(animation.now());
    sheetGesture = {
      active: true,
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
    var fxBusy = Boolean(sheetAthenaFxActive && !isBack && !roleVideo.isActive() && !sheetReducedMotion());
    var useFreePose = !viewerOpen && Boolean(sheetDragPoseActive || isDragFlipping || isFlipping || isPitchAnimating);
    var effPitch = (useFreePose ? sheetPitch : (sheetHolo.tiltX * Math.PI / 180)) || 0;
    return {nx: sheetHolo.nx, ny: sheetHolo.ny, holoOpacity: sheetHolo.holoOpacity,
      holoAngle: sheetHolo.holoAngle, active: sheetHolo.target.active, level: sheetRoleLevel, tier: sheetRoleLevel,
      holoMaterial: Boolean(!isBack && !sheetLocked && sheetRoleLevel >= 2),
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
    sheetMaterial.release();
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

function paintStoryBlocks(c, storyLayout, originY, bodyTop, bodyBottom, onDark) {
  if (!storyLayout || !storyLayout.blocks || !storyLayout.blocks.length) return;
  var blocks = storyLayout.blocks;
  var x = PAD;
  var maxW = W - PAD * 2;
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
        size: 13,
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
    }
  }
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

function paintSheetFusionPanel(c, panelY, panelH, fInfo, bodyTop, bodyBottom, opts) {
  var zones = [];
  if (!fInfo) return zones;
  var o = opts || {};
  // interactiveTiers=true（合成直达视图）：3 格同时承担档位切换与库存展示，上方不再叠加第二排档位选择器（#40 去重）
  // interactiveTiers=false（常规详情下滑）：上方已有独立三档选择器，此处改为单行库存摘要，绝不重复画第二排三档卡片
  var interactiveTiers = Boolean(o.interactiveTiers && !fInfo.isLocked);
  var dark = Boolean(o.onDark);
  var x = PAD;
  var w = W - PAD * 2;
  if (panelY + panelH < bodyTop - 4 || panelY > bodyBottom + 4) return zones;

  // 面板底框（零 shadowBlur，深青金舞台琉璃质感 / 浅色暖瓷质感）
  fill({ x: x, y: panelY, w: w, h: panelH, r: 12 }, dark ? "rgba(11,38,46,0.88)" : "rgba(247,250,249,0.95)", 12);
  stroke({ x: x, y: panelY, w: w, h: panelH }, dark ? "rgba(238,200,112,0.42)" : (theme.softBorder || "rgba(14,124,123,0.14)"), 12, dark ? 1.05 : 0.9);

  // 标题行 + plain 人话说明
  var titleY = panelY + 19;
  if (titleY >= bodyTop - 12 && titleY <= bodyBottom - 2) {
    draw.text("卡牌合成", x + 12, titleY, {
      size: 13.5,
      weight: "600",
      serif: true,
      color: dark ? (theme.stageGoldText || "#ffe69e") : theme.text,
    });
    var hasEffectTop = fInfo.counts.effect >= 1;
    var noteLabel = hasEffectTop ? "" : "特效卡只能合成获得";
    draw.text(noteLabel, x + w - 12, titleY - 0.5, {
      size: 11.5,
      weight: "600",
      color: dark
        ? (hasEffectTop ? (theme.stageKickerText || "#f5d88a") : (theme.stageMutedText || "#cde2e0"))
        : (hasEffectTop ? (theme.ritualGoldDeep || theme.ritualGold || theme.gold) : theme.muted),
      align: "right",
    });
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
    var colH = 54;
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
        if (colY + 46 >= bodyTop && colY + 46 <= bodyBottom - 2) {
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
            id: "sheet-tier",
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
    var pathYFocus = panelY + 97;
    if (pathYFocus >= bodyTop - 10 && pathYFocus <= bodyBottom - 2) {
      draw.text(recipeCopy, x + w / 2, pathYFocus, {
        size: 12,
        weight: "500",
        color: dark ? (theme.stageMutedText || "#cde2e0") : theme.body,
        align: "center",
      });
    }
    btnY = panelY + 111;
  } else {
    // #57 常规详情页去重：上方三档选择器已标明各档位名与数量，此处材料库存摘要不再重复列出「普卡/彩光/特效」档位名
    var totalStock = (fInfo.counts.plain || 0) + (fInfo.counts.holo || 0) + (fInfo.counts.effect || 0);
    var invText = fInfo.isLocked
      ? "材料库存：未拥有（抽到后可累计合成）"
      : ("材料库存：共 " + totalStock + " 张（各档数量见上方选择器）");
    var invY = panelY + 41;
    if (invY >= bodyTop - 10 && invY <= bodyBottom - 2) {
      draw.text(invText, x + w / 2, invY, {
        size: fitSingleLineSize(invText, w - 20, 11.5, 10, "600", false),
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

  // 两个合成按钮（可合成高亮可点，禁用态保持清晰可读对比度，锁定态置灰不可合成）
  var btnGap = 10;
  var btnW = (w - 24 - btnGap) / 2;
  var btnH = 34;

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
      fill({ x: b.x, y: btnY, w: btnW, h: btnH, r: 17 }, bgColor, 17);
      stroke({ x: b.x, y: btnY, w: btnW, h: btnH }, borderColor, 17, b.enabled ? 1.15 : 0.9);
      var btnTextY = btnY + btnH / 2 + 4.2;
      if (btnTextY >= bodyTop && btnTextY <= bodyBottom - 2) {
        draw.text(b.label, b.x + btnW / 2, btnTextY, {
          size: b.ownedEffect ? 12.5 : 12,
          weight: b.enabled || b.ownedEffect ? "600" : "500",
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

function measureSheetIntro(text, maxW, expanded, maxCollapsedLines) {
  var cleaned = cleanTrailingPeriod(text);
  if (!cleaned) return null;
  var allLines = wrapStoryText(cleaned, maxW, 12.5, "400", false);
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
    c.font = draw.font(12.5, "400", false);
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
  var tierSelectorY = 0;
  var tierSelectorH = 0;
  var tierSelectorRects = null;
  var fusionY = 0;
  var fusionH = 0;
  var videoHintY = 0;
  var infoTop = 0;
  var encounterY = 0;
  var introStart = 0;
  var introExpanded = Boolean(state && state.sheetIntroExpanded);
  var introLineH = introExpanded ? 19 : 17;
  var introLayout = null;
  var introTextBottom = 0;
  var actionRowTop = 0;
  var actionRowH = introExpanded ? 24 : 18;
  var actionRowBottom = 0;
  var hasStoryJump = Boolean(unlock && unlock.allUnlocked);
  if (fInfo) {
    fusionH = 132;
    if (fInfo.isLocked) {
      fusionY = baseCardBottom + 56;
    } else {
      tierSelectorY = baseCardBottom + 24;
      tierSelectorH = 38;
      tierSelectorRects = layout.tierSelectorRects(PAD, tierSelectorY, W - PAD * 2, tierSelectorH);
      var tierSelectorBottom = tierSelectorY + tierSelectorH;
      var canVid = roleVideo.canPlay(sel);
      var belowTier = bodyBottom - tierSelectorBottom;
      if (!introExpanded && belowTier < 58) {
        // #118 放大详情卡（232x348）后的首屏紧凑排布：保留档位/相遇统计/展开全文与故事入口严格落在 bodyBottom 内、零裁切零重叠；
        // 展开态仍完整展示标语+全文+收起药丸+下方合成/故事（#112 不回归）。
        if (canVid) {
          videoHintY = tierSelectorBottom + 11;
          encounterY = videoHintY + 13;
          infoTop = 0;
          introStart = 0;
          introLayout = sel.intro ? measureSheetIntro(sel.intro, W - PAD * 2, false, 1) : null;
          var showActionRowVid = Boolean((introLayout && introLayout.needsExpand) || hasStoryJump);
          introTextBottom = encounterY + 4;
          actionRowTop = encounterY + 5;
          actionRowH = 16;
          actionRowBottom = showActionRowVid ? (actionRowTop + actionRowH) : introTextBottom;
          fusionY = actionRowBottom + 14;
        } else {
          infoTop = 0;
          encounterY = tierSelectorBottom + 12;
          introStart = encounterY + 14;
          introLayout = sel.intro ? measureSheetIntro(sel.intro, W - PAD * 2, false, 1) : null;
          var showActionRowCompact = Boolean((introLayout && introLayout.needsExpand) || hasStoryJump);
          var compactIntroLines = introLayout ? introLayout.lines.length : 0;
          introTextBottom = compactIntroLines
            ? (introStart + (compactIntroLines - 1) * introLineH + 3)
            : (encounterY + 3);
          actionRowTop = compactIntroLines
            ? (introTextBottom + 2)
            : (encounterY + 5);
          actionRowH = 16;
          actionRowBottom = showActionRowCompact ? (actionRowTop + actionRowH) : introTextBottom;
          fusionY = actionRowBottom + 14;
        }
      } else {
        if (canVid) {
          videoHintY = tierSelectorBottom + 12;
          infoTop = tierSelectorBottom + 26;
        } else {
          infoTop = tierSelectorBottom + 13;
        }
        encounterY = infoTop + 14;
        introStart = encounterY + 16;
        // #112 折叠态按首屏净空自动选 1 或 2 行，确保「展开全文 ▾」在 scroll=0 严格落在 bodyBottom 内不被裁切；
        // 展开态采用舒展 19px 行高并将「收起 ▴」药丸与下方合成面板严格隔开零重叠。
        var collapsedLimit = (bodyBottom - introStart < 38) ? 1 : 2;
        introLayout = sel.intro ? measureSheetIntro(sel.intro, W - PAD * 2, introExpanded, collapsedLimit) : null;
        var showActionRow = Boolean((introLayout && introLayout.needsExpand) || hasStoryJump);
        var introLinesCount = introLayout ? introLayout.lines.length : 0;
        introTextBottom = introLinesCount
          ? (introStart + (introLinesCount - 1) * introLineH + 4)
          : (encounterY + 4);
        actionRowTop = introLinesCount
          ? (introTextBottom + (introExpanded ? 8 : 3))
          : (encounterY + 6);
        actionRowBottom = showActionRow ? (actionRowTop + actionRowH) : introTextBottom;
        fusionY = actionRowBottom + 14;
      }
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
  var didIntroAutoScroll = false;
  if (state && state.sheetAutoScrollTo === "fusion" && fInfo) {
    rawScroll = maxScroll > 0 ? Math.max(1, Math.ceil(fusionY + fusionH + 12 - bodyBottom)) : 0;
    state.sheetAutoScrollTo = "";
    if (!fInfo.isLocked) state.sheetFocus = "fusion";
  } else if (state && state.sheetAutoScrollTo === "intro" && introLayout && maxScroll > 0) {
    var introScrollBottom = actionRowBottom + 12;
    if (introScrollBottom > bodyBottom + rawScroll) {
      var desired = Math.ceil(introScrollBottom - bodyBottom);
      var maxStartScroll = Math.max(0, Math.floor(introStart - 16 - bodyTop));
      rawScroll = Math.max(rawScroll, Math.min(desired, maxStartScroll));
      didIntroAutoScroll = true;
    }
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
  var fusionFocus = Boolean(state && state.sheetFocus === "fusion" && fInfo && !fInfo.isLocked);
  var focusCard = null;
  var focusTierRects = null;
  var focusFusionY = 0;
  var focusFusionH = 156;
  if (fusionFocus) {
    // #40 合成直达视图不再在面板上方重复画第二排三档选择器：面板内三格即唯一档位+库存选择器，卡图同时获得更充裕高度
    var bodyH = Math.max(180, bodyBottom - bodyTop);
    focusFusionH = Math.min(158, Math.max(150, Math.floor(bodyH * 0.35)));
    focusFusionY = bodyBottom - focusFusionH - 6;
    var availCardH = Math.max(110, focusFusionY - (bodyTop + 8) - 8);
    var focusCardH = Math.min(296, availCardH);
    var focusCardW = Math.round(focusCardH * 2 / 3);
    var focusCardR = Math.max(12, Math.round(18 * (focusCardH / 300)));
    focusCard = {
      x: Math.round((W - focusCardW) / 2),
      y: Math.round(bodyTop + 8 + Math.max(0, (availCardH - focusCardH) / 2)),
      w: focusCardW,
      h: focusCardH,
      r: focusCardR,
    };
    focusTierRects = null;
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
    fusionFocus: fusionFocus,
    focusCard: focusCard,
    focusTierRects: focusTierRects,
    focusFusionY: focusFusionY,
    focusFusionH: focusFusionH,
    tierSelectorY: tierSelectorY,
    tierSelectorH: tierSelectorH,
    tierSelectorRects: tierSelectorRects,
    videoHintY: videoHintY,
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
        sheetMaterial.release();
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
    sheetMaterial.release();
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
  var main = draw.getCanvas(), c = draw.getCtx();
  if (!main || !main.width || !main.height) return paintSheet(vp, state, metrics);
  var unlockSig = metrics.unlock ? metrics.unlock.storyId + ":" + metrics.unlock.unlockedSections : "";
  var fusionSig = metrics.fusion
    ? [metrics.fusion.displayTier, metrics.fusion.maxTier, metrics.fusion.counts.plain, metrics.fusion.counts.holo, metrics.fusion.counts.effect].join(",")
    : "";
  var colCount = state.collection && Array.isArray(state.collection.cards) ? state.collection.cards.length : 0;
  var colLoading = Boolean(state.collection && state.collection.loading);
  var key = JSON.stringify([state.tab || "", colLoading, colCount, Boolean(metrics.fusionFocus),
    state.selected, unlockSig, fusionSig, Boolean(state.sheetIntroExpanded), vp.width, vp.height, vp.safeTop, vp.safeBottom,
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

  // 仅在 sheet 顶部留白区绘柔和暗幕与上沿投影，sheet 主体使用 100% 不透明纯色铺底，彻底杜绝底层内容透出与残影。
  if (sheet.y > 0) {
    c.save();
    c.globalAlpha = 0.42;
    c.globalCompositeOperation = "source-over";
    c.fillStyle = theme.scrim;
    c.fillRect(0, 0, W, sheet.y);
    c.restore();

    var edgeH = Math.min(12, sheet.y);
    if (edgeH > 0) {
      c.save();
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
      c.fillStyle = draw.gradient(0, sheet.y - edgeH, 0, sheet.y, SHEET_EDGE_SHADOW_STOPS);
      c.fillRect(0, sheet.y - edgeH, W, edgeH);
      c.restore();
    }
  }

  // #93 详情弹层延续深青金 premium 舞台（100% 不透明铺底，彻底杜绝底层内容透出与白板感，与今日/揭晓舞台一致）
  var stageTopCol = theme.stageDeepTop || "#092028";
  var stageMidCol = theme.stageDeepMid || "#0f3842";
  var stageBotCol = theme.stageDeepBottom || "#071a22";
  var sheetFullH = Math.max(0, vp.height - sheet.y + 1);
  c.save();
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-over";
  fill({ x: 0, y: sheet.y, w: W, h: sheetFullH }, stageTopCol, 0);
  if (typeof draw.fillGradientRect === "function") {
    draw.fillGradientRect(0, sheet.y, W, sheetFullH, [stageTopCol, stageMidCol, stageBotCol], 155, 0);
  }
  if (typeof c.createRadialGradient === "function" && typeof draw.radialGradient === "function") {
    var spotCx = W / 2;
    var spotCy = sheet.y + Math.min(200, sheetFullH * 0.34);
    var spotR = Math.max(190, W * 0.56);
    c.save();
    c.translate(spotCx, spotCy);
    c.scale(spotR * 0.92, spotR);
    c.fillStyle = draw.radialGradient(0, 0, 0, 0, 0, 1, SHEET_STAGE_SPOTLIGHT_STOPS);
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  // #66/#74/#93 详情弹层深舞台亮金青顶边 + 锐利金青矢量 motif（与今日/揭晓舞台一致，零 shadowBlur）
  gradientFill({ x: 0, y: sheet.y, w: W, h: 2 }, [theme.ritualGoldBright || "#e5be67", theme.gold || "#0e7c7b", theme.ritualGoldBright || "#e5be67"], 0, 0);
  if (effects && typeof effects.paintMotif === "function") {
    effects.paintMotif(c, W, Math.max(0, vp.height - sheet.y), {
      offsetY: sheet.y,
      goldLine: theme.stageMotifGold || "rgba(238,200,112,0.48)",
      goldAccent: theme.stageKickerText || "#f5d88a",
      tealLine: theme.stageMotifTeal || "rgba(68,198,194,0.34)",
    });
  }
  paintGoldDiamond(c, PAD - 4, sheet.y + 10, 2.5, theme.stageKickerText || "#f5d88a");
  paintGoldDiamond(c, W - PAD + 4, sheet.y + 10, 2.5, theme.stageKickerText || "#f5d88a");
  c.restore();

  var sheetGoldText = theme.stageGoldText || "#ffe69e";
  var sheetKickerText = theme.stageKickerText || "#f5d88a";
  var sheetBodyText = theme.stageBodyText || "#f5f3ec";
  var sheetMutedText = theme.stageMutedText || "#cde2e0";
  var sheetLineCol = "rgba(238,200,112,0.28)";

  // 可滚动主体区严格裁在底部操作栏上方，绝不遮挡「关闭」按钮
  draw.clipRect(0, bodyTop, W, Math.max(0, bodyBottom - bodyTop));
  if (sel.id && m.fusionFocus && m.fusion) {
    // #40 合成直达视图：卡图完整不裁切 + 面板内唯一三档选择器与合成按钮同时可见（绝不出现双排档位）
    var focusFusionZones = paintSheetFusionPanel(c, m.focusFusionY, m.focusFusionH, m.fusion, bodyTop, bodyBottom, { interactiveTiers: true, onDark: true });
    for (var ffzi = 0; ffzi < focusFusionZones.length; ffzi++) zones.push(focusFusionZones[ffzi]);
  } else if (sel.id) {
    var baseCard = layout.sheetCardRect(vp);
    var cardY = baseCard.y - scrollY;
    var cardBottom = cardY + baseCard.h;
    var isLocked = Boolean(sel.owned === false);

    var upperBlockBottom = (m.fusionY ? m.fusionY : (baseCard.y + baseCard.h + 120)) - scrollY;
    if (cardBottom < bodyBottom + 240 && upperBlockBottom > bodyTop - 40) {
      if (isLocked) {
        var lHintY = cardBottom + 18;
        if (lHintY >= bodyTop - 16 && lHintY <= bodyBottom - 2) {
          draw.text(sel.name || "", W / 2, lHintY, {
            size: 16, weight: "600", serif: true, color: sheetGoldText, align: "center",
          });
        }
        var lSubY = lHintY + 20;
        if (lSubY >= bodyTop - 16 && lSubY <= bodyBottom - 2) {
          var lockCopy = m.unlock ? "还没抽到这张卡，抽到后解锁立绘与故事全文" : "还没抽到这张卡，抽到后即可收集与合成";
          draw.text(lockCopy, W / 2, lSubY, {
            size: 12, weight: "500", color: sheetMutedText, align: "center",
          });
        }
      } else {
        var canVideo = roleVideo.canPlay(sel);
        var flipHintY = cardBottom + 16;
        if (flipHintY >= bodyTop - 16 && flipHintY <= bodyBottom - 2) {
          draw.text("拖动倾斜翻面 · 点一下大图欣赏", W / 2, flipHintY, {
            size: 12.5, weight: "500", color: sheetMutedText, align: "center",
          });
        }
        if (m.tierSelectorRects && m.fusion) {
          var tierZones = paintTierSelector(m.tierSelectorRects, m.fusion, {
            zoneId: "sheet-tier",
            clipTop: bodyTop,
            clipBottom: bodyBottom,
            offsetY: -scrollY,
            showCounts: true,
            onDark: true,
          });
          for (var tzi = 0; tzi < tierZones.length; tzi++) zones.push(tierZones[tzi]);
        }
        var selectorBottom = (m.tierSelectorY + m.tierSelectorH) - scrollY;
        var hasInfoTop = m.infoTop > 0;
        var infoTop = hasInfoTop ? (m.infoTop - scrollY) : 0;
        var encounterDrawY = (m.encounterY || ((m.infoTop || (selectorBottom + 13 + scrollY)) + 15)) - scrollY;
        if (canVideo) {
          var vY = (m.videoHintY || (m.tierSelectorY + m.tierSelectorH + 13)) - scrollY;
          if (vY >= bodyTop - 16 && vY <= bodyBottom - 2) {
            draw.text(roleLines.videoHintOf(sel), W / 2, vY, {
              size: 11.5, weight: "600", color: sheetKickerText, align: "center",
            });
          }
        }
        if (hasInfoTop && infoTop >= bodyTop - 16 && infoTop <= bodyBottom - 2) {
          draw.text(cleanTrailingPeriod(sel.tagline || ""), W / 2, infoTop, {
            size: 12.5, weight: "500", color: sheetBodyText, align: "center",
          });
        }
        if (encounterDrawY >= bodyTop - 16 && encounterDrawY <= bodyBottom - 2) {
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
          var actHitBot = Math.min(bodyBottom, actBotY);
          if (needsExpand) {
            var toggleLabel = m.introExpanded ? "收起 ▴" : "展开全文 ▾";
            if (m.introExpanded) {
              var pillW = 68;
              var pillH = 22;
              var pillY = actTopY + 1;
              if (pillY + pillH >= bodyTop + 2 && pillY <= bodyBottom - 2) {
                fill({ x: PAD, y: pillY, w: pillW, h: pillH, r: 11 }, "rgba(245,216,138,0.18)", 11);
                stroke({ x: PAD, y: pillY, w: pillW, h: pillH }, "rgba(245,216,138,0.58)", 11, 0.95);
                draw.text(toggleLabel, PAD + pillW / 2, pillY + 14.5, {
                  size: 11.5, weight: "600", color: sheetGoldText, align: "center",
                });
              }
            } else if (actionTextY >= bodyTop + 8 && actionTextY <= bodyBottom - 2) {
              draw.text(toggleLabel, PAD, actionTextY, {
                size: 11.5, weight: "600", color: sheetKickerText,
              });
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
            if (actionTextY >= bodyTop + 8 && actionTextY <= bodyBottom - 2) {
              draw.text(jumpLabel, W - PAD, actionTextY, {
                size: 11.5, weight: "600", color: sheetKickerText, align: "right",
              });
            }
            if (actHitBot > actHitTop) {
              var jumpW = 168;
              zones.push({
                id: "sheet-story-jump",
                targetScroll: Math.max(0, m.storyStartY - m.bodyTop - 4),
                rect: { x: W - PAD - jumpW, y: actHitTop, w: jumpW, h: actHitBot - actHitTop },
                radius: 6,
              });
            }
          }
        }
      }
    }

    if (m.fusion) {
      var fusionZones = paintSheetFusionPanel(c, m.fusionY - scrollY, m.fusionH, m.fusion, bodyTop, bodyBottom, { onDark: true });
      for (var fzi = 0; fzi < fusionZones.length; fzi++) zones.push(fusionZones[fzi]);
    }

    if (m.storyLayout) {
      paintStoryBlocks(c, m.storyLayout, m.storyStartY - scrollY, bodyTop, bodyBottom, true);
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

  // 底部固定操作栏：深青金舞台高对比单行栏，绝不重复计数或换行挤压
  var footerRightEdge = close.x - 8;
  var darkPillBg = "rgba(255,255,255,0.12)";
  var darkPillBorder = "rgba(238,200,112,0.42)";
  if (m.fusionFocus) {
    draw.fillRect(0, close.y - 7, W, 1, sheetLineCol);
    var topBtnF = { x: close.x - 68, y: close.y, w: 60, h: 30, r: 15 };
    footerRightEdge = topBtnF.x - 8;
    var focusLabel = "卡牌合成";
    draw.text(focusLabel, PAD, close.y + 19.5, {
      size: fitSingleLineSize(focusLabel, footerRightEdge - PAD, 12, 10, "500", false),
      weight: "500",
      color: sheetMutedText,
    });
    fill(topBtnF, darkPillBg, topBtnF.r);
    stroke(topBtnF, darkPillBorder, topBtnF.r, 0.9);
    draw.text("看简介", topBtnF.x + topBtnF.w / 2, topBtnF.y + 20, {
      size: 12,
      weight: "500",
      color: sheetBodyText,
      align: "center",
    });
    zones.push({ id: "sheet-top", rect: topBtnF, radius: topBtnF.r });
  } else if (m.maxScroll > 0 && scrollY > 0) {
    draw.fillRect(0, close.y - 7, W, 1, sheetLineCol);
    var pct = Math.min(100, Math.round((scrollY / m.maxScroll) * 100));
    var progLabel = m.unlock
      ? (!m.unlock.allUnlocked
        ? "章节目录"
        : (pct >= 99 ? "故事已读完" : "阅读进度 " + pct + "%"))
      : "卡牌合成";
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
  } else if (m.maxScroll > 0 && m.fusion && (m.fusionY + m.fusionH > bodyBottom)) {
    draw.fillRect(0, close.y - 7, W, 1, sheetLineCol);
    var fusionCue = m.fusion.isLocked
      ? (m.unlock ? "往下划看合成与章节 ↓" : "往下划看合成说明 ↓")
      : "往下划可以合成 ↓";
    draw.text(fusionCue, PAD, close.y + 19.5, {
      size: fitSingleLineSize(fusionCue, footerRightEdge - PAD, 12.5, 10.5, "600", false),
      weight: "600",
      color: sheetKickerText,
    });
    zones.push({
      id: "sheet-fusion-jump",
      targetScroll: Math.max(0, Math.ceil(m.fusionY + m.fusionH + 12 - bodyBottom)),
      rect: { x: PAD, y: close.y, w: Math.max(120, close.x - PAD - 12), h: close.h },
      radius: 10,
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

  fill(close, "rgba(255,255,255,0.14)", close.r);
  stroke(close, "rgba(244,210,126,0.58)", close.r, 1.0);
  draw.text("关闭", close.x + close.w / 2, close.y + 20, {
    size: 12.5,
    weight: "600",
    color: sheetGoldText,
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
    sheetMaterial.release();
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
    sheetMaterial.release();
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
  var drawn = false;
  if (side) {
    var img = side;
    // 只有彩光/特效（tier >= 2）启用彩虹 holo 材质；普卡（tier 1）保持无彩光
    if (hasHoloFoil) {
      try { img = sheetMaterial.surface(side, sheetHolo, effLevel); } catch (e) { img = null; }
    }
    if (img) {
      var proj = sheetProjector ? sheetProjector.paintSurface(c, card, img, {
        yaw: sheetYaw,
        pitch: pPitch,
        pYaw: pYaw,
        pPitch: pPitch,
        lightYaw: pYaw,
        lightPitch: pPitch,
        back: back,
        radius: radius,
        hasHoloFoil: hasHoloFoil,
        showingHolo: hasHoloFoil,
        reducedMesh: hasHoloFoil && sheetHolo.quality === "reduced",
        afterFace: useAthenaFx && squash > 0.25 ? function (ctx, rectNow, pose) {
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
        // #93 深青金详情舞台卡框边清晰：沿 3D 投影轮廓描暖金外框（与今日页一致，零 shadowBlur）
        if (proj.outline && proj.outline.length) {
          c.save();
          c.beginPath();
          c.moveTo(proj.outline[0].x, proj.outline[0].y);
          for (var poi = 1; poi < proj.outline.length; poi++) c.lineTo(proj.outline[poi].x, proj.outline[poi].y);
          c.closePath();
          c.strokeStyle = theme.ritualGoldBright || "#e5be67";
          c.lineWidth = effLevel >= 2 ? 2.0 : 1.7;
          c.stroke();
          c.restore();
        }
      } else {
        sheetDrawSquashed(c, card, Math.abs(Math.cos(pYaw)), Math.cos(pPitch), function (x, y) {
          c.drawImage(img, x, y, card.w, card.h);
          if (useAthenaFx && squash > 0.25) {
            athenaFx.paint(c, { x: x, y: y, w: card.w, h: card.h, r: radius }, now, {
              radius: radius,
              reduced: sheetReducedMotion(),
              nx: sheetHolo.nx,
              ny: sheetHolo.ny,
            });
          }
          draw.strokeRoundRect(x + 0.5, y + 0.5, card.w - 1, card.h - 1, radius, theme.ritualGoldBright || "#e5be67", 1.7);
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
    cardLevel.paintBadge(card.x + card.w - 10, card.y + 10, selLevel, selTimes, {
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

  draw.clipRect(0, m.bodyTop, W, Math.max(0, m.bodyBottom - m.bodyTop));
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
  // #93 全屏欣赏页同步延续深青金 premium 舞台（与今日/揭晓/详情一致，不白板，零 shadowBlur）
  var vTopCol = theme.stageDeepTop || "#092028";
  var vMidCol = theme.stageDeepMid || "#0f3842";
  var vBotCol = theme.stageDeepBottom || "#071a22";
  c.save();
  c.fillStyle = vTopCol;
  c.fillRect(0, 0, W, vp.height);
  if (typeof draw.fillGradientRect === "function") {
    draw.fillGradientRect(0, 0, W, vp.height, [vTopCol, vMidCol, vBotCol], 155, 0);
  }
  if (typeof c.createRadialGradient === "function" && typeof draw.radialGradient === "function") {
    var vSpotR = Math.max(card.w, card.h) * 0.85;
    if (vSpotR > 0) {
      c.save();
      c.translate(baseCard.x + baseCard.w / 2, baseCard.y + baseCard.h / 2);
      c.scale(vSpotR * 0.9, vSpotR);
      c.fillStyle = draw.radialGradient(0, 0, 0, 0, 0, 1, SHEET_STAGE_SPOTLIGHT_STOPS);
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    }
  }
  if (effects && typeof effects.paintMotif === "function") {
    effects.paintMotif(c, W, vp.height, {
      goldLine: theme.stageMotifGold || "rgba(238,200,112,0.48)",
      goldAccent: theme.stageKickerText || "#f5d88a",
      tealLine: theme.stageMotifTeal || "rgba(68,198,194,0.34)",
    });
  }
  c.restore();

  // 顶部标题与第 N / M 张（仅此一处、单行自适应字号，避免挤压关闭键或底部重复计数）
  var titleName = activeSel.name || "";
  var totalCount = Math.max(1, viewerItems.length);
  var curNum = Math.min(totalCount, viewerIndex + 1);
  var headerText = titleName ? (titleName + " · 第 " + curNum + " / " + totalCount + " 张") : ("第 " + curNum + " / " + totalCount + " 张");
  var headerMaxW = Math.max(140, (vl.close.x - W / 2 - 10) * 2);
  draw.text(headerText, W / 2, vl.headerY, {
    size: fitSingleLineSize(headerText, headerMaxW, 14, 11, "600", false),
    weight: "600",
    color: theme.stageGoldText || "#ffe69e",
    align: "center",
  });

  // 右上角关闭按钮 ×
  fill(vl.close, "rgba(255,255,255,0.14)", vl.close.r);
  stroke(vl.close, "rgba(244,210,126,0.52)", vl.close.r, 1.0);
  draw.text("×", vl.close.x + vl.close.w / 2, vl.close.y + vl.close.h / 2 + 8, {
    size: 24,
    color: theme.stageGoldText || "#ffe69e",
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

  // 多张已拥有卡时显示左右切换箭头
  if (totalCount > 1) {
    fill(vl.prev, "rgba(255,255,255,0.14)", vl.prev.r);
    stroke(vl.prev, "rgba(244,210,126,0.48)", vl.prev.r, 1.0);
    draw.text("‹", vl.prev.x + vl.prev.w / 2, vl.prev.y + vl.prev.h / 2 + 8, {
      size: 24,
      color: theme.stageBodyText || "#f5f3ec",
      align: "center",
    });
    fill(vl.next, "rgba(255,255,255,0.14)", vl.next.r);
    stroke(vl.next, "rgba(244,210,126,0.48)", vl.next.r, 1.0);
    draw.text("›", vl.next.x + vl.next.w / 2, vl.next.y + vl.next.h / 2 + 8, {
      size: 24,
      color: theme.stageBodyText || "#f5f3ec",
      align: "center",
    });
  }

  // #57 底部档位选择器（大图欣赏页唯一一处档位名，不重复显示库存）
  var viewerTierZones = activeFusion
    ? paintTierSelector(vl.tierSelector, activeFusion, { zoneId: "viewer-tier", showCounts: false, onDark: true })
    : [];

  // 底部交互提示文案（单条克制主提示，深青金舞台高对比）
  var isBack = Math.cos(sheetYaw) < 0;
  var hintText = isBack
    ? (totalCount > 1 ? "左右滑切卡 · 点一下翻回正面" : "点一下翻回正面")
    : (totalCount > 1 ? "左右滑切卡 · 划着看反光 · 点一下翻面" : "划着看反光 · 点一下翻面");
  draw.text(hintText, W / 2, vl.hintY, {
    size: 13,
    weight: "500",
    color: theme.stageMutedText || "#cde2e0",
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
function renderSharePreview(vp, state) {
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
  var maxSheetH = Math.max(400, vp.height - topScrimMin);
  var safeBot = Math.max(0, (vp && vp.safeBottom) || 0);
  var compactSheet = maxSheetH < 600;
  // #109 分享预览底部操作区与主按钮更大更稳，底部留白与安全区舒展平衡
  var btnPadBot = safeBot > 0
    ? Math.max(18, Math.min(26, Math.round(safeBot * 0.68)))
    : (compactSheet ? 14 : 18);
  var btnH = compactSheet ? 44 : 48, gap = 10;
  var textMaxW = W - PAD * 2 - 8;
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
    zhLines = wrapPreview(zhText, textMaxW, zhSize, "700", true).slice(0, 2);
    enSize = compactSheet ? 9.5 : 10;
    enLineH = compactSheet ? 12.5 : 13.5;
    enLines = enText ? wrapPreview(enText, textMaxW, enSize, "400", true).slice(0, 2) : [];
    enGap = enLines.length ? 3 : 0;
    var peTaskStr = String(content.taskText || "").trim();
    peTaskSize = compactSheet ? 14.5 : 15;
    peTaskLines = peTaskStr ? wrapPreview(peTaskStr, textMaxW, peTaskSize, "600", false) : [];
    if (peTaskLines.length > 3) {
      peTaskSize = 14;
      peTaskLines = wrapPreview(peTaskStr, textMaxW, peTaskSize, "600", false);
    }
    peTaskLineH = compactSheet ? 18.5 : 19.5;
    peTaskBlockH = peTaskLines.length ? (6 + 18 + 4 + peTaskLines.length * peTaskLineH) : 0;
    measuredTextH = zhLines.length * zhLineH + enGap + enLines.length * enLineH + peTaskBlockH;
  } else {
    taskSize = compactSheet ? 16 : 17;
    taskLines = wrapPreview(content.bodyText, textMaxW, taskSize, "600", false);
    if (taskLines.length > 3) {
      taskSize = 15.5;
      taskLines = wrapPreview(content.bodyText, textMaxW, taskSize, "600", false);
    }
    taskLineH = taskSize >= 17 ? 23 : 21;
    measuredTextH = pillHNoMotto + 7 + taskLines.length * taskLineH;
  }

  var headerToCard = 34;
  var nameGap = compactSheet ? 18 : 20;
  var nameToTextGap = compactSheet ? 6 : 8;
  var textToFooterGap = compactSheet ? 16 : 18;
  var footerToBtnGap = compactSheet ? 12 : 14;
  var nonCardH = headerToCard + nameGap + nameToTextGap + measuredTextH + textToFooterGap + footerToBtnGap + btnH + btnPadBot;
  var maxCardW = Math.min(246, W - PAD * 2 - 20);
  var idealCardH = Math.min(368, Math.floor(maxCardW * 3 / 2));
  var availCardH = maxSheetH - nonCardH;
  var cardH = Math.max(168, Math.min(idealCardH, availCardH));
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
  // #74 分享预览 sheet 同步绘制全站一致的金青矢量 motif（四角双框 + 同心金青弧 + 菱星）
  if (effects && typeof effects.paintMotif === "function") {
    c.save();
    draw.roundRect(0, sheetY, W, sheetH + 24, 22);
    if (typeof c.clip === "function") c.clip();
    effects.paintMotif(c, W, sheetH, {
      offsetY: sheetY,
      goldLine: theme.goldMotifLine || "rgba(181,132,38,0.44)",
      goldAccent: theme.goldMotifAccent || "rgba(181,132,38,0.72)",
      tealLine: theme.tealMotifLine || "rgba(14,124,123,0.34)",
    });
    c.restore();
  }
  stroke({ x: 1.5, y: sheetY + 1.5, w: W - 3, h: sheetH + 22 }, theme.surfaceInnerGlow || "rgba(255,254,248,0.88)", 21, 0.9);
  stroke({ x: 0.5, y: sheetY + 0.5, w: W - 1, h: sheetH + 24 }, theme.ritualGoldBorder || "rgba(197,148,54,0.48)", 22, 1.2);
  // #80/#87 顶栏精简为单行轻量 chrome（左克制标题「卡图预览」，右深古金日期），退后不挤压卡图
  draw.text("卡图预览", PAD, sheetY + 24, { size: 13.5, weight: "600", serif: true, color: theme.muted, align: "left" });
  draw.text(content.dateDisplay, W - PAD, sheetY + 24, { size: 13.5, weight: "700", color: theme.ritualGoldInk || "#4a2d02", align: "right" });

  // #107/#110 柔和双层接触投影 + 外金框衬托大卡图主体（零 shadowBlur）
  fill({ x: cardX - 1, y: cardY + 3.5, w: cardW + 2, h: cardH }, theme.surfaceShadowAmbient || "rgba(14,52,58,0.032)", 17);
  fill({ x: cardX, y: cardY + 2, w: cardW, h: cardH }, theme.surfaceShadowSoft || "rgba(14,52,58,0.060)", 16);
  stroke({ x: cardX - 3, y: cardY - 3, w: cardW + 6, h: cardH + 6 }, "rgba(197,148,54,0.38)", 19, 1.1);
  cardface.paint(cardX, cardY, cardW, cardH, 16, prev.role, { border: theme.ritualGold, borderWidth: 1.9 });

  // #99/#103 分享预览底部任务与品牌大标题层级清晰、大字可读（同时保住 #87 主卡图占比 >= 55% 与 #91 无大片白空）
  var nameY = cardY + cardH + nameGap;
  draw.text(content.roleName, W / 2, nameY, { size: compactSheet ? 20 : 22, weight: "700", serif: true, color: "#10191c", align: "center" });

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
        draw.text(enLines[ei], W / 2, enY + ei * enLineH, { size: enSize, weight: "400", serif: true, color: "rgba(46, 44, 38, 0.66)", align: "center" });
      }
      afterPreviewMottoY = enY + (enLines.length - 1) * enLineH;
    }
    if (peTaskLines.length) {
      var tpBoxX = PAD, tpBoxW = W - PAD * 2;
      var tpBoxY = afterPreviewMottoY + 4;
      var tpBoxH = 21 + peTaskLines.length * peTaskLineH + 6;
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

  // #105 分享 sheet 白色底部栏 premium 质感（与 #100 外层白底栏 & #102 底栏一致：微阴影 + 毛玻璃/瓷青渐变 + 金青细线 + 内高光 + 菱星，Apple 明亮不暗黑）
  var dockY = footerY - 19;
  var dockH = Math.max(0, vp.height - dockY);
  var hasShareGrad = Boolean(c && typeof c.createLinearGradient === "function" && typeof draw.gradient === "function");
  if (hasShareGrad) {
    var dockShadowH = 12;
    c.save();
    c.fillStyle = draw.gradient(0, dockY - dockShadowH, 0, dockY, SHARE_DOCK_SHADOW_STOPS);
    c.fillRect(0, dockY - dockShadowH, W, dockShadowH);
    c.restore();
  }
  glass.capture();
  var shareGlassPainted = glass.paint(0, dockY, W, dockH, 0, {
    tint: theme.glassTint || "rgba(246,251,249,0.78)",
    hairline: theme.tabbarBorder || theme.glassHairline,
    shadow: false,
    shine: 0.12,
  });
  if (shareGlassPainted && hasShareGrad) {
    c.save();
    c.fillStyle = draw.gradient(0, dockY, 0, dockY + dockH, TAB_GLASS_GLAZE_LIGHT_STOPS);
    c.fillRect(0, dockY, W, dockH);
    c.restore();
  } else if (hasShareGrad) {
    c.save();
    c.fillStyle = draw.gradient(0, dockY, 0, dockY + dockH, TAB_SURFACE_LIGHT_STOPS);
    c.fillRect(0, dockY, W, dockH);
    c.restore();
  } else {
    draw.fillRect(0, dockY, W, dockH, theme.tabbarFill || "rgba(244,250,248,0.96)");
  }
  if (hasShareGrad) {
    c.save();
    c.fillStyle = draw.gradient(0, dockY, W, dockY, TAB_RIM_GOLD_TEAL_STOPS);
    c.fillRect(0, dockY, W, 1);
    c.fillStyle = draw.gradient(0, dockY + 1, W, dockY + 1, TAB_INNER_GLOW_STOPS);
    c.fillRect(0, dockY + 1, W, 1);
    if (dockH > 2) {
      c.fillStyle = draw.gradient(0, vp.height - 1, W, vp.height - 1, TAB_RIM_GOLD_TEAL_STOPS);
      c.fillRect(0, vp.height - 1, W, 1);
    }
    c.restore();
  } else {
    draw.fillRect(0, dockY, W, 1, theme.tabbarBorder || "rgba(14,124,123,0.32)");
  }
  paintGoldDiamond(c, W / 2, dockY + 0.5, 2.4, theme.ritualGold || "#c59436");

  // #68/#72/#99/#103/#109 预览底部醒目品牌大标题（serif 大字高对比，日期仅顶部保留一处不再重复）
  var previewFooter = "✦  " + (content.brandFooter || "每日角色 · 希腊神话") + "  ✦";
  draw.text(previewFooter, W / 2, footerY, {
    size: compactSheet ? 15.5 : 16.5,
    weight: "700",
    serif: true,
    color: "#0b2429",
    align: "center",
  });

  // #107/#109/#110 分享底部主按钮加大加稳（48px 高、65% 主宽、层次阴影 + 金青细边），次按钮统一浅瓷 surface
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
  draw.text(isEffect ? "✦ 终于合出来啦 ✦" : "✦ 升级成功啦 ✦", W / 2, kickerY, {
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
  header: header,
  renderTodayShareButton: renderTodayShareButton,
  tabbarRects: tabbarRects,
  renderTabbar: renderTabbar,
  renderToday: renderToday,
  renderIdle: renderIdle,
  renderDrawn: renderDrawn,
  renderCollection: renderCollection,
  resolvePreferredRoleId: resolvePreferredRoleId,
  collectionHintText: collectionHintText,
  stageHintText: stageHintText,
  renderSheet: renderSheet,
  renderFusionCelebration: renderFusionCelebration,
  renderConfirmModal: renderConfirmModal,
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
