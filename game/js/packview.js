/**
 * 开卡包过场：卡包入口 → 多个实体卡包 → 数量 → 一次撕开 → 逐张滑出揭晓。
 *
 * 只画，不改状态。阶段推进（比如飞行结束自动确认落定）由 app 回调 store 的对应方法。
 */

var draw = require("./draw.js");
var theme = require("./theme.js");
var layout = require("./layout.js");
var env = require("./env.js");
var pack = require("./pack.js");
var assets = require("./assets.js");
var animation = require("./animation.js");
var effects = require("./effects.js");
var pagReveal = require("./pag-reveal.js");
var pagTear = require("./pag-tear.js");
var tearTemplate = require("./pag-tear-template.js");
var tearStageLayout = require("./tear-stage-layout.js");
var packetSurface = require("./packet-surface.js");
var packMotion = require("./pack-motion.js");
var tearFlight = require("./tear-flight.js");
var roleLines = require("./role-lines.js");
var packFlow = require("./pack-flow.js");
var packPrint = require("./pack-print.js");

var W = layout.W;
var PAD = layout.PAD;

/* ---------------- 小工具 ---------------- */

function now() {
  return animation.now();
}

function since(anim) {
  return Math.max(0, now() - (anim.at || 0));
}

var cardLevelCache = undefined;
function getCardLevel() {
  if (cardLevelCache !== undefined) return cardLevelCache;
  try {
    cardLevelCache = require("./card-level.js");
  } catch (_) {
    cardLevelCache = null;
  }
  return cardLevelCache;
}

function isAdExhausted(quota, drawsToday) {
  if (!quota) return false;
  if (typeof layout.isAdExhausted === "function") return layout.isAdExhausted(quota, drawsToday);
  var base = Number(quota.base);
  if (!isFinite(base)) base = 1;
  var cap = Number(quota.cap);
  if (!isFinite(cap)) cap = 3;
  var adMax = Number(quota.adMax);
  if (!isFinite(adMax)) adMax = 2;
  var holiday = Number(quota.holiday) || 0;
  var adGrants = Number(quota.adGrants) || 0;
  var used = Number(quota.used) || 0;
  return adGrants >= adMax || base + adGrants >= cap || used >= cap + holiday;
}

function canWatchAd(quota, drawsToday) {
  if (!quota) return false;
  if (isAdExhausted(quota, drawsToday)) return false;
  if (typeof layout.canWatchAd === "function") return layout.canWatchAd(quota, drawsToday);
  var base = Number(quota.base);
  if (!isFinite(base)) base = 1;
  var cap = Number(quota.cap);
  if (!isFinite(cap)) cap = 3;
  var adMax = Number(quota.adMax);
  if (!isFinite(adMax)) adMax = 2;
  var adGrants = Number(quota.adGrants) || 0;
  return adGrants < adMax && base + adGrants < cap;
}

function paintActionPill(x, y, w, h, label, variant, opacity, pressed, badge, onDark) {
  var c = draw.getCtx();
  var mode = variant === true ? "primary" : (variant === false || !variant ? "secondary" : variant);
  var isPrimary = mode === "primary";
  var isGhost = mode === "ghost";
  var isDisabled = mode === "disabled";
  var py = pressed && !isDisabled ? y + 1 : y;
  var r = h / 2;
  c.save();
  if (opacity != null) c.globalAlpha *= opacity;
  var hasGradPill = Boolean(typeof draw.fillGradientRect === "function" && c && typeof c.createLinearGradient === "function");
  var useLightSurface = Boolean(!onDark && !isPrimary && !pressed && typeof draw.paintLightSurface === "function");
  if (useLightSurface) {
    // #110/#120/#126 浅色按钮/灰置胶囊统一走 draw.paintLightSurface；可点 ghost 用清晰白底+青色描边，与灰置禁用态清晰区分
    draw.paintLightSurface(x, py, w, h, r, {
      baseFill: isDisabled
        ? (theme.disabledFill || "rgba(120,132,136,0.16)")
        : (isGhost ? (theme.ghostFill || "#ffffff") : (theme.secondaryFill || "#ffffff")),
      colors: isDisabled
        ? [theme.pillDisabledTop || "rgba(232,238,238,0.80)", theme.pillDisabledBot || "rgba(220,228,229,0.74)"]
        : (isGhost ? ["#ffffff", "#f7fbfa"] : [theme.pillLightTop || "rgba(255,254,249,0.96)", theme.pillLightBot || "rgba(241,249,247,0.92)"]),
      angle: 180,
      borderColor: isDisabled
        ? (theme.disabledBorder || "rgba(48,66,72,0.18)")
        : (isGhost ? (theme.ghostBorder || "rgba(14,124,123,0.62)") : (theme.surfaceBorderTeal || "rgba(14,124,123,0.28)")),
      borderWidth: isGhost ? 1.25 : 1,
      innerGlow: isDisabled ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.92)",
      shadowSoft: theme.surfaceShadowSoft || "rgba(14,52,58,0.055)",
      shadowAmbient: theme.surfaceShadowAmbient || "rgba(14,52,58,0.028)",
      shadow: !isDisabled,
    });
  } else {
    if (!onDark && !isDisabled && !pressed && typeof draw.roundRect === "function" && typeof c.fill === "function") {
      draw.roundRect(x, py + 1.4, w, h, r);
      c.fillStyle = isPrimary ? "rgba(10,74,74,0.14)" : (theme.surfaceShadowSoft || "rgba(14,52,58,0.055)");
      c.fill();
    }
    if (typeof draw.roundRect === "function") {
      draw.roundRect(x, py, w, h, r);
    } else if (typeof c.beginPath === "function" && typeof c.rect === "function") {
      c.beginPath();
      c.rect(x, py, w, h);
    }
    if (isDisabled) {
      c.fillStyle = onDark
        ? (theme.disabledDarkFill || "rgba(18,46,54,0.76)")
        : (theme.disabledFill || "rgba(120,132,136,0.16)");
    } else if (isPrimary) {
      c.fillStyle = pressed
        ? (theme.primaryPressed || "#0a5e5d")
        : (theme.primaryFill || theme.gold || "#0e7c7b");
    } else if (isGhost) {
      c.fillStyle = pressed
        ? (theme.ghostPressed || "rgba(14,124,123,0.12)")
        : (onDark ? "rgba(255,255,255,0.94)" : (theme.ghostFill || "#ffffff"));
    } else {
      c.fillStyle = pressed
        ? (theme.secondaryPressed || "rgba(14,124,123,0.10)")
        : (theme.secondaryFill || "#ffffff");
    }
    if (typeof c.fill === "function") c.fill();
    if (typeof draw.strokeRoundRect === "function") {
      draw.strokeRoundRect(
        x + 0.5,
        py + 0.5,
        w - 1,
        h - 1,
        Math.max(0, r - 0.5),
        isDisabled
          ? (onDark ? (theme.disabledDarkBorder || "rgba(176,188,192,0.34)") : (theme.disabledBorder || "rgba(48,66,72,0.18)"))
          : (onDark
            ? (isPrimary ? "rgba(255,255,255,0.28)" : "rgba(14,124,123,0.58)")
            : (isPrimary
              ? (theme.primaryBorder || "rgba(14,124,123,0.92)")
              : (isGhost ? (theme.ghostBorder || "rgba(14,124,123,0.62)") : (theme.surfaceBorderTeal || "rgba(14,124,123,0.28)")))),
        isPrimary || isGhost ? 1.25 : 1
      );
    }
  }
  draw.text(label, x + w / 2, py + h / 2 + 4.5, {
    size: isPrimary ? 13 : 12.5,
    weight: "600",
    color: isDisabled
      ? (onDark ? (theme.disabledDarkText || "rgba(212,222,224,0.72)") : (theme.disabledText || "#2e3e44"))
      : (isPrimary
        ? (theme.primaryText || "#ffffff")
        : (isGhost ? (theme.ghostText || "#085857") : theme.body)),
    align: "center",
  });
  // #55 计数 badge 角标：与稳定主标签分离，零 shadowBlur
  if (badge !== undefined && badge !== null && badge !== "") {
    var bText = String(badge);
    var bH = 16;
    var bMeas = typeof draw.measure === "function" ? draw.measure(bText, 9.5, "700", false) : (bText.length * 9);
    var bW = Math.max(24, Math.min(54, Math.ceil(bMeas + 10)));
    var bX = Math.min(W - 4 - bW, x + w - bW + 4);
    var bY = py - 7;
    if (typeof draw.roundRect === "function") {
      draw.roundRect(bX, bY, bW, bH, bH / 2);
      c.fillStyle = theme.ritualGold || "#c59436";
      if (typeof c.fill === "function") c.fill();
    }
    if (typeof draw.strokeRoundRect === "function") {
      draw.strokeRoundRect(bX + 0.5, bY + 0.5, bW - 1, bH - 1, bH / 2 - 0.5, "rgba(255,253,245,0.92)", 1.1);
    }
    draw.text(bText, bX + bW / 2, bY + bH / 2 + 3.2, {
      size: 9.5,
      weight: "700",
      color: "#ffffff",
      align: "center",
    });
  }
  c.restore();
}

function fillRound(x, y, w, h, r, color) {
  var c = draw.getCtx();
  draw.roundRect(x, y, w, h, r);
  c.fillStyle = color;
  c.fill();
}

/** #89/#94 灰色视频按钮下方的清晰高对比说明标签（字号恒 >= 11，自带微衬底防舞台渐变洗白，零 shadowBlur） */
function paintAdExhaustedNote(anchorX, baselineY, onDark, opacity, align) {
  var text = "今日视频次数已用完";
  var fontSize = 11.5;
  var padX = 7;
  var pillH = 17;
  var tw = typeof draw.measure === "function" ? draw.measure(text, fontSize, "600", false) : (text.length * fontSize);
  var pillW = Math.ceil(tw + padX * 2);
  var cx = align === "right" ? (anchorX - pillW / 2) : anchorX;
  var minCx = 8 + pillW / 2;
  var maxCx = W - 8 - pillW / 2;
  if (cx < minCx) cx = minCx;
  if (cx > maxCx) cx = maxCx;
  var px = Math.round(cx - pillW / 2);
  var py = Math.round(baselineY - 12.5);
  var c = draw.getCtx();
  c.save();
  if (opacity != null) c.globalAlpha *= opacity;
  if (typeof draw.roundRect === "function") {
    draw.roundRect(px, py, pillW, pillH, pillH / 2);
    c.fillStyle = onDark ? "rgba(5,20,27,0.80)" : "rgba(255,253,248,0.88)";
    if (typeof c.fill === "function") c.fill();
  }
  if (typeof draw.strokeRoundRect === "function") {
    draw.strokeRoundRect(
      px + 0.5,
      py + 0.5,
      pillW - 1,
      pillH - 1,
      pillH / 2 - 0.5,
      onDark ? "rgba(238,200,112,0.44)" : "rgba(48,66,72,0.22)",
      0.85
    );
  }
  draw.text(text, cx, baselineY, {
    size: fontSize,
    weight: "600",
    color: onDark ? (theme.disabledDarkNote || "#ffe69e") : (theme.disabledNote || "#2c3e44"),
    align: "center",
  });
  c.restore();
}

/** #70 节假日 +1 暖金徽标（仅节日显示，零 shadowBlur） */
function paintHolidayPill(cx, y, label, alpha) {
  if (!label) return;
  var c = draw.getCtx();
  var text = "✦ " + label;
  var h = 21;
  var tw = typeof draw.measure === "function" ? draw.measure(text, 11.5, "700", false) : (text.length * 11.5);
  var w = Math.max(76, Math.ceil(tw + 20));
  var x = Math.round(cx - w / 2);
  var r = h / 2;
  c.save();
  if (alpha != null) c.globalAlpha *= alpha;
  if (typeof draw.roundRect === "function") {
    draw.roundRect(x, y, w, h, r);
    c.fillStyle = "rgba(255,244,210,0.96)";
    if (typeof c.fill === "function") c.fill();
  }
  if (typeof draw.strokeRoundRect === "function") {
    draw.strokeRoundRect(x + 0.5, y + 0.5, w - 1, h - 1, Math.max(0, r - 0.5), theme.ritualGold || "#c59436", 1.1);
  }
  draw.text(text, cx, y + h / 2 + 4, {
    size: 11.5,
    weight: "700",
    color: theme.ritualGoldInk || "#4a2d02",
    align: "center",
  });
  c.restore();
}

/** 取出翻开的那张角色（优先按精确槽位索引，兼容只传 roleId 的旧调用） */
function pickedRolesOf(state) {
  var out = [];
  var picked = state.picked || [];
  var offer = state.offer || [];
  if (picked.length === 1 && typeof state.pickedIndex === "number" &&
      state.pickedIndex >= 0 && state.pickedIndex < offer.length &&
      offer[state.pickedIndex] && offer[state.pickedIndex].id === picked[0]) {
    return [offer[state.pickedIndex]];
  }
  for (var i = 0; i < picked.length; i++) {
    for (var j = 0; j < offer.length; j++) {
      if (offer[j].id === picked[i]) {
        out.push(offer[j]);
        break;
      }
    }
  }
  return out;
}

/** 判断环上指定槽位是否是当前翻开的那一张（小卡池存在重复 id 时只命中这一槽） */
function isPickedSlot(state, slotIndex, role) {
  if (!role) return false;
  var picked = state.picked || [];
  if (!picked.length || picked.indexOf(role.id) < 0) return false;
  var offer = state.offer || [];
  if (typeof state.pickedIndex === "number" && state.pickedIndex >= 0 && state.pickedIndex < offer.length) {
    return slotIndex === state.pickedIndex;
  }
  for (var k = 0; k < slotIndex; k++) {
    if (offer[k] && offer[k].id === role.id) return false;
  }
  return true;
}

/* ---------------- 卡背 / 卡面 ---------------- */

var cardback = require("./cardback.js");

/** 卡背：优先远端托管统一希腊卡背（CARD_BASE_URL/card-back-greek.jpg），未就绪或失败时退回深蓝玻璃金边渐变占位，绝不叠字。 */
function cardBack(x, y, w, h, r, series, alpha) {
  return cardback.paint(x, y, w, h, r, alpha);
}

/** 卡面：角色立绘 + 渐变兜底 + 边框 */
var cardFace = require("./cardface.js");
var parallaxCard = require("./parallax-card.js");
var fusion = require("./fusion.js");

var revealParallaxRenderer = parallaxCard.createRenderer({ width: 180, height: 270, radius: 16 });
var revealPose = parallaxCard.createPose();
var revealDragging = false;
var revealRoleId = "";
var revealFrontAnim = null;
var revealFrontDraw = null;
var revealAnimAt = 0;
var revealLastRect = null;

function paintParallaxOrFace(x, y, w, h, r, role, nx, ny, opts, stage) {
  var tier = (opts && (opts.tier || opts.level)) || 1;
  if (fusion.shouldUseParallax(role, tier, stage || "reveal")) {
    var layers = parallaxCard.layersFor(role);
    if (
      layers &&
      parallaxCard.paint(
        x, y, w, h, r, role, layers, nx || 0, ny || 0, opts,
        revealParallaxRenderer.glowCanvasFor(role, layers)
      )
    ) {
      return true;
    }
  }
  cardFace.paint(x, y, w, h, r, role, opts);
  return false;
}

function revealCardBox(vp) {
  if (revealLastRect) return revealLastRect;
  var target = revealLayout(vp, layout.packContentTop(vp));
  return { x: target.cx - target.w / 2, y: target.cy - target.h / 2, w: target.w, h: target.h };
}

function revealPoint(vp, state, x, y, clampToBox) {
  if (!state || !state.draw || !state.draw.role || !state.anim || state.anim.kind !== "reveal") return null;
  // 抽卡揭晓展示的是刚抽到的普卡（静态），永不触发 2.5D 视差
  if (!fusion.shouldUseParallax(state.draw.role, fusion.TIER_PLAIN, "reveal")) return null;
  if (!parallaxCard.hasRole(state.draw.role)) return null;
  var box = revealCardBox(vp);
  if (!box || !box.w || !box.h) return null;
  if (!clampToBox && (x < box.x || x > box.x + box.w || y < box.y || y > box.y + box.h)) return null;
  var nx = (x - (box.x + box.w / 2)) / (box.w / 2);
  var ny = (y - (box.y + box.h / 2)) / (box.h / 2);
  return { nx: Math.max(-1, Math.min(1, nx)), ny: Math.max(-1, Math.min(1, ny)) };
}

var revealParallax = {
  begin: function (vp, state, x, y) {
    var p = revealPoint(vp, state, x, y, false);
    if (!p) return false;
    revealDragging = true;
    parallaxCard.setTarget(revealPose, p.nx, p.ny);
    return true;
  },
  move: function (vp, state, x, y) {
    if (!revealDragging) return false;
    var p = revealPoint(vp, state, x, y, true);
    if (!p) return false;
    parallaxCard.setTarget(revealPose, p.nx, p.ny);
    return true;
  },
  end: function () {
    if (!revealDragging) return false;
    revealDragging = false;
    return parallaxCard.release(revealPose);
  },
  hover: function (vp, state, x, y) {
    if (revealDragging) return false;
    var p = revealPoint(vp, state, x, y, false);
    if (!p) return parallaxCard.release(revealPose);
    return parallaxCard.setTarget(revealPose, p.nx, p.ny);
  },
  leave: function () {
    if (revealDragging) return false;
    return parallaxCard.release(revealPose);
  },
  setTilt: function (nx, ny) {
    if (revealDragging) return false;
    if (!fusion.shouldUseParallax(revealRoleId, fusion.TIER_PLAIN, "reveal")) return false;
    return parallaxCard.setTilt(revealPose, nx, ny);
  },
  clearTilt: function () {
    return parallaxCard.clearTilt(revealPose);
  },
  cancel: function () {
    revealDragging = false;
    parallaxCard.reset(revealPose);
  },
  reset: function () {
    revealDragging = false;
    revealRoleId = "";
    revealAnimAt = 0;
    revealLastRect = null;
    parallaxCard.reset(revealPose);
    revealParallaxRenderer.release();
  },
  busy: function () {
    return parallaxCard.busy(revealPose);
  },
  snapshot: function () {
    var w = revealLastRect ? revealLastRect.w : 180;
    var h = revealLastRect ? revealLastRect.h : 270;
    var allowed = fusion.shouldUseParallax(revealRoleId, fusion.TIER_PLAIN, "reveal");
    var ready = Boolean(allowed && revealRoleId && typeof assets.peekParallax === "function" && assets.peekParallax(revealRoleId));
    var off = parallaxCard.computeOffsets(allowed ? revealPose.nx : 0, allowed ? revealPose.ny : 0, w, h);
    return {
      roleId: revealRoleId,
      ready: ready,
      dragging: revealDragging,
      active: Boolean(allowed && (revealPose.active || revealPose.tiltActive)),
      nx: off.nx,
      ny: off.ny,
      bgX: off.bgX,
      bgY: off.bgY,
      fgX: off.fgX,
      fgY: off.fgY,
      frameX: off.frameX,
      frameY: off.frameY,
    };
  },
};

/* ---------------- 阶段一：卡包展示 ---------------- */

function paintPackArtStatus(seriesId, rect, opacity) {
  var failed = assets.packState(seriesId) === "failed";
  var hit = {x: rect.x, y: rect.y + rect.h / 2 - 22, w: rect.w, h: 44};
  draw.text(failed ? "封面加载失败 · 点此重试" : "封面加载中…", W / 2, hit.y + 26,
    {size: 12, color: theme.muted, align: "center", alpha: opacity == null ? 1 : opacity});
  return failed ? {id: "pack-art-retry", seriesId: seriesId, rect: hit, radius: 12} : null;
}

/** A shared packet surface for the picker and its movement into the tear stage. */
function paintSeriesPacket(s, rect, opacity, labelOpacity, flipP, captionHint, showTitle, carouselPose, packIndex) {
  var image = assets.pack(s.id, packIndex);
  if (!image) { paintPackArtStatus(s.id, rect, opacity); return; }
  var c=draw.getCtx();c.save();c.globalAlpha=opacity;
  flipP = flipP || 0;
  var pose = packMotion.sample(s.id);
  if (carouselPose) {
    paintCarouselPacket(c, image, rect, s, carouselPose);
  } else if (flipP !== 0) {
    paintFlippedPacket(c, image, rect, s, flipP, {pose: pose});
  } else {
    packetSurface.draw(c,image,rect,s,{pose:pose});
  }
  var cx=rect.x+rect.w/2,alpha=opacity*labelOpacity;
  if (alpha > 0) {
    if (showTitle) {
      draw.text(s.name,cx,rect.y+rect.h+24,{size:15.5,weight:"600",serif:true,color:theme.text,align:"center",alpha:alpha});
      if (captionHint) {
        draw.text(captionHint,cx,rect.y+rect.h+46,{size:13,color:theme.muted,align:"center",alpha:alpha});
      }
    } else if (captionHint) {
      draw.text(captionHint,cx,rect.y+rect.h+26,{size:13,weight:"500",color:theme.muted,align:"center",alpha:alpha});
    }
  }
  c.restore();
}
function seriesRect(vp, index, at) {
  var top = layout.packContentTop(vp);
  var gap = 12, count = pack.SERIES.length, maxW = (layout.innerW(vp) - gap * (count - 1)) / count;
  var tear = pack.tearRect(top, vp);
  // #84 小屏下为底部视频按钮与「今日视频次数已用完」留足净空，避免卡包副文案与按钮重叠
  var cH = layout.packContentH(vp);
  var wide = vp.width >= env.WIDE_LAYOUT_MIN_WIDTH;
  var h = wide ? Math.max(64, cH - 126) : Math.min(maxW * packetSurface.HEIGHT / packetSurface.WIDTH, tear.h * 0.90, Math.max(64, cH - 154));
  var w = h * packetSurface.WIDTH / packetSurface.HEIGHT;
  var left = (W - w * count - gap * (count - 1)) / 2;
  // 精简为单句 slogan 后，卡包主舞台居中上提成为绝对主角，点击进撕包时仍平滑放大落位。
  var maxBaseY = top + Math.min(52, Math.max(30, cH - h - 116));
  var baseY = wide ? top+42 : Math.max(top + 30, Math.min(maxBaseY, tear.y + (tear.h - h) * 0.34));
  return { x: left + index * (w + gap), y: baseY, w: w, h: h };
}
function renderSeriesPick(vp, state, options) {
  options = options || {};
  var zones = [], top = layout.packContentTop(vp);
  var opacity = (options.opacity == null ? 1 : options.opacity) * draw.getCtx().globalAlpha;
  var at = options.at == null ? now() : options.at;
  // SE128 极简选包主舞台：仅保留唯一口号与主角卡包，去掉多余装饰横线
  draw.text("今天先不当自己了", W/2, top+12, {size:18,weight:"600",serif:true,color:theme.text,align:"center",alpha:opacity});
  var rawQ = state && state.quota;
  var q = rawQ && typeof layout.normalizeQuota === "function"
    ? layout.normalizeQuota(rawQ, state && state.drawsToday)
    : rawQ;
  var holDate = (state && (state.date || (state.draw && state.draw.date))) || "";
  var holTag = typeof layout.holidayBonusLabel === "function"
    ? layout.holidayBonusLabel(holDate, q, state && state.drawsToday)
    : (q && q.holiday && !(typeof q.remaining === "number" && q.remaining <= 0) ? "节日 +1" : "");
  if (holTag) {
    paintHolidayPill(W / 2, Math.max(vp.safeTop + 46, top - 28), holTag, opacity);
  }
  var adExhaustedNow = Boolean(rawQ && isAdExhausted(rawQ, state && state.drawsToday));
  var canAdNow = Boolean(rawQ && !adExhaustedNow && canWatchAd(rawQ, state && state.drawsToday));
  var packetHint = (q && typeof q.remaining === "number")
    ? (q.remaining > 0
      ? ("一包 " + q.remaining + " 张 · 点卡包开始")
      : "今日次数已用完")
    : "点卡包开始";
  pack.SERIES.forEach(function(s,i) {
    if (s.id === options.skip) return;
    var rect = seriesRect(vp,i,at);
    if (!assets.pack(s.id)) {
      var retry = paintPackArtStatus(s.id, rect, opacity);
      if (retry && !state.adBusy && !state.adMock) zones.push(retry);
      return;
    }
    paintSeriesPacket(s,rect,opacity,1,packFlipOf(state.anim),packetHint,false);
    // The foil pouch and its caption are one selectable option.
    if ((!q || q.remaining > 0) && !state.adBusy && !state.adMock) {
      zones.push({id:"series",seriesId:s.id,rect:{x:rect.x,y:rect.y,w:rect.w,h:rect.h+48}});
    }
  });
  if (q && !options.skip) {
    var btnW = 184;
    var btnH = 36;
    var btnX = (W - btnW) / 2;
    if (adExhaustedNow || !canAdNow) {
      // #101/#116 视频次数用完：硬编码显示灰置「今日视频已用完」、不挂 watch-ad zone，绝不显示「看视频再翻」
      var disY = Math.min(layout.contentBottom(vp) - btnH - 8, top + layout.packContentH(vp) - btnH - 8);
      paintActionPill(btnX, disY, btnW, btnH, "今日视频已用完", "disabled", opacity * 0.94, false);
    } else {
      // #39/#55/#121 按钮主次与标签稳定：看视频再翻（watch-ad）全状态恒为 ghost；模拟播放/加载期间禁重复点击
      var freeUsedUp = q.remaining <= 0;
      var btnY = Math.min(layout.contentBottom(vp) - btnH - 8, top + layout.packContentH(vp) - btnH - 8);
      var adBusyPack = Boolean(state && (state.adBusy || state.adMock));
      var label = state && state.adMock ? "模拟播放中…" : (state && state.adBusy ? "视频加载中…" : "看视频得机会");
      var adVariant = adBusyPack ? "disabled" : (typeof theme.buttonVariant === "function" ? theme.buttonVariant("watch-ad") : "ghost");
      paintActionPill(btnX, btnY, btnW, btnH, label, adVariant, freeUsedUp ? opacity : opacity * 0.92, !adBusyPack && state && state.pressedZoneId === "watch-ad");
      if (!adBusyPack) {
        zones.push({id:"watch-ad",rect:{x:btnX,y:btnY,w:btnW,h:btnH},radius:btnH/2});
      }
    }
  }
  return {zones:zones,contentH:layout.packContentH(vp)};
}

// 轮播专用材质；原 packetSurface 的撕包与 PAG 默认绘制不变。
var carouselTextures = null;
var carouselPackets = [], carouselOrder = [];
var carouselFolds = [
  [3, 30, 27, 48, 5, 40], [135, 31, 114, 53, 133, 43],
  [4, 78, 15, 118, 5, 104], [135, 125, 124, 162, 134, 148],
  [4, 179, 17, 213, 5, 201], [5, 244, 36, 225, 9, 236],
  [134, 246, 105, 224, 131, 234],
];
function carouselBitmap(w, h) {
  var wx = require("./env.js").getWx();
  if (!wx) return null;
  if (typeof wx.createOffscreenCanvas === "function") return wx.createOffscreenCanvas({ type: "2d", width: w, height: h });
  if (typeof wx.createCanvas === "function") {
    var canvas = wx.createCanvas();
    if (canvas) { canvas.width = w; canvas.height = h; }
    return canvas;
  }
  return null;
}
function carouselGradient(c, x0, y0, x1, y1, stops) {
  var g = c.createLinearGradient(x0, y0, x1, y1);
  for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
  return g;
}
function paintCarouselFoil(c, raster) {
  // 枕形体积只提亮中部和折面，保留封面人物的色彩。
  c.fillStyle = raster ? carouselGradient(c, 0, 0, 139, 0, [
    [0, "rgba(8,35,43,.48)"], [.07, "rgba(8,35,43,.20)"],
    [.30, "rgba(240,248,240,.12)"], [.55, "rgba(240,248,240,.03)"],
    [.80, "rgba(8,35,43,.06)"], [1, "rgba(8,35,43,.42)"],
  ]) : "rgba(230,241,233,.04)";
  c.fillRect(0, 22, 139, 228);
  for (var f = 0; f < carouselFolds.length; f++) {
    var fold = carouselFolds[f];
    c.beginPath(); c.moveTo(fold[0], fold[1]); c.lineTo(fold[2], fold[3]); c.lineTo(fold[4], fold[5]); c.closePath();
    c.fillStyle = "rgba(10,38,46,.26)"; c.fill();
    c.beginPath(); c.moveTo(fold[0] + 1, fold[1] - 1); c.lineTo(fold[2], fold[3] - 1);
    c.strokeStyle = "rgba(238,250,244,.40)"; c.lineWidth = .65; c.stroke();
  }
  c.fillStyle = raster ? carouselGradient(c, 0, 220, 0, 251, [
    [0, "rgba(232,248,242,0)"], [.55, "rgba(10,38,46,.18)"],
    [.78, "rgba(230,248,242,.28)"], [1, "rgba(230,248,242,.06)"],
  ]) : "rgba(230,248,242,.10)";
  c.fillRect(3, 220, 133, 31);
  for (var side = 0; side < 2; side++) {
    var sx = side ? 136 : 0;
    c.fillStyle = raster ? carouselGradient(c, sx, 0, sx + 3, 0, [
      [0, "#526f76"], [.38, "#dbe9e5"], [.62, "#829a9e"], [1, "#294c56"],
    ]) : "#829a9e";
    c.fillRect(sx, 22, 3, 229);
    c.beginPath();
    for (var sy = 23; sy < 250; sy += 2.8) c.rect(sx + .2, sy, 2.6, .6);
    c.fillStyle = "rgba(241,250,244,.50)"; c.fill();
    c.fillStyle = "rgba(7,34,42,.56)"; c.fillRect(side ? 135.4 : 3, 22, .7, 229);
  }
  for (var band = 0; band < 2; band++) {
    var by = band ? 250 : 0, bh = band ? 28 : 22;
    c.fillStyle = raster ? carouselGradient(c, 0, by, 0, by + bh, [
      [0, "#8ca5a9"], [.18, "#e8f0ee"], [.34, "#9db5b7"],
      [.52, "#5b7980"], [.75, "#cddeda"], [1, "#6c8588"],
    ]) : "#a6bfbd";
    c.fillRect(0, by, 139, bh);
    // 热压细齿以约 3px 的显示间距成对压暗/提亮。
    for (var pass = 0; pass < 2; pass++) {
      c.beginPath();
      for (var x = 2; x < 137; x += 2.7) c.rect(x + pass * .9, by + 2, pass ? .7 : .9, bh - 4);
      c.fillStyle = pass ? "rgba(248,255,248,.58)" : "rgba(17,49,58,.48)"; c.fill();
    }
    var creaseY = band ? by : bh - 1.5;
    c.fillStyle = "rgba(5,30,40,.62)"; c.fillRect(0, creaseY, 139, 1.2);
    c.fillStyle = "rgba(237,250,238,.78)"; c.fillRect(0, creaseY + (band ? 1.4 : -1), 139, .65);
    c.fillStyle = "rgba(5,30,40,.18)"; c.fillRect(3, band ? by - 2.4 : bh, 133, 2.4);
  }
}
function getCarouselTextures() {
  if (carouselTextures) return carouselTextures;
  var foil = carouselBitmap(417, 834), beam = carouselBitmap(96, 2);
  var side = carouselBitmap(16, 278), shadow = carouselBitmap(256, 64);
  carouselTextures = { foil: foil, beam: beam, side: side, shadow: shadow };
  if (foil) { var fc = foil.getContext("2d"); fc.scale(3, 3); paintCarouselFoil(fc, true); }
  if (beam) {
    var bc = beam.getContext("2d");
    bc.fillStyle = carouselGradient(bc, 0, 0, 96, 0, [
      [0, "rgba(238,253,249,0)"], [.22, "rgba(230,250,247,.08)"],
      [.46, "rgba(245,255,247,.30)"], [.52, "rgba(255,255,247,.52)"],
      [.59, "rgba(220,245,244,.18)"], [1, "rgba(220,245,244,0)"],
    ]); bc.fillRect(0, 0, 96, 2);
  }
  if (side) {
    var sc = side.getContext("2d");
    sc.fillStyle = carouselGradient(sc, 0, 0, 16, 0, [[0, "#e8f0ee"], [.18, "#9ab2b4"], [.50, "#45656e"], [.83, "#223f4b"], [1, "#97b0b5"]]);
    sc.fillRect(0, 0, 16, 278);
    sc.beginPath(); for (var y = 2; y < 277; y += 2.8) sc.rect(0, y, 16, .7);
    sc.fillStyle = "rgba(236,250,241,.42)"; sc.fill();
  }
  if (shadow) {
    var gc = shadow.getContext("2d"); gc.translate(128, 32); gc.scale(128, 32);
    var g = gc.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, "rgba(13,49,51,.26)"); g.addColorStop(.4, "rgba(13,49,51,.12)"); g.addColorStop(1, "rgba(13,49,51,0)");
    gc.fillStyle = g; gc.fillRect(-1, -1, 2, 2);
  }
  return carouselTextures;
}
function traceCarouselFace(c) {
  // 上下真正的切齿轮廓；左右封边保留柔和的枕形肩部。
  c.beginPath(); c.moveTo(0, 4);
  c.quadraticCurveTo(0, 1.2, 4, 1.2);
  for (var x = 4; x < 135; x += 3.5) { c.lineTo(x + 1.75, 0); c.lineTo(Math.min(135, x + 3.5), 1.3); }
  c.quadraticCurveTo(139, 1.3, 139, 5);
  c.quadraticCurveTo(136, 15, 136.5, 24); c.quadraticCurveTo(138, 139, 136.5, 254);
  c.quadraticCurveTo(136, 263, 139, 273); c.quadraticCurveTo(139, 276.7, 135, 276.7);
  for (var bx = 135; bx > 4; bx -= 3.5) { c.lineTo(bx - 1.75, 278); c.lineTo(Math.max(4, bx - 3.5), 276.7); }
  c.quadraticCurveTo(0, 276.7, 0, 273); c.quadraticCurveTo(3, 263, 2.5, 254);
  c.quadraticCurveTo(1, 139, 2.5, 24); c.quadraticCurveTo(3, 15, 0, 4); c.closePath();
}
function paintCarouselPacket(c, image, r, s, pose) {
  var tex = getCarouselTextures();
  c.save();
  c.translate(r.x + r.w / 2, r.y + r.h / 2);
  // 已由圆柱投影压缩宽度，再加连续斜边；四角仍位于同一个 rect 内。
  c.transform(1, pose.skew, 0, 1 - Math.abs(pose.skew) * r.w / r.h, 0, 0);
  c.translate(-r.x - r.w / 2, -r.y - r.h / 2);
  c.save(); c.translate(r.x, r.y); c.scale(r.w / 139, r.h / 278);
  var thickness = pose.thickness * 139 / (0.46 + 0.54 * Math.abs(pose.depth));
  var edge = thickness >= 0 ? 139 : 0;
  // The visible side grows out of the same rolled shoulder and tapers to
  // zero at the crimps. Overlap the print slightly so no light leaks through.
  var inner = edge + (thickness >= 0 ? -3 : 3), outer = inner + thickness;
  c.beginPath(); c.moveTo(edge, 5); c.quadraticCurveTo(outer, 14, outer, 26);
  c.quadraticCurveTo(outer + thickness * .22, 139, outer, 252);
  c.quadraticCurveTo(outer, 264, edge, 273); c.lineTo(inner, 254); c.lineTo(inner, 24); c.closePath();
  c.save(); c.clip();
  var sideX = Math.min(inner, outer, edge) - 1, sideW = Math.max(inner, outer, edge) - sideX + 1;
  if (tex.side) c.drawImage(tex.side, sideX, 0, sideW, 278);
  else { c.fillStyle = "#56747c"; c.fillRect(sideX, 0, sideW, 278); }
  c.restore(); c.strokeStyle = "rgba(220,241,235,.64)"; c.lineWidth = .55; c.stroke();
  traceCarouselFace(c); c.restore(); c.clip();
  packetSurface.draw(c, image, r, s, { shadow: false, softTilt: false });
  c.save(); c.translate(r.x, r.y); c.scale(r.w / 139, r.h / 278);
  packPrint.paint(c, {x: 0, y: 0, w: 139, h: 278}, pose.packIndex);
  if (!(image && image._pack3dFace)) { if (tex.foil) c.drawImage(tex.foil, 0, 0, 139, 278); else paintCarouselFoil(c, false); }
  c.save(); c.globalAlpha *= pose.light;
  c.translate(139 * pose.sheen, 139); c.rotate(-.24);
  if (tex.beam) c.drawImage(tex.beam, -19, -210, 38, 420);
  else { c.fillStyle = "rgba(242,255,246,.20)"; c.fillRect(-9, -210, 18, 420); c.fillStyle = "rgba(250,255,247,.24)"; c.fillRect(-2, -210, 4, 420); }
  c.restore();
  c.fillStyle = "rgba(13,30,61," + (1 - pose.light) + ")"; c.fillRect(0, 0, 139, 278);
  traceCarouselFace(c); c.strokeStyle = "rgba(237,252,244,.72)"; c.lineWidth = .7; c.stroke();
  c.restore(); c.restore();
}
var carouselReflection = { source: null, bitmap: null };
function paintCarouselReflection(c, image, p) {
  if (!image) return;
  if (carouselReflection.source !== image) {
    var bitmap = carouselBitmap(256, 512);
    if (!bitmap) return;
    var rc = bitmap.getContext('2d');
    rc.drawImage(image, 0, 0, 256, 512);
    rc.globalCompositeOperation = 'destination-in';
    rc.fillStyle = carouselGradient(rc, 0, 512, 0, 0, [[0, '#ffffff50'], [.14, '#ffffff22'], [.38, '#ffffff00'], [1, '#ffffff00']]);
    rc.fillRect(0, 0, 256, 512);
    carouselReflection.source = image; carouselReflection.bitmap = bitmap;
  }
  var r = p.rect;
  c.save(); c.globalAlpha *= p.pose.opacity * (.6 + .4 * p.pose.focus);
  c.translate(r.x, r.y + r.h * 2 + 8); c.scale(1, -1);
  c.drawImage(carouselReflection.bitmap, 0, 0, r.w, r.h); c.restore();
}
function paintCarouselShadow(c, p) {
  var r = p.rect, tex = getCarouselTextures(), width = r.w * 1.30 + 12;
  c.save(); c.globalAlpha *= .30 + .70 * (p.pose.depth + 1) / 2;
  if (tex.shadow) c.drawImage(tex.shadow, r.x + (r.w - width) / 2, r.y + r.h - 1, width, 16 * p.pose.scale);
  else { c.beginPath(); c.ellipse(r.x + r.w / 2, r.y + r.h + 5, width / 2, 4 * p.pose.scale, 0, 0, Math.PI * 2); c.fillStyle = "rgba(13,49,51,.10)"; c.fill(); }
  c.restore();
}
/** 侧包只把屏内露出的部分交给点击，不抢中包命中。 */
function carouselSideHit(r, center) {
  var left = Math.max(0, r.x), right = Math.min(W, r.x + r.w);
  if (right <= left) return null;
  var x0 = Math.max(left, center.x), x1 = Math.min(right, center.x + center.w);
  var y0 = Math.max(r.y, center.y), y1 = Math.min(r.y + r.h, center.y + center.h);
  if (x1 <= x0 || y1 <= y0) return { x: left, y: r.y, w: right - left, h: r.h };
  var hit = { x: left, y: r.y, w: right - left, h: Math.max(0, y0 - r.y) };
  var area = hit.w * hit.h;
  var bottomH = r.y + r.h - y1, leftW = x0 - left, rightW = right - x1;
  if ((right - left) * bottomH > area) { hit = { x: left, y: y1, w: right - left, h: bottomH }; area = hit.w * hit.h; }
  if (leftW * r.h > area) { hit = { x: left, y: r.y, w: leftW, h: r.h }; area = hit.w * hit.h; }
  if (rightW * r.h > area) hit = { x: x1, y: r.y, w: rightW, h: r.h };
  return hit.w > 0 && hit.h > 0 ? hit : null;
}
function renderPackPick(vp, state) {
  var top = layout.packContentTop(vp), bottom = layout.contentBottom(vp);
  draw.text("选一个卡包", W / 2, top + 18, { size: 15.5, weight: "600", serif: true, color: theme.text, align: "center" });
  var carousel = state.packCarousel;
  draw.text(carousel && carousel.auto ? "左右滑动，选一个喜欢的卡包" : "左右滑动切包 · 一包 " + Math.max(1, state.quota ? state.quota.remaining : 1) + " 张", W / 2, top + 42,
    { size: 11, color: theme.muted, align: "center" });
  var q = state.quota && typeof layout.normalizeQuota === "function" ? layout.normalizeQuota(state.quota, state.drawsToday) : state.quota;
  var enabled = state.tab === "today" && !state.adBusy && !state.adMock && !state.shifting && (!q || q.remaining > 0);
  var position = enabled
    ? packFlow.carouselPosition(carousel, now()) : (carousel ? carousel.position : 0);
  var interactive = enabled && !(carousel && (carousel.dragging || (carousel.snap && now() < carousel.snap.at + carousel.snap.ms)));
  var centerSlot = Math.round(position);
  var zones = [], s = pack.seriesOf(state.anim.series), center;
  var cover = assets.pack(s.id);
  if (!cover && !state.pack3dActive) {
    var artRetry = paintPackArtStatus(s.id, {x: PAD, y: top + 50, w: W - PAD * 2, h: bottom - top - 98});
    if (artRetry && !state.adBusy && !state.adMock) zones.push(artRetry);
  }
  if (!state.pack3dActive && cover) {
  for (var index = 0; index < packFlow.PACK_COUNT; index++) {
    var p = carouselPackets[index];
    if (!p) { p = carouselPackets[index] = { rect: {}, pose: {} }; carouselOrder.push(p); }
    p.slot = index + Math.round((position - index) / packFlow.PACK_COUNT) * packFlow.PACK_COUNT;
    p.offset = p.slot - position;
    packFlow.carouselRect(top, bottom, p.offset, p.rect, vp);
    packFlow.carouselPose(p.offset, p.pose);
    p.pose.packIndex = index;
    if (p.slot === centerSlot) center = p;
  }
  // 后排先画，正面最后；半槽等深时，当前可选的中间包最后画。
  carouselOrder.sort(function (a, b) { return a.pose.depth - b.pose.depth || (a.slot === centerSlot ? 1 : b.slot === centerSlot ? -1 : a.slot - b.slot); });
  var c = draw.getCtx();
  c.save();
  c.beginPath(); c.rect(0, top + 50, W, bottom - top - 126); c.clip();
  // The soft shadows ground the pouches without a visible carousel rail.
  var image = assets.pack(s.id);
  for (var shadowIndex = 0; shadowIndex < carouselOrder.length; shadowIndex++) {
    var shadowPacket = carouselOrder[shadowIndex];
    if (!shadowPacket.pose.visible) continue;
    paintCarouselShadow(c, shadowPacket);
    paintCarouselReflection(c, image, shadowPacket);
  }
  for (var i = 0; i < carouselOrder.length; i++) {
    var packet = carouselOrder[i], r = packet.rect;
    if (!packet.pose.visible) continue;
    paintSeriesPacket(s, r, packet.pose.opacity, 0, 0, "", false, packet.pose);
    if (interactive && (packet.slot === centerSlot || (Math.abs(packet.slot - centerSlot) === 1 && packet.pose.visible))) {
      var hit = packet === center ? { x: r.x, y: r.y, w: r.w, h: r.h } : carouselSideHit(r, center.rect);
      if (hit) zones.push({ id: packet === center ? "pack-option" : "pack-side",
        packIndex: packFlow.packIndex(packet.slot), carouselSlot: packet.slot, rect: hit });
    }
  }
  c.restore();
  }
  paintPackPickFooter(vp, state);
  zones.push({ id: "pack-pick-back", rect: { x: (W - 120) / 2, y: bottom - 44, w: 120, h: 44 }, radius: 16 });
  return { zones: zones, contentH: layout.packContentH(vp) };
}
/** Opaque copy surface is composited after the native WebGL canvas/reflection. */
function paintPackPickFooter(vp, state) {
  var bottom = layout.contentBottom(vp);
  var position = packFlow.carouselPosition(state.packCarousel, now());
  draw.fillRect(0, bottom - 76, W, 76, '#f4f8f5');
  draw.text("同系列 · " + packPrint.variantOf(Math.round(position)).name + "封装 · " + ("0" + (packFlow.packIndex(Math.round(position)) + 1)).slice(-2) + " / " + packFlow.PACK_COUNT, W / 2, bottom - 58,
    { size: 11.5, weight: '500', color: '#263f3b', align: "center" });
  paintActionPill((W - 120) / 2, bottom - 44, 120, 44, "返回", "ghost", 1, false);
}
function renderOpening(vp, state, anim) {
  packMotion.leave();
  var at = anim.at, s = pack.seriesOf(anim.series), index = pack.SERIES.indexOf(s);
  if (!(typeof assets.hasPackSurface === "function" && assets.hasPackSurface(s.id))) renderSeriesPick(vp,state,{skip:s.id,at:at,opacity:animation.tween(1,0,at,280,"outCubic")});
  var from = anim.from3dRect || packFlow.carouselRect(layout.packContentTop(vp), layout.contentBottom(vp), anim.fromCarouselOffset || 0, null, vp);
  var target = pack.tearRect(layout.packContentTop(vp),vp);
  var rect = {x:animation.tween(from.x,target.x,at,pack.OPEN_MS,"inOutCubic"),
    y:animation.tween(from.y,target.y,at,pack.OPEN_MS,"inOutCubic"),
    w:animation.tween(from.w,target.w,at,pack.OPEN_MS,"inOutCubic"),
    h:animation.tween(from.h,target.h,at,pack.OPEN_MS,"inOutCubic")};
  var labelAlpha = animation.tween(1,0,at+160,260,"outCubic");
  var fromFlip = anim.flipFrom || 0;
  if (fromFlip > 0.001 && packMotion.reduced()) {
    // 减弱动效下避免背面瞬间硬切正面：做平滑交叉淡化。
    var cross = animation.tween(0, 1, at, Math.min(260, pack.OPEN_MS), "outCubic");
    if (1 - cross > 0.005) paintSeriesPacket(s, rect, 1 - cross, 0, fromFlip, null, false, null, anim.packIndex);
    paintSeriesPacket(s, rect, cross, labelAlpha, 0, null, false, null, anim.packIndex);
  } else {
    paintSeriesPacket(s, rect, 1, labelAlpha, packFlipOf(anim), null, false, null, anim.packIndex);
  }
  return {zones:[],contentH:layout.packContentH(vp)};
}

/* ---------------- 阶段二：撕开 ---------------- */

// 撕口是一条干净的横线：不画锯齿，也不画毛边纤维。

/**
 * 撕开这一阶段**等玩家自己划**，不再按时间自动跑完。
 *
 * 在包面任意位置、任意方向划动都有效，位移推进封口剥离。
 * 累计到原来的距离才撕通，松手保持原有回弹；不要求对齐封口。
 *
 * 之前那个版本把上半张绕撕口转了 35°，看起来像翻书页而不是撕纸，
 * 所以这里改成：已经撕下来的那一条**整条抬起来**跟着手指走，
 * 撕通之后再飘走 —— 全程只有一个平移，没有任何旋转。
 */
var tearGlowStopsCache = {};
function tearGlowStops(color) {
  return tearGlowStopsCache[color] || (tearGlowStopsCache[color] = [[0, color], [1, "rgba(0,0,0,0)"]]);
}

var TEAR_LINE_TAIL_MS = 280; // 撕通后蓝线余辉消退时长，不改变任何流程时长常量
var TEAR_FLASH_MS = 115; // 撕口局部曝光峰值，接续 125ms 出卡；包体与封口条持续运动
var TEAR_STRIP_FLY_MS = 780; // 撕通后封口条顺划动方向向上外侧翻转飘出（绝不遮挡包面拱门与主字样，不改流程常量）
var tearSeamScratch = { x: 0, y: 0, w: 0 };
var tearLineOptsScratch = { alpha: 1, scale: 1, reduced: false, showTip: false, freeInset: 0 };
var tearFlashOptsScratch = { scale: 1, reduced: false };
var localPacketScratch = { x: 0, y: 0, w: 0, h: 0 };
var tearStripPoseScratch = {
  active: false,
  detached: false,
  offscreen: false,
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  rotDeg: 0,
  rollRad: 0,
  curl: 0,
  twist: 0,
  droop: 0,
  scaleX: 1,
  scaleY: 1,
  skewX: 0,
  back: false,
  opacity: 0,
  edgeGlow: 0,
  u: 0,
  dir: 1,
};
var packInteriorRectScratch = { x: 0, y: 0, w: 0, h: 0 };
var packInteriorOptsScratch = { part: "back", open: 1, tearP: 1, dir: 1, showCardEdge: true, frontCurl: 0, freeInset: 0 };
var stripFreeInsetScratch = { freeInset: 0, botFreeTuck: 0, frac: 0 };
/** 计算划动中掀起片自由端相对包身外缘的内收量，供掀起片、银色内层与撕口蓝线共用，保证银色内层与能量线在任意倾角下都严格收齐在掀起片左/右整条边缘以内。 */
function sampleStripFreeInset(out, cw, p, stageScale, reduced, tiltDeg, dir, stripH) {
  var clampedP = pack.clamp01(p || 0);
  var rawSegW = cw * clampedP;
  if (reduced || !(rawSegW > 0.8)) {
    out.freeInset = 0;
    out.botFreeTuck = 0;
    out.frac = 0;
    return out;
  }
  var freeInset = Math.min(rawSegW * 0.30, (3.8 + 8.4 * clampedP) * stageScale);
  var botFreeTuck = Math.min((rawSegW - freeInset) * 0.14, 2.2 * stageScale);
  out.freeInset = freeInset;
  out.botFreeTuck = botFreeTuck;
  // 同时按掀起片自由端底角与顶角（整条斜向左/右边缘）在当前倾角与微错切下投影到撕口线的屏幕齐平位置取最大值，
  // 再多内收安全余量，确保银色内层与撕口蓝线在任意进度与倾角下都完整收进掀起片整条外边缘以内绝不探进缺口。
  var segW = Math.max(0.5, rawSegW - freeInset);
  var segRatio = Math.min(1, segW / Math.max(1, cw));
  var halfH = (stripH || ((packetSurface.SEAM || 46.5) * stageScale)) * 0.5;
  var peelCurl = 0.28 * clampedP + 0.38 * clampedP * clampedP;
  var peelTwist = clampedP * 0.78;
  var arch = peelCurl * halfH * 0.46 * (0.35 + 0.65 * segRatio);
  var twistLift = peelTwist * halfH * 1.62 * (0.46 + 0.54 * segRatio);
  var liftBot = arch * 0.44 + twistLift * 0.56;
  var liftTop = twistLift * 0.96;
  var yBotLocal = halfH - liftBot;
  var yTopLocal = -halfH - liftTop;
  var skewBot = -clampedP * 0.028 * yBotLocal;
  var skewTop = -clampedP * 0.028 * yTopLocal;
  var d = dir === -1 ? -1 : 1;
  var tiltRad = Math.max(0, ((tiltDeg || 0) * d) * Math.PI / 180);
  var tanTilt = tiltRad > 1e-4 ? Math.tan(tiltRad) : 0;
  var insetBot = freeInset + botFreeTuck + skewBot + liftBot * tanTilt;
  var insetTop = freeInset + skewTop + (halfH * 2 + liftTop) * tanTilt;
  var safeMargin = Math.max(3.6 * stageScale, 0.024 * cw);
  var totalInset = Math.max(insetBot, insetTop) + safeMargin;
  out.frac = cw > 0.5 ? Math.min(0.45, clampedP * 0.72, totalInset / cw) : 0;
  return out;
}
// 封口条深调中性拉丝铝箔内衬渐变（与深蓝金包面协调，杜绝平坦浅灰蓝布片感，零每帧分配）
var STRIP_CURL_LIP_STOPS = [
  [0.00, "#9c9fa5"],
  [0.24, "#777a80"],
  [0.52, "#5a5d63"],
  [0.78, "#7e8187"],
  [1.00, "#3c3e44"],
];
var STRIP_CURL_SHEEN_STOPS = [
  [0.00, "rgba(18,20,26,0.28)"],
  [0.28, "rgba(218,222,228,0.18)"],
  [0.54, "rgba(242,245,250,0.26)"],
  [0.80, "rgba(24,26,32,0.22)"],
  [1.00, "rgba(16,18,24,0.30)"],
];
var STRIP_SHEEN_STOPS = [
  [0.00, "rgba(255,255,255,0)"],
  [0.38, "rgba(232,236,242,0.065)"],
  [0.50, "rgba(244,246,248,0.14)"],
  [0.62, "rgba(216,220,228,0.05)"],
  [1.00, "rgba(255,255,255,0)"],
];
var STRIP_BACK_STOPS = [
  [0.00, "#383a40"],
  [0.18, "#696c72"],
  [0.39, "#95989e"],
  [0.58, "#5c5f65"],
  [0.78, "#888b91"],
  [0.92, "#5b5e64"],
  [1.00, "#36383e"],
];
var STRIP_BACK_VERT_STOPS = [
  [0.00, "rgba(14,16,22,0.32)"],
  [0.24, "rgba(232,236,242,0.18)"],
  [0.52, "rgba(255,255,255,0.04)"],
  [0.80, "rgba(18,20,26,0.22)"],
  [1.00, "rgba(12,14,18,0.36)"],
];
var STRIP_BACK_SHEEN_STOPS = [
  [0.00, "rgba(255,255,255,0)"],
  [0.37, "rgba(228,232,238,0.14)"],
  [0.48, "rgba(248,250,254,0.38)"],
  [0.54, "rgba(255,255,255,0.44)"],
  [0.64, "rgba(214,218,226,0.12)"],
  [1.00, "rgba(255,255,255,0)"],
];
// 柔性铝箔揉皱起伏光影带：[x0, y0, cx, cy, x1, y1, light(1)/dark(0), alpha, width]（交错斜向折面，彻底告别平滑银胶带感）
var STRIP_FOIL_WAVES = [
  [0.02, 0.30, 0.20, 0.12, 0.44, 0.42, 1, 0.28, 4.0],
  [0.18, 0.68, 0.42, 0.30, 0.68, 0.64, 0, 0.20, 3.8],
  [0.38, 0.20, 0.62, 0.10, 0.88, 0.38, 1, 0.30, 4.0],
  [0.08, 0.74, 0.32, 0.48, 0.58, 0.78, 1, 0.22, 3.4],
  [0.54, 0.72, 0.76, 0.42, 0.96, 0.70, 0, 0.19, 3.4],
  [0.14, 0.44, 0.40, 0.60, 0.66, 0.36, 1, 0.22, 2.8],
  [0.64, 0.26, 0.80, 0.52, 0.96, 0.28, 1, 0.26, 3.0],
  [0.04, 0.56, 0.18, 0.34, 0.34, 0.66, 0, 0.18, 3.0],
  [0.44, 0.48, 0.58, 0.24, 0.74, 0.56, 0, 0.17, 2.8],
  [0.26, 0.18, 0.48, 0.44, 0.68, 0.18, 1, 0.24, 2.6],
];
// 柔性铝箔揉皱折痕网络：[x0, y0, cx, cy, x1, y1, alpha, widthScale]（主揉皱折脊 + 细碎随机斜向微皱，绝无等距竖直分段线）
var STRIP_FOIL_CREASES = [
  // 10 条次级细密随机斜向微皱（alpha 0.14~0.19）
  [0.05, 0.24, 0.11, 0.36, 0.16, 0.56, 0.17, 0.95],
  [0.13, 0.66, 0.19, 0.52, 0.25, 0.40, 0.15, 0.90],
  [0.21, 0.18, 0.28, 0.30, 0.33, 0.48, 0.18, 0.95],
  [0.31, 0.68, 0.38, 0.54, 0.45, 0.46, 0.15, 0.90],
  [0.43, 0.22, 0.51, 0.36, 0.56, 0.60, 0.17, 0.95],
  [0.52, 0.72, 0.60, 0.56, 0.66, 0.42, 0.16, 0.90],
  [0.64, 0.20, 0.71, 0.34, 0.78, 0.50, 0.18, 0.95],
  [0.73, 0.64, 0.81, 0.50, 0.87, 0.36, 0.16, 0.90],
  [0.83, 0.26, 0.89, 0.42, 0.95, 0.62, 0.17, 0.95],
  [0.37, 0.32, 0.44, 0.42, 0.49, 0.36, 0.15, 0.85],
  // 12 条清晰主揉皱折脊（交错斜向压折 + 银白折脊反光，彻底打破胶带平滑感）
  [0.04, 0.74, 0.14, 0.46, 0.24, 0.20, 0.29, 1.35],
  [0.16, 0.18, 0.26, 0.48, 0.36, 0.76, 0.27, 1.30],
  [0.26, 0.78, 0.35, 0.48, 0.46, 0.22, 0.30, 1.40],
  [0.38, 0.16, 0.47, 0.44, 0.58, 0.74, 0.28, 1.30],
  [0.48, 0.80, 0.58, 0.50, 0.68, 0.18, 0.31, 1.40],
  [0.60, 0.20, 0.70, 0.48, 0.79, 0.78, 0.28, 1.35],
  [0.70, 0.76, 0.80, 0.44, 0.90, 0.20, 0.30, 1.35],
  [0.80, 0.22, 0.88, 0.52, 0.96, 0.76, 0.26, 1.25],
  [0.10, 0.42, 0.24, 0.34, 0.38, 0.52, 0.24, 1.15],
  [0.34, 0.56, 0.48, 0.38, 0.62, 0.54, 0.25, 1.15],
  [0.56, 0.36, 0.72, 0.52, 0.86, 0.34, 0.24, 1.15],
  [0.22, 0.60, 0.32, 0.66, 0.42, 0.58, 0.22, 1.10],
];
// 与 packet-surface.interior / tear-textures.packet-body / effects.tearLine 完全一致的非均匀不规则撕裂折线
var TEAR_FRACTURE = [
  [0.000,  0.00], [0.028,  0.22], [0.056,  0.64], [0.074,  0.14],
  [0.128, -0.42], [0.151, -0.88], [0.172, -0.22], [0.226,  0.10],
  [0.258,  0.76], [0.281,  0.92], [0.304,  0.08], [0.376, -0.34],
  [0.402, -0.90], [0.428, -0.18], [0.494,  0.46], [0.522,  0.86],
  [0.548,  0.20], [0.586, -0.52], [0.648, -0.16], [0.674, -0.94],
  [0.706, -0.24], [0.764,  0.58], [0.790,  0.80], [0.818,  0.12],
  [0.882, -0.68], [0.910, -0.38], [0.946,  0.34], [0.974,  0.14],
  [1.000,  0.00],
];
function sampleTearBodyJag(normU) {
  var clamped = normU <= 0 ? 0 : normU >= 1 ? 1 : normU;
  var lo = 0, hi = TEAR_FRACTURE.length - 1;
  while (hi - lo > 1) {
    var mid = (lo + hi) >> 1;
    if (TEAR_FRACTURE[mid][0] <= clamped) lo = mid; else hi = mid;
  }
  var a = TEAR_FRACTURE[lo], b = TEAR_FRACTURE[hi];
  var du = b[0] - a[0];
  if (du <= 1e-6) return a[1];
  return a[1] + (b[1] - a[1]) * ((clamped - a[0]) / du);
}

/**
 * 纯函数采样撕包封口条的运动与翻卷姿态（供 Canvas 回退与 PAG 两条路径共用）：
 * - 划动中（!detached）：封口条与撕开翻盖为同一片箔纸，随撕裂推进从撕口向上掀卷（紫色热压封口随条身整片掀起，绝不留下双层穿帮）；
 * - 撕通后（detached）：顺划动方向（右划右上、左划镜像左上）向上外侧翻转飘出，全程位于包口上方/外侧，
 *   绝不向下坠落遮挡包面拱门或「每日角色」主字样，翻面露出带热压背面压纹的深调拉丝铝箔内衬并干净飞出屏缘。
 */
function sampleTearStripPose(out, packet, p, direction, elapsedMs, detached, launchTiltDeg, reduced) {
  var dir = direction === -1 ? -1 : 1;
  // 顺划动动量向外上方飞出（右划向右上，左划镜像向左上），彻底避开包面拱门与主字样。
  var flyDir = dir;
  var designH = packetSurface.HEIGHT || 278;
  var seamRatio = (packetSurface.SEAM || 46.5) / designH;
  var stripH = packet.h * seamRatio;
  var stageScale = packet.h / designH;
  var cx = packet.x + packet.w / 2;
  var cy = packet.y + packet.h / 2;
  var stripOffsetY = (packet.h - stripH) / 2;
  var tilt = launchTiltDeg || 0;
  var tiltRad = tilt * Math.PI / 180;
  var anchorX = cx + Math.sin(tiltRad) * stripOffsetY;
  var anchorY = cy - Math.cos(tiltRad) * stripOffsetY;

  var peelP = detached ? 1 : pack.clamp01(p || 0);
  // 划动中撕裂点端精确铰接未撕段（零断层缝隙），自由端随封口条整片向上弯卷掀起（封口压纹与翻盖为同一片）。
  var peelDx = 0;
  var peelDy = 0;
  var peelRot = 0;
  var peelCurl = reduced ? 0 : 0.28 * peelP + 0.38 * peelP * peelP;
  var peelTwist = reduced ? 0 : peelP * 0.78;

  out.detached = Boolean(detached);
  out.w = packet.w;
  out.h = stripH;
  out.dir = dir;

  if (!detached) {
    out.active = peelP > 0.001;
    out.offscreen = false;
    out.u = 0;
    out.x = anchorX + peelDx;
    out.y = anchorY + peelDy;
    out.rotDeg = tilt + peelRot;
    out.rollRad = 0;
    out.curl = peelCurl;
    out.twist = peelTwist;
    out.droop = 0;
    out.scaleX = 1;
    out.scaleY = 1;
    out.skewX = reduced ? 0 : -peelP * 0.028 * dir;
    out.back = false;
    out.opacity = out.active ? 1 : 0;
    out.edgeGlow = peelP * 0.16;
    return out;
  }

  var elapsed = Math.max(0, elapsedMs || 0);
  var u = pack.clamp01(elapsed / TEAR_STRIP_FLY_MS);
  var startX = anchorX + peelDx;
  var startY = anchorY + peelDy;
  var endRotDelta = reduced ? 16 : 48;
  var endRotRad = Math.abs((tilt + peelRot + endRotDelta * flyDir) * Math.PI / 180);
  var endHalfX = (packet.w * 0.89 * 0.5) * Math.cos(endRotRad) + (stripH * 0.88 * 0.5) * Math.sin(endRotRad);
  var exitClear = Math.max(packet.w * 0.48, endHalfX + 18);
  var flyX = flyDir > 0
    ? Math.max(245, W + exitClear - startX)
    : Math.max(245, startX + exitClear);
  var u2 = u * u;
  var u3 = u2 * u;
  // 顺划动方向快速滑离包口上方，绝不滞留在包面拱门或字样上空。
  var xEase = 0.56 * animation.easing.outCubic(u) + 0.44 * u;
  var liftY = Math.min(34, 24 * stageScale);
  var riseEase = Math.sin(Math.min(1, u / 0.44) * Math.PI * 0.5);
  var droopCurve = u3;
  var dropSpan = (30 + 18 * stageScale) * droopCurve;
  var flutterX = reduced ? 0 : flyDir * 2.0 * Math.sin(u * Math.PI * 2.0) * (1 - u);
  var flutterY = reduced ? 0 : -3.5 * Math.sin(u * Math.PI * 2.0) * (1 - u);

  out.u = u;
  out.x = startX + flyX * xEase * flyDir + flutterX;
  out.y = startY - liftY * riseEase + dropSpan + flutterY;
  out.droop = reduced ? 0 : droopCurve;

  if (elapsed >= TEAR_STRIP_FLY_MS) {
    out.active = false;
    out.offscreen = true;
    out.opacity = 0;
    out.edgeGlow = 0;
    out.rotDeg = tilt + peelRot + endRotDelta * flyDir;
    out.rollRad = reduced ? 0 : Math.PI * 1.16;
    out.curl = reduced ? 0 : 1;
    out.twist = reduced ? 0 : 1;
    out.scaleX = reduced ? 0.92 : 0.89;
    out.scaleY = reduced ? 1 : Math.max(0.52, Math.abs(Math.cos(out.rollRad)));
    out.skewX = 0;
    out.back = !reduced && Math.cos(out.rollRad) < 0;
    return out;
  }

  out.active = true;
  out.offscreen = false;
  out.opacity = u < 0.86 ? 1 : Math.max(0.25, 1 - ((u - 0.86) / 0.14) * 0.75);
  out.edgeGlow = u < 0.16 ? (1 - u / 0.16) * 0.15 : 0;

  if (reduced) {
    out.rotDeg = tilt + peelRot + 16 * u * flyDir;
    out.rollRad = 0;
    out.curl = peelCurl * (1 - u);
    out.twist = 0;
    out.scaleX = 1 - 0.08 * u;
    out.scaleY = 1;
    out.skewX = 0;
    out.back = false;
  } else {
    var rotEase = 0.45 * u + 0.55 * u2;
    out.rotDeg = tilt + peelRot + endRotDelta * rotEase * flyDir;
    // 约 80ms 翻过 90° 在包口右上空展露深调拉丝铝箔背面，随后轻盈飘出右上屏缘。
    var rollRad = Math.PI * 1.06 * animation.easing.outCubic(pack.clamp01(u / 0.44)) + Math.PI * 0.10 * u;
    var cosRoll = Math.cos(rollRad);
    var sinRoll = Math.sin(rollRad);
    out.rollRad = rollRad;
    out.curl = peelCurl + (1 - peelCurl) * animation.easing.outCubic(pack.clamp01(u / 0.24));
    out.twist = peelTwist + (1 - peelTwist) * Math.sin(Math.min(1, u / 0.54) * Math.PI * 0.5);
    out.scaleX = 1 - 0.11 * u;
    out.scaleY = Math.max(0.52, Math.abs(cosRoll));
    out.skewX = (-0.028 * dir * (1 - Math.min(1, u / 0.14))) + (0.20 * sinRoll + 0.12 * droopCurve) * flyDir;
    out.back = cosRoll < 0;
  }
  return out;
}

function tearStripPose(packet, p, direction, elapsedMs, detached, launchTiltDeg, reduced) {
  return sampleTearStripPose({}, packet, p, direction, elapsedMs, detached, launchTiltDeg, reduced);
}

function fillStripGradient(c, x0, y0, x1, y1, stops, rx, ry, rw, rh, fallbackColor) {
  if (!(rw > 0) || !(rh > 0)) return;
  if (typeof draw.getCtx === "function" && c === draw.getCtx() &&
      typeof draw.gradient === "function" && typeof c.translate === "function" && typeof c.scale === "function") {
    var dx = x1 - x0;
    var dy = y1 - y0;
    c.save();
    if (Math.abs(dy) < 1e-6 && dx > 1e-6) {
      c.translate(x0, ry);
      c.scale(dx, rh);
      c.fillStyle = draw.gradient(0, 0, 1, 0, stops);
      c.fillRect((rx - x0) / dx, 0, rw / dx, 1);
    } else if (Math.abs(dx) < 1e-6 && dy > 1e-6) {
      c.translate(rx, y0);
      c.scale(rw, dy);
      c.fillStyle = draw.gradient(0, 0, 0, 1, stops);
      c.fillRect(0, (ry - y0) / dy, 1, rh / dy);
    } else {
      c.fillStyle = draw.gradient(x0, y0, x1, y1, stops);
      c.fillRect(rx, ry, rw, rh);
    }
    c.restore();
    return;
  }
  if (typeof c.createLinearGradient === "function") {
    fillLinearStops(c, x0, y0, x1, y1, stops, rx, ry, rw, rh);
    return;
  }
  c.fillStyle = fallbackColor;
  c.fillRect(rx, ry, rw, rh);
}

/** 在给定矩形框内绘制柔性铝箔揉皱起伏光影带与主/次斜向揉皱折痕（绝无等距竖直分段线或水晶三角黑块）。 */
function paintStripFoilFacets(c, boxX, boxY, boxW, boxH, stageScale) {
  if (!(boxW > 0.5) || !(boxH > 0.5)) return;
  var hasQuad = typeof c.quadraticCurveTo === "function";
  c.save();
  c.lineCap = "round";
  for (var wi = 0; wi < STRIP_FOIL_WAVES.length; wi++) {
    var w = STRIP_FOIL_WAVES[wi];
    var wx0 = boxX + boxW * w[0];
    var wy0 = boxY + boxH * w[1];
    var wcx = boxX + boxW * w[2];
    var wcy = boxY + boxH * w[3];
    var wx1 = boxX + boxW * w[4];
    var wy1 = boxY + boxH * w[5];
    c.beginPath();
    c.moveTo(wx0, wy0);
    if (hasQuad) c.quadraticCurveTo(wcx, wcy, wx1, wy1);
    else c.lineTo(wx1, wy1);
    c.strokeStyle = w[6] > 0
      ? "rgba(246,248,252," + w[7] + ")"
      : "rgba(26,28,33," + w[7] + ")";
    c.lineWidth = Math.max(1.2, w[8] * stageScale);
    c.stroke();
  }
  for (var ci = 0; ci < STRIP_FOIL_CREASES.length; ci++) {
    var cr = STRIP_FOIL_CREASES[ci];
    var x0 = boxX + boxW * cr[0];
    var y0 = boxY + boxH * cr[1];
    var qx = boxX + boxW * cr[2];
    var qy = boxY + boxH * cr[3];
    var x1 = boxX + boxW * cr[4];
    var y1 = boxY + boxH * cr[5];
    var alpha = cr[6] || 0.15;
    var wScale = cr[7] || 1;
    c.beginPath();
    c.moveTo(x0, y0);
    if (hasQuad) c.quadraticCurveTo(qx, qy, x1, y1);
    else c.lineTo(x1, y1);
    c.strokeStyle = "rgba(26,28,33," + alpha.toFixed(3) + ")";
    c.lineWidth = Math.max(0.45, 0.58 * wScale * stageScale);
    c.stroke();

    c.beginPath();
    c.moveTo(x0 + 0.55 * wScale * stageScale, y0 - 0.48 * wScale * stageScale);
    if (hasQuad) c.quadraticCurveTo(qx + 0.55 * wScale * stageScale, qy - 0.48 * wScale * stageScale, x1 + 0.55 * wScale * stageScale, y1 - 0.48 * wScale * stageScale);
    else c.lineTo(x1 + 0.55 * wScale * stageScale, y1 - 0.48 * wScale * stageScale);
    c.strokeStyle = "rgba(250,252,255," + Math.min(0.54, alpha * 1.45).toFixed(3) + ")";
    c.lineWidth = Math.max(0.36, 0.46 * wScale * stageScale);
    c.stroke();
  }
  c.restore();
}

/** 柔性箔带在归一化位置 segT ∈ [0, 1] 上的连续弯折上/下缘纵坐标（划动中封口与撕条同一片整片掀起断开，下缘与包身撕边互补咬合）。 */
function stripBendTopY(segT, halfH, arch, freeLift, trailDrop, droop, dir, detached) {
  var fromFree = dir > 0 ? (1 - segT) : segT;
  var fromTrail = 1 - fromFree;
  var bell = Math.sin(segT * Math.PI);
  var flexWave = detached ? Math.sin(segT * Math.PI * 1.5 - (dir > 0 ? 0.35 : 1.25)) * halfH * 0.14 * droop : 0;
  if (!detached) {
    // 划动中已撕段整片从撕裂点铰链明显向上掀起，顶部紫色封口随翻盖一体折断上扬（撕裂点端 fromFree=0 精确衔接）。
    var liftCurve = 0.45 * fromFree + 0.55 * fromFree * fromFree;
    return -halfH - freeLift * 0.96 * liftCurve + bell * arch * 0.08 * fromFree;
  }
  return -halfH - freeLift * fromFree * fromFree + trailDrop * fromTrail * fromTrail + bell * arch * 0.30 + flexWave;
}

function stripBendBotY(segT, fullNormU, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached) {
  var fromFree = dir > 0 ? (1 - segT) : segT;
  var fromTrail = 1 - fromFree;
  var bell = Math.sin(segT * Math.PI);
  var flexWave = detached ? Math.sin(segT * Math.PI * 1.5 - (dir > 0 ? 0.35 : 1.25)) * halfH * 0.14 * droop : 0;
  var pinch = Math.min(1, fullNormU * 7, (1 - fullNormU) * 7, segT * 7, (1 - segT) * 7);
  // 下缘叠加与包身前壁完全一致的非均匀 TEAR_FRACTURE 锯齿（贴合时上下凹凸 1:1 互补咬合）。
  var jag = jagPx > 0.01 ? sampleTearBodyJag(fullNormU) * jagPx * pinch : 0;
  if (!detached) {
    // 划动中撕裂点端（fromFree=0）精确咬合在 halfH + jag，自由端随整片封口条明显向上卷挑。
    var botLift = 0.26 * fromFree + 0.74 * fromFree * fromFree;
    return halfH - arch * (0.44 * fromFree + 0.24 * bell * fromFree) - freeLift * 0.56 * botLift + jag;
  }
  return halfH - arch * (0.10 + 0.46 * fromFree + 0.56 * bell) - freeLift * 0.72 * fromFree * fromFree + trailDrop * 0.68 * fromTrail * fromTrail + flexWave + jag;
}

/** 描绘柔性连续弯折、自由端内收圆润不探出包边、上缘与 stripBendTopY 1:1 对齐、下缘带同步不规则撕裂锯齿的封口条轮廓。 */
function traceCurvedStripPath(c, left, right, cw, halfH, arch, twistLift, droop, dir, jagPx, hasQuad, detached, botFreeTuck) {
  var segW = right - left;
  var freeLift = twistLift * (1 - droop * 0.42);
  var trailDrop = detached ? (twistLift * 0.34 + halfH * 0.64 * droop) : 0;
  var leftTopY = stripBendTopY(0, halfH, arch, freeLift, trailDrop, droop, dir, detached);
  var rightTopY = stripBendTopY(1, halfH, arch, freeLift, trailDrop, droop, dir, detached);
  var tuck = botFreeTuck || 0;
  var botLeft = dir > 0 ? Math.min(right - 0.5, left + tuck) : left;
  var botRight = dir > 0 ? right : Math.max(left + 0.5, right - tuck);
  var botSpan = Math.max(0.5, botRight - botLeft);
  var uStart = (botLeft + cw / 2) / cw;
  var uEnd = (botRight + cw / 2) / cw;

  c.beginPath();
  c.moveTo(left, leftTopY);
  if (hasQuad && (arch > 0.15 || freeLift > 0.15 || droop > 0.05)) {
    // 沿 stripBendTopY 分段二次贝塞尔拟合上缘，与剪切形变的封口条纹 1:1 贴合，零缝隙零错位。
    var topSegs = 6;
    for (var ti = 0; ti < topSegs; ti++) {
      var ta = ti / topSegs;
      var tb = (ti + 1) / topSegs;
      var tm = (ta + tb) * 0.5;
      var xa = left + ta * segW;
      var xb = left + tb * segW;
      var xm = left + tm * segW;
      var ya = stripBendTopY(ta, halfH, arch, freeLift, trailDrop, droop, dir, detached);
      var yb = stripBendTopY(tb, halfH, arch, freeLift, trailDrop, droop, dir, detached);
      var ym = stripBendTopY(tm, halfH, arch, freeLift, trailDrop, droop, dir, detached);
      // 使二次贝塞尔在 t=0.5 精确穿过 (xm, ym)：ctrlY = 2*ym - 0.5*(ya + yb)
      c.quadraticCurveTo(xm, 2 * ym - 0.5 * (ya + yb), xb, yb);
    }
  } else {
    c.lineTo(right, rightTopY);
  }
  // 下缘从右向左按非均匀 TEAR_FRACTURE 节点精确描绘同步撕裂锯齿（自由端微斜收，绝无探出包外的灰色小方头）
  c.lineTo(botRight, stripBendBotY(1, uEnd, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached));
  for (var ki = TEAR_FRACTURE.length - 2; ki >= 1; ki--) {
    var nu = TEAR_FRACTURE[ki][0];
    if (nu > uStart + 0.005 && nu < uEnd - 0.005) {
      var kx = -cw / 2 + nu * cw;
      var st = (kx - botLeft) / botSpan;
      c.lineTo(kx, stripBendBotY(st, nu, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached));
    }
  }
  c.lineTo(botLeft, stripBendBotY(0, uStart, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached));
  c.closePath();
}

/** 描绘封口条下缘同步非均匀锯齿折线（用于银边描边与微光）。 */
function traceStripBottomJag(c, left, right, cw, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, yOffset, detached) {
  var segW = Math.max(0.5, right - left);
  var uStart = (left + cw / 2) / cw;
  var uEnd = (right + cw / 2) / cw;
  var dy = yOffset || 0;
  c.beginPath();
  c.moveTo(left, stripBendBotY(0, uStart, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached) + dy);
  for (var ki = 1; ki < TEAR_FRACTURE.length - 1; ki++) {
    var nu = TEAR_FRACTURE[ki][0];
    if (nu > uStart + 0.005 && nu < uEnd - 0.005) {
      var kx = -cw / 2 + nu * cw;
      var st = (kx - left) / segW;
      c.lineTo(kx, stripBendBotY(st, nu, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached) + dy);
    }
  }
  c.lineTo(right, stripBendBotY(1, uEnd, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached) + dy);
}

/** 统一绘制分离、翻落飘走并带揉皱银色背面的封口条（Canvas 回退与 PAG 两条路径共用）。 */
function paintTornStrip(c, packet, seamY, img, s, bodyOpts, p, direction, doneAt, launchTiltDeg, reduced, baseOpacity) {
  var detached = Boolean(doneAt);
  var elapsed = detached ? Math.max(0, now() - doneAt) : 0;
  var pose = sampleTearStripPose(tearStripPoseScratch, packet, p, direction, elapsed, detached, launchTiltDeg, reduced);
  if (!pose.active || !(pose.opacity > 0.002)) return false;

  var cw = packet.w;
  var cx = packet.x + cw / 2;
  var y0 = packet.y;
  var stripH = seamY - y0;
  var halfH = stripH / 2;
  var dir = pose.dir;
  var stageScale = packet.h / (packetSurface.HEIGHT || 278);

  var rawLeft = -cw / 2;
  var rawRight = cw / 2;
  var localLeft = rawLeft;
  var localRight = rawRight;
  var freeInset = 0;
  var botFreeTuck = 0;
  if (!detached) {
    var clampedP = pack.clamp01(p || 0);
    var tearX = packet.x + cw * (dir > 0 ? clampedP : 1 - clampedP);
    rawLeft = (dir > 0 ? packet.x : tearX) - cx;
    rawRight = (dir > 0 ? tearX : packet.x + cw) - cx;
    localLeft = rawLeft;
    localRight = rawRight;
    var rawSegW = rawRight - rawLeft;
    if (!(rawSegW > 0.8)) return false;
    // 自由端随撕条向上掀卷自然向包内收拢（透视缩短），严格收进包身边缘以内，彻底消除左/右端灰小方头探出包边。
    if (!reduced) {
      var insetMetrics = sampleStripFreeInset(stripFreeInsetScratch, cw, clampedP, stageScale, false);
      freeInset = insetMetrics.freeInset;
      botFreeTuck = insetMetrics.botFreeTuck;
      if (dir > 0) localLeft += freeInset;
      else localRight -= freeInset;
    }
  }
  var segW = localRight - localLeft;
  if (!(segW > 0.5)) return false;
  var rawSpan = Math.max(0.5, rawRight - rawLeft);
  var hScale = segW / rawSpan;
  var xShift = localLeft - rawLeft * hScale;
  var botLeft = dir > 0 ? Math.min(localRight - 0.5, localLeft + botFreeTuck) : localLeft;
  var botRight = dir > 0 ? localRight : Math.max(localLeft + 0.5, localRight - botFreeTuck);

  var segRatio = Math.min(1, segW / Math.max(1, cw));
  var arch = pose.curl * halfH * (detached ? 0.62 : 0.46) * (0.35 + 0.65 * segRatio);
  var twistLift = (reduced ? 0 : pose.twist * halfH * (detached ? 0.52 : 1.62) * (0.46 + 0.54 * segRatio));
  var droop = reduced ? 0 : (pose.droop || 0);
  var hasQuad = typeof c.quadraticCurveTo === "function";
  var midX = (localLeft + localRight) / 2;
  var ctrlX = midX + dir * segW * 0.14;
  var freeLift = twistLift * (1 - droop * 0.42);
  var trailDrop = detached ? (twistLift * 0.34 + halfH * 0.64 * droop) : 0;
  var jagPx = 2.40 * stageScale;
  var uStart = (botLeft + cw / 2) / cw;
  var uEnd = (botRight + cw / 2) / cw;
  var leftBotY = stripBendBotY(0, uStart, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached);
  var rightBotY = stripBendBotY(1, uEnd, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, detached);
  var botCtrlY = detached
    ? (halfH - arch * 1.12 - halfH * 0.18 * droop)
    : ((leftBotY + rightBotY) * 0.5 - arch * 0.24);
  var sinRoll = Math.sin(pose.rollRad);
  var cosRoll = Math.cos(pose.rollRad);

  c.save();
  c.globalAlpha = baseOpacity * pose.opacity;
  c.translate(pose.x, pose.y);
  if (pose.rotDeg) c.rotate(pose.rotDeg * Math.PI / 180);
  if (pose.skewX && typeof c.transform === "function") {
    c.transform(1, 0, pose.skewX, 1, 0, 0);
  }
  if (pose.scaleX !== 1 || pose.scaleY !== 1) {
    c.scale(pose.scaleX, pose.scaleY);
  }

  // 分离飞落时的柔和投影，使揉皱银色背面在浅色背景与深色卡叠上都立体清晰、稳居画面最顶层。
  if (detached && !reduced) {
    c.save();
    c.translate(-3.5 * dir * stageScale, (6.5 + 5.0 * droop) * stageScale);
    traceCurvedStripPath(c, localLeft, localRight, cw, halfH, arch, twistLift, droop, dir, jagPx, hasQuad, detached, 0);
    c.fillStyle = "rgba(8,10,18,0.34)";
    c.fill();
    c.restore();
  }

  traceCurvedStripPath(c, localLeft, localRight, cw, halfH, arch, twistLift, droop, dir, jagPx, hasQuad, detached, botFreeTuck);
  c.save();
  c.clip();

  if (!pose.back) {
    // 正面封口印刷（紫色热压封口与撕条为同一片）：采用连续仿射剪切条带随 stripBendTopY 平滑弯折，
    // 相邻条带在边界处 C0 精确衔接且斜率连续，热压压纹/金边/文字顺着掀起片自然弯曲，彻底消除阶梯错位碎裂。
    var slices = (!reduced && (arch > 0.5 || twistLift > 0.5)) ? 20 : 1;
    var hasTransform = typeof c.transform === "function";
    if (slices === 1) {
      c.save();
      c.translate(-cx, -(y0 + halfH));
      packetSurface.draw(c, img, packet, s, bodyOpts);
      c.restore();
    } else {
      var sw = segW / slices;
      var clipTopY = -halfH - freeLift - arch - 8;
      var clipH = stripH + freeLift + trailDrop + arch * 2 + 16;
      for (var si = 0; si < slices; si++) {
        var t0 = si / slices;
        var t1 = (si + 1) / slices;
        var sx0 = localLeft + t0 * segW;
        var sx1 = localLeft + t1 * segW;
        var y0Bend = stripBendTopY(t0, halfH, arch, freeLift, trailDrop, droop, dir, detached) + halfH;
        var y1Bend = stripBendTopY(t1, halfH, arch, freeLift, trailDrop, droop, dir, detached) + halfH;
        var slope = (y1Bend - y0Bend) / Math.max(1e-4, sx1 - sx0);
        var padL = si === 0 ? 1.0 : 0.25;
        var padR = si === slices - 1 ? 1.0 : 0.25;
        c.save();
        c.beginPath();
        c.rect(sx0 - padL, clipTopY, sw + padL + padR, clipH);
        c.clip();
        if (hasTransform) {
          c.transform(hScale, slope * hScale, 0, 1, xShift, y0Bend + slope * (xShift - sx0));
          c.translate(-cx, -(y0 + halfH));
        } else {
          c.translate(-cx, -(y0 + halfH) + (y0Bend + y1Bend) * 0.5);
        }
        packetSurface.draw(c, img, packet, s, bodyOpts);
        c.restore();
      }
    }

    // 翻转迎光丝光扫面
    var sheenStrength = Math.abs(sinRoll) * 0.72;
    if (!reduced && sheenStrength > 0.04) {
      var sheenShift = sinRoll * segW * 0.35;
      c.save();
      c.globalAlpha *= sheenStrength;
      fillStripGradient(
        c, localLeft + sheenShift, 0, localRight + sheenShift, 0,
        STRIP_SHEEN_STOPS, localLeft, -halfH - freeLift - arch, segW, stripH + freeLift + trailDrop + arch * 2,
        "rgba(232,242,255,0.22)"
      );
      c.restore();
    }

    // 撕口下缘随整片封口条向上卷翻露出揉皱拉丝铝箔背面（自由端向折角平滑尖收，杜绝左/右端满高垂直平切银块钝口）
    var showUnderside = (!reduced && pose.curl > 0.02) || (reduced && (detached || segRatio > 0.04));
    if (showUnderside) {
      var uDetach = detached ? animation.easing.outCubic(pack.clamp01(pose.u / 0.22)) : 0;
      var freeCurlH = reduced
        ? stripH * 0.20
        : stripH * Math.min(0.46, (0.20 + 0.22 * pose.curl) * (0.58 + 0.42 * segRatio) + 0.08 * uDetach);
      var trailCurlH = reduced
        ? stripH * 0.14
        : stripH * Math.min(0.34, (detached ? (0.08 + 0.08 * pose.curl) : 0.025) + 0.18 * uDetach);
      // 自由端由底角自然卷起收尖（不贴着掀起片左/右裁切壁形成满高平头银块），峰高平滑落在自由端向内约 26% 处。
      var curlLeft = botLeft;
      var curlRight = botRight;
      var curlSpan = Math.max(0.5, curlRight - curlLeft);
      var freeEndH = reduced ? freeCurlH * 0.35 : (detached ? Math.min(freeCurlH * 0.18, 2.4 * stageScale) : 0);
      var leftCurlTopY = leftBotY - (dir > 0 ? freeEndH : trailCurlH);
      var rightCurlTopY = rightBotY - (dir > 0 ? trailCurlH : freeEndH);
      var midCurlTopY = botCtrlY - (freeCurlH * 0.72 + trailCurlH * 0.28);
      // 翻卷折脊带自然揉皱起伏，且靠自由端控制点向上隆起形成流畅卷折弧面（自由端归零收尖、绝无垂直平切钝口）。
      var crX1 = curlLeft + curlSpan * (dir > 0 ? 0.26 : 0.32);
      var crX2 = curlLeft + curlSpan * (dir > 0 ? 0.68 : 0.74);
      var botAtC1 = leftBotY + (rightBotY - leftBotY) * (dir > 0 ? 0.26 : 0.32) - arch * 0.16;
      var botAtC2 = leftBotY + (rightBotY - leftBotY) * (dir > 0 ? 0.68 : 0.74) - arch * 0.16;
      var crY1 = dir > 0
        ? (botAtC1 - freeCurlH * 1.12 - 0.9 * stageScale)
        : ((leftCurlTopY * 0.56 + midCurlTopY * 0.44) - 1.0 * stageScale);
      var crY2 = dir > 0
        ? ((midCurlTopY * 0.44 + rightCurlTopY * 0.56) + 0.9 * stageScale)
        : (botAtC2 - freeCurlH * 1.12 - 0.9 * stageScale);

      // 计算二次贝塞尔沿自由端向内插值点，使暗折影与亮折脊在自由端错开柔和起笔（圆帽、绝不齐平堆成钝头）
      var shT = Math.min(0.22, (3.0 * stageScale) / curlSpan);
      var hiT = Math.min(0.28, (4.4 * stageScale) / curlSpan);
      function evalFoldPt(t, yOff) {
        if (t <= 0.5) {
          var u1 = t * 2, m1 = 1 - u1;
          return [
            m1 * m1 * curlLeft + 2 * m1 * u1 * crX1 + u1 * u1 * midX,
            (m1 * m1 * leftCurlTopY + 2 * m1 * u1 * crY1 + u1 * u1 * midCurlTopY) + yOff
          ];
        }
        var u2 = (t - 0.5) * 2, m2 = 1 - u2;
        return [
          m2 * m2 * midX + 2 * m2 * u2 * crX2 + u2 * u2 * curlRight,
          (m2 * m2 * midCurlTopY + 2 * m2 * u2 * crY2 + u2 * u2 * rightCurlTopY) + yOff
        ];
      }

      // 翻卷铝箔压在深蓝印刷上的紧致折影（自由端内收圆帽，杜绝平头黑块截在左缘）
      c.save();
      c.lineCap = "round";
      c.lineJoin = "round";
      c.strokeStyle = "rgba(10,12,18,0.62)";
      c.lineWidth = Math.max(1.5, 2.2 * stageScale);
      c.beginPath();
      if (hasQuad) {
        var shStart = evalFoldPt(dir > 0 ? shT : 0, -0.6 * stageScale);
        var shEnd = evalFoldPt(dir > 0 ? 1 : (1 - shT), -0.6 * stageScale);
        c.moveTo(shStart[0], shStart[1]);
        if (dir > 0) {
          var s1 = 1 - shT * 2;
          c.quadraticCurveTo(crX1 * s1 + midX * (1 - s1), (crY1 * s1 + midCurlTopY * (1 - s1)) - 0.85 * stageScale, midX, midCurlTopY - 0.8 * stageScale);
          c.quadraticCurveTo(crX2, crY2 - 0.8 * stageScale, shEnd[0], shEnd[1]);
        } else {
          var s2 = 1 - shT * 2;
          c.quadraticCurveTo(crX1, crY1 - 0.8 * stageScale, midX, midCurlTopY - 0.8 * stageScale);
          c.quadraticCurveTo(crX2 * s2 + midX * (1 - s2), (crY2 * s2 + midCurlTopY * (1 - s2)) - 0.85 * stageScale, shEnd[0], shEnd[1]);
        }
      } else {
        c.moveTo(curlLeft, leftCurlTopY - 0.6 * stageScale);
        c.lineTo(curlRight, rightCurlTopY - 0.6 * stageScale);
      }
      c.stroke();
      c.restore();

      c.save();
      c.beginPath();
      c.moveTo(curlLeft, leftCurlTopY);
      if (hasQuad) {
        c.quadraticCurveTo(crX1, crY1, midX, midCurlTopY);
        c.quadraticCurveTo(crX2, crY2, curlRight, rightCurlTopY);
      } else {
        c.lineTo(curlRight, rightCurlTopY);
      }
      c.lineTo(curlRight, rightBotY + jagPx + 2);
      c.lineTo(curlLeft, leftBotY + jagPx + 2);
      c.closePath();
      c.clip();
      var lipTopY = Math.min(leftCurlTopY, rightCurlTopY, midCurlTopY, crY1, crY2) - 2;
      var lipBoxH = Math.max(6, Math.max(leftBotY, rightBotY) + trailDrop + jagPx + 8 - lipTopY);
      fillStripGradient(
        c, 0, lipTopY, 0, lipTopY + lipBoxH,
        STRIP_CURL_LIP_STOPS, localLeft, lipTopY, segW, lipBoxH,
        "#686d76"
      );
      fillStripGradient(
        c, -cw / 2, 0, cw / 2, 0,
        STRIP_CURL_SHEEN_STOPS, localLeft, lipTopY, segW, lipBoxH,
        "rgba(124,128,136,0.24)"
      );
      paintStripFoilFacets(c, localLeft, lipTopY, segW, lipBoxH, stageScale);
      c.restore();

      // 卷翻折脊细亮金属边（比暗影更内收起笔 + 圆帽，彻底消除左缘多层叠口）
      c.save();
      c.lineCap = "round";
      c.lineJoin = "round";
      c.strokeStyle = "rgba(226,230,238,0.72)";
      c.lineWidth = Math.max(0.70, 0.90 * stageScale);
      c.beginPath();
      if (hasQuad) {
        var hiStart = evalFoldPt(dir > 0 ? hiT : 0, 0);
        var hiEnd = evalFoldPt(dir > 0 ? 1 : (1 - hiT), 0);
        c.moveTo(hiStart[0], hiStart[1]);
        if (dir > 0) {
          var h1 = 1 - hiT * 2;
          c.quadraticCurveTo(crX1 * h1 + midX * (1 - h1), crY1 * h1 + midCurlTopY * (1 - h1), midX, midCurlTopY);
          c.quadraticCurveTo(crX2, crY2, hiEnd[0], hiEnd[1]);
        } else {
          var h2 = 1 - hiT * 2;
          c.quadraticCurveTo(crX1, crY1, midX, midCurlTopY);
          c.quadraticCurveTo(crX2 * h2 + midX * (1 - h2), crY2 * h2 + midCurlTopY * (1 - h2), hiEnd[0], hiEnd[1]);
        }
      } else {
        c.moveTo(curlLeft, leftCurlTopY);
        c.lineTo(curlRight, rightCurlTopY);
      }
      c.stroke();
      c.restore();
    }

    // 封口条撕口下缘互补对齐的同步锯齿金属切口与深灰轮廓（自由端错开圆帽收尖，杜绝齐平叠层）
    c.save();
    c.lineCap = "round";
    c.lineJoin = "round";
    var botSpanW = Math.max(0.5, botRight - botLeft);
    var botDarkPad = Math.min(botSpanW * 0.08, 2.8 * stageScale);
    var botLightPad = Math.min(botSpanW * 0.05, 1.6 * stageScale);
    var bDarkL = botLeft + (dir > 0 ? botDarkPad : 0);
    var bDarkR = botRight - (dir > 0 ? 0 : botDarkPad);
    var bLightL = botLeft + (dir > 0 ? botLightPad : 0);
    var bLightR = botRight - (dir > 0 ? 0 : botLightPad);
    if (bDarkR > bDarkL + 0.8) {
      c.strokeStyle = "rgba(28,30,36,0.68)";
      c.lineWidth = Math.max(1.0, 1.25 * stageScale);
      traceStripBottomJag(c, bDarkL, bDarkR, cw, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, 0.3, detached);
      c.stroke();
    }
    if (bLightR > bLightL + 0.8) {
      c.strokeStyle = "rgba(202,206,214,0.66)";
      c.lineWidth = Math.max(0.55, 0.72 * stageScale);
      traceStripBottomJag(c, bLightL, bLightR, cw, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, 0, detached);
      c.stroke();
    }
    c.restore();
  } else {
    // 翻转至深调拉丝铝箔背面（带顶部热压反面压纹 + 细碎斜向褶皱 + 金属扫光，与深蓝金包面协调且体现与封口条为同一片）
    var backTop = -halfH - freeLift - 4;
    var backH = stripH + freeLift + trailDrop + jagPx + 8;
    fillStripGradient(
      c, localLeft, 0, localRight, 0,
      STRIP_BACK_STOPS, localLeft, backTop, segW, backH,
      "#686d76"
    );
    fillStripGradient(
      c, 0, backTop, 0, backTop + backH,
      STRIP_BACK_VERT_STOPS, localLeft, backTop, segW, backH,
      "rgba(20,22,28,0.20)"
    );
    // 顶部热压封口在铝箔背面的反向竖向压纹（封口条与翻盖本为同一片箔纸的直接材质证据）
    var crimpH = stripH * 0.46;
    var crimpStep = Math.max(2.6, 3.5 * stageScale);
    var crimpW = Math.max(0.8, 1.05 * stageScale);
    c.save();
    c.beginPath();
    for (var cxRib = localLeft + 2; cxRib < localRight - 2; cxRib += crimpStep) {
      c.rect(cxRib, -halfH - freeLift * 0.35, crimpW, crimpH);
    }
    c.fillStyle = "rgba(12,14,20,0.22)";
    c.fill();
    c.beginPath();
    for (var cxRib2 = localLeft + 2 + crimpW; cxRib2 < localRight - 2; cxRib2 += crimpStep) {
      c.rect(cxRib2, -halfH - freeLift * 0.35, crimpW * 0.85, crimpH);
    }
    c.fillStyle = "rgba(226,230,238,0.12)";
    c.fill();
    // 压合热封内沟槽横线
    c.fillStyle = "rgba(16,18,26,0.34)";
    c.fillRect(localLeft, -halfH + crimpH - 1.2 * stageScale, segW, Math.max(1, 1.3 * stageScale));
    c.restore();

    paintStripFoilFacets(c, localLeft, backTop, segW, backH, stageScale);

    var backShift = sinRoll * segW * 0.30;
    fillStripGradient(
      c, localLeft + backShift, 0, localRight + backShift, 0,
      STRIP_BACK_SHEEN_STOPS, localLeft, backTop, segW, backH,
      "rgba(232,236,242,0.30)"
    );

    // 背面下缘同步锯齿银箔切口亮脊
    c.save();
    c.strokeStyle = "rgba(224,228,236,0.80)";
    c.lineWidth = Math.max(0.85, 1.05 * stageScale);
    traceStripBottomJag(c, botLeft, botRight, cw, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, 0, detached);
    c.stroke();
    c.restore();
  }

  c.restore(); // end curved clip

  // 翻过 90° 侧缘时的金属边缘闪光
  if (!reduced && detached && Math.abs(cosRoll) < 0.26) {
    c.save();
    c.globalAlpha *= (1 - Math.abs(cosRoll) / 0.26) * 0.72;
    c.strokeStyle = "#EAEDF0";
    c.lineWidth = Math.max(1.2, 1.7 * stageScale);
    c.beginPath();
    c.moveTo(localLeft, 0);
    c.lineTo(localRight, 0);
    c.stroke();
    c.restore();
  }

  // 飞行轮廓边：背面用清晰深灰外框确保在浅色背景与深色卡叠上都清晰可读，内侧叠细亮金属边
  if (pose.back || detached) {
    c.save();
    traceCurvedStripPath(c, localLeft, localRight, cw, halfH, arch, twistLift, droop, dir, jagPx, hasQuad, detached, botFreeTuck);
    c.strokeStyle = pose.back ? "rgba(34,36,44,0.78)" : "rgba(30,32,42,0.44)";
    c.lineWidth = Math.max(1.25, 1.60 * stageScale);
    c.stroke();
    if (pose.back) {
      c.strokeStyle = "rgba(246,248,252,0.74)";
      c.lineWidth = Math.max(0.65, 0.82 * stageScale);
      c.stroke();
    }
    c.restore();
  }

  // 撕口下缘克制金属冷银微光（沿同步锯齿下缘，自由端错开内收圆帽避免叠层钝口）
  if (pose.edgeGlow > 0.02) {
    var glowSpanW = Math.max(0.5, botRight - botLeft);
    var glowOuterPad = Math.min(glowSpanW * 0.14, 5.2 * stageScale);
    var glowInnerPad = Math.min(glowSpanW * 0.09, 3.2 * stageScale);
    var gOuterL = botLeft + (dir > 0 ? glowOuterPad : 0);
    var gOuterR = botRight - (dir > 0 ? 0 : glowOuterPad);
    var gInnerL = botLeft + (dir > 0 ? glowInnerPad : 0);
    var gInnerR = botRight - (dir > 0 ? 0 : glowInnerPad);
    c.save();
    c.lineCap = "round";
    c.lineJoin = "round";
    if (gOuterR > gOuterL + 0.8) {
      c.globalAlpha *= pose.edgeGlow * 0.20;
      c.strokeStyle = "#7CB4DC";
      c.lineWidth = Math.max(1.0, 1.35 * stageScale);
      traceStripBottomJag(c, gOuterL, gOuterR, cw, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, 0, detached);
      c.stroke();
    }
    if (gInnerR > gInnerL + 0.8) {
      c.globalAlpha = baseOpacity * pose.opacity * pose.edgeGlow * 0.36;
      c.strokeStyle = "#EEF2F6";
      c.lineWidth = Math.max(0.55, 0.72 * stageScale);
      traceStripBottomJag(c, gInnerL, gInnerR, cw, halfH, arch, freeLift, trailDrop, droop, dir, jagPx, 0, detached);
      c.stroke();
    }
    c.restore();
  }

  c.restore();
  return true;
}

/** 绘制 9 张卡整叠滑出与倾斜展示时的侧面与顶部柔和分层卡纸（随卡叠同步旋转，平滑包覆右上圆角绝无阶梯黑缺口，层线柔和清晰）。 */
function paintCardStackThickness(c, frontFrame, backFrame, top, cardCount, strength) {
  if (!(strength > 0.02)) return;
  var fw = 92 * frontFrame.scaleX;
  var fh = 138 * frontFrame.scaleY;
  var bw = 92 * backFrame.scaleX;
  var bh = 138 * backFrame.scaleY;
  var fx = frontFrame.x;
  var fy = top + frontFrame.y;
  var rotRad = (frontFrame.rotation || 0) * Math.PI / 180;
  var rawDx = backFrame.x - frontFrame.x;
  var rawDy = backFrame.y - frontFrame.y;
  var bx = rawDx;
  var by = rawDy;
  if (rotRad) {
    var cosR = Math.cos(-rotRad);
    var sinR = Math.sin(-rotRad);
    bx = rawDx * cosR - rawDy * sinR;
    by = rawDx * sinR + rawDy * cosR;
  }
  var lx0 = -fw / 2;
  var lx1 = bx - bw / 2;
  var rx0 = fw / 2;
  var rx1 = bx + bw / 2;
  var ty0 = -fh / 2;
  var ty1 = by - bh / 2;
  var by0 = fh / 2;
  var by1 = by + bh / 2;
  var dx = rx1 - rx0;
  var dy = ty1 - ty0;
  if (!(dx > 0.6) && !(dy < -0.6)) return;
  var layers = Math.max(2, Math.min(12, cardCount || 9));
  var corner = Math.min(14, fh * 0.067, fw * 0.14);
  var hasQuad = typeof c.quadraticCurveTo === "function";
  var padOut = 0.4;
  var outerR = rx1 + padOut;
  var outerT = ty1 - padOut;

  function traceStackHull() {
    c.beginPath();
    c.moveTo(lx0 + corner * 0.65, ty0);
    c.lineTo(lx1 + corner * 0.65, outerT);
    c.lineTo(outerR - corner, outerT);
    if (hasQuad) c.quadraticCurveTo(outerR, outerT, outerR, outerT + corner);
    else c.lineTo(outerR, outerT + corner);
    c.lineTo(outerR, by1 - corner * 0.65);
    c.lineTo(rx0, by0 - corner * 0.65);
    c.lineTo(rx0, ty0 + corner);
    if (hasQuad) c.quadraticCurveTo(rx0, ty0, rx0 - corner, ty0);
    else c.lineTo(rx0 - corner, ty0);
    c.closePath();
  }

  function traceLayerStroke(t) {
    var ilx = lx0 + (lx1 - lx0) * t + corner * 0.65;
    var irx = rx0 + (outerR - rx0) * t;
    var ity = ty0 + (outerT - ty0) * t;
    var iby = by0 + (by1 - by0) * t - corner * 0.65;
    c.moveTo(ilx, ity);
    c.lineTo(irx - corner, ity);
    if (hasQuad) c.quadraticCurveTo(irx, ity, irx, ity + corner);
    else c.lineTo(irx, ity + corner);
    c.lineTo(irx, iby);
  }

  c.save();
  c.globalAlpha *= strength * frontFrame.opacity;
  c.translate(fx, fy);
  if (rotRad) c.rotate(rotRad);

  // 1. 统一平滑外轮廓基底：完整覆盖顶面、右上过渡圆角与右侧面，彻底杜绝后方卡片圆角露出阶梯锯齿黑缺口。
  traceStackHull();
  c.fillStyle = "#f0e9da";
  c.fill();
  c.save();
  c.clip();

  // 顶面与右侧面柔和明暗区分（沿右上圆角折脊自然过渡）
  if (dx > 0.6) {
    c.beginPath();
    c.moveTo(rx0 - corner * 0.28, ty0 + corner * 0.28);
    c.lineTo(outerR - corner * 0.28, outerT + corner * 0.28);
    c.lineTo(outerR + 2, outerT + corner * 0.28);
    c.lineTo(outerR + 2, by0 + 2);
    c.lineTo(rx0 - corner * 0.28, by0 + 2);
    c.closePath();
    if (typeof c.createLinearGradient === "function") {
      var sg = c.createLinearGradient(rx0, 0, outerR, 0);
      sg.addColorStop(0.0, "#e8dfcc");
      sg.addColorStop(0.65, "#dcd2bc");
      sg.addColorStop(1.0, "#ccc1aa");
      c.fillStyle = sg;
    } else {
      c.fillStyle = "#ded4be";
    }
    c.fill();
  }

  // 2. 柔和但清晰可辨的逐张卡纸层缝线（暖棕柔和阴影，既不糊成书脊橡皮也绝无高对比黑白条码摩尔纹）
  c.lineCap = "round";
  c.lineJoin = "round";
  c.strokeStyle = "rgba(72,58,42,0.46)";
  c.lineWidth = 0.80;
  c.beginPath();
  for (var li = 1; li < layers; li++) {
    traceLayerStroke(li / layers);
  }
  c.stroke();

  // 紧贴每条卡缝前侧的柔和暖白纸边受光棱（单周期立体纸片倒角，避免半周期切割产生摩尔纹）
  c.strokeStyle = "rgba(255,252,244,0.44)";
  c.lineWidth = 0.52;
  c.beginPath();
  for (var hi = 0; hi < layers; hi++) {
    traceLayerStroke((hi + 0.24) / layers);
  }
  c.stroke();

  // 最前卡背与后方叠边之间的柔和接触暗边，一眼区分前卡与叠层厚度
  c.strokeStyle = "rgba(52,42,30,0.28)";
  c.lineWidth = 0.72;
  c.beginPath();
  traceLayerStroke(0.025);
  c.stroke();

  c.restore(); // end hull clip

  // 3. 干净克制的卡叠外轮廓收边
  traceStackHull();
  c.strokeStyle = "rgba(58,50,40,0.42)";
  c.lineWidth = 0.85;
  c.stroke();

  c.restore();
}

/** 只滑出本次选中的卡，逐张错开，不再把九张候选卡展开成环。PAG 与 Canvas 共用。 */
var extractedCardScratch = { x: 0, y: 0, w: 0, h: 0, opacity: 0 };
var extractionTurnScratch = {};
var revealArtWait = new WeakSet();
function paintExtractedCards(c, state, packet, top, fin, s, dropPx, exitOpacity, exitScale, seamY, finishMs) {
  if (!(fin > 0)) return;
  var count = Math.max(1, Math.min(packFlow.PACK_COUNT, state.drawCount || 1));
  var clipPouch = (exitOpacity == null ? 1 : exitOpacity) > 0.02 && typeof c.clip === "function";
  if (clipPouch) {
    var mouthY = (seamY != null ? seamY : packet.y + packet.h * ((packetSurface.SEAM || 46.5) / (packetSurface.HEIGHT || 278))) + (dropPx || 0) + 2;
    var bottomY = Math.max(mouthY + 1, packet.y + packet.h + (dropPx || 0) - 2);
    var scale = exitScale != null ? exitScale : 1;
    var pCx = packet.x + packet.w / 2;
    var halfInner = Math.max(4, packet.w * scale * 0.5 - 3);
    c.save();
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(W, 0); c.lineTo(W, mouthY);
    c.lineTo(pCx + halfInner, mouthY); c.lineTo(pCx + halfInner, bottomY);
    c.lineTo(pCx - halfInner, bottomY); c.lineTo(pCx - halfInner, mouthY);
    c.lineTo(0, mouthY); c.closePath(); c.clip();
  }
  for (var i = count - 1; i >= 0; i--) {
    var frame = packFlow.sampleSlide(extractedCardScratch, i, count, fin, packet, finishMs, top + 6);
    if (frame.opacity <= 0) continue;
    cardBack(frame.x, frame.y, frame.w, frame.h, 12, s, frame.opacity);
  }
  if (clipPouch) c.restore();
}

/** 在卡包撕口坐标系内叠画发光蓝线与撕开闪光，供 Canvas 回退与 PAG 两条路径共用。 */
function paintTearSeamEffects(c, packet, seamY, cx, drop, scale, tiltDeg, p, direction, doneAt, reduced, freeInset) {
  var lineAlpha = 0;
  var showTip = false;
  var flashP = 0;
  if (doneAt) {
    var elapsed = Math.max(0, now() - doneAt);
    if (elapsed < TEAR_LINE_TAIL_MS) {
      lineAlpha = 1 - animation.easing.outCubic(elapsed / TEAR_LINE_TAIL_MS);
    }
    flashP = animation.progress(doneAt, TEAR_FLASH_MS);
  } else if (p > 0.005) {
    lineAlpha = 1;
    showTip = p < 1;
  }
  if (!(lineAlpha > 0.005) && !(flashP > 0 && flashP < 1)) return;

  var cy = packet.y + packet.h / 2;
  var seamScale = packet.w / (packetSurface.WIDTH || 139);
  tearSeamScratch.x = packet.x;
  tearSeamScratch.y = seamY;
  tearSeamScratch.w = packet.w;

  c.save();
  c.translate(cx, cy + drop);
  if (tiltDeg) c.rotate(tiltDeg * Math.PI / 180);
  if (scale !== 1) c.scale(scale, scale);
  c.translate(-cx, -cy);

  if (lineAlpha > 0.005 && typeof effects.tearLine === "function") {
    tearLineOptsScratch.alpha = lineAlpha;
    tearLineOptsScratch.scale = seamScale;
    tearLineOptsScratch.reduced = reduced;
    tearLineOptsScratch.showTip = showTip;
    tearLineOptsScratch.freeInset = !doneAt && freeInset > 0 ? freeInset : 0;
    effects.tearLine(tearSeamScratch, doneAt ? 1 : p, direction, tearLineOptsScratch);
  }
  if (flashP > 0 && flashP < 1 && typeof effects.tearFlash === "function") {
    tearFlashOptsScratch.scale = seamScale;
    tearFlashOptsScratch.reduced = reduced;
    effects.tearFlash(tearSeamScratch, flashP, tearFlashOptsScratch);
  }
  c.restore();
}

/** 在卡包撕口坐标系内绘制柔软银箔内壁（back）或锐利锯齿前唇/向下弯卷敞口银边（front），供 Canvas 与 PAG 两条路径共用。 */
function paintPackInteriorLayer(c, packet, seamY, cx, drop, scale, tiltDeg, s, alpha, part, open, tearP, dir, showCardEdge, frontCurl, freeInset) {
  if (!(alpha > 0.002) || !(tearP > 0.004) || typeof packetSurface.interior !== "function") return;
  var stageScale = packet.h / (packetSurface.HEIGHT || 278);
  var padX = 5 * stageScale;
  var mouthH = 40 * stageScale;
  packInteriorRectScratch.x = packet.x - padX;
  packInteriorRectScratch.y = seamY - mouthH / 2;
  packInteriorRectScratch.w = packet.w + padX * 2;
  packInteriorRectScratch.h = mouthH;
  packInteriorOptsScratch.part = part;
  packInteriorOptsScratch.open = open;
  packInteriorOptsScratch.tearP = tearP;
  packInteriorOptsScratch.dir = dir;
  packInteriorOptsScratch.showCardEdge = showCardEdge;
  packInteriorOptsScratch.frontCurl = frontCurl || 0;
  packInteriorOptsScratch.freeInset = freeInset || 0;

  var cy = packet.y + packet.h / 2;
  c.save();
  c.globalAlpha *= alpha;
  c.translate(cx, cy + drop);
  if (tiltDeg) c.rotate(tiltDeg * Math.PI / 180);
  if (scale !== 1) c.scale(scale, scale);
  c.translate(-cx, -cy);
  packetSurface.interior(c, packInteriorRectScratch, s, 1, packInteriorOptsScratch);
  c.restore();
}

/** 克制的前壁口缘微弯弧（与 packet-surface.interior.frontCurlProfile 1:1 对齐，保留撕箔毛边不液态化）。 */
function frontWallCurlProfile(segT, dir) {
  var t = segT <= 0 ? 0 : segT >= 1 ? 1 : segT;
  var s = dir > 0 ? t : (1 - t);
  var sine = Math.sin(s * Math.PI);
  var arch = Math.pow(sine, 1.45);
  var asym = 0.84 + 0.32 * (s * s * (3 - 2 * s));
  return Math.max(0, arch * asym);
}

/** 描绘卡包前壁非均匀撕裂锯齿毛边（与 packet-surface.interior.frontTopY 1:1 精确对齐，Canvas 与 PAG 双路径共用唯一一道撕口）。 */
function frontWallEdgeY(x, x0, cw, tornL, tornR, seamY, frontCurl, stageScale, dir) {
  var jNorm = (x - x0) / cw;
  var segT = (x - tornL) / Math.max(1, tornR - tornL);
  var jPinch = Math.min(1, jNorm * 7, (1 - jNorm) * 7, segT * 7, (1 - segT) * 7);
  var bowPx = frontCurl > 0.001
    ? frontCurl * 1.15 * stageScale * frontWallCurlProfile(segT, dir === -1 ? -1 : 1)
    : 0;
  return seamY + bowPx + sampleTearBodyJag(jNorm) * (2.40 * stageScale) * jPinch;
}

function traceFrontBodyClip(c, packet, seamY, tornL, tornR, frontCurl, flare, stageScale, dir) {
  var x0 = packet.x, cw = packet.w, y0 = packet.y, ch = packet.h;
  var d = dir === -1 ? -1 : 1;
  // 严格收进包身原始轮廓 [x0, x0 + cw]，绝不向两侧探出尖角。
  c.beginPath();
  c.moveTo(x0, seamY);
  if (tornR > tornL + 1) {
    if (tornL > x0 + 0.5) c.lineTo(tornL, seamY);
    for (var ji = 1; ji < TEAR_FRACTURE.length - 1; ji++) {
      var jx = x0 + cw * TEAR_FRACTURE[ji][0];
      if (jx > tornL + 0.5 && jx < tornR - 0.5) {
        c.lineTo(jx, frontWallEdgeY(jx, x0, cw, tornL, tornR, seamY, frontCurl, stageScale, d));
      }
    }
    if (tornR < x0 + cw - 0.5) c.lineTo(tornR, seamY);
  }
  c.lineTo(x0 + cw, seamY);
  c.lineTo(x0 + cw, y0 + ch);
  c.lineTo(x0, y0 + ch);
  c.closePath();
}

/** 仅在撕口正下方叠画紧致接触暗影（彻底去掉洗白拱门的横贯灰蓝雾带与左上/右上角污渍刷痕，保持包面干净深蓝）。 */
function paintFrontWallBendShading(c, packet, seamY, frontCurl, flare, stageScale, dir) {
  if (!(frontCurl > 0.02)) return;
  var x0 = packet.x, cw = packet.w, y0 = packet.y, ch = packet.h;
  var bodyH = y0 + ch - seamY;
  if (!(bodyH > 4)) return;
  var d = dir === -1 ? -1 : 1;
  var hasQuad = typeof c.quadraticCurveTo === "function";
  var peakU = d > 0 ? 0.56 : 0.44;
  var peakX = x0 + cw * peakU;
  var bowPeakY = seamY + frontCurl * 1.25 * stageScale;
  var castBotY = bowPeakY + (5.2 + 3.2 * frontCurl) * stageScale;

  c.save();
  c.beginPath();
  c.moveTo(x0, seamY);
  if (hasQuad) {
    c.quadraticCurveTo(peakX, bowPeakY + 1.4 * stageScale * frontCurl, x0 + cw, seamY);
    c.lineTo(x0 + cw, seamY + 3.5 * stageScale * frontCurl);
    c.quadraticCurveTo(peakX, castBotY, x0, seamY + 3.5 * stageScale * frontCurl);
  } else {
    c.lineTo(x0 + cw, seamY);
    c.lineTo(x0 + cw, castBotY);
    c.lineTo(x0, castBotY);
  }
  c.closePath();
  if (typeof c.createLinearGradient === "function") {
    var sg = c.createLinearGradient(0, seamY, 0, castBotY + 2 * stageScale);
    sg.addColorStop(0.00, "rgba(6,8,14," + (0.28 * frontCurl).toFixed(3) + ")");
    sg.addColorStop(0.55, "rgba(8,10,18," + (0.10 * frontCurl).toFixed(3) + ")");
    sg.addColorStop(1.00, "rgba(8,10,18,0)");
    c.fillStyle = sg;
  } else {
    c.fillStyle = "rgba(8,10,18," + (0.16 * frontCurl).toFixed(3) + ")";
  }
  c.fill();
  c.restore();
}

function renderTear(vp, state, anim) {
  var zones = [];
  var top = layout.packContentTop(vp);
  var p = pack.clamp01(anim.p || 0); // 撕口走过包口全长的比例
  var fin = anim.doneAt ? pack.clamp01((now() - anim.doneAt) / (anim.finishMs || tearFlight.DURATION_MS || pack.TEAR_FINISH_MS)) : 0;
  var s = pack.seriesOf(anim.series);
  var c = draw.getCtx();
  var opacity = c.globalAlpha;

  var packet = pack.tearRect(top,vp);
  var w = packet.w;
  var h = packet.h;
  var cx = W / 2;
  var x0 = packet.x;
  var y0 = packet.y;
  var cw = w;
  var ch = h;
  var stageScale = packet.h / (packetSurface.HEIGHT || 278);
  var exit = packFlow.extractionPouch(fin, anim.finishMs, tearFlight.packet(fin));
  var dropPx = exit.drop * stageScale;
  var frontCurl = anim.doneAt ? (exit.curl != null ? exit.curl : animation.easing.outCubic(pack.clamp01(Math.max(0, now() - anim.doneAt) / 380))) : 0;
  var frontFlare = anim.doneAt ? (exit.flare != null ? exit.flare : frontCurl) : 0;

  // 从真正的封口剥离；起手位置无需与它对齐，闭合时不画撕线。
  var seamY = y0 + packetSurface.SEAM * packet.h / packetSurface.HEIGHT;
  var direction = anim.tearDirection === -1 ? -1 : 1;
  var seed = (s.id.charCodeAt(0) || 1) * 0.37;
  var tearX = x0 + cw * (direction > 0 ? p : 1-p);
  var tiltDeg = anim.tilt || 0;
  var tearP = anim.doneAt ? 1 : p;
  var mouthOpen = anim.doneAt
    ? 0.90 + 0.10 * animation.easing.outCubic(pack.clamp01(Math.max(0, now() - anim.doneAt) / 216))
    : 0.62 + 0.38 * p;
  var img = assets.pack(s.id, anim.packIndex);
  // 划动中银色内层与撕口蓝线自由端严格收齐到掀起片边缘内，避免在掀起片与包身缺口探出钝口；撕通飞离后归零展开整口。
  var interiorFreeInset = !anim.doneAt && tearP > 0.004
    ? sampleStripFreeInset(stripFreeInsetScratch, cw, tearP, stageScale, packMotion.reduced(), tiltDeg, direction, seamY - y0).frac
    : 0;

  // 1. 包身投影与细碎褶皱银箔后内壁（绘于抽出卡叠之后，撕通后前壁向外弯卷露出银色内壁；下沉期严控在底部导航栏上方）
  var pouchClipBottom = Boolean(anim.doneAt) && typeof c.clip === "function";
  var contentBot = pouchClipBottom ? layout.contentBottom(vp) : 0;
  if (exit.opacity > 0.002) {
    if (pouchClipBottom) {
      c.save();
      c.beginPath();
      c.rect(0, 0, W, contentBot);
      c.clip();
    }
    c.save();
    c.translate(cx, y0 + ch / 2 + dropPx);
    if (tiltDeg) c.rotate(tiltDeg * Math.PI / 180);
    if (exit.scale !== 1) c.scale(exit.scale, exit.scale);
    c.translate(-cx, -(y0 + ch / 2));
    c.globalAlpha *= exit.opacity;
    packetSurface.draw(c, img, packet, s, { shadowOnly: true, tilt: tiltDeg });
    c.restore();
    if (tearP > 0.004) {
      paintPackInteriorLayer(
        c, packet, seamY, cx, dropPx, exit.scale, tiltDeg,
        s, exit.opacity * Math.min(1, tearP * 3.0), "back", mouthOpen, tearP, direction, fin < 0.08, frontCurl, interiorFreeInset
      );
    }
    if (pouchClipBottom) c.restore();
  }

  // 2. 按本次可用机会对应的张数逐张探出，包口裁切遮住袋内部分。
  if (fin > 0) {
    paintExtractedCards(c, state, packet, top, fin, s, dropPx, exit.opacity, exit.scale, seamY, anim.finishMs || tearFlight.DURATION_MS);
  }

  /* 撕口处极克制冷银微光：大幅弱化蓝色背光，绝不把银箔内腔染成深蓝发光空腔 */
  var seamGlowFade = anim.doneAt ? 1 - animation.progress(anim.doneAt, 220) : 1;
  if (p > 0.01 && seamGlowFade > 0.01 && typeof c.createRadialGradient === "function") {
    var glowStartFrac = !anim.doneAt ? interiorFreeInset : 0;
    var gx = x0 + cw * (direction > 0 ? 0.5 * (glowStartFrac + p) : 1 - 0.5 * (glowStartFrac + p));
    var radX = cw * Math.max(0.18, 0.36 + (p - glowStartFrac) * 0.16);
    var radY = radX * 0.24;
    c.save();
    c.globalAlpha = opacity * (0.04 + p * 0.05) * seamGlowFade * exit.opacity;
    if (typeof draw.radialGradient === "function" && typeof c.translate === "function" && typeof c.scale === "function") {
      c.translate(gx, seamY + dropPx);
      c.scale(radX, radY);
      c.fillStyle = draw.radialGradient(0, 0, 0, 0, 0, 1, tearGlowStops("#ADB4BA"));
      c.fillRect(-1, -1, 2, 2);
    } else {
      var g = c.createRadialGradient(gx, seamY + dropPx, 0, gx, seamY + dropPx, radX);
      g.addColorStop(0, "#ADB4BA");
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(gx - radX, seamY + dropPx - radY, radX * 2, radY * 2);
    }
    c.restore();
  }

  /** 有生成图就贴图，没有就退回渐变；还没撕时可以 3D 翻面看背面封条 */
  var flipP = packFlipOf(anim);
  var pose = packMotion.sample(s.id);
  var bodyOpts = {shadow:false,pose:pose,softTilt:false};
  function body(img) {
    if (p <= 0 && (flipP !== 0 || (anim.flipTo || 0) !== 0)) {
      paintFlippedPacket(c, img, packet, s, flipP, bodyOpts);
      return;
    }
    packetSurface.draw(c,img,packet,s,bodyOpts);
  }

  // 3. 包身前壁：沿非均匀不规则撕边裁切，撕后被卡叠撑开向外弯卷并露出银色内壁，绝非平直矩形（下沉期严控在底部导航栏上方）。
  if (exit.opacity > 0.002) {
    if (pouchClipBottom) {
      c.save();
      c.beginPath();
      c.rect(0, 0, W, contentBot);
      c.clip();
    }
    c.save();
    c.translate(cx, y0 + ch / 2 + dropPx);
    if (tiltDeg) c.rotate(tiltDeg * Math.PI / 180);
    if (exit.scale !== 1) c.scale(exit.scale, exit.scale);
    c.translate(-cx, -(y0 + ch / 2));
    c.globalAlpha *= exit.opacity;

    if (p <= 0 && !anim.doneAt) {
      body(img);
    } else {
      var tornL = anim.doneAt ? x0 : (direction > 0 ? x0 : tearX);
      var tornR = anim.doneAt ? x0 + cw : (direction > 0 ? tearX : x0 + cw);
      c.save();
      traceFrontBodyClip(c, packet, seamY, tornL, tornR, frontCurl, frontFlare, stageScale, direction);
      c.clip();
      body(img);
      paintFrontWallBendShading(c, packet, seamY, frontCurl, frontFlare, stageScale, direction);
      c.restore();

      /* --- 撕口以上、还没撕到的那一段：在撕裂点 tearX 处干净断开，与左侧掀起的同片紫色封口形成清晰折口 --- */
      if (!anim.doneAt && p < 1) {
        c.save();
        c.beginPath();
        var keepLeft = direction > 0 ? Math.max(x0, tearX - 0.4) : x0;
        var keepRight = direction > 0 ? x0 + cw : Math.min(x0 + cw, tearX + 0.4);
        c.moveTo(keepLeft, y0 - 2);
        c.lineTo(keepRight, y0 - 2);
        c.lineTo(keepRight, seamY + 1.2);
        c.lineTo(keepLeft, seamY + 1.2);
        c.closePath();
        c.clip();
        body(img);
        // 在未撕封口断口处描一道极细暗折影，明确表达顶部紫色封口在此处撕裂断开
        var splitX = direction > 0 ? keepLeft : keepRight;
        c.strokeStyle = "rgba(10,12,20,0.52)";
        c.lineWidth = Math.max(0.8, 1.1 * stageScale);
        c.beginPath();
        c.moveTo(splitX, y0);
        c.lineTo(splitX, seamY);
        c.stroke();
        c.restore();
      }
    }
    c.restore();

    /* --- 撕口前缘非均匀银边与撕后向外弯卷的细碎褶皱银色内壁唇（绘于包身之上） --- */
    if (tearP > 0.004) {
      paintPackInteriorLayer(
        c, packet, seamY, cx, dropPx, exit.scale, tiltDeg,
        s, exit.opacity * Math.min(1, tearP * 3.0), "front", mouthOpen, tearP, direction, false, frontCurl, interiorFreeInset
      );
    }
    if (pouchClipBottom) c.restore();
  }

  /* --- 沿撕口的发光蓝线（划动中延伸增强）与撕开瞬间聚焦闪光 --- */
  if (p > 0.005 || anim.doneAt) {
    c.save();
    c.globalAlpha = opacity * exit.opacity;
    paintTearSeamEffects(c, packet, seamY, cx, dropPx, exit.scale, tiltDeg, p, direction, anim.doneAt, packMotion.reduced(), interiorFreeInset);
    c.restore();
  }

  /* --- 封口条：放在蓝线与闪光上层，撕开中沿同步锯齿掀卷，撕通后 840ms 翻出银色背面翻落飘走 --- */
  if (p > 0 || anim.doneAt) {
    var launchTilt = anim.doneAt ? (anim.tiltFrom != null ? anim.tiltFrom : tiltDeg) : tiltDeg;
    paintTornStrip(
      c, packet, seamY, img, s, bodyOpts,
      p, direction, anim.doneAt, launchTilt,
      packMotion.reduced(), opacity
    );
  }

  if (fin <= 0) {
    var hint = p <= 0.01 ? "划一下，把包撕开" : p < 1 ? "再划一点…" : "开了";
    draw.text(hint, W / 2, Math.min(y0 + ch + 32, layout.contentBottom(vp) - 14), {
      size: 13.5,
      color: theme.muted,
      align: "center",
      alpha: opacity * exit.opacity,
    });
  }

  return { zones: zones, contentH: layout.packContentH(vp) };
}

/** The pouch and cards share one Canvas timeline. PAG contributes foil fibers. */
function renderTearFinish(vp, state, anim) {
  var result = renderTear(vp, state, anim);
  if (anim.finishMode === "pag") {
    var c = draw.getCtx();
    var packet = pack.tearRect(layout.packContentTop(vp), vp);
    var rect = tearStageLayout.stageRect(packet, tearTemplate);
    rect.direction = anim.tearDirection || 1;
    c.save();
    c.beginPath();
    c.rect(0, layout.packContentTop(vp), W, layout.packContentH(vp));
    c.clip();
    if (rect.direction === -1) {
      c.translate(W, 0);
      c.scale(-1, 1);
    }
    // The last cached PAG frame can lag behind the Canvas clock. Fade the
    // remaining fibres out before their layer is removed at reveal.
    var elapsed = Math.max(0, now() - anim.doneAt);
    var finishMs = anim.finishMs || tearFlight.DURATION_MS;
    var fibreAlpha = 1 - animation.easing.inOutCubic(pack.clamp01((elapsed - finishMs + 120) / 120));
    if (fibreAlpha > 0) {
      c.globalAlpha *= fibreAlpha;
      pagTear.paint(c, anim.doneAt, pack.seriesOf(anim.series), rect, animation.progress(anim.doneAt, finishMs));
    }
    c.restore();
  }
  return result;
}

/* ---------------- 阶段三：环形九张 ---------------- */

/**
 * 环的角度完全由玩家拖动决定（state.ringSpin），不自动转。
 * 试过一圈 36 秒的慢速流转，用户说不要旋转，只要上下浮动。
 */
function spinOf(state) {
  return (state && state.ringSpin) || 0;
}

var ringStarts = new WeakMap();
/** 静止时零空转漂浮：保持 pack.ring 精确几何位置，拖动/翻卡时才响应出帧。 */
function ringOf(state, top) {
  var list = pack.ring(state.offer.length, spinOf(state), top, 0);
  for (var i = 0; i < list.length; i++) {
    var slot = list[i];
    slot.y = top + pack.RING.cyOff + Math.cos(slot.a) * pack.RING.ry;
    slot.bob = 0;
  }
  return list;
}

/** 某张已点开的牌翻面进度 0..1 */
/** 卡包厚度分布 t(y)：对齐 packet-surface.js 的上下封口压边（上 0~22.24、下 250.2~278）与背面纸封条（36~56.85）。
    真实装卡箔包侧面约包宽 7.6%~8.5%（设计宽 139）：上下封口扁平压紧 3.0（显示约 4.5~5.1px），
    肩部仅 12 单位快速过渡（22~34 / 238~250，避开背面纸封条避免斜切），
    装卡区 34~238（204 单位、占全高 73%）为平直厚平台 11.0，中央仅微鼓至 11.8（显示约 18~20px），
    形成强对比且侧边贯通至上下圆角。 */
var PACK_T_SEAL = 3.0;
var PACK_T_CARD = 11.0;
var PACK_T_MAX = 11.8;
var PACK_CORNER_R = 5; // 与 packet-surface.js face() 圆角一致
var PACK_TOP_SEAL_END = 22;
var PACK_TOP_CARD_START = 34;
var PACK_BOT_CARD_END = 238;
var PACK_BOT_SEAL_START = 250;
// 极近 90° 区间：面片平滑收拢进薄封口内侧，在 k<=K0 时暴露宽已归零，彻底消除 90° 附近漏色与硬切跳变。
var PACK_FLIP_K0 = 0.015;
var PACK_FLIP_K1 = 0.038;
function packThickness(y) {
  var u;
  if (y <= PACK_TOP_SEAL_END) return PACK_T_SEAL;
  if (y < PACK_TOP_CARD_START) {
    u = (y - PACK_TOP_SEAL_END) / (PACK_TOP_CARD_START - PACK_TOP_SEAL_END);
    return PACK_T_SEAL + (PACK_T_CARD - PACK_T_SEAL) * u * u * (3 - 2 * u);
  }
  if (y <= PACK_BOT_CARD_END) {
    var cs = Math.cos(Math.PI * (y - PACK_TOP_CARD_START) / (PACK_BOT_CARD_END - PACK_TOP_CARD_START));
    var c2 = cs * cs;
    return PACK_T_CARD + (PACK_T_MAX - PACK_T_CARD) * (1 - c2 * c2);
  }
  if (y < PACK_BOT_SEAL_START) {
    u = (PACK_BOT_SEAL_START - y) / (PACK_BOT_SEAL_START - PACK_BOT_CARD_END);
    return PACK_T_SEAL + (PACK_T_CARD - PACK_T_SEAL) * u * u * (3 - 2 * u);
  }
  return PACK_T_SEAL;
}
/** 与 packet-surface.js 二次贝塞尔圆角一致的水平内缩量，侧边沿圆角贯通到顶底角部。 */
function packCornerInset(y, h) {
  var r = PACK_CORNER_R, t;
  if (y < r) { t = 1 - Math.sqrt(Math.max(0, y) / r); return r * t * t; }
  if (y > h - r) { t = 1 - Math.sqrt(Math.max(0, h - y) / r); return r * t * t; }
  return 0;
}
// 非均匀采样：密集命中上下圆角、封口直段、12 单位短肩部与长卡叠平台。
var PACK_SIDE_YS = [
  0, 0.5, 1.5, 3, 5, 13, 22,
  23.5, 25, 26.5, 28, 29.5, 31, 32.5, 34,
  40, 48, 58, 68, 80, 92, 104, 116, 128, 140, 152, 164, 176, 188, 200, 212, 222, 230, 238,
  239.5, 241, 242.5, 244, 245.5, 247, 248.5, 250,
  262, 273, 275, 276.5, 277.5, 278,
];
/** 平台边缘的极轻微不规则鼓胀（箔包被卡撑起的自然感）：仅作用于装卡平台内侧，端点平滑归零，
    上限严格不超过 PACK_T_MAX/2，保持厚度参数、几何居中与过 90° 零跳变不变。 */
function packSideEdgeHalf(y, sideSign) {
  var base = 0.5 * packThickness(y);
  if (y <= PACK_TOP_CARD_START || y >= PACK_BOT_CARD_END) return base;
  var v = (y - PACK_TOP_CARD_START) / (PACK_BOT_CARD_END - PACK_TOP_CARD_START);
  var sv = Math.sin(Math.PI * v);
  var env = sv * sv;
  var sym = 0.16 * Math.sin(v * Math.PI * 3.0 - 0.35) + 0.10 * Math.sin(v * Math.PI * 5.0 + 0.85) - 0.03;
  var asym = sideSign * (0.06 * Math.sin(v * Math.PI * 2.0 + 0.30) + 0.05 * Math.sin(v * Math.PI * 4.0 - 0.50));
  return Math.min(0.5 * PACK_T_MAX, Math.max(0.5 * PACK_T_CARD - 0.12, base + env * (sym + asym)));
}
var PACK_SIDE_LEFT_HALF = PACK_SIDE_YS.map(function (y) { return packSideEdgeHalf(y, -1); });
var PACK_SIDE_RIGHT_HALF = PACK_SIDE_YS.map(function (y) { return packSideEdgeHalf(y, 1); });
var PACK_SIDE_LEFT_NORM = PACK_SIDE_LEFT_HALF.map(function (h) { return h / PACK_T_MAX; });
var PACK_SIDE_RIGHT_NORM = PACK_SIDE_RIGHT_HALF.map(function (h) { return h / PACK_T_MAX; });
var PACK_CORNER_INSETS = PACK_SIDE_YS.map(function (y) {
  return packCornerInset(y, packetSurface.HEIGHT || 278);
});
// 真实箔包哑光侧面基底（清新青蓝箔层为主，占 ~76%；中央仅露 ~21% 柔和浅青灰卡叠槽），
// 前后两层箔明度有受光层次差（正面侧受光略亮、背面侧沉入深海蓝阴影不死黑），45° 时与正面边缘自然拉开，过 90° 零跳变。
var PACK_SIDE_CARD_STOPS = [
  [0.00, "#17425f"],
  [0.08, "#225a7c"],
  [0.20, "#35789b"],
  [0.30, "#266183"],
  [0.355, "#174361"],
  [0.38, "#10324c"],
  [0.395, "#7fa6bd"],
  [0.44, "#9cc0d4"],
  [0.47, "#6e93aa"],
  [0.50, "#a8cadc"],
  [0.53, "#7498ae"],
  [0.56, "#95b9ce"],
  [0.605, "#7ea3ba"],
  [0.62, "#123650"],
  [0.645, "#1d4f70"],
  [0.70, "#2c6d91"],
  [0.80, "#468fae"],
  [0.92, "#327597"],
  [1.00, "#235c7e"],
];
// 中央细卡叠槽（x ∈ [0.395, 0.605]）的多张卡边分层线：细密卡层缝 + 有机横向纸边微纹（零每帧分配）。
var PACK_CARD_SEAM_XS = [0.422, 0.458, 0.494, 0.532, 0.568];
var PACK_CARD_EDGE_XS = [0.405, 0.474, 0.548];
var PACK_CARD_GRAIN_ROWS = (function () {
  var rows = [];
  var y = 35.5;
  var idx = 0;
  while (y < 236.5) {
    var phase = (idx * 7 + 3) % 5;
    var x0 = phase === 1 ? 0.415 : phase === 3 ? 0.435 : 0.395;
    var x1 = phase === 2 ? 0.585 : phase === 4 ? 0.565 : 0.605;
    rows.push([y, x0, x1 - x0]);
    y += 4.8 + (phase % 3) * 0.85;
    idx++;
  }
  return rows;
})();
// 上下封口压紧区：两层青蓝箔纸直接热压贴合（无卡叠浅层），顶部迎顶光明显提亮，底部沉入深海蓝阴影不死黑，与正背面上下封口受光差异一致。
var PACK_SIDE_TOP_SEAL_STOPS = [
  [0.00, "#2f7496"],
  [0.36, "#3f89ab"],
  [0.43, "#54a0c0"],
  [0.50, "#194868"],
  [0.57, "#64aecb"],
  [0.64, "#4691b2"],
  [1.00, "#357c9e"],
];
var PACK_SIDE_BOT_SEAL_STOPS = [
  [0.00, "#184666"],
  [0.36, "#21587a"],
  [0.43, "#2d6c8f"],
  [0.50, "#12344e"],
  [0.57, "#3a7d9f"],
  [0.64, "#276183"],
  [1.00, "#1e5173"],
];
// 肩部过渡遮罩：封口热压箔色经折痕暗线平滑露出下方三层卡叠区。
var PACK_SIDE_TOP_SHOULDER_STOPS = [
  [0.00, "rgba(56,124,158,0.94)"],
  [0.24, "rgba(22,64,94,0.72)"],
  [0.62, "rgba(32,84,116,0.26)"],
  [1.00, "rgba(32,84,116,0)"],
];
var PACK_SIDE_BOT_SHOULDER_STOPS = [
  [0.00, "rgba(22,64,94,0)"],
  [0.38, "rgba(22,64,94,0.26)"],
  [0.76, "rgba(14,44,68,0.70)"],
  [1.00, "rgba(28,74,104,0.92)"],
];
// 哑光定向柔光（替代刺眼的塑料/金属中央高光条），随旋转角平滑过渡，90° 对称。
var PACK_SIDE_MATTE_LIGHT_STOPS = [
  [0.00, "rgba(12,14,18,0.22)"],
  [0.32, "rgba(12,14,18,0.03)"],
  [0.50, "rgba(234,239,244,0.16)"],
  [0.68, "rgba(12,14,18,0.03)"],
  [1.00, "rgba(12,14,18,0.22)"],
];
// 侧面柔和斜向箔面高光：宽缓斜掠冷锡丝光，随角度纵向滑移，让 45°/135° 侧面与面片边缘清晰拉开，过 90° 连续无跳变。
var PACK_SIDE_FOIL_SHEEN_STOPS = [
  [0.00, "rgba(226,232,238,0)"],
  [0.20, "rgba(226,232,238,0)"],
  [0.36, "rgba(234,239,245,0.11)"],
  [0.46, "rgba(242,246,250,0.19)"],
  [0.58, "rgba(228,234,240,0.07)"],
  [0.76, "rgba(226,232,238,0)"],
  [1.00, "rgba(226,232,238,0)"],
];
// 纵向明暗：顶部迎光微亮、上下封口肩折微压暗，底部沉入冷锡阴影带微弱反光不死黑。
var PACK_SIDE_VERT_STOPS = [
  [0.00, "rgba(228,234,240,0.18)"],
  [0.078, "rgba(14,16,21,0.16)"],
  [0.125, "rgba(224,230,238,0.085)"],
  [0.48, "rgba(220,226,234,0.025)"],
  [0.84, "rgba(14,16,22,0.10)"],
  [0.90, "rgba(12,14,20,0.22)"],
  [1.00, "rgba(18,20,26,0.28)"],
];
// 翻面旋转中的哑光金属扫光（0°/90°/180° 归零，45°/135° 柔和掠过，杜绝塑料亮面感，零每帧分配）。
var PACK_FLIP_SHEEN_STOPS = [
  [0.00, "rgba(226,232,238,0)"],
  [0.20, "rgba(226,232,238,0)"],
  [0.39, "rgba(230,236,242,0.055)"],
  [0.50, "rgba(240,244,250,0.13)"],
  [0.62, "rgba(224,230,238,0.048)"],
  [0.82, "rgba(226,232,238,0)"],
  [1.00, "rgba(226,232,238,0)"],
];
// 翻面转向时的定向冷灰阴影（背光侧柔和加深、迎光侧保持微弱冷锡边缘层次，不死黑）。
var PACK_FLIP_TURN_FRONT_STOPS = [
  [0.00, "rgba(226,232,240,0.04)"],
  [0.38, "rgba(16,18,24,0)"],
  [0.76, "rgba(14,16,22,0.16)"],
  [1.00, "rgba(12,14,20,0.30)"],
];
var PACK_FLIP_TURN_BACK_STOPS = [
  [0.00, "rgba(12,14,20,0.32)"],
  [0.26, "rgba(14,16,22,0.16)"],
  [0.64, "rgba(16,18,24,0)"],
  [1.00, "rgba(226,232,240,0.04)"],
];
// 背面翻面倾斜期远侧（左侧 x=0）柔暗弧度过渡：随 sinθ 平滑增减，180° 静止时归零，不改背面美术；
// 缓解背面无侧缘暗角导致的纸封条左侧折口浅灰三角在 135° 外轮廓处的突兀感。
var PACK_BACK_EDGE_STOPS = [
  [0.00, "rgba(14,16,21,0.40)"],
  [0.42, "rgba(14,16,21,0.16)"],
  [1.00, "rgba(14,16,21,0)"],
];
// 封口压纹横条（设计 Y 坐标）：清晰但不脏的热压箔纸凹凸压边触感。
var PACK_TOP_CRIMP_YS = [2.0, 4.75, 7.5, 10.25, 13.0, 15.75, 18.5];
var PACK_BOT_CRIMP_YS = [251.5, 254.25, 257.0, 259.75, 262.5, 265.25, 268.0, 270.75, 273.5];
/** 计算翻面时的刚性正交投影几何：
    侧边始终以 sideMid 对称展开 ±t(y)*sinθ/2，封口处与面片齐平无缝；
    极近 90°（k ∈ [K0, K1]）时面片平滑收拢进薄封口内侧，避免封口漏出孤立色块且全程精确居中、过 90° 零跳变。 */
function packFlipMetrics(rect, flipP) {
  var theta = flipP * Math.PI;
  var s = Math.sin(theta);
  var cosT = Math.cos(theta);
  var k = Math.abs(cosT);
  var front = flipP < 0.5;
  var sgn = front ? 1 : -1;
  var scale = rect.w / packetSurface.WIDTH;
  var hMax = 0.5 * PACK_T_MAX * scale;
  var hSeal = 0.5 * PACK_T_SEAL * scale;
  var halfFace = (rect.w / 2) * k;
  var u = k <= PACK_FLIP_K0 ? 0 : k >= PACK_FLIP_K1 ? 1 : (k - PACK_FLIP_K0) / (PACK_FLIP_K1 - PACK_FLIP_K0);
  var ease = u * u * (3 - 2 * u);
  var protrude = 2 * halfFace * ease;
  var sideMidOffset = -sgn * 0.5 * Math.max(0, hSeal * s + protrude - hMax * s);
  var faceShift = sideMidOffset + sgn * (hSeal * s + protrude - halfFace);
  return {
    theta: theta,
    s: s,
    cosT: cosT,
    k: k,
    front: front,
    sgn: sgn,
    scale: scale,
    hMax: hMax,
    hSeal: hSeal,
    halfFace: halfFace,
    protrude: protrude,
    sideMidOffset: sideMidOffset,
    faceShift: faceShift,
  };
}
/** 翻面时面片中心的水平偏移：让面片+侧边的整体轮廓居中不漂移。 */
function packFlipShift(rect, flipP) {
  return packFlipMetrics(rect, flipP).faceShift;
}
function tracePackFacePath(c, rx, ry, rw, rh, cr) {
  c.beginPath();
  c.moveTo(rx + cr, ry);
  c.lineTo(rx + rw - cr, ry);
  c.quadraticCurveTo(rx + rw, ry, rx + rw, ry + cr);
  c.lineTo(rx + rw, ry + rh - cr);
  c.quadraticCurveTo(rx + rw, ry + rh, rx + rw - cr, ry + rh);
  c.lineTo(rx + cr, ry + rh);
  c.quadraticCurveTo(rx, ry + rh, rx, ry + rh - cr);
  c.lineTo(rx, ry + cr);
  c.quadraticCurveTo(rx, ry, rx + cr, ry);
  c.closePath();
}
/** 翻面时的刚性卡包绘制（选包页与撕包页共用）：先画面片，再画对称剖面侧边。 */
function paintFlippedPacket(c, img, rect, series, flipP, baseOpts) {
  var m = packFlipMetrics(rect, flipP);
  var cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
  // k <= PACK_FLIP_K0 时面片已平滑收拢至薄封口内侧（暴露宽=0），跳过绘制彻底杜绝 90° 附近漏色。
  if (m.k > PACK_FLIP_K0) {
    var pose = baseOpts.pose;
    // 选包页按压拖翻时 hover softTilt 会横向压缩并斜切面片，造成与竖直侧边错位；
    // 翻起初段平滑衰减 rx/ry 到 0，静止（0°/180°）时完整保留 hover 倾斜。
    if (pose && baseOpts.softTilt !== false && m.s > 0 && (pose.rx || pose.ry)) {
      var tiltDamp = 1 - Math.min(1, m.s * 8);
      pose = { rx: pose.rx * tiltDamp, ry: pose.ry * tiltDamp, mx: pose.mx, my: pose.my, glow: pose.glow, reduced: pose.reduced };
    }
    var opts = {
      shadow: baseOpts.shadow,
      pose: pose,
      softTilt: baseOpts.softTilt,
      back: !m.front,
    };
    c.save();
    // 目标中心 (cx + faceShift, cy)，按 k 刚性压扁，再以原中心 (-cx, -cy) 对齐，避免 shift 被误缩为 (1-k)*shift。
    c.translate(cx + m.faceShift, cy);
    c.scale(m.k, 1); // 硬挺的箔袋只转不拉伸：不放大、不晃
    c.translate(-cx, -cy);
    packetSurface.draw(c, img, rect, series, opts);
    // 翻面角度光影协调：旋转中叠加随角度平滑游走的哑光金属扫光 + 定向冷灰转向暗面（0°/180° 归零无跳变，45°/135° 不死黑）。
    var oneMinusK = 1 - m.k;
    var grazeShade = 0.30 * oneMinusK * oneMinusK * oneMinusK;
    var sheenAlpha = Math.abs(Math.sin(m.theta * 2));
    var turnShade = m.s > 0.01 ? (0.14 * m.s + 0.56 * oneMinusK * oneMinusK) : 0;
    var backEdgeA = !m.front && m.s > 0.01 ? m.s : 0;
    if (grazeShade > 0.008 || sheenAlpha > 0.015 || turnShade > 0.01 || backEdgeA > 0) {
      var rx = rect.x, ry = rect.y, rw = rect.w, rh = rect.h;
      var cr = Math.min(PACK_CORNER_R * m.scale, rw / 2, rh / 2);
      var useCached = typeof draw.getCtx === "function" && c === draw.getCtx() &&
        typeof draw.gradient === "function" && typeof c.translate === "function" && typeof c.scale === "function";
      c.save();
      tracePackFacePath(c, rx, ry, rw, rh, cr);
      c.clip();
      if (grazeShade > 0.008) {
        c.fillStyle = "rgba(14,18,28," + grazeShade.toFixed(3) + ")";
        c.fillRect(rx, ry, rw, rh);
      }
      if (turnShade > 0.01) {
        var turnStops = m.front ? PACK_FLIP_TURN_FRONT_STOPS : PACK_FLIP_TURN_BACK_STOPS;
        c.save();
        c.globalAlpha *= Math.min(1, turnShade);
        if (useCached) {
          c.translate(rx, ry);
          c.scale(rw, rh);
          c.fillStyle = draw.gradient(0, 0, 1, 0.16, turnStops);
          c.fillRect(0, 0, 1, 1);
        } else if (typeof c.createLinearGradient === "function") {
          fillLinearStops(c, rx, ry, rx + rw, ry + rh * 0.16, turnStops, rx, ry, rw, rh);
        }
        c.restore();
      }
      if (sheenAlpha > 0.015) {
        var sheenShiftX = (m.front ? (0.28 - m.s * 0.52) : (-0.28 + m.s * 0.52)) * rw;
        c.save();
        c.globalAlpha *= sheenAlpha;
        if (useCached) {
          c.translate(rx + sheenShiftX, ry);
          c.scale(rw, rh);
          c.fillStyle = draw.gradient(0, 0, 1, 0.36, PACK_FLIP_SHEEN_STOPS);
          c.fillRect(-sheenShiftX / rw, 0, 1, 1);
        } else if (typeof c.createLinearGradient === "function") {
          fillLinearStops(c, rx + sheenShiftX, ry, rx + sheenShiftX + rw, ry + rh * 0.36, PACK_FLIP_SHEEN_STOPS, rx, ry, rw, rh);
        }
        c.restore();
      }
      if (backEdgeA > 0) {
        var edgeW = rw * 0.085;
        c.save();
        c.globalAlpha *= backEdgeA;
        if (useCached) {
          c.translate(rx, ry);
          c.scale(edgeW, rh);
          c.fillStyle = draw.gradient(0, 0, 1, 0, PACK_BACK_EDGE_STOPS);
          c.fillRect(0, 0, 1, 1);
        } else if (typeof c.createLinearGradient === "function") {
          fillLinearStops(c, rx, 0, rx + edgeW, 0, PACK_BACK_EDGE_STOPS, rx, ry, edgeW, rh);
        }
        c.restore();
      }
      c.restore();
    }
    c.restore();
  }
  drawPackSide(c, rect, flipP, m);
}
/** 批量绘制中央细卡叠槽的多张卡边分层线（细密卡层缝 + 有机横向纸边微纹），零渐变分配。 */
function paintPackCardLayers(c, baseX, spanW, hRatio, yOff) {
  var yTop = yOff + 28 * hRatio;
  var yH = (244 - 28) * hRatio;
  var seamW = 0.015 * spanW;
  var edgeW = 0.014 * spanW;
  var grainDarkH = 0.70 * hRatio;
  var grainLightH = 0.55 * hRatio;
  var i, row, gy;
  c.beginPath();
  for (i = 0; i < PACK_CARD_SEAM_XS.length; i++) {
    c.rect(baseX + PACK_CARD_SEAM_XS[i] * spanW, yTop, seamW, yH);
  }
  c.fillStyle = "rgba(10,9,20,0.58)";
  c.fill();
  c.beginPath();
  for (i = 0; i < PACK_CARD_EDGE_XS.length; i++) {
    c.rect(baseX + PACK_CARD_EDGE_XS[i] * spanW, yTop, edgeW, yH);
  }
  c.fillStyle = "rgba(168,166,180,0.18)";
  c.fill();
  c.beginPath();
  for (i = 0; i < PACK_CARD_GRAIN_ROWS.length; i++) {
    row = PACK_CARD_GRAIN_ROWS[i];
    c.rect(baseX + row[1] * spanW, yOff + row[0] * hRatio, row[2] * spanW, grainDarkH);
  }
  c.fillStyle = "rgba(10,9,20,0.28)";
  c.fill();
  c.beginPath();
  for (i = 0; i < PACK_CARD_GRAIN_ROWS.length; i += 2) {
    row = PACK_CARD_GRAIN_ROWS[i];
    gy = yOff + row[0] * hRatio + grainDarkH;
    c.rect(baseX + row[1] * spanW, gy, row[2] * spanW, grainLightH);
  }
  c.fillStyle = "rgba(176,174,188,0.12)";
  c.fill();
}
/** 批量绘制封口段细密横压纹（暗槽+哑光亮脊），零渐变分配。 */
function paintPackCrimpBand(c, minX, spanX, ys, hRatio, yOff, grooveColor, ridgeColor) {
  var grooveH = 1.15 * hRatio;
  var ridgeH = 1.00 * hRatio;
  var i, y;
  c.beginPath();
  for (i = 0; i < ys.length; i++) {
    y = yOff + ys[i] * hRatio;
    c.rect(minX, y, spanX, grooveH);
  }
  c.fillStyle = grooveColor;
  c.fill();
  c.beginPath();
  for (i = 0; i < ys.length; i++) {
    y = yOff + ys[i] * hRatio + grooveH;
    c.rect(minX, y, spanX, ridgeH);
  }
  c.fillStyle = ridgeColor;
  c.fill();
}
function fillLinearStops(c, x0, y0, x1, y1, stops, rx, ry, rw, rh) {
  var g = c.createLinearGradient(x0, y0, x1, y1);
  for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
  c.fillStyle = g;
  c.fillRect(rx, ry, rw, rh);
}
/** 翻面时卡包的侧边（厚度）：对称扁平封口 + 短肩部 + 长平卡叠平台（带克制不规则微鼓），贯通上下圆角，90° 居中且零跳变。
    哑光箔纸分层质感：装卡区以厚实向内包覆的双侧箔层为主，中央露压暗去饱和细卡叠分层线；封口区热压箔色 + 清晰横压纹。 */
function drawPackSide(c, rect, flipP, m) {
  m = m || packFlipMetrics(rect, flipP);
  var s = m.s;
  if (s < 0.01) return;
  var maxW = 2 * m.hMax * s;
  if (!(maxW > 0.12)) return;
  var cx = rect.x + rect.w / 2;
  var sideMid = cx + m.sideMidOffset;
  var leftX = sideMid - m.hMax * s;
  // 仅在薄封口/肩部下端（与面片重叠不足处）向面片内微压 ≤0.35 设计单位，消除抗锯齿接缝透底；
  // 近 90° 时 protrude 归零，seamTuck 自动归零，保持 90° 精确对称。
  var seamTuck = Math.min(0.35 * m.scale, m.protrude * 0.5) * s;
  var cornerFactor = m.sgn * m.scale * m.k;
  var ys = PACK_SIDE_YS, insets = PACK_CORNER_INSETS;
  var leftNorms = PACK_SIDE_LEFT_NORM, rightNorms = PACK_SIDE_RIGHT_NORM;
  var n = ys.length, i, halfN, ci, px, py, tuck;
  var designH = packetSurface.HEIGHT || 278;
  var hRatio = rect.h / designH;
  var sealHalfNorm = 0.5 * PACK_T_SEAL / PACK_T_MAX;
  var topSealH = PACK_TOP_SEAL_END * hRatio;
  var topShY = topSealH;
  var topShH = (PACK_TOP_CARD_START - PACK_TOP_SEAL_END) * hRatio;
  var botShY = PACK_BOT_CARD_END * hRatio;
  var botShH = (PACK_BOT_SEAL_START - PACK_BOT_CARD_END) * hRatio;
  var botSealY = PACK_BOT_SEAL_START * hRatio;
  var botSealH = (designH - PACK_BOT_SEAL_START) * hRatio;
  var lightOffset = 0.24 * m.cosT;
  var sheenShift = 0.14 * m.cosT;
  var local = typeof draw.getCtx === "function" && c === draw.getCtx() &&
    typeof draw.gradient === "function" && typeof c.translate === "function" && typeof c.scale === "function";
  c.save();
  if (local) {
    // 始终使用正缩放 scale(maxW, 1) 避免负缩放 CTM，全部渐变复用单位缓存（零每帧分配）。
    var invMaxW = 1 / maxW;
    var seamTuckLocal = seamTuck * invMaxW;
    var cornerLocal = cornerFactor * invMaxW;
    var maxCornerLocal = PACK_CORNER_R * Math.abs(cornerLocal);
    var minLocalX = -seamTuckLocal - maxCornerLocal - 0.1;
    var spanLocalX = 1 + 2 * seamTuckLocal + 2 * maxCornerLocal + 0.2;
    c.translate(leftX, rect.y);
    c.scale(maxW, 1);
    c.beginPath();
    for (i = 0; i < n; i++) {
      halfN = leftNorms[i];
      ci = insets[i] * cornerLocal;
      tuck = m.front ? 0 : Math.max(0, seamTuckLocal - (halfN - sealHalfNorm));
      px = 0.5 + ci - halfN - tuck;
      py = ys[i] * hRatio;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    for (i = n - 1; i >= 0; i--) {
      halfN = rightNorms[i];
      ci = insets[i] * cornerLocal;
      tuck = m.front ? Math.max(0, seamTuckLocal - (halfN - sealHalfNorm)) : 0;
      px = 0.5 + ci + halfN + tuck;
      py = ys[i] * hRatio;
      c.lineTo(px, py);
    }
    c.closePath();
    // 1. 装卡区箔包主导三层哑光基底（背面厚箔—中央细暗冷灰卡叠—正面厚箔）
    c.fillStyle = draw.gradient(0, 0, 1, 0, PACK_SIDE_CARD_STOPS);
    c.fill();
    c.clip();
    // 2. 中央细卡叠槽的多张卡边分层线（在封口与肩部遮罩之下，两端自然融进封口）
    paintPackCardLayers(c, 0, 1, hRatio, 0);
    // 3. 上下封口压紧区专用热压箔色（与装卡区明确区分）
    c.fillStyle = draw.gradient(0, 0, 1, 0, PACK_SIDE_TOP_SEAL_STOPS);
    c.fillRect(minLocalX, 0, spanLocalX, topSealH + 0.5);
    c.fillStyle = draw.gradient(0, 0, 1, 0, PACK_SIDE_BOT_SEAL_STOPS);
    c.fillRect(minLocalX, botSealY - 0.5, spanLocalX, botSealH + 0.5);
    // 4. 短肩部过渡（封口压边经折痕暗线平滑露出卡叠层）
    c.save();
    c.translate(0, topShY);
    c.scale(1, topShH);
    c.fillStyle = draw.gradient(0, 0, 0, 1, PACK_SIDE_TOP_SHOULDER_STOPS);
    c.fillRect(minLocalX, 0, spanLocalX, 1);
    c.restore();
    c.save();
    c.translate(0, botShY);
    c.scale(1, botShH);
    c.fillStyle = draw.gradient(0, 0, 0, 1, PACK_SIDE_BOT_SHOULDER_STOPS);
    c.fillRect(minLocalX, 0, spanLocalX, 1);
    c.restore();
    // 5. 上下封口横压纹（收紧明暗对比，保持克制热压凹凸质感）
    paintPackCrimpBand(c, minLocalX, spanLocalX, PACK_TOP_CRIMP_YS, hRatio, 0, "rgba(10,13,18,0.46)", "rgba(228,236,244,0.34)");
    paintPackCrimpBand(c, minLocalX, spanLocalX, PACK_BOT_CRIMP_YS, hRatio, 0, "rgba(8,10,16,0.48)", "rgba(196,206,218,0.24)");
    // 6. 随旋转角平滑过渡的哑光柔光 + 一道柔和斜向箔面高光
    c.save();
    c.translate(lightOffset, 0);
    c.fillStyle = draw.gradient(0, 0, 1, 0, PACK_SIDE_MATTE_LIGHT_STOPS);
    c.fillRect(minLocalX - lightOffset, 0, spanLocalX, rect.h);
    c.restore();
    c.save();
    c.translate(0, sheenShift * rect.h);
    c.scale(1, rect.h);
    c.fillStyle = draw.gradient(0, 0, 0.14, 1, PACK_SIDE_FOIL_SHEEN_STOPS);
    c.fillRect(minLocalX, -sheenShift, spanLocalX, 1);
    c.restore();
    // 7. 纵向明暗衔接顶底
    c.scale(1, rect.h);
    c.fillStyle = draw.gradient(0, 0, 0, 1, PACK_SIDE_VERT_STOPS);
    c.fillRect(minLocalX, 0, spanLocalX, 1);
  } else {
    var edgeScale = s * m.scale;
    var sealHalf = 0.5 * PACK_T_SEAL;
    var padX = PACK_CORNER_R * Math.abs(cornerFactor) + seamTuck + 1;
    var minX = leftX - padX;
    var spanX = maxW + 2 * padX;
    c.beginPath();
    for (i = 0; i < n; i++) {
      tuck = m.front ? 0 : Math.max(0, seamTuck - (PACK_SIDE_LEFT_HALF[i] - sealHalf) * edgeScale);
      px = sideMid + insets[i] * cornerFactor - PACK_SIDE_LEFT_HALF[i] * edgeScale - tuck;
      py = rect.y + ys[i] * hRatio;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    for (i = n - 1; i >= 0; i--) {
      tuck = m.front ? Math.max(0, seamTuck - (PACK_SIDE_RIGHT_HALF[i] - sealHalf) * edgeScale) : 0;
      px = sideMid + insets[i] * cornerFactor + PACK_SIDE_RIGHT_HALF[i] * edgeScale + tuck;
      py = rect.y + ys[i] * hRatio;
      c.lineTo(px, py);
    }
    c.closePath();
    var grad = c.createLinearGradient(leftX, 0, leftX + maxW, 0);
    for (i = 0; i < PACK_SIDE_CARD_STOPS.length; i++) {
      grad.addColorStop(PACK_SIDE_CARD_STOPS[i][0], PACK_SIDE_CARD_STOPS[i][1]);
    }
    c.fillStyle = grad;
    c.fill();
    c.clip();
    paintPackCardLayers(c, leftX, maxW, hRatio, rect.y);
    fillLinearStops(c, leftX, 0, leftX + maxW, 0, PACK_SIDE_TOP_SEAL_STOPS, minX, rect.y, spanX, topSealH + 0.5);
    fillLinearStops(c, leftX, 0, leftX + maxW, 0, PACK_SIDE_BOT_SEAL_STOPS, minX, rect.y + botSealY - 0.5, spanX, botSealH + 0.5);
    fillLinearStops(c, 0, rect.y + topShY, 0, rect.y + topShY + topShH, PACK_SIDE_TOP_SHOULDER_STOPS, minX, rect.y + topShY, spanX, topShH);
    fillLinearStops(c, 0, rect.y + botShY, 0, rect.y + botShY + botShH, PACK_SIDE_BOT_SHOULDER_STOPS, minX, rect.y + botShY, spanX, botShH);
    paintPackCrimpBand(c, minX, spanX, PACK_TOP_CRIMP_YS, hRatio, rect.y, "rgba(10,13,18,0.46)", "rgba(228,236,244,0.34)");
    paintPackCrimpBand(c, minX, spanX, PACK_BOT_CRIMP_YS, hRatio, rect.y, "rgba(8,10,16,0.48)", "rgba(196,206,218,0.24)");
    fillLinearStops(c, leftX + lightOffset * maxW, 0, leftX + (1 + lightOffset) * maxW, 0, PACK_SIDE_MATTE_LIGHT_STOPS, minX, rect.y, spanX, rect.h);
    if (typeof c.translate === "function" && typeof c.scale === "function") {
      c.save();
      c.translate(leftX, rect.y + sheenShift * rect.h);
      c.scale(maxW, rect.h);
      fillLinearStops(c, 0, 0, 0.14, 1, PACK_SIDE_FOIL_SHEEN_STOPS, (minX - leftX) / maxW, -sheenShift, spanX / maxW, 1);
      c.restore();
    } else {
      fillLinearStops(c, leftX, rect.y + sheenShift * rect.h, leftX + maxW, rect.y + (1 + sheenShift) * rect.h, PACK_SIDE_FOIL_SHEEN_STOPS, minX, rect.y, spanX, rect.h);
    }
    fillLinearStops(c, 0, rect.y, 0, rect.y + rect.h, PACK_SIDE_VERT_STOPS, minX, rect.y, spanX, rect.h);
  }
  c.restore();
}
/** 卡包翻面进度：0=正面，1=背面（封条）；复用 pack.sampleFlip 共享实现 */
function packFlipOf(anim) {
  return pack.sampleFlip(anim, now(), pack.PACK_FLIP_MS, packMotion.reduced());
}

function ringMotionReduced() {
  return packMotion.reduced();
}

function flipOf(state, roleId) {
  var at = (state.pickedAt || {})[roleId];
  if (!at) return 1;
  return animation.tween(0, 1, at, pack.FLIP_MS, "inOutCubic");
}

var CARD_SHADOW_STOPS = [
  [0, "rgba(0,0,0,0.34)"], [0.30, "rgba(0,0,0,0.16)"],
  [0.65, "rgba(0,0,0,0.05)"], [1, "rgba(0,0,0,0)"],
];

/** 卡底的柔和接触阴影：侧转时收窄，远处更淡，始终保持扁椭圆。 */
function cardShadow(slot, w, h, shadow) {
  var c = draw.getCtx();
  if (!shadow) return;
  var rx = w * slot.wscale * 0.46;
  var ry = Math.min(10 * slot.scale, rx * 0.24);
  if (rx <= 0 || ry <= 0) return;
  // 漂得越高，影子越淡：浮起来才有离地感。
  var lift = slot.bob ? Math.max(0, -slot.bob) / pack.RING.bob : 0;
  c.save();
  c.globalAlpha *= (0.10 + pack.clamp01(slot.depth) * 0.22) * (1 - lift * 0.4);
  c.translate(slot.x, slot.y + h / 2);
  c.scale(rx, ry);
  c.fillStyle = shadow;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

function renderRing(vp, state, anim) {
  var zones = [];
  var top = layout.packContentTop(vp);
  var s = pack.seriesOf(anim.series);
  var list = ringOf(state, top);
  var c = draw.getCtx();
  var reduced = packMotion.reduced();
  var picked = state.picked || [];
  var shadowGrad = typeof c.createRadialGradient === "function" && typeof draw.radialGradient === "function"
    ? draw.radialGradient(0, 0, 0, 0, 0, 1, CARD_SHADOW_STOPS)
    : null;

  var rawRingQ = state && state.quota;
  var q = rawRingQ && typeof layout.normalizeQuota === "function"
    ? layout.normalizeQuota(rawRingQ, state && state.drawsToday)
    : rawRingQ;
  var flippedSlots = (state && state.flippedSlots) || null;
  var drawnCount = state && Array.isArray(state.drawsToday) ? state.drawsToday.length : (state && state.draw ? 1 : 0);
  var ringHolDate = (state && (state.date || (state.draw && state.draw.date))) || "";
  var ringHolTag = typeof layout.holidayBonusLabel === "function"
    ? layout.holidayBonusLabel(ringHolDate, q, state && state.drawsToday)
    : (q && q.holiday && !(typeof q.remaining === "number" && q.remaining <= 0) ? "节日 +1" : "");
  if (ringHolTag) {
    paintHolidayPill(W / 2, Math.max(vp.safeTop + 46, top - 28), ringHolTag, 1);
  }

  var ringHint = "左右拨动，点一张翻开";
  if (q && typeof q.remaining === "number") {
    if (q.remaining > 0) {
      // SE128 计数单处：剩余次数仅在主按钮角标「剩N」出现一次，顶部提示不重复计数或节日标签
      ringHint = "左右拨动，点一张翻开";
    } else if (canWatchAd(rawRingQ, state && state.drawsToday)) {
      ringHint = "免费次数已用完 · 看视频可再翻";
    } else {
      ringHint = "明天再来遇见新的自己";
    }
  }
  draw.text(ringHint, W / 2, top + 14, {
    size: 13.5,
    weight: ringHolTag ? "600" : "400",
    color: ringHolTag ? theme.gold : theme.muted,
    align: "center",
  });

  for (var idx = 0; idx < list.length; idx++) {
    var slot = list[idx];
    var role = state.offer[slot.i];
    if (!role) continue;
    var on = isPickedSlot(state, slot.i, role);
    var alreadyFlipped = Boolean(flippedSlots && flippedSlots[slot.i]);
    var cw = slot.w * slot.scale * slot.wscale;
    var ch = slot.h * slot.scale;

    cardShadow(slot, slot.w * slot.scale, ch, shadowGrad);

    // 卡一律正立，不跟着环歪着摆 —— 长方形就该是长方形。
    // 「转过去」靠横向压扁（wscale）表现，不用真旋转。
    c.save();
    c.translate(slot.x, slot.y);
    c.globalAlpha *= slot.alpha == null ? 1 : slot.alpha;

    if (alreadyFlipped && !on) {
      // 本轮已翻过的槽位保持翻开并轻压暗标记，抽到的均为普卡静态图，不可重复再选
      paintParallaxOrFace(-cw / 2, -ch / 2, cw, ch, 14, role, 0, 0, {
        scale: slot.scale,
        border: theme.gold,
        borderWidth: 1.4,
        emojiSize: 62,
        nameSize: 22,
        taglineSize: 11,
        tier: fusion.TIER_PLAIN,
      }, "ring");
      fillRound(-cw / 2, -ch / 2, cw, ch, 14, "rgba(14,18,28,0.22)");
      if (cw >= 56) {
        var tagW = 32, tagH = 16;
        fillRound(cw / 2 - tagW - 6, -ch / 2 + 6, tagW, tagH, 8, "rgba(18,22,32,0.72)");
        draw.text("已翻", cw / 2 - tagW / 2 - 6, -ch / 2 + 17.5, {
          size: 9,
          weight: "600",
          color: "#f5e3b0",
          align: "center",
        });
      }
    } else if (on) {
      // 过中点才换面，翻开前仍只画卡背；翻开后一律静态普卡图。
      var p = flipOf(state, role.id);
      var side = Math.sin(p * Math.PI);
      var k = Math.max(0.015, Math.abs(Math.cos(p * Math.PI)));
      var pop = reduced ? 1 : 1 + side * side * 0.035;
      c.save();
      c.scale(k, pop);
      if (p < 0.5) {
        cardBack(-cw / 2, -ch / 2, cw, ch, 14, s, 1);
      } else {
        paintParallaxOrFace(-cw / 2, -ch / 2, cw, ch, 14, role, 0, 0, {
          scale: slot.scale,
          border: theme.gold,
          borderWidth: 2,
          emojiSize: 62,
          nameSize: 22,
          taglineSize: 11,
          tier: fusion.TIER_PLAIN,
        }, "ring");
      }
      if (!reduced && side > 1e-4) {
        // 侧对镜头时压暗，像有厚度的牌转过去；遮罩只盖当前卡片。
        var left = -cw / 2, right = cw / 2, upper = -ch / 2, lower = ch / 2;
        var radius = Math.min(14, cw / 2, ch / 2);
        c.beginPath();
        c.moveTo(left + radius, upper);
        c.lineTo(right - radius, upper);
        c.quadraticCurveTo(right, upper, right, upper + radius);
        c.lineTo(right, lower - radius);
        c.quadraticCurveTo(right, lower, right - radius, lower);
        c.lineTo(left + radius, lower);
        c.quadraticCurveTo(left, lower, left, lower - radius);
        c.lineTo(left, upper + radius);
        c.quadraticCurveTo(left, upper, left + radius, upper);
        c.closePath();
        c.fillStyle = "rgba(12,18,30," + (0.22 * side * side) + ")";
        c.fill();
      }
      c.restore();
      if (!reduced && side > 0.05) {
        // 不随横向压缩变细，侧向保留一条克制的薄边。
        c.save();
        c.strokeStyle = "rgba(255,239,205," + (0.18 * Math.pow(side, 8)) + ")";
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(0, -ch * pop * 0.43);
        c.lineTo(0, ch * pop * 0.43);
        c.stroke();
        c.restore();
      }
      var pickedAt = state.pickedAt && state.pickedAt[role.id];
      if (pickedAt) {
        effects.burst({ x: -cw / 2, y: -ch / 2, w: cw, h: ch },
          animation.progress(pickedAt + pack.FLIP_MS / 2, 660),
          role.accent || theme.gold, slot.i + 1, 10);
      }
    } else {
      cardBack(-cw / 2, -ch / 2, cw, ch, 14, s, 1);
    }
    c.restore();

  }

  var adExhaustedRingFlag = Boolean(rawRingQ && isAdExhausted(rawRingQ, state && state.drawsToday));
  var showAdBtn = Boolean(rawRingQ && !adExhaustedRingFlag && canWatchAd(rawRingQ, state && state.drawsToday));
  var adExhaustedRing = Boolean(q && (adExhaustedRingFlag || !showAdBtn));
  var showFinishBtn = Boolean(q && drawnCount > 0);
  var hasActionBar = showAdBtn || showFinishBtn || adExhaustedRing;
  var actionBtnH = 34;
  var actionBtnY = layout.contentBottom(vp) - actionBtnH - 8;

  // 拖动提示：环下方一对箭头，暗示「可以左右拨」。
  // 要排在正前方那张的下边缘之外 —— 那张牌的最低点比环心低 ry + cardH/2。
  // 注意：这里只显示「第 N / 9 张」位置，不显示正前方那张的人物名；
  // 抽卡是盲抽，名字要等点开翻面之后才揭晓，提前露名就剧透了。
  var maxHintY = hasActionBar ? actionBtnY - 14 : layout.contentBottom(vp) - 36;
  var hintY = Math.min(top + pack.RING.cyOff + pack.RING.ry + pack.RING.cardH / 2 + 26, maxHintY);
  var front = list[list.length - 1];
  var frontRole = front && state.offer[front.i];
  if (frontRole) {
    // A short viewport keeps the caption readable above navigation without moving the ring.
    if (hintY < front.y + front.h * front.scale / 2 + 18) {
      fillRound(PAD, hintY - 21, layout.innerW(), 48, 12, theme.bg);
    }
    draw.text("第 " + (front.i + 1) + " / " + state.offer.length + " 张", W / 2, hintY, {
      size: 12, weight: "500", color: theme.muted, align: "center",
    });
  }
  var chevY = hintY - 3.5;
  c.save();
  c.globalAlpha *= 0.56;
  c.strokeStyle = theme.muted;
  c.lineWidth = 1.25;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.beginPath();
  c.moveTo(W / 2 - 48, chevY - 3.5);
  c.lineTo(W / 2 - 53, chevY);
  c.lineTo(W / 2 - 48, chevY + 3.5);
  c.moveTo(W / 2 + 48, chevY - 3.5);
  c.lineTo(W / 2 + 53, chevY);
  c.lineTo(W / 2 + 48, chevY + 3.5);
  c.stroke();
  c.restore();

  if (hasActionBar) {
    // #46/#55 主次恒定不倒置 + 稳定主标签 + 计数 badge 角标：主按钮「继续翻」/「看视频再翻」，离开恒为「看今日」不随状态改字
    var hasRemainingRing = Boolean(q && q.remaining > 0);
    var pressedId = state && state.pressedZoneId;
    var gap = 12;
    var priW = 160, secW = 116;
    var startX = (W - priW - secW - gap) / 2;
    if (hasRemainingRing) {
      paintActionPill(startX, actionBtnY, priW, actionBtnH, "继续翻", theme.buttonVariant("ring-continue"), 1, pressedId === "ring-continue", "剩" + q.remaining);
      zones.push({ id: "ring-continue", roleId: frontRole ? frontRole.id : "", index: front ? front.i : -1, rect: { x: startX, y: actionBtnY, w: priW, h: actionBtnH }, radius: actionBtnH / 2 });
      if (adExhaustedRing) {
        var adWDis = 122, adHDis = 28, adXDis = W - 18 - adWDis, adYDis = top + 30;
        paintActionPill(adXDis, adYDis, adWDis, adHDis, "今日视频已用完", "disabled", 0.94, false);
      } else if (showAdBtn) {
        var adW2 = 104, adH2 = 26, adX2 = W - 18 - adW2, adY2 = top + 30;
        var ringAdBusy = Boolean(state && (state.adBusy || state.adMock));
        var ringAdTxt = state && state.adMock ? "模拟播放中…" : (state && state.adBusy ? "视频加载中…" : "看视频得机会");
        paintActionPill(adX2, adY2, adW2, adH2, ringAdTxt, ringAdBusy ? "disabled" : theme.buttonVariant("watch-ad"), 0.95, !ringAdBusy && pressedId === "watch-ad");
        if (!ringAdBusy) {
          zones.push({ id: "watch-ad", rect: { x: adX2, y: adY2, w: adW2, h: adH2 }, radius: adH2 / 2 });
        }
      }
      if (showFinishBtn) {
        paintActionPill(startX + priW + gap, actionBtnY, secW, actionBtnH, "看今日", theme.buttonVariant("ring-finish"), 1, pressedId === "finish-draw");
        zones.push({ id: "finish-draw", rect: { x: startX + priW + gap, y: actionBtnY, w: secW, h: actionBtnH }, radius: actionBtnH / 2 });
      }
    } else if (adExhaustedRing) {
      // #101/#116 视频次数用完：硬编码显示灰置「今日视频已用完」、不挂 watch-ad zone，绝不显示「看视频再翻」
      if (showFinishBtn) {
        var finPriW = 148, disSecW = 136;
        var disStartX = (W - finPriW - disSecW - gap) / 2;
        paintActionPill(disStartX, actionBtnY, finPriW, actionBtnH, "看今日", theme.buttonVariant("ring-continue"), 1, pressedId === "finish-draw");
        zones.push({ id: "finish-draw", rect: { x: disStartX, y: actionBtnY, w: finPriW, h: actionBtnH }, radius: actionBtnH / 2 });
        paintActionPill(disStartX + finPriW + gap, actionBtnY, disSecW, actionBtnH, "今日视频已用完", "disabled", 0.94, false);
      } else {
        var dw = 180, dx = (W - dw) / 2;
        paintActionPill(dx, actionBtnY, dw, actionBtnH, "今日视频已用完", "disabled", 0.94, false);
      }
    } else if (showAdBtn) {
      var ringAdBusy2 = Boolean(state && (state.adBusy || state.adMock));
      var adLabel = state && state.adMock ? "模拟播放中…" : (state && state.adBusy ? "视频加载中…" : "看视频得机会");
      paintActionPill(startX, actionBtnY, priW, actionBtnH, adLabel, ringAdBusy2 ? "disabled" : theme.buttonVariant("ring-watch-ad"), 1, !ringAdBusy2 && pressedId === "watch-ad");
      if (!ringAdBusy2) {
        zones.push({ id: "watch-ad", rect: { x: startX, y: actionBtnY, w: priW, h: actionBtnH }, radius: actionBtnH / 2 });
      }
      if (showFinishBtn) {
        paintActionPill(startX + priW + gap, actionBtnY, secW, actionBtnH, "看今日", theme.buttonVariant("ring-finish"), 1, pressedId === "finish-draw");
        zones.push({ id: "finish-draw", rect: { x: startX + priW + gap, y: actionBtnY, w: secW, h: actionBtnH }, radius: actionBtnH / 2 });
      }
    } else if (showFinishBtn) {
      var fw = 160, fx = (W - fw) / 2;
      paintActionPill(fx, actionBtnY, fw, actionBtnH, "看今日", theme.buttonVariant("ring-continue"), 1, pressedId === "finish-draw");
      zones.push({ id: "finish-draw", rect: { x: fx, y: actionBtnY, w: fw, h: actionBtnH }, radius: actionBtnH / 2 });
    }
  }
  return { zones: zones, contentH: layout.packContentH(vp), ring: list };
}

// TOP_POSE_BEGIN
/** 飞起姿态：位置与尺寸共用 outCubic 进度，叠一条抬升弧线，终点精确。 */
function topPose(start, dst, targetTop, at, time, reduced) {
  if (time == null) time = now();
  var p = Math.max(0, Math.min(1, (time - at) / pack.TOP_MS));
  var u = 1 - Math.pow(1 - p, 3);
  var endX = dst.x + dst.w / 2;
  var endY = targetTop + dst.y + dst.h / 2;
  var dx = endX - start.x;
  var dy = endY - start.y;
  // 目标在上方时限制弧高，保证 y 不越过落点再返回。
  var height = reduced ? 0 : Math.min(28, Math.abs(dy) * 0.24);
  var lift = 4 * u * (1 - u) * height;
  var tilt = reduced ? 0 :
    (dx < 0 ? -1 : dx > 0 ? 1 : 0) * 0.025 * Math.sin(Math.PI * u);
  // 明确返回精确终值，避免 sin(π) 和插值舍入残差。
  if (p >= 1) return { x: endX, y: endY, w: dst.w, h: dst.h, tilt: 0 };
  var startW = start.w * start.scale * start.wscale;
  var startH = start.h * start.scale;
  return {
    x: start.x + dx * u,
    y: start.y + dy * u - lift,
    w: startW + (dst.w - startW) * u,
    h: startH + (dst.h - startH) * u,
    tilt: tilt,
  };
}
// TOP_POSE_END

var revealTargetScratch = { available: 0, cx: W / 2, cy: 0, w: 0, h: 0 };
var topDstScratch = { x: 0, y: 0, w: 0, h: 0 };

/** 翻卡飞行终点与揭晓聚焦共用同一中央几何，保证单向飞向中央并持续放大。 */
function revealLayout(vp, top) {
  var available = layout.packContentH(vp);
  // #211：先给标题、两行副标题和固定按钮留足空间，再计算卡高。
  // 矮屏不能强保 150 高，否则文字即使上移也会撞进按钮。
  var topReserve = 32, bottomReserve = 156;
  var height = Math.min(348, available * 0.65, Math.max(24, available - topReserve - bottomReserve));
  var cy = top + Math.max(topReserve + height / 2,
    Math.min(available * 0.42, available - bottomReserve - height / 2));
  var width = height * 2 / 3;
  revealTargetScratch.available = available;
  revealTargetScratch.cx = W / 2;
  revealTargetScratch.cy = cy;
  revealTargetScratch.w = width;
  revealTargetScratch.h = height;
  return revealTargetScratch;
}

/** 单张飞起：翻开的牌单向飞向中央并放大，其余 8 张柔退淡出，随后自动确认。 */
function renderTop(vp, state, anim) {
  // 翻面完成之前继续画整个环，不能把等待时间画成一张静止的卡背。
  if (now() < anim.at) return renderRing(vp, state, anim);
  var top = layout.packContentTop(vp);
  var c = draw.getCtx();
  var s = pack.seriesOf(anim.series);
  var picked = pickedRolesOf(state);
  var pickedIds = state.picked || [];
  // 冻结起飞位置，飞行过程中不再跟随环的漂浮重新算起点。
  var list = ringOf(state, top, anim.at);
  var from = {};
  var pickedSlot = null;
  for (var li = 0; li < list.length; li++) {
    var slotRole = state.offer[list[li].i];
    if (slotRole && isPickedSlot(state, list[li].i, slotRole)) pickedSlot = list[li];
    if (slotRole) from[slotRole.id] = list[li];
  }
  var flightTime = now();
  var reduced = packMotion.reduced();
  var target = revealLayout(vp, top);

  // 其余 8 张平滑淡出并轻退，不再同帧瞬间消失。
  var othersOut = animation.easing.outCubic(animation.progress(anim.at, pack.TOP_MS * 0.55, flightTime));
  if (othersOut < 0.998) {
    var scaleDown = reduced ? 1 : 1 - 0.08 * othersOut;
    var baseAlpha = c.globalAlpha;
    for (var oi = 0; oi < list.length; oi++) {
      var oslot = list[oi];
      var orole = state.offer[oslot.i];
      if (!orole || isPickedSlot(state, oslot.i, orole)) continue;
      var oAlpha = (oslot.alpha == null ? 1 : oslot.alpha) * (1 - othersOut);
      if (oAlpha <= 0.002) continue;
      var ocw = oslot.w * oslot.scale * oslot.wscale;
      var och = oslot.h * oslot.scale;
      var ox = reduced ? 0 : (oslot.x - W / 2) * 0.10 * othersOut;
      var oy = reduced ? 0 : 12 * othersOut;
      c.save();
      c.translate(oslot.x + ox, oslot.y + oy);
      if (scaleDown !== 1) c.scale(scaleDown, scaleDown);
      c.globalAlpha = baseAlpha * oAlpha;
      cardBack(-ocw / 2, -och / 2, ocw, och, 14, s, 1);
      c.restore();
    }
  }

  // 「就这张了」随卡牌升起渐入，临近落定淡出，顺滑交接揭晓页标题。
  var labelIn = animation.tween(0, 1, anim.at + 40, 180, "outCubic", flightTime);
  var labelOut = animation.tween(1, 0, anim.at + pack.TOP_MS - 140, 140, "inOutCubic", flightTime);
  var labelAlpha = labelIn * labelOut;
  if (labelAlpha > 0.01) {
    var labelY = Math.max(top + 14, target.cy - target.h / 2 - 22);
    draw.text("就这张了", W / 2, labelY, {
      size: 12, color: theme.muted, align: "center", alpha: labelAlpha,
    });
  }

  // 目标落位在中央揭晓位（0.90 倍），交接揭晓时以庆祝弹性节奏放大至 1.00，全程居中放大不折返。
  var dstW = target.w * 0.90;
  var dstH = target.h * 0.90;
  topDstScratch.x = target.cx - dstW / 2;
  topDstScratch.y = (target.cy - top) - dstH / 2;
  topDstScratch.w = dstW;
  topDstScratch.h = dstH;

  for (var pi = 0; pi < picked.length; pi++) {
    var role = picked[pi];
    var start = (pi === 0 && pickedSlot) || from[role.id] || { x: W / 2, y: top + 220, w: pack.RING.cardW, h: pack.RING.cardH, scale: 0.9, wscale: 1 };
    var pose = topPose(start, topDstScratch, top, anim.at, flightTime, reduced);
    var accent = role.accent || theme.gold;
    c.save();
    c.translate(pose.x, pose.y);
    if (pose.tilt) c.rotate(pose.tilt);
    c.scale(pose.w / target.w, pose.h / target.h);
    var topP = animation.progress(anim.at, pack.TOP_MS, flightTime);
    var topNx = reduced ? 0 : Math.max(-0.7, Math.min(0.7, (pose.tilt || 0) * 20));
    var topNy = reduced ? 0 : -Math.sin(Math.PI * topP) * 0.28;
    // #47 飞起阶段即同庆祝：粉金光线粒子与卡面同变换，首次揭晓不 plain 小卡
    if (typeof effects.revealCelebrate === "function") {
      effects.revealCelebrate({ x: -target.w / 2, y: -target.h / 2, w: target.w, h: target.h, r: 16 }, Math.min(0.85, topP * 0.85), accent, reduced);
    }
    effects.burst({ x: -target.w / 2, y: -target.h / 2, w: target.w, h: target.h }, topP, accent, (role.id || "").length + 1, 18);
    paintParallaxOrFace(-target.w / 2, -target.h / 2, target.w, target.h, 16, role, 0, 0, {
      emojiSize: 64, nameSize: 24, taglineSize: 11, border: theme.frame, borderWidth: 1, tier: fusion.TIER_PLAIN,
    }, "top");
    c.restore();
  }
  return { zones: [], contentH: layout.pickContentH(), done: animation.progress(anim.at, pack.TOP_MS) >= 1 };
}

/* ---------------- 阶段五：落定揭晓 ---------------- */

function splitCenteredLines(text, maxW, size, maxLines) {
  var str = String(text || "");
  if (!str) return [];
  var measure = typeof draw.measure === "function"
    ? function (s) { return draw.measure(s, size); }
    : function (s) { return Array.from(s).length * size; };
  var glyphs = Array.from(str);
  var lines = [];
  var line = "";
  for (var i = 0; i < glyphs.length; i++) {
    var ch = glyphs[i];
    if (ch === "\n") { lines.push(line); line = ""; continue; }
    if (line && measure(line + ch) > maxW) {
      if (/[，。、；：！？）》】」』]/.test(ch)) {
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
  if (line) lines.push(line);
  if (maxLines && lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
  }
  return lines;
}

// #171 只认可真实立绘。等待时停留卡背，图到后才启动这一张完整的翻面时钟。
// app 在自动结束判定前也调用，避免单张弱网时被计时器跳过。
function prepareReveal(state) {
  var anim = state && state.anim;
  if (!anim || anim.kind !== "reveal" || !anim.extracted || !state.draw || !state.draw.role) return true;
  var id = state.draw.role.id;
  assets.preloadRole(id);
  if (!assets.peekRole(id)) {
    revealArtWait.add(anim);
    return false;
  }
  if (revealArtWait.has(anim)) {
    anim.at = now();
    revealArtWait.delete(anim);
  }
  return true;
}

function renderRevealWaiting(vp, state, anim) {
  var top = layout.packContentTop(vp), target = revealLayout(vp, top);
  var source = pack.tearRect(top, vp), series = pack.seriesOf(anim.series);
  var count = Math.max(1, Math.min(packFlow.PACK_COUNT, state.drawCount || anim.count || 1));
  paintPackStage(vp);
  for (var i = count - 1; i >= 0; i--) {
    var frame = packFlow.sampleSlide(extractedCardScratch, i, count, 1, source, undefined, top + 6);
    cardBack(frame.x, frame.y, frame.w, frame.h, 12, series, 1);
  }
  var failed = assets.roleState(state.draw.role.id) === "failed";
  var y = target.cy + target.h / 2 + 25;
  draw.text(failed ? "卡面加载失败" : "卡面加载中…", W / 2, y,
    {size: 13, color: theme.muted, align: "center"});
  var zones = [];
  if (failed) {
    var rect = {x: W / 2 - 68, y: y + 18, w: 136, h: 38};
    paintActionPill(rect.x, rect.y, rect.w, rect.h, "重试加载", "primary", 1, state.pressedZoneId === "reveal-art-retry", "", false);
    zones.push({id: "reveal-art-retry", rect: rect, radius: 19});
  }
  return {zones: zones, contentH: target.available};
}

function renderReveal(vp, state, anim) {
  if (!prepareReveal(state)) return renderRevealWaiting(vp, state, anim);
  var c = draw.getCtx();
  var role = state.draw.role;
  var top = layout.packContentTop(vp);
  var target = revealLayout(vp, top);
  var available = target.available;
  var width = target.w;
  var height = target.h;
  var reduced = packMotion.reduced();
  // 单调平滑缩放（无 outBack 过冲回弹），与全部光效共用同一中心变换，杜绝首次揭晓光效错位或残影
  var cardScale = animation.tween(0.90, 1, anim.at, pack.REVEAL_FOCUS_MS, "outCubic");
  var x = target.cx;
  var y = target.cy + (reduced ? 0 : animation.tween(28, 0, anim.at, pack.REVEAL_FOCUS_MS, "outCubic"));
  var w = width * cardScale;
  var h = height * cardScale;
  var elapsed = Math.max(0, now() - anim.at);
  var turn = anim.extracted ? packFlow.extractionTurn(elapsed, extractionTurnScratch, reduced) : null;
  var source = turn ? pack.tearRect(top, vp) : null;
  var slideCount = Math.max(1, Math.min(packFlow.PACK_COUNT, state.drawCount || anim.count || 1));
  var series = turn ? pack.seriesOf(anim.series) : null;
  if (turn) {
    var back = packFlow.sampleSlide(extractedCardScratch, 0, slideCount, 1, source, undefined, top + 6);
    var settle = animation.progress(anim.at, 260);
    settle = settle * settle * (3 - 2 * settle);
    w = back.w + (width - back.w) * settle;
    h = back.h + (height - back.h) * settle;
    x = back.x + back.w / 2 + (target.cx - back.x - back.w / 2) * settle;
    y = back.y + back.h / 2 + (target.cy - back.y - back.h / 2) * settle;
    cardScale = w / width;
  }
  var rawRevQ = state && state.quota;
  var normRevQ = rawRevQ && typeof layout.normalizeQuota === "function"
    ? layout.normalizeQuota(rawRevQ, state && state.drawsToday)
    : rawRevQ;
  var moreRemaining = 0; // 揭晓后去今日，剩余机会回抽卡页再开（无环、无继续翻）
  var revealCount = state.revealDraws && state.revealDraws.length || 1;
  var hasNext = (state.revealIndex || 0) + 1 < revealCount;
  var continueLabel = hasNext ? "下一张" : (revealCount > 1 ? "查看本次收获" : "去今日");
  // 单包尾段与今日页交叉淡出；多包逐张等点击，最后一张也保持可见直到确认。
  var fade = revealCount > 1 || moreRemaining > 0
    ? 1
    : animation.tween(1, 0, anim.at + pack.REVEAL_MS - 180, 180, "inOutCubic");
  // 抽出时先看到正面再揭晓名字，等卡片移出眉标区域才显示眉标。
  var titleAt = anim.at + (turn ? packFlow.EXTRACTION_TURN_MS / 2 : 40);
  var titleIn = animation.tween(0, 1, titleAt, 220, "outCubic");
  var kickerIn = turn ? animation.tween(0, 1, anim.at + packFlow.EXTRACTION_TURN_MS, 160, "outCubic") : titleIn;
  var rect = { x: x - w / 2, y: y - h / 2, w: w, h: h, r: 16 * cardScale };
  var localRect = { x: -width / 2, y: -height / 2, w: width, h: height, r: 16 };
  var accent = role.accent || theme.gold;
  var roleId = role && role.id ? role.id : "";
  if (roleId !== revealRoleId || (anim.at || 0) !== revealAnimAt) {
    revealRoleId = roleId;
    revealAnimAt = anim.at || 0;
    revealDragging = false;
    parallaxCard.reset(revealPose);
  }
  revealLastRect = rect;
  // 抽卡揭晓展示的是刚抽到的普卡（静态），即使已拥有特效也不在揭晓时冒充特效或启用视差
  var allowRevealParallax = fusion.shouldUseParallax(role, fusion.TIER_PLAIN, "reveal");
  parallaxCard.update(revealPose, now(), allowRevealParallax, reduced);

  c.save();
  c.beginPath();
  c.rect(0, top, W, available);
  c.clip();
  c.globalAlpha *= fade;
  paintPackStage(vp);
  if (turn && turn.stackAlpha > 0) {
    for (var i = slideCount - 1; i > 0; i--) {
      var frame = packFlow.sampleSlide(extractedCardScratch, i, slideCount, 1, source, undefined, top + 6);
      cardBack(frame.x, frame.y, frame.w, frame.h, 12, series, turn.stackAlpha);
    }
  }
  var revealLayers = allowRevealParallax ? parallaxCard.layersFor(role) : null;
  var revealP = animation.progress(anim.at, pack.REVEAL_MS);
  // 统一居中变换：单次庆祝光晕 + 卡面（含 PAG）+ 单次扫光，克制聚焦卡面
  c.save();
  c.translate(x, y);
  // 在撕包末帧的真实尺寸下画背面，连内描边、圆角也沿用同一尺度。
  if (turn && (reduced ? turn.faceAlpha < 1 : !turn.front && turn.faceAlpha > .001)) {
    c.save();
    c.scale(turn.width, 1);
    cardBack(-w / 2, -h / 2, w, h, 12, series, reduced ? 1 : turn.faceAlpha);
    c.restore();
  }
  c.scale(cardScale, h / height);
  if ((!turn || turn.celebrateAlpha > 0) && typeof effects.revealCelebrate === "function") {
    c.save();
    c.globalAlpha *= turn ? turn.celebrateAlpha : 1;
    var shadowRect = turn && turn.width < 1
      ? { x: localRect.x * turn.width, y: localRect.y, w: width * turn.width, h: height, r: 16 }
      : localRect;
    effects.revealCelebrate(shadowRect, revealP, accent, reduced);
    c.restore();
  }
  if (turn && turn.edgeAlpha > 0) {
    // Rounded paper edge survives the crossing while both faces have zero width.
    var edgeW = 1.5 / cardScale;
    c.save();
    c.globalAlpha *= turn.edgeAlpha;
    draw.roundRect(-edgeW / 2, localRect.y + 1, edgeW, height - 2, edgeW / 2);
    c.fillStyle = "#8d805e";
    c.fill();
    c.restore();
  }
  if (!turn || (turn.front && turn.faceAlpha > 0.001)) {
    c.save();
    if (turn) {
      c.scale(turn.width, 1);
      c.globalAlpha *= turn.faceAlpha;
    }
    // paint 在正面第一次可见时锁定渲染器，卡背阶段仍可预载 PAG。
    // 抽出翻面直接画已确认就绪的原画，避免预先烘焙的 PAG 占位图冒充正面。
    var pagPainted = revealLayers || anim.extracted ? false : pagReveal.paint(c, anim, role, { x: 0, y: 0, w: width, h: height }, revealP);
    if (!pagPainted) {
      paintParallaxOrFace(localRect.x, localRect.y, width, height, 16, role, 0, 0, {
        emojiSize: 64, nameSize: 24, taglineSize: 11, border: "rgba(238,200,112,0.72)", borderWidth: 1.5,
        tier: fusion.TIER_PLAIN,
      }, "reveal");
    }
    effects.sweep(localRect, animation.progress(anim.at + 100, 460));
    c.restore();
    // 下一张只接受已经完整画出正面的这一张；同角色重复抽取也按 draw 区分。
    if (!turn || elapsed >= packFlow.EXTRACTION_TURN_MS) {
      revealFrontAnim = anim;
      revealFrontDraw = state.draw;
    }
  }
  c.restore();

  // 安静眉标（无冗余星饰）
  var kickerY = Math.max(top + 16, target.cy - height / 2 - 14);
  draw.text(revealCount > 1 ? ("第 " + ((state.revealIndex || 0) + 1) + " / " + revealCount + " 张") : "今日揭晓", W / 2, kickerY, {
    size: 12, weight: "500", color: theme.muted, align: "center",
    alpha: fade * kickerIn * 0.92,
  });

  var qRev = state && state.quota;
  var adExhaustedRevealFlag = Boolean(qRev && isAdExhausted(qRev, state && state.drawsToday));
  var canAdReveal = Boolean(qRev && !adExhaustedRevealFlag && canWatchAd(qRev, state && state.drawsToday));
  var adExhaustedReveal = Boolean(qRev && (adExhaustedRevealFlag || !canAdReveal));
  var revBtnH = 38;
  var revBtnBottomMargin = 14;
  var revActionTop = top + available - revBtnH - revBtnBottomMargin;

  var cardBottom = y + h / 2;
  var revealQuote = roleLines.revealOf(role);
  var compactRevealText = Boolean(available < 525);
  var titleGap = compactRevealText ? 20 : 25;
  var qSize = compactRevealText ? 13 : 14;
  var qLineH = compactRevealText ? 17 : 19;
  var qLines = (revealQuote) ? splitCenteredLines(revealQuote, W - PAD * 2 - 28, qSize, 2) : [];
  var qBoxH = qLines.length ? (qLines.length * (compactRevealText ? 18 : 20) + (compactRevealText ? 10 : 12)) : 0;
  var titleY = Math.max(cardBottom + titleGap, top + available * 0.72);
  if (qLines.length) {
    var qStartGap = compactRevealText ? 21 : 25;
    var qBoxOffset = compactRevealText ? 15 : 17;
    var maxTitleY = revActionTop - 6 - qBoxH - (qStartGap - qBoxOffset);
    if (titleY > maxTitleY) {
      titleY = Math.max(cardBottom + 16, maxTitleY);
    }
  }
  // 在浅色舞台上保持角色名的对比度
  draw.text(("今天你是" + role.name), W / 2, titleY, {
    size: compactRevealText ? 19.5 : 21, weight: "600", serif: true, color: theme.text, align: "center",
    alpha: fade * titleIn,
  });
  var quoteBottom = titleY;
  if (qLines.length) {
    var quoteIn = animation.tween(0, 1, titleAt + 50, 220, "outCubic");
    var qStartY = titleY + (compactRevealText ? 21 : 25);
    var qBoxY = qStartY - (compactRevealText ? 15 : 17);
    for (var qi = 0; qi < qLines.length; qi++) {
      draw.text(qLines[qi], W / 2, qStartY + qi * qLineH, {
        size: qSize, color: theme.muted, align: "center",
        alpha: fade * quoteIn * 0.92,
      });
    }
    quoteBottom = qBoxY + qBoxH;
  }

  var zones = [{ id: "reveal", rect: { x: 0, y: top, w: W, h: available } }];
  var actionAlpha = animation.tween(0, 1, anim.at + Math.round(pack.REVEAL_FOCUS_MS * 0.65), 180);
  var pressedId = state && state.pressedZoneId;
  // #238 分享跟随底部行动组，绘制与点击始终使用同一位置。
  var safeRight = Math.max(0, (vp && vp.safeRight) || 0);
  var shareW = 62, shareH = revBtnH;
  var shareRightInset = Math.max(32, safeRight + 24);
  var shareX = Math.max(PAD, W - shareRightInset - shareW);
  var shareY = revActionTop;
  var shareVariant = typeof theme.buttonVariant === "function" ? theme.buttonVariant("share-card") : "ghost";
  var revAdBusy = Boolean(state && (state.adBusy || state.adMock));
  var revAdVar = revAdBusy ? "disabled" : (typeof theme.buttonVariant === "function" ? theme.buttonVariant("watch-ad") : "ghost");
  var revAdLabel = state && state.adMock ? "模拟播放中…" : (state && state.adBusy ? "视频加载中…" : "看视频得机会");
  if (moreRemaining > 0) {
    // #39/#55/#84/#101 按钮层级与标签恒定：主按钮恒为「继续抽」+ 计数 badge 角标；次按钮恒为「看今日」；视频用完时右侧按钮直接为灰置「今日视频已用完」
    var btnH = revBtnH;
    var btnY = Math.min(revActionTop, Math.max(quoteBottom + 8, revActionTop));
    var revPriVar = typeof theme.buttonVariant === "function" ? theme.buttonVariant("reveal-continue") : "primary";
    var revSecVar = typeof theme.buttonVariant === "function" ? theme.buttonVariant("reveal-finish") : "ghost";
    if (adExhaustedReveal) {
      var g3 = 8, priW3 = 116, finW3 = 80, disW3 = 120;
      var sx3 = Math.round((W - priW3 - finW3 - disW3 - g3 * 2) / 2);
      var finX3 = sx3 + priW3 + g3;
      var disX3 = finX3 + finW3 + g3;
      paintActionPill(sx3, btnY, priW3, btnH, "继续抽", revPriVar, actionAlpha, pressedId === "reveal-continue", "剩" + moreRemaining, false);
      paintActionPill(finX3, btnY, finW3, btnH, "看今日", revSecVar, actionAlpha, pressedId === "finish-draw", "", false);
      paintActionPill(disX3, btnY, disW3, btnH, "今日视频已用完", "disabled", actionAlpha * 0.96, false, "", false);
      zones.push({ id: "reveal-continue", rect: { x: sx3, y: btnY, w: priW3, h: btnH }, radius: btnH / 2 });
      zones.push({ id: "finish-draw", rect: { x: finX3, y: btnY, w: finW3, h: btnH }, radius: btnH / 2 });
    } else {
      var btnGap = 12;
      var priW = 152;
      var secW = 116;
      var startX = (W - priW - secW - btnGap) / 2;
      paintActionPill(startX, btnY, priW, btnH, "继续抽", revPriVar, actionAlpha, pressedId === "reveal-continue", "剩" + moreRemaining, false);
      paintActionPill(startX + priW + btnGap, btnY, secW, btnH, "看今日", revSecVar, actionAlpha, pressedId === "finish-draw", "", false);
      zones.push({ id: "reveal-continue", rect: { x: startX, y: btnY, w: priW, h: btnH }, radius: btnH / 2 });
      zones.push({ id: "finish-draw", rect: { x: startX + priW + btnGap, y: btnY, w: secW, h: btnH }, radius: btnH / 2 });
    }
  } else {
    // #64/#71/#84/#89/#101 独立高优先级「点一下，开始今天」按钮：命中区与绘制 rect 100% 严格一致；
    // 视频次数未用完时右侧提供可点 ghost「看视频再翻」，次数用完时右侧按钮直接为灰置「今日视频已用完」（不挂 watch-ad zone、无重复小字）
    var startBtnH = revBtnH;
    var startBtnY = Math.min(revActionTop, Math.max(quoteBottom + 8, revActionTop));
    var startAlpha = animation.tween(0, 1, anim.at + 60, 140);
    var startPriVar = typeof theme.buttonVariant === "function" ? theme.buttonVariant("reveal-continue") : "primary";
    if (adExhaustedReveal && !hasNext) {
      var rGapDis = 8, startWDis = 100, adWDisRev = 116;
      var startXDis = Math.round((W - startWDis - adWDisRev - shareW - rGapDis * 2) / 2);
      var adXDisRev = startXDis + startWDis + rGapDis;
      shareX = adXDisRev + adWDisRev + rGapDis;
      paintActionPill(startXDis, startBtnY, startWDis, startBtnH, continueLabel, startPriVar, startAlpha, pressedId === "reveal-continue", "", false);
      paintActionPill(adXDisRev, startBtnY, adWDisRev, startBtnH, "今日视频已用完", "disabled", startAlpha * 0.96, false, "", false);
      zones.push({
        id: "reveal-continue",
        rect: { x: startXDis, y: startBtnY, w: startWDis, h: startBtnH },
        radius: startBtnH / 2,
      });
    } else if (canAdReveal && !hasNext) {
      var rGapAd = 8, startWAd = 114, adWRev = 100;
      var startXAd = Math.round((W - startWAd - adWRev - shareW - rGapAd * 2) / 2);
      var adXRev = startXAd + startWAd + rGapAd;
      shareX = adXRev + adWRev + rGapAd;
      paintActionPill(startXAd, startBtnY, startWAd, startBtnH, continueLabel, startPriVar, startAlpha, pressedId === "reveal-continue", "", false);
      paintActionPill(adXRev, startBtnY, adWRev, startBtnH, revAdLabel, revAdVar, startAlpha * 0.96, !revAdBusy && pressedId === "watch-ad", "", false);
      zones.push({
        id: "reveal-continue",
        rect: { x: startXAd, y: startBtnY, w: startWAd, h: startBtnH },
        radius: startBtnH / 2,
      });
      if (!revAdBusy) {
        zones.push({
          id: "watch-ad",
          rect: { x: adXRev, y: startBtnY, w: adWRev, h: startBtnH },
          radius: startBtnH / 2,
        });
      }
    } else {
      var startBtnW = 196;
      var startBtnX = Math.round((W - startBtnW - shareW - 10) / 2);
      shareX = startBtnX + startBtnW + 10;
      paintActionPill(startBtnX, startBtnY, startBtnW, startBtnH, continueLabel, startPriVar, startAlpha, pressedId === "reveal-continue", "", false);
      zones.push({
        id: "reveal-continue",
        rect: { x: startBtnX, y: startBtnY, w: startBtnW, h: startBtnH },
        radius: startBtnH / 2,
      });
    }
  }
  paintActionPill(shareX, shareY, shareW, shareH, "分享", shareVariant, actionAlpha, pressedId === "share-card", "", false);
  zones.push({ id: "share-card", role: role, date: (state.draw && state.draw.date) || state.date || "", rect: { x: shareX, y: shareY, w: shareW, h: shareH }, radius: shareH / 2 });
  c.restore();
  return {
    zones: zones,
    contentH: available,
  };
}

/* ---------------- 入口 ---------------- */

function renderSummary(vp, state) {
  var env=require('./env.js');
  var W=vp.width || layout.W;
  var top = layout.packContentTop(vp), bottom = layout.contentBottom(vp);
  var batch = state.revealSummaryDraws || [];
  var count = batch.length, tiny = bottom-top < 320;
  paintPackStage(vp);
  draw.text("本次收获", W / 2, top + (tiny ? 24 : 32), {size: 24, weight: "600", serif: true, color: theme.text, align: "center"});
  draw.text("共 " + count + " 张 · 已加入图鉴", W / 2, top + (tiny ? 49 : 60), {size: 12, color: theme.muted, align: "center"});
  var wide=W>=env.WIDE_LAYOUT_MIN_WIDTH;
  var cols = wide ? Math.max(1,Math.min(count,4)) : count <= 3 && bottom-top < 430 ? Math.max(1,count) : count > 2 ? 2 : 1;
  var rows = Math.ceil(count / cols);
  var cellW = Math.min(wide ? 340 : W-PAD*2, (W - PAD * 2) / cols);
  var gridTop = top + (tiny ? 70 : 84), gridBottom = bottom - 72;
  var availableCellH = Math.max(0, (gridBottom - gridTop) / Math.max(1, rows));
  var cardW = Math.max(24, Math.min(cellW - 16, (availableCellH - 55) * 2 / 3));
  var cardH = cardW * 1.5;
  // #212：按卡片实际高度排行，不在整屏高度的空单元格中垂直居中。
  var cellH = rows>1 ? availableCellH : cardH + 55;
  var groupH = rows * cellH + 66;
  if (count === 1) gridTop += Math.max(0, (bottom - gridTop - groupH) / 2);
  var zones = [];
  for (var i = 0; i < count; i++) {
    var item = batch[i], role = item.role, col = i % cols, row = Math.floor(i / cols);
    var rowCount=Math.min(cols,count-row*cols);
    var cx = (W - cellW * rowCount) / 2 + cellW * (col + .5);
    var y = gridTop + row * cellH + 8;
    paintParallaxOrFace(cx - cardW / 2, y, cardW, cardH, 8, role, 0, 0, {tier: 1, nameSize: 12, tagline: false}, "reveal");
    zones.push({id: "summary-card", card: Object.assign({}, role, {owned: true}),
      drawIndex: i, rect: {x: cx - cardW / 2, y: y, w: cardW, h: Math.min(cardH + 44, gridBottom - y)}, radius: 8});
    var lines = splitCenteredLines(role.name, cellW - 8, 11, 3);
    for (var n = 0; n < lines.length; n++) draw.text(lines[n], cx, y + cardH + 17 + n * 14, {size: 11, color: theme.text, align: "center"});
    draw.text('图鉴 '+String(require('./catalog.js').numberOf(role)).padStart(2, "0"), cx, y - 7, {size: 9, color: theme.muted, align: "center"});
  }
  var button = {x: (W - 180) / 2, y: Math.min(bottom - 52, gridTop + rows * cellH + 12), w: 180, h: 42};
  paintActionPill(button.x, button.y, button.w, button.h, "去今日", "primary", 1, state.pressedZoneId === "finish-draw");
  zones.push({id: "finish-draw", rect: button, radius: 21});
  return {zones: zones, contentH: bottom - top};
}

var packStagePaint = { ctx: null, top: 0, bottom: 0, paper: null, light: null };
function paintPackStage(vp, isolated) {
  var W=vp.width || layout.W;
  var c = draw.getCtx(), top = layout.packContentTop(vp), bottom = layout.contentBottom(vp);
  if (packStagePaint.ctx !== c || packStagePaint.width !== W || packStagePaint.top !== top || packStagePaint.bottom !== bottom || packStagePaint.isolated !== isolated) {
    packStagePaint.width=W;
    packStagePaint.ctx = c; packStagePaint.top = top; packStagePaint.bottom = bottom; packStagePaint.isolated = isolated;
    var paper = c.createLinearGradient(0, top, 0, bottom);
    paper.addColorStop(0, "#fffdf9"); paper.addColorStop(.56, isolated ? "#f4f7f4" : "#e6f0ed"); paper.addColorStop(1, "#fffdfa");
    packStagePaint.paper = paper;
    var cy = top + (bottom - top) * .45;
    var light = c.createRadialGradient(W / 2, cy, 0, W / 2, cy, Math.max(1, (bottom - top) * .53));
    light.addColorStop(0, "rgba(255,252,235,.72)"); light.addColorStop(1, "rgba(255,252,235,0)");
    packStagePaint.light = light;
  }
  c.save();
  c.fillStyle = packStagePaint.paper; c.fillRect(0, top, W, bottom - top);
  c.fillStyle = packStagePaint.light; c.fillRect(0, top, W, bottom - top);
  c.restore();
}

/** 按阶段画，返回 { zones, contentH, done } */
function render(vp, state) {
  W = vp.width || layout.W;
  var anim = state.anim || {};
  var kind = anim.kind || "pack";
  if (kind === "summary") return renderSummary(vp, state);
  if (kind === "packPick" || kind === "opening" || kind === "tear" || kind === "tearFinish") paintPackStage(vp, kind === "packPick");
  if (kind === "reveal" && state.draw) return renderReveal(vp, state, anim);
  if (kind === "packPick") return renderPackPick(vp, state);
  if (kind === "opening") return renderOpening(vp, state, anim);
  if (kind === "tear") return renderTear(vp, state, anim);
  if (kind === "tearFinish") return renderTearFinish(vp, state, anim);
  // 抽卡页保留：额度用完（offer 为空）也画选包页 + 看视频入口；无翻牌环入口
  return renderSeriesPick(vp, state);
}

/** 过场还在动吗（需要连续出帧） */
function busy(state) {
  var anim = state.anim || {};
  if (anim.kind === "packPick") return !state.pack3dActive && state.tab === "today" && !state.adBusy && !state.adMock && !state.shifting &&
    (!state.quota || state.quota.remaining > 0) &&
    !(state.packCarousel && state.packCarousel.auto && packMotion.reduced()) && packFlow.carouselBusy(state.packCarousel, now());
  if (anim.kind === "opening") return since(anim) < pack.OPEN_MS;
  if (anim.kind === "tear") {
    if (anim.flipAt && now() - anim.flipAt < pack.PACK_FLIP_MS) return true;
    if (packMotion.busy(anim.series)) return true;
    // 撕开等玩家划；但撕通之后那条纸还在翻落飘走，这一段要连着出帧
    return Boolean(anim.doneAt) && now() - anim.doneAt < Math.max(pack.TEAR_FINISH_MS, TEAR_STRIP_FLY_MS);
  }
  if (anim.kind === "tearFinish") return now() - anim.doneAt < Math.max(anim.finishMs || 0, TEAR_STRIP_FLY_MS);
  if (anim.kind === "reveal") {
    if (anim.extracted && state.draw && !assets.peekRole(state.draw.role.id)) return false;
    return since(anim) < pack.REVEAL_MS || revealParallax.busy();
  }
  if (anim.kind === "ring") {
    // 滑行中或翻牌/微粒动画中才出帧；静止即停帧（零 RAF 空转）。
    if (state.ringMotion && state.ringMotion.sliding) return true;
    var pickedAt = state.pickedAt || {};
    var t = now();
    var flipEnd = Math.max(pack.FLIP_MS, pack.FLIP_MS / 2 + 660);
    for (var id in pickedAt) {
      if (t - pickedAt[id] < flipEnd) return true;
    }
    return false;
  }
  if (anim.kind === "top") return since(anim) < pack.TOP_MS;
  if (anim.kind === "pack") {
    if (anim.flipAt && now() - anim.flipAt < pack.PACK_FLIP_MS) return true;
    return packMotion.busy();
  }
  return false;
}

/** 环形里点中了哪张槽位（返回 { id, index }，没有就返回 null） */
function hitRingSlot(vp, state, x, y) {
  var anim = state.anim || {};
  if (anim.kind !== "ring" || !state.offer || !state.offer.length) return null;
  var top = layout.packContentTop(vp);
  var list = ringOf(state, top);
  // 命中按绘制顺序的逆序找（近的优先）；不跳过已翻开的牌，确认失败回到环上后可点它重试。
  for (var i = list.length - 1; i >= 0; i--) {
    var slot = list[i];
    var role = state.offer[slot.i];
    if (!role) continue;
    var cw = slot.w * slot.scale;
    var ch = slot.h * slot.scale;
    if (pack.hitCard({ x: slot.x, y: slot.y, rot: 0, w: cw, h: ch, scale: 1, wscale: slot.wscale }, x, y)) {
      return { id: role.id, index: slot.i };
    }
  }
  return null;
}

/** 环形里点中了哪张（没有就返回空） */
function hitRing(vp, state, x, y) {
  var hit = hitRingSlot(vp, state, x, y);
  return hit ? hit.id : "";
}

/** 某张牌现在在屏幕上的中心点（测试和小游戏里都用得上） */
function pointOf(vp, state, roleId) {
  if (!state.offer || !state.offer.length) return null;
  var top = layout.packContentTop(vp);
  var list = ringOf(state, top);
  for (var i = 0; i < list.length; i++) {
    var role = state.offer[list[i].i];
    if (role && role.id === roleId) return { x: list[i].x, y: list[i].y };
  }
  return null;
}

function hover(vp,state,x,y) {
  packMotion.leave();
  if(state.tab==="today" && state.draw && state.anim && state.anim.kind==="reveal") {
    return revealParallax.hover(vp,state,x,y);
  }
  revealParallax.leave();
  if(state.tab!=="today" || (state.draw && !state.inPackFlow) || !state.anim) return false;
  var kind=state.anim.kind,rect,id;
  if(kind==="pack") {
    for(var i=0;i<pack.SERIES.length;i++) {var r=seriesRect(vp,i,now());if(x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h) {rect=r;id=pack.SERIES[i].id;break;}}
  } else if(kind==="tear") {rect=pack.tearRect(layout.packContentTop(vp),vp);id=state.anim.series;}
  if(rect&&x>=rect.x&&x<=rect.x+rect.w&&y>=rect.y&&y<=rect.y+rect.h) packMotion.move(id,x,y,rect);
  return kind==="pack" || kind==="tear";
}
function leave() {
  packMotion.leave();
  revealParallax.leave();
}
function revealReady(state) {
  return Boolean(state && state.anim && state.anim.kind === "reveal" &&
    (!state.anim.extracted || (state.draw && assets.peekRole(state.draw.role.id) &&
      revealFrontAnim === state.anim && revealFrontDraw === state.draw)));
}
function resetMotion() {
  packMotion.reset();
  revealParallax.reset();
}
module.exports = {
  hover:hover,
  leave:leave,
  resetMotion:resetMotion,
  revealParallax:revealParallax,
  revealReady: revealReady,
  prepareReveal: prepareReveal,
  paintPackPickFooter: paintPackPickFooter,
  render: render,
  busy: busy,
  hitRing: hitRing,
  hitRingSlot: hitRingSlot,
  pointOf: pointOf,
  spinOf: spinOf,
  ringMotionReduced: ringMotionReduced,
  tearStripPose: tearStripPose,
  TEAR_STRIP_FLY_MS: TEAR_STRIP_FLY_MS,
  TEAR_SWIPE: pack.TEAR_SWIPE,
  TEAR_FINISH_MS: pack.TEAR_FINISH_MS,
  TOP_MS: pack.TOP_MS,
};
