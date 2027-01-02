/**
 * 布局计算:纯数据,不碰画布。
 * 坐标统一是 375 宽的设计稿单位,绘制时整体按 scale 放大。
 *
 * vp = { width, height, safeTop, safeBottom }(设计稿单位)
 */

var env = require('./env.js');
var W = 375;
var PAD = 20;

/* ---------------- 公共 ---------------- */

function tabbarH() {
  return 58;
}

function contentTop(vp) {
  return vp.safeTop + 92;
}

function contentBottom(vp) {
  return vp.height - vp.safeBottom - tabbarH();
}

function contentH(vp) {
  return contentBottom(vp) - contentTop(vp);
}

/** Pack stages have their own title; wide canvases do not reserve a second header. */
function packContentTop(vp) {
  return vp.width >= env.WIDE_LAYOUT_MIN_WIDTH ? vp.safeTop + 12 : contentTop(vp);
}

function packContentH(vp) {
  return contentBottom(vp) - packContentTop(vp);
}

function workspace(vp) {
  var laneW = Math.min(480, Math.floor((vp.width - 64) / 2));
  return {x: Math.round((vp.width - laneW * 2 - 24) / 2), laneW: laneW, gap: 24};
}

function innerW(vp) {
  return ((vp && vp.width) || W) - PAD * 2;
}

var WEEKDAY_NAMES = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function weekdayZh(dateStr) {
  var p = String(dateStr || "").split("-");
  if (p.length !== 3) return "";
  return WEEKDAY_NAMES[new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay()] || "";
}

function monthDay(dateStr) {
  var p = String(dateStr || "").split("-");
  return (p[1] || "") + " / " + (p[2] || "");
}

function finiteNumOr(v, fallback) {
  if (v === null || v === undefined || v === "") return fallback;
  var n = Number(v);
  return isFinite(n) ? n : fallback;
}

function firstDefined(obj, keys) {
  for (var i = 0; i < keys.length; i++) {
    if (obj[keys[i]] !== undefined) return obj[keys[i]];
  }
  return undefined;
}

function isExplicitAdExhaustedFlag(quota) {
  if (!quota || typeof quota !== "object") return false;
  return (
    quota.canWatchAd === false ||
    quota.can_watch_ad === false ||
    quota.exhausted === true ||
    quota.adExhausted === true ||
    quota.ad_exhausted === true ||
    quota.videoExhausted === true ||
    quota.video_exhausted === true ||
    quota.adLimitReached === true ||
    quota.ad_limit_reached === true ||
    quota.limitReached === true ||
    quota.limit_reached === true ||
    quota.quotaExhausted === true ||
    quota.quota_exhausted === true ||
    quota.videoDone === true ||
    quota.adDone === true
  );
}

/**
 * #106/#111/#116 统一配额归一：
 * - 兼容字符串数字、snake_case（ad_grants / ad_max / draws_used）与旧字段别名（adUsed / adRemaining / adLeft / videoGrants / left）；
 * - 真实 drawsToday.length 始终参与 used 下界对账（旧 quota.used 滞后时自动纠偏）；
 * - 旧档案残留的乐观布尔（exhausted:false / adExhausted:false / canWatchAd:true）永不压过真实推算，输出洁净标准配额对象。
 */
function normalizeQuota(quota, drawsToday) {
  if (!quota || typeof quota !== "object") return null;
  var base = Math.max(0, Math.floor(finiteNumOr(firstDefined(quota, ["base", "baseQuota", "base_quota"]), 1)));
  var cap = Math.max(0, Math.floor(finiteNumOr(firstDefined(quota, ["cap", "dailyCap", "daily_cap"]), 3)));
  var adMaxRaw = firstDefined(quota, ["adMax", "ad_max", "videoMax", "video_max", "maxAds", "max_ads"]);
  var adMax = Math.max(0, Math.floor(finiteNumOr(adMaxRaw, 2)));
  var holiday = Math.max(0, Math.floor(finiteNumOr(firstDefined(quota, ["holiday", "holidayBonus", "holiday_bonus"]), 0)));
  var explicitGrantsRaw = firstDefined(quota, [
    "adGrants", "ad_grants", "adUsed", "ad_used", "adsUsed", "ads_used",
    "adCount", "ad_count", "videoGrants", "video_grants", "videoUsed", "video_used",
    "adGranted", "ad_granted",
  ]);
  var explicitGrants = Math.max(0, Math.floor(finiteNumOr(explicitGrantsRaw, 0)));
  var adRemRaw = firstDefined(quota, [
    "adRemaining", "ad_remaining", "adsRemaining", "ads_remaining",
    "videoRemaining", "video_remaining", "adLeft", "ad_left",
    "adsLeft", "ads_left", "videoLeft", "video_left",
  ]);
  var hasAdRem = adRemRaw !== undefined && adRemRaw !== null && adRemRaw !== "" && isFinite(Number(adRemRaw));
  var grantsFromAdRem = hasAdRem ? Math.max(0, adMax - Math.max(0, Math.floor(Number(adRemRaw)))) : 0;

  var usedRaw = firstDefined(quota, ["used", "drawsUsed", "draws_used", "drawnCount", "drawn_count"]);
  var remRaw = firstDefined(quota, ["remaining", "left", "drawsLeft", "draws_left"]);
  var hasUsed = usedRaw !== undefined && usedRaw !== null && usedRaw !== "" && isFinite(Number(usedRaw));
  var hasRem = remRaw !== undefined && remRaw !== null && remRaw !== "" && isFinite(Number(remRaw));
  var used = hasUsed ? Math.max(0, Math.floor(Number(usedRaw))) : 0;
  var remaining = hasRem ? Math.max(0, Math.floor(Number(remRaw))) : 0;

  var drawsAdCount = 0;
  if (Array.isArray(drawsToday) && drawsToday.length) {
    if (drawsToday.length > used) used = drawsToday.length;
    for (var i = 0; i < drawsToday.length; i++) {
      if (drawsToday[i] && drawsToday[i].source === "ad") drawsAdCount++;
    }
  }

  // #116 已达当日总上限（cap + holiday）时先钳制 remaining=0，防止旧字段残留正值放行
  if (used >= cap + holiday) {
    remaining = 0;
  }

  var inferredGrants = 0;
  if (hasUsed || hasRem || (Array.isArray(drawsToday) && drawsToday.length > 0)) {
    var grantedNonHoliday = Math.max(0, used + remaining - holiday);
    inferredGrants = Math.max(0, grantedNonHoliday - base);
  }
  var effectiveGrants = Math.max(explicitGrants, grantsFromAdRem, drawsAdCount, inferredGrants);
  if (isExplicitAdExhaustedFlag(quota) || used >= cap + holiday || (remaining <= 0 && used >= cap + holiday)) {
    effectiveGrants = Math.max(effectiveGrants, adMax, Math.max(0, cap - base));
  }
  var nonHolidayTotal = Math.min(cap, base + Math.min(adMax, effectiveGrants));
  var total = nonHolidayTotal + holiday;
  if (!hasRem) {
    remaining = Math.max(0, total - used);
  } else if (used >= cap + holiday) {
    remaining = 0;
  }
  return {
    base: base,
    adGrants: Math.min(Math.max(adMax, explicitGrants), effectiveGrants),
    adMax: adMax,
    holiday: holiday,
    cap: cap,
    used: used,
    remaining: remaining,
  };
}

/**
 * #116 单一权威视频耗尽判定（选包 / 环 / 揭晓 / 今日 / store 共用）：
 * 只要满足以下任一条件即硬判已用完，严禁旧字段 exhausted:false / canWatchAd:true 放行：
 *   1) 显式耗尽标记（exhausted:true / adExhausted:true / canWatchAd:false 等）；
 *   2) norm.adGrants >= norm.adMax 或 norm.base + norm.adGrants >= norm.cap；
 *   3) norm.used >= norm.cap + norm.holiday（含 remaining==0 且已达总上限）。
 * 同时严格保留合法态（remaining==0 但 adGrants < adMax 且 base + adGrants < cap 且 used < cap + holiday）。
 */
function isAdExhausted(quota, drawsToday) {
  if (!quota || typeof quota !== "object") return false;
  if (isExplicitAdExhaustedFlag(quota)) return true;
  var norm = normalizeQuota(quota, drawsToday);
  if (!norm) return false;
  if (norm.adGrants >= norm.adMax) return true;
  if (norm.base + norm.adGrants >= norm.cap) return true;
  if (norm.used >= norm.cap + norm.holiday) return true;
  if (norm.remaining <= 0 && (norm.adGrants >= norm.adMax || norm.used >= norm.cap + norm.holiday)) return true;
  return false;
}

/**
 * #106/#111/#116 单一权威判断：是否还能通过看激励视频领取 +1 次抽卡机会（选包 / 环 / 揭晓 / 今日 / store 共用）。
 * 判定公式：
 *   canWatchAd = !isAdExhausted(quota, drawsToday)
 *     && norm.adGrants < norm.adMax
 *     && norm.base + norm.adGrants < norm.cap
 *     && norm.used < norm.cap + norm.holiday
 * 其中 norm.adGrants = max(explicitGrants, adMax - adRemaining, drawsAdCount, max(0, used + remaining - holiday - base))，
 * 乐观旧字段 exhausted:false / adExhausted:false / canWatchAd:true 永不参与放行，
 * 合法未耗尽态（如圣诞 remaining=0, adGrants=1, used=3, holiday=1 -> used=3 < cap+holiday=4 且 adGrants=1 < 2）保持可点。
 */
function canWatchAd(quota, drawsToday) {
  if (!quota || typeof quota !== "object") return false;
  if (isAdExhausted(quota, drawsToday)) return false;
  var norm = normalizeQuota(quota, drawsToday);
  if (!norm) return false;
  return norm.adGrants < norm.adMax && norm.base + norm.adGrants < norm.cap && norm.used < norm.cap + norm.holiday;
}

/** #76 判断节日赠送 +1 次数是否已经用完（消耗顺序 base -> ad -> holiday；用完后不再展示可领/误导徽标） */
function isHolidayBonusUsed(quota, drawsToday) {
  if (!quota || !(Number(quota.holiday) > 0)) return false;
  var holiday = Number(quota.holiday) || 0;
  if (Array.isArray(drawsToday) && drawsToday.length) {
    var usedHoliday = 0;
    for (var i = 0; i < drawsToday.length; i++) {
      if (drawsToday[i] && drawsToday[i].source === "holiday") usedHoliday++;
    }
    if (usedHoliday >= holiday) return true;
  }
  if (typeof quota.remaining === "number" && quota.remaining <= 0) return true;
  if (typeof quota.used === "number") {
    var base = typeof quota.base === "number" ? quota.base : 1;
    var adGrants = Number(quota.adGrants) || 0;
    var cap = typeof quota.cap === "number" ? quota.cap : 3;
    var total = Math.min(cap, base + adGrants) + holiday;
    if (quota.used >= total) return true;
  }
  return false;
}

/** 节日名称只用于展示；赠送与消耗仍以权威 quota 为准。 */
function holidayBonusLabel(dateStr, quota, drawsToday) {
  if (!quota || !(Number(quota.holiday) > 0)) return "";
  if (isHolidayBonusUsed(quota, drawsToday)) return "";
  var d = String(dateStr || "").trim();
  if (/^\d{4}-12-25$/.test(d)) return "圣诞 +1";
  if (/^\d{4}-01-01$/.test(d)) return "元旦 +1";
  return "节日 +1";
}

/* ---------------- 视图归一 ---------------- */

function normalizeDraw(draw) {
  if (!draw) return null;
  var byTask = {};
  (draw.checkins || []).forEach(function (c) {
    byTask[c.taskId] = c;
  });
  var tasks = (draw.tasks || []).map(function (t, i) {
    var c = byTask[t.id];
    return {
      index: i,
      id: t.id,
      text: t.text,
      tag: t.tag || "",
      done: Boolean(c && c.done),
      note: (c && c.note) || "",
    };
  });
  var done = 0;
  var note = "";
  tasks.forEach(function (t) {
    if (t.done) done++;
    if (t.note && !note) note = t.note;
  });
  return {
    date: draw.date,
    seed: draw.seed || "",
    role: require('./catalog.js').currentRole(draw.role),
    tasks: tasks,
    doneCount: done,
    noteDraft: note,
    seq: typeof draw.seq === "number" ? draw.seq : 1,
    source: draw.source || "base",
    times: typeof draw.times === "number" ? draw.times : 0,
    level: typeof draw.level === "number" ? draw.level : 0,
  };
}

/* ---------------- 今日兜底 ---------------- */

/** 未抽卡时的卡背 + 按钮 */
function idlePackRect() {
  return { x: PAD + 30, y: 0, w: innerW() - 60, h: 300, r: 18 };
}

function idleButtonRect() {
  return { x: PAD, y: 348, w: innerW(), h: 54, r: 27 };
}

function idleContentH() {
  return 460;
}

/* ---------------- 飞起与揭晓定位 ---------------- */

var PICK_GAP = 11;

/** Use the title space when a short viewport needs more room for the flying/reveal slot. */
function pickTop(vp) {
  var deficit = Math.max(0, pickContentH() - contentH(vp));
  return Math.max(vp.safeTop + 24, contentTop(vp) - deficit);
}

/** 翻开单卡飞起与揭晓起点定位（保留三等分槽位宽度，现取中央槽位 i=1）。 */
function pickCardRect(i) {
  var w = (innerW() - PICK_GAP * 2) / 3;
  var h = 168;
  return { x: PAD + i * (w + PICK_GAP), y: 48, w: w, h: h, r: 14 };
}

function pickContentH() {
  return 450;
}

/* ---------------- 日历 ---------------- */

var CAL_COLS = 7;

function calendarGridTop() {
  return 80;
}

/** Miniature role cards use the same 2:3 silhouette as the full card. */
function calendarCellRect(i) {
  var cellW=innerW()/CAL_COLS, w=cellW-8, h=w*1.5;
  return {x:PAD+(i%CAL_COLS)*cellW+4,
    y:calendarGridTop()+Math.floor(i/CAL_COLS)*(h+14),w:w,h:h,r:4};
}

function calendarContentH(rows) {
  var h=(innerW()/CAL_COLS-8)*1.5;
  return calendarGridTop()+rows*(h+14)+32;
}

/* ---------------- 图鉴 ---------------- */

var COL_GAP = 12;

function collectionColumns(vp) {
  if (vp && vp.collectionColumns) return vp.collectionColumns;
  if (vp && vp.width > W) return Math.max(4, Math.floor((innerW(vp) + COL_GAP) / 190));
  var width = vp && vp.displayWidth || W;
  return width >= 500 ? 3 : 2;
}
function collectionCardRect(i, vp) {
  var cols = collectionColumns(vp);
  var w = (innerW(vp) - COL_GAP * (cols - 1)) / cols;
  var row = Math.floor(i / cols);
  var col = i % cols;
  return {
    x: PAD + col * (w + COL_GAP),
    y: 50 + row * (w * 1.5 + 42 + COL_GAP),
    w: w,
    h: w * 1.5,
    r: 14,
  };
}

function collectionContentH(count, vp) {
  var cols = collectionColumns(vp);
  var w = (innerW(vp) - COL_GAP * (cols - 1)) / cols;
  var rows = Math.ceil(count / cols);
  return 50 + rows * (w * 1.5 + 42 + COL_GAP) + 24;
}

function isCollectionScrollable(count, vp) {
  if (!count || !vp) return false;
  return collectionContentH(count, vp) > contentH(vp);
}

/* ---------------- 详情弹层 ---------------- */

function sheetRect(vp) {
  var safeTop = Math.max(0, vp.safeTop || 0);
  var safeBottom = Math.max(0, vp.safeBottom || 0);
  var bottom = Math.max(0, vp.height - safeBottom - 20);
  var minY = Math.min(safeTop, bottom);
  // 详情覆盖整个安全可见区，标题、卡片和首屏信息作为整组居中，避免大屏上半空白。
  return { x: 0, y: minY, w: vp.width || W, h: Math.max(0, bottom - minY) };
}

/** #108/#118 Large 2:3 appreciation card inside the detail sheet, enlarged to 232x348 cleanly without clipping or overlapping tier/fusion/story/close rows. */
function sheetCardRect(vp) {
  var sheet = sheetRect(vp);
  if (vp.width >= env.WIDE_LAYOUT_MIN_WIDTH) {
    var groupW = Math.min(1080, vp.width - 80);
    var wideH = Math.max(150, Math.min(590, sheet.h - 126));
    var wideW = Math.min(394, Math.round(wideH * 2 / 3), groupW * .42);
    return {x:(vp.width-groupW)/2, y:sheet.y+48, w:wideW, h:wideW*1.5, r:20};
  }
  var topPad = 36; // Full title above the artwork.
  var bodyBottomOff = Math.max(0, sheet.h - 46 - 8);
  // 标题与首屏信息一起参与布局，卡面上移且不挤压底部操作栏。
  var infoH = 190; // Hint, series, encounters, intro preview and reading actions.
  var maxHBySheet = Math.max(0, bodyBottomOff - 4 - topPad - infoH);
  var maxH = Math.min(348, maxHBySheet);
  var w = Math.min(232, Math.round(maxH * 2 / 3));
  var h = Math.round(w * 3 / 2);
  var bodyTop = sheet.y + 4;
  var bodyBottom = sheet.y + bodyBottomOff;
  var groupH = topPad + h + infoH;
  return { x: Math.round((W - w) / 2), y: bodyTop + topPad + Math.min(18, Math.max(0, (bodyBottom - bodyTop - groupH) / 2)), w: w, h: h, r: 20 };
}

/** 共享布局：三档（普卡/彩光/特效）展示档位选择器按钮几何，绘制与触摸命中共用同一份坐标 */
function tierSelectorRects(x, y, w, h) {
  var gap = 8;
  var itemH = h || 38;
  var itemW = (w - gap * 2) / 3;
  var items = [
    { tier: 1, label: "普卡" },
    { tier: 2, label: "彩光" },
    { tier: 3, label: "特效" },
  ];
  return items.map(function (it, i) {
    return {
      tier: it.tier,
      label: it.label,
      x: x + i * (itemW + gap),
      y: y,
      w: itemW,
      h: itemH,
      r: 10,
    };
  });
}

/** Display-only clock; the server remains authoritative for quota. */
function quotaRefreshText(nowMs) {
  var now = typeof nowMs === 'number' ? nowMs : Date.now();
  var day = 86400000, shanghai = now + 8 * 3600000;
  var seconds = Math.ceil((day - ((shanghai % day + day) % day)) / 1000);
  var h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = seconds % 60;
  return '距刷新 ' + [h, m, s].map(function (n) { return String(n).padStart(2, '0'); }).join(':');
}
module.exports = {
  workspace: workspace,
  quotaRefreshText: quotaRefreshText,
  collectionColumns: collectionColumns,
  W: W,
  PAD: PAD,
  tabbarH: tabbarH,
  contentTop: contentTop,
  contentBottom: contentBottom,
  contentH: contentH,
  packContentTop: packContentTop,
  packContentH: packContentH,
  innerW: innerW,
  weekdayZh: weekdayZh,
  monthDay: monthDay,
  normalizeQuota: normalizeQuota,
  isAdExhausted: isAdExhausted,
  canWatchAd: canWatchAd,
  isHolidayBonusUsed: isHolidayBonusUsed,
  holidayBonusLabel: holidayBonusLabel,
  normalizeDraw: normalizeDraw,
  idlePackRect: idlePackRect,
  idleButtonRect: idleButtonRect,
  idleContentH: idleContentH,
  PICK_GAP: PICK_GAP,
  pickTop: pickTop,
  pickCardRect: pickCardRect,
  pickContentH: pickContentH,
  CAL_COLS: CAL_COLS,
  calendarGridTop: calendarGridTop,
  calendarCellRect: calendarCellRect,
  calendarContentH: calendarContentH,
  collectionCardRect: collectionCardRect,
  collectionContentH: collectionContentH,
  isCollectionScrollable: isCollectionScrollable,
  sheetRect: sheetRect,
  sheetCardRect: sheetCardRect,
  tierSelectorRects: tierSelectorRects,
};
