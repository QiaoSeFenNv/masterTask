/** Collection artwork and detail thumbnails share the same image/fallback path. */
var draw = require("./draw.js");
var theme = require("./theme.js");
var assets = require("./assets.js");
var cardLevel = require("./card-level.js");

var EMPTY_OPTS = {};
var CAPTION_SHADE_STOPS = [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0.82)"]];
var NAME_OPTS = {
  size: 15, weight: "600", serif: true, color: "#ffffff", align: "center",
  // The cached dark caption gradient supplies contrast without a text blur.
};
var TIMES_OPTS = {
  size: 10.5, weight: "500", color: "rgba(255,255,255,0.95)", align: "center",
};

/**
 * 计算角色的「当过天数」（按不同日期去重计数，绝不把同日重复抽卡虚增为多天）。
 * 兼容旧数据：若只有 times、缺少 days/dates，抽过至少 1 次时保守记为 1 天，不虚增。
 */
function daysOf(role) {
  if (!role) return 0;
  var times = Math.max(0, Math.floor(Number(role.times) || 0));
  if (Array.isArray(role.dates)) {
    var seen = Object.create(null);
    var count = 0;
    for (var i = 0; i < role.dates.length; i++) {
      var d = String(role.dates[i] || "").trim();
      if (d && !seen[d]) {
        seen[d] = true;
        count++;
      }
    }
    return times > 0 ? Math.min(count, times) : count;
  }
  if (typeof role.days === "number" && isFinite(role.days) && role.days >= 0) {
    var explicit = Math.floor(role.days);
    return times > 0 ? Math.min(explicit, times) : explicit;
  }
  return times > 0 ? 1 : 0;
}

/** 统一图鉴列表与详情弹层的相遇统计文案：「当过 X 天 · 抽到 Y 次」。 */
function encounterText(role) {
  var times = Math.max(0, Math.floor(Number(role && role.times) || 0));
  var days = daysOf(role);
  if (times > 0) {
    return "当过 " + Math.max(1, days) + " 天 · 抽到 " + times + " 次";
  }
  if (days > 0) {
    return "当过 " + days + " 天";
  }
  return "当过 0 天";
}

function paint(rect, role, opts) {
  if (!role) return false;
  var o = opts || EMPTY_OPTS;
  var artFit = o.fit || (role.id === "athena" ? "cover-top" : "cover");
  // Always draw a complete first frame, even without image APIs or after decoding fails.
  var painted = draw.image(assets.role(role.id), rect.x, rect.y, rect.w, rect.h, rect.r, null, artFit);
  if (!painted) {
    draw.fillGradientRect(rect.x, rect.y, rect.w, rect.h,
      role.gradient || [theme.packTop, theme.packBottom], 150, rect.r);
  }
  if (o.caption !== false) {
    var c = draw.getCtx();
    var shadeTop = rect.h * 0.45;
    c.save();
    draw.roundRect(rect.x, rect.y, rect.w, rect.h, rect.r);
    c.clip();
    c.translate(rect.x, rect.y);
    c.fillStyle = draw.gradient(0, shadeTop, 0, rect.h, CAPTION_SHADE_STOPS);
    c.fillRect(0, shadeTop, rect.w, rect.h - shadeTop);
    c.restore();
    var nameStr = role.name || "";
    var nameOpts = NAME_OPTS;
    if (typeof draw.measure === "function" && draw.measure(nameStr, NAME_OPTS.size, NAME_OPTS.weight, NAME_OPTS.serif) > rect.w - 14) {
      var fitSize = NAME_OPTS.size;
      while (fitSize > 11 && draw.measure(nameStr, fitSize, NAME_OPTS.weight, NAME_OPTS.serif) > rect.w - 14) fitSize -= 1;
      nameOpts = { size: fitSize, weight: NAME_OPTS.weight, serif: NAME_OPTS.serif, color: NAME_OPTS.color, align: NAME_OPTS.align };
    }
    draw.text(nameStr, rect.x + rect.w / 2, rect.y + rect.h - 38, nameOpts);
    draw.text(encounterText(role), rect.x + rect.w / 2, rect.y + rect.h - 18, TIMES_OPTS);
  }
  // 档位严格由合成最高档决定（tier/level），不再由重复次数自动升级
  var tier = 0;
  if (typeof o.tier === "number" && o.tier >= 0) {
    tier = Math.floor(o.tier);
  } else if (typeof role.tier === "number" && role.tier >= 0) {
    tier = Math.floor(role.tier);
  } else if (typeof role.level === "number" && role.level > 0) {
    tier = Math.floor(role.level);
  } else if (role.owned || (role.times || 0) > 0) {
    tier = 1;
  }
  if (tier >= 2) {
    cardLevel.paintBorder(rect.x, rect.y, rect.w, rect.h, rect.r, tier);
  } else {
    draw.strokeRoundRect(rect.x, rect.y, rect.w, rect.h, rect.r, theme.frame, 1);
  }
  if (o.showLevel && tier >= 1) {
    var counts = o.counts || role.fusionCounts || null;
    var stockCount = typeof cardLevel.stockCountFromCounts === "function"
      ? cardLevel.stockCountFromCounts(counts, role.times)
      : (counts ? ((Number(counts.plain) || 0) + (Number(counts.holo) || 0) + (Number(counts.effect) || 0)) : (Number(role.times) || 0));
    var showFullBadges = o.showBadgeCount !== false && rect.w >= 110;
    if (showFullBadges) {
      // #122/#123 展示与库存明确分离：右上「展示：普卡/彩光/特效」跟随展示档位，左上「库存：N」恒为库存总数（与今日缩略图同源）
      cardLevel.paintBadge(rect.x + rect.w - 8, rect.y + 8, tier, 0, {
        align: "right",
        showTimes: false,
        padX: 6,
        label: "展示：" + cardLevel.labelOf(tier),
      });
      if (stockCount > 0 && typeof cardLevel.paintStockBadge === "function") {
        cardLevel.paintStockBadge(rect.x + 8, rect.y + 8, stockCount, { align: "left", padX: 6 });
      }
    } else {
      cardLevel.paintBadge(rect.x + rect.w - 8, rect.y + 8, tier, 0, {
        align: "right",
        showTimes: false,
      });
    }
  }
  return painted;
}

module.exports = { paint: paint, daysOf: daysOf, encounterText: encounterText };
