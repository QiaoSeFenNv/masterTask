/**
 * 卡牌档位视觉与零 shadowBlur 彩光边 / 特效强化边绘制工具。
 * 展示档位统一由合成库存 fusion.tierOf 决定（不再由重复次数自动升级）：
 * - tier 3 -> 特效（强化彩光边 + 光泽折射 + 星芒点缀）
 * - tier 2 -> 彩光（彩光边）
 * - tier 1 -> 普卡
 * - tier 0 -> 未拥有
 * 性能红线：绝不使用大面积 shadowBlur 逐帧绘制，全部复用 draw.gradient 缓存与轻量路径。
 */

var draw = require("./draw.js");
var fusion = require("./fusion.js");

var LV2_STOPS = [
  [0, "#ff87b7"],
  [0.2, "#ffd17c"],
  [0.42, "#92ecc2"],
  [0.64, "#74d0ff"],
  [0.84, "#b29bff"],
  [1, "#ff87b7"],
];

var LV3_STOPS = [
  [0, "#fff2a8"],
  [0.18, "#ff7eb8"],
  [0.38, "#7ce8ff"],
  [0.58, "#b799ff"],
  [0.78, "#ffe082"],
  [1, "#fff2a8"],
];

var LV3_SHEEN_STOPS = [
  [0, "rgba(255,255,255,0)"],
  [0.42, "rgba(255,248,225,0.11)"],
  [0.5, "rgba(255,255,255,0.20)"],
  [0.58, "rgba(180,235,255,0.10)"],
  [1, "rgba(255,255,255,0)"],
];

/** @deprecated 兼容保留，展示档位禁止再由 times 自动推导，统一走 fusion.tierOf */
function levelOf(times) {
  var n = Math.max(0, Math.floor(Number(times) || 0));
  if (n >= 3) return 3;
  if (n >= 2) return 2;
  if (n >= 1) return 1;
  return 0;
}

function labelOf(tier) {
  if (tier >= 3) return "特效";
  if (tier === 2) return "彩光";
  if (tier === 1) return "普卡";
  return "";
}

/** 普绪克特效档（tier 3）视差幅度微增（1.22x，保持在 BG_SCALE=1.1 安全边内不露边） */
function parallaxBoostOf(level) {
  return level >= 3 ? 1.22 : 1;
}

/** 从 state 中解析某角色的累计次数（优先 draw.times -> roleTimes -> stats.collected） */
function timesOf(state, roleId, fallbackTimes) {
  if (typeof fallbackTimes === "number" && fallbackTimes > 0) return fallbackTimes;
  if (!state || !roleId) return 0;
  var best = 0;
  if (state.roleTimes && typeof state.roleTimes[roleId] === "number") {
    best = Math.max(best, state.roleTimes[roleId]);
  }
  if (state.stats && Array.isArray(state.stats.collected)) {
    for (var i = 0; i < state.stats.collected.length; i++) {
      var c = state.stats.collected[i];
      if (c && c.roleId === roleId && typeof c.times === "number") {
        best = Math.max(best, c.times);
        break;
      }
    }
  }
  if (state.draw && state.draw.role && state.draw.role.id === roleId && typeof state.draw.times === "number") {
    best = Math.max(best, state.draw.times);
  }
  return best;
}

/**
 * 解析展示档位（今日页按最高档展示）：严格以合成库存 fusion.tierOf 为准（绝不再按 times 自动升级）。
 * 若显式传入 fallbackTier（如测试覆盖），直接采用；否则查 state.fusion；
 * 若简化测试 state 未挂 fusion 但已拥有该角色，一律回落为 1（普卡）。
 */
function tierOfState(state, roleId, fallbackTier) {
  if (typeof fallbackTier === "number" && isFinite(fallbackTier) && fallbackTier >= 0) {
    return Math.floor(fallbackTier);
  }
  if (state && state.fusion && roleId) {
    var t = fusion.tierOf(state.fusion, roleId);
    if (t > 0) return t;
  }
  if (roleId && state) {
    if (timesOf(state, roleId) > 0) return 1;
    if (state.draw && state.draw.role && state.draw.role.id === roleId) return 1;
    if (Array.isArray(state.drawsToday)) {
      for (var i = 0; i < state.drawsToday.length; i++) {
        if (state.drawsToday[i] && state.drawsToday[i].role && state.drawsToday[i].role.id === roleId) return 1;
      }
    }
  }
  return 0;
}

/**
 * #122 统一库存总数口径（普卡 + 彩光 + 特效），与展示档位完全独立。
 * 供今日页缩略图/多卡角标、图鉴卡片、详情面板共用同一数据源。
 */
function stockCountFromCounts(counts, fallbackCount) {
  if (counts && typeof counts === "object") {
    var total = (Number(counts.plain) || 0) + (Number(counts.holo) || 0) + (Number(counts.effect) || 0);
    var seen = Number(counts.seenTimes) || 0;
    if (total > 0 || seen > 0) return Math.max(0, Math.floor(total));
  }
  var fb = Math.floor(Number(fallbackCount) || 0);
  return fb > 0 ? fb : 0;
}

function stockCountOf(state, roleOrId, fallbackCount) {
  var id = typeof roleOrId === "string"
    ? roleOrId.trim()
    : (roleOrId && (roleOrId.id || roleOrId.roleId) ? String(roleOrId.id || roleOrId.roleId).trim() : "");
  if (state && state.fusion && id) {
    var c = fusion.getRoleCounts(state.fusion, id);
    if (c.total > 0 || c.seenTimes > 0) return c.total;
  }
  if (roleOrId && typeof roleOrId === "object" && roleOrId.fusionCounts) {
    var fromCard = stockCountFromCounts(roleOrId.fusionCounts, 0);
    if (fromCard > 0) return fromCard;
  }
  return stockCountFromCounts(null, fallbackCount);
}

/**
 * #123 独立库存角标（如「库存：2」），与展示档位解耦：切换普/彩光/特效仅改展示角标，绝不改库存数。
 */
function paintStockBadge(x, y, stockCount, opts) {
  var n = Math.max(0, Math.floor(Number(stockCount) || 0));
  if (n <= 0) return null;
  var o = opts || {};
  var label = typeof o.label === "string" && o.label ? o.label : ("库存：" + n);
  var fontSize = o.fontSize || 9.5;
  var h = o.height || 18;
  var padX = o.padX || 6;
  var textW = typeof draw.measure === "function" ? draw.measure(label, fontSize, "600") : label.length * fontSize * 0.65;
  var w = Math.ceil(textW + padX * 2);
  var bx = x;
  if (o.align === "right") bx = x - w;
  else if (o.align === "center") bx = x - w / 2;
  var by = y;
  var r = h / 2;

  var c = draw.getCtx();
  c.save();
  draw.roundRect(bx, by, w, h, r);
  c.fillStyle = "rgba(18,24,32,0.74)";
  c.fill();
  draw.roundRect(bx + 0.5, by + 0.5, w - 1, h - 1, Math.max(0, r - 0.5));
  c.strokeStyle = "rgba(255,255,255,0.28)";
  c.lineWidth = 0.8;
  c.stroke();
  c.restore();

  draw.text(label, bx + w / 2, by + h / 2 + fontSize * 0.35, {
    size: fontSize,
    weight: "600",
    color: "rgba(255,255,255,0.92)",
    align: "center",
  });
  return { x: bx, y: by, w: w, h: h };
}

/**
 * 解析图鉴侧展示档位：优先跟随用户在 state.fusion 中选择的 displayTier（未选或未解锁回退最高档）。
 * 今日页严禁调用此函数，保持使用 tierOfState。
 */
function displayTierOfState(state, roleId, fallbackTier) {
  if (state && state.fusion && roleId && typeof fusion.displayTierOf === "function") {
    var dt = fusion.displayTierOf(state.fusion, roleId);
    if (dt > 0) return dt;
  }
  if (typeof fallbackTier === "number" && isFinite(fallbackTier) && fallbackTier >= 0) {
    return Math.floor(fallbackTier);
  }
  return tierOfState(state, roleId);
}

function paintSparkle(c, cx, cy, arm, color) {
  c.save();
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(cx, cy - arm);
  c.lineTo(cx + arm * 0.28, cy - arm * 0.28);
  c.lineTo(cx + arm, cy);
  c.lineTo(cx + arm * 0.28, cy + arm * 0.28);
  c.lineTo(cx, cy + arm);
  c.lineTo(cx - arm * 0.28, cy + arm * 0.28);
  c.lineTo(cx - arm, cy);
  c.lineTo(cx - arm * 0.28, cy - arm * 0.28);
  c.closePath();
  c.fill();
  c.restore();
}

/**
 * 为 Lv2 / Lv3 卡牌绘制彩光边与强化光泽（完全不用 shadowBlur）。
 */
function paintBorder(x, y, w, h, r, level, opts) {
  if (!level || level < 2 || !(w > 0 && h > 0)) return false;
  var o = opts || {};
  var c = draw.getCtx();
  var lw = o.lineWidth || (level >= 3 ? 2.2 : 1.7);
  var stops = level >= 3 ? LV3_STOPS : LV2_STOPS;

  c.save();
  // Lv3 轻柔斜向光带（裁在卡内，单次缓存线性渐变，零 shadowBlur）
  if (level >= 3 && o.sheen !== false && w >= 40) {
    c.save();
    draw.roundRect(x, y, w, h, r || 0);
    c.clip();
    c.fillStyle = draw.gradient(x, y, x + w, y + h, LV3_SHEEN_STOPS);
    c.fillRect(x, y, w, h);
    c.restore();
  }

  // 主彩光外描边（收束宽度与存在感，衬托卡面而不抢视觉中心）
  draw.roundRect(x + lw * 0.5, y + lw * 0.5, Math.max(1, w - lw), Math.max(1, h - lw), Math.max(0, (r || 0) - lw * 0.35));
  c.strokeStyle = draw.gradient(x, y, x + w, y + h, stops);
  c.lineWidth = lw;
  c.stroke();

  // 内圈高光细线
  var inset = lw + 1;
  if (w > inset * 2 + 4 && h > inset * 2 + 4) {
    draw.roundRect(x + inset, y + inset, w - inset * 2, h - inset * 2, Math.max(0, (r || 0) - inset * 0.7));
    c.strokeStyle = level >= 3 ? "rgba(255,248,220,0.48)" : "rgba(255,255,255,0.28)";
    c.lineWidth = level >= 3 ? 0.85 : 0.6;
    c.stroke();
  }

  // Lv3 边角星芒点缀
  if (level >= 3 && o.sparkles !== false && w >= 60) {
    var arm = Math.min(5.5, Math.max(3, w * 0.026));
    paintSparkle(c, x + Math.max(10, (r || 12) * 0.8), y + Math.max(10, (r || 12) * 0.8), arm, "rgba(255,250,224,0.82)");
    paintSparkle(c, x + w - Math.max(10, (r || 12) * 0.8), y + h - Math.max(10, (r || 12) * 0.8), arm * 0.85, "rgba(186,238,255,0.88)");
  }
  c.restore();
  return true;
}

/**
 * 绘制紧凑档位角标（如 普卡 / 彩光 / 特效 或 普卡 · ×2）。
 * align='right' 时以 (x, y) 为右上角；align='left' 时以 (x, y) 为左上角；align='center' 时以 (x, y) 为顶中点。
 */
function paintBadge(x, y, tier, count, opts) {
  var lv = typeof tier === "number" && isFinite(tier) ? Math.floor(tier) : (count > 0 ? 1 : 0);
  if (lv < 1) return null;
  var o = opts || {};
  var label = typeof o.label === "string" && o.label ? o.label : labelOf(lv);
  if (o.showTimes && count > 0) label += " · ×" + count;
  var fontSize = o.fontSize || 9.5;
  var h = o.height || 18;
  var padX = o.padX || 7;
  var textW = typeof draw.measure === "function" ? draw.measure(label, fontSize, "600") : label.length * fontSize * 0.65;
  var w = Math.ceil(textW + padX * 2);
  var bx = x;
  if (o.align === "right") bx = x - w;
  else if (o.align === "center") bx = x - w / 2;
  var by = y;
  var r = h / 2;

  var c = draw.getCtx();
  c.save();
  draw.roundRect(bx, by, w, h, r);
  if (lv >= 3) {
    c.fillStyle = "rgba(38,24,52,0.84)";
  } else if (lv === 2) {
    c.fillStyle = "rgba(22,30,48,0.82)";
  } else {
    c.fillStyle = "rgba(18,22,30,0.68)";
  }
  c.fill();

  draw.roundRect(bx + 0.5, by + 0.5, w - 1, h - 1, Math.max(0, r - 0.5));
  if (lv >= 2) {
    c.strokeStyle = draw.gradient(bx, by, bx + w, by + h, lv >= 3 ? LV3_STOPS : LV2_STOPS);
    c.lineWidth = lv >= 3 ? 1.3 : 1.05;
  } else {
    c.strokeStyle = "rgba(255,255,255,0.28)";
    c.lineWidth = 0.8;
  }
  c.stroke();
  c.restore();

  draw.text(label, bx + w / 2, by + h / 2 + fontSize * 0.35, {
    size: fontSize,
    weight: "600",
    color: lv >= 3 ? "#fff4c2" : (lv === 2 ? "#f4f8ff" : "rgba(255,255,255,0.90)"),
    align: "center",
  });
  return { x: bx, y: by, w: w, h: h };
}

/**
 * 纯函数计算日历单元格的堆叠卡片几何与角标文案。
 * - 最多展示 3 张偏移叠放（取最新最多 3 张，底→顶排列）
 * - <= 1 张：无角标
 * - 2..3 张：角标显示 ×2 / ×3
 * - > 3 张：角标显示 +N（例如 4 张显示 +1）
 */
function calendarStackLayout(entries, cellRect) {
  var list = Array.isArray(entries) ? entries : [];
  var count = list.length;
  if (!count || !cellRect) return { layers: [], badge: "", count: 0 };
  var visible = count > 3 ? list.slice(count - 3) : list.slice();
  var n = visible.length;
  var dx = n > 1 ? 2.4 : 0;
  var dy = n > 1 ? 2.2 : 0;
  var cardW = Math.max(8, cellRect.w - (n - 1) * dx);
  var cardH = Math.max(12, cellRect.h - (n - 1) * dy);
  var layers = [];
  for (var i = 0; i < n; i++) {
    // 索引 0 在最底层（右上偏移），最后一张在最顶层（左下贴齐基准）
    var depthFromFront = n - 1 - i;
    layers.push({
      entry: visible[i],
      x: cellRect.x + depthFromFront * dx,
      y: cellRect.y + (n - 1 - depthFromFront) * dy,
      w: cardW,
      h: cardH,
      r: cellRect.r || 4,
      isTop: i === n - 1,
    });
  }
  var badge = count > 3 ? "+" + (count - 3) : (count > 1 ? "×" + count : "");
  return { layers: layers, badge: badge, count: count };
}

module.exports = {
  levelOf: levelOf,
  labelOf: labelOf,
  parallaxBoostOf: parallaxBoostOf,
  timesOf: timesOf,
  stockCountFromCounts: stockCountFromCounts,
  stockCountOf: stockCountOf,
  tierOfState: tierOfState,
  displayTierOfState: displayTierOfState,
  paintBorder: paintBorder,
  paintBadge: paintBadge,
  paintStockBadge: paintStockBadge,
  calendarStackLayout: calendarStackLayout,
  LV2_STOPS: LV2_STOPS,
  LV3_STOPS: LV3_STOPS,
};
