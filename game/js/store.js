/**
 * 状态与动作。这里不碰画布,只维护数据并调用 api。
 * 渲染层通过 subscribe 收到「脏了」的通知再重绘。
 */

var api = require("./api.js");
var layout = require("./layout.js");
var pack = require("./pack.js");
var sfx = require("./sfx.js");
var animation = require("./animation.js");
var fusion = require("./fusion.js");
var packFlow = require("./pack-flow.js");
var packMotion = require("./pack-motion.js");
var catalog = require("./catalog.js");

var ROLE_DATES_KEY = "roles.roleDates.v1";

function roleDatesStorage() {
  try {
    var envMod = require("./env.js");
    var w = envMod && typeof envMod.getWx === "function" ? envMod.getWx() : null;
    if (w && typeof w.getStorageSync === "function" && typeof w.setStorageSync === "function") return w;
  } catch (_) {}
  try {
    if (typeof wx !== "undefined" && wx && typeof wx.getStorageSync === "function" && typeof wx.setStorageSync === "function") return wx;
  } catch (_) {}
  return null;
}

var STORY_BOOKMARKS_KEY = 'roles.storyBookmarks.v1';
function loadStoryBookmarks() {
  var w = roleDatesStorage();
  try {
    var raw = w && w.getStorageSync(STORY_BOOKMARKS_KEY);
    var parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    var out = {};
    if (parsed && typeof parsed === 'object') Object.keys(parsed).forEach(function (id) {
      var p = Number(parsed[id] && parsed[id].progress);
      if (isFinite(p) && p >= 0 && p <= 1) out[id] = {progress: p};
    });
    return out;
  } catch (_) { return {}; }
}
function saveStoryProgress(id, progress, sourceState) {
  if (!id || !isFinite(progress)) return;
  var target = sourceState || state;
  if (!target.storyBookmarks) target.storyBookmarks = {};
  var old = target.storyBookmarks[id];
  progress = Math.max(0, Math.min(1, progress), old ? old.progress : 0);
  if (old && Math.abs(old.progress - progress) < .00001) return;
  target.storyBookmarks[id] = {progress: progress};
  var w = roleDatesStorage();
  try { if (w) w.setStorageSync(STORY_BOOKMARKS_KEY, JSON.stringify(target.storyBookmarks)); } catch (_) {}
}

function normalizeRoleDates(raw) {
  var out = {};
  if (!raw || typeof raw !== "object") return out;
  var keys = Object.keys(raw);
  for (var i = 0; i < keys.length; i++) {
    var id = keys[i];
    var list = raw[id];
    if (!id || !Array.isArray(list)) continue;
    var seen = Object.create(null);
    var uniq = [];
    for (var j = 0; j < list.length; j++) {
      var d = String(list[j] || "").trim();
      if (d && !seen[d]) {
        seen[d] = true;
        uniq.push(d);
      }
    }
    if (uniq.length) out[id] = uniq;
  }
  return out;
}

function loadRoleDates() {
  var w = roleDatesStorage();
  if (!w) return {};
  try {
    var raw = w.getStorageSync(ROLE_DATES_KEY);
    if (!raw) return {};
    var parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return normalizeRoleDates(parsed);
  } catch (_) {
    return {};
  }
}

function saveRoleDates(map) {
  var w = roleDatesStorage();
  if (!w) return;
  try {
    w.setStorageSync(ROLE_DATES_KEY, JSON.stringify(map || {}));
  } catch (_) {}
}

function clearRoleDates() {
  state.roleDates = {};
  state.roleDays = {};
  var w = roleDatesStorage();
  if (w) {
    try {
      if (typeof w.removeStorageSync === "function") w.removeStorageSync(ROLE_DATES_KEY);
      else w.setStorageSync(ROLE_DATES_KEY, "");
    } catch (_) {}
  }
}

/** 记录某角色在某逻辑日被抽到过（同日去重，跨日累加） */
function recordRoleDate(roleId, dateStr) {
  var id = typeof roleId === "string" ? roleId.trim() : "";
  var d = String(dateStr || "").trim();
  if (!id || !d) return false;
  if (!state.roleDates || typeof state.roleDates !== "object") state.roleDates = {};
  var list = Array.isArray(state.roleDates[id]) ? state.roleDates[id] : [];
  if (list.indexOf(d) >= 0) return false;
  list.push(d);
  state.roleDates[id] = list;
  saveRoleDates(state.roleDates);
  return true;
}

/**
 * 解析角色的「当过天数」（按不同日期计，同日多次只算 1 天）。
 * 优先采用服务端/预览端返回的 days 字段；若旧服务端未返回 days，则使用客户端本地记录的不同日期数；
 * 若两者均缺失（历史旧数据仅含 times），保守返回 times > 0 ? 1 : 0，绝不虚增天数。
 */
function resolveRoleDays(roleId, times, explicitDays) {
  var t = Math.max(0, Math.floor(Number(times) || 0));
  if (typeof explicitDays === "number" && isFinite(explicitDays) && explicitDays >= 0) {
    var d = Math.floor(explicitDays);
    return t > 0 ? Math.min(d, t) : d;
  }
  var dates = state.roleDates && Array.isArray(state.roleDates[roleId]) ? state.roleDates[roleId] : null;
  if (dates && dates.length > 0) {
    return t > 0 ? Math.min(dates.length, t) : dates.length;
  }
  return t > 0 ? 1 : 0;
}

var state = {
  tab: "today", // today | fusion | collection
  fusionRoleId: "", // 合成页当前选中的卡
  fusionSwipeOffset: 0,
  drawCount: 1, // 本次撕包自动揭晓全部可用机会对应的张数
  selectedPacks: [], // 本次在转盘选中的一个实体卡包槽位
  pack3dActive: false, // Host activates only after a successful WebGL render
  packCarousel: null, // 连续轮播槽位与吸附；数量页往返保留中间包
  revealDraws: [], // 本次撕包揭晓的全部卡（多包合并展示）
  revealIndex: 0,
  revealSummaryDraws: [], // Only the completed batch, including repeated roles.
  status: "loading", // loading | ready | error；未落定时看 state.offer 判断显示哪一屏
  error: "",
  date: "",
  draw: null, // normalized by layout.normalizeDraw，当前展示的今日卡
  drawsToday: [], // 当天全部已抽卡列表（按抽卡顺序）
  activeDrawIndex: 0, // 今日页当前选中的卡片索引
  quota: null, // { base, adGrants, adMax, holiday, cap, used, remaining }
  offer: [], // [{id,name,emoji,tagline,intro,gradient,accent}] 今天摊开的 9 张，只能看外观
  picked: [], // 当前待确认翻开的 roleId，最多 1 个
  pickedIndex: -1, // 当前待确认翻开的环槽位索引（小卡池含重复 id 时只翻这一槽）
  pickedAt: {}, // roleId -> 翻面起始时间，只给翻面动画用
  flippedSlots: {}, // 本轮环上已落定槽位 index -> { roleId, draw, times, level, at }，不可重复翻
  roleTimes: {}, // roleId -> 累计抽到次数（即时反映新抽结果，不等 stats 回包）
  roleDays: {}, // roleId -> 按不同日期去重的当过天数
  roleDates: loadRoleDates(), // roleId -> ["YYYY-MM-DD", ...] 客户端本地日期记录（兼容旧服务端）
  fusion: fusion.loadInventory(), // 本地合成材料库存 { version: 1, roles: { [roleId]: { plain, holo, effect, seenTimes } } }
  fusionFx: null, // 合成成功轻动画反馈 { roleId, target, tier, at }
  fusionCelebration: null, // #44 合成结果全屏庆祝屏状态 { roleId, target, tier, counts, at }
  lastRoleId: "", // #41 最近抽到/查看/合成的角色 id，供图鉴下一步按钮路由（绝不写死第一位）
  inPackFlow: false, // 是否处于开包/环上翻卡流程中（多抽时已抽过仍留在环上）
  packTorn: false, // 本次会话是否已撕过今天的包
  adBusy: false, // 激励视频播放/领奖进行中
  adMock: null, // #121 预览版模拟播放态 { active, startedAt, durationMs, remainingMs, remainingSec, progress, notice }
  ringSpin: 0, // 环角度，单位为弧度
  ringMotion: null, // 仅记录玩家拖动产生的速度
  slot: "", // 本次翻开待落定的 roleId
  shifting: false, // 落定进行中
  anim: { kind: "", at: 0, series: "" }, // 过场：pack(卡包) | opening(就位) | tear(撕开) | tearFinish(完成) | ring(环形) | top(单张飞起) | reveal(揭晓)
  stats: { streak: 0, totalDays: 0, totalTasks: 0, doneTasks: 0, completionRate: 0, collected: [] },
  toast: "",
  toastAt: 0,
  calendar: { year: 0, month: 0, cells: [], streak: 0, loading: true, error: "" },
  collection: { cards: [], loading: true, error: "" },
  collectionFilter: 'all',
  collectionQuery: '',
  collectionAnchor: null,
  taskUndo: null,
  selected: null,
  scroll: 0,
  scrollMax: 0,
  storyBookmarks: loadStoryBookmarks(),
  sheetStoryPending: false,
  sheetScroll: 0,
  sheetScrollMax: 0,
  sheetScrollBeforeExpand: 0,
  sheetScrollAfterExpand: 0,
  sheetAutoScrollTo: "",
  sheetFocus: "",
  sheetIntroExpanded: false,
  sheetStoryReturn: null, // 阅读章节前的详情位置，关闭章节先回详情。
  confirmModal: null,
  sharePreview: null, // #45 分享预览 sheet { role, date, at }
};

function normalizeTab(tab) {
  return tab === "collection" || tab === "fusion" ? tab : "today";
}

function levelOf(times) {
  var n = Math.max(0, Math.floor(Number(times) || 0));
  if (n >= 3) return 3;
  if (n >= 2) return 2;
  if (n >= 1) return 1;
  return 0;
}

function refreshCollectionFusion() {
  var inv = state.fusion || fusion.createEmptyInventory();
  if (state.collection && Array.isArray(state.collection.cards)) {
    for (var i = 0; i < state.collection.cards.length; i++) {
      var card = state.collection.cards[i];
      if (!card || !card.id) continue;
      var counts = fusion.getRoleCounts(inv, card.id);
      var maxTier = fusion.tierOf(inv, card.id);
      var dispTier = fusion.displayTierOf(inv, card.id);
      var owned = Boolean(card.owned) || fusion.hasOwned(inv, card.id);
      var effTier = dispTier || (owned ? 1 : 0);
      card.owned = owned;
      card.maxTier = maxTier || (owned ? 1 : 0);
      card.displayTier = effTier;
      card.tier = effTier;
      card.level = effTier;
      card.fusionCounts = counts;
    }
  }
  if (state.selected && state.selected.id) {
    var sId = state.selected.id;
    var sCounts = fusion.getRoleCounts(inv, sId);
    var sMaxTier = fusion.tierOf(inv, sId);
    var sDispTier = fusion.displayTierOf(inv, sId);
    var sOwned = Boolean(state.selected.owned) || fusion.hasOwned(inv, sId);
    var sEffTier = sDispTier || (sOwned ? 1 : 0);
    state.selected = Object.assign({}, state.selected, {
      owned: sOwned,
      maxTier: sMaxTier || (sOwned ? 1 : 0),
      displayTier: sEffTier,
      tier: sEffTier,
      level: sEffTier,
      fusionCounts: sCounts,
    });
  }
}

function syncFusionFromTimes(timesMap) {
  var res = fusion.syncFromTimesMap(state.fusion, timesMap);
  if (res.changed) {
    state.fusion = res.inventory;
    fusion.saveInventory(state.fusion);
  }
  refreshCollectionFusion();
  return res.changed;
}

function reloadFusion() {
  state.fusion = fusion.loadInventory();
  refreshCollectionFusion();
  return state.fusion;
}

function fuseCard(roleId, target) {
  var id = typeof roleId === "string" ? roleId : (roleId && roleId.id) || "";
  var res = fusion.fuse(state.fusion, id, target);
  if (!res.ok) {
    toast(res.reason || "暂不可合成");
    return res;
  }
  state.fusion = res.inventory;
  fusion.saveInventory(state.fusion);
  var nowTs = animation.now();
  if (id) state.lastRoleId = id;
  state.fusionFx = {
    roleId: id,
    target: target,
    tier: res.tier,
    at: nowTs,
  };
  state.fusionCelebration = {
    roleId: id,
    target: target,
    tier: res.tier,
    counts: res.counts,
    at: nowTs,
  };
  refreshCollectionFusion();
  sfx.play("settle");
  toast(target === "effect" ? "合成成功！已兑换特效卡" : "合成成功！获得彩光卡 ×1");
  return res;
}

function closeFusionCelebration() {
  if (!state.fusionCelebration) return false;
  state.fusionCelebration = null;
  refreshCollectionFusion();
  emit();
  return true;
}

function setCardDisplayTier(roleId, tier) {
  var id = typeof roleId === "string" ? roleId : (roleId && roleId.id) || "";
  var prevDisplay = fusion.displayTierOf(state.fusion, id);
  var res = fusion.setDisplayTier(state.fusion, id, tier);
  if (!res.ok) {
    toast(res.reason || "合成解锁后可切换");
    return res;
  }
  state.fusion = res.inventory;
  fusion.saveInventory(state.fusion);
  refreshCollectionFusion();
  if (prevDisplay !== res.displayTier) {
    toast("已切换为" + fusion.tierNameOf(res.displayTier) + "展示");
  } else {
    emit();
  }
  return res;
}

function normalizeQuotaState(quota, drawsList) {
  if (!quota) return null;
  if (typeof layout.normalizeQuota === "function") {
    return layout.normalizeQuota(quota, drawsList !== undefined ? drawsList : state.drawsToday);
  }
  return quota;
}

function canWatchAd(quota, drawsList) {
  if (!quota) return false;
  if (typeof layout.canWatchAd === "function") {
    return layout.canWatchAd(quota, drawsList);
  }
  var base = Number(quota.base);
  if (!isFinite(base)) base = 1;
  var cap = Number(quota.cap);
  if (!isFinite(cap)) cap = 3;
  var adMax = Number(quota.adMax);
  if (!isFinite(adMax)) adMax = 2;
  var adGrants = Number(quota.adGrants) || 0;
  return adGrants < adMax && base + adGrants < cap;
}

function hasRemainingQuota(st) {
  if (st.quota && typeof st.quota.remaining === "number") return st.quota.remaining > 0;
  return !st.draw;
}

var listeners = [];
var STATS_TTL_MS = 10000;
var statsUpdatedAt = null;
var statsRequest = null;
var statsVersion = 0;
var todayReqId = 0;
var calendarReqId = 0;
var collectionReqId = 0;
var calendarDirty = false;
var collectionDirty = false;
var lastLoadedLogicalDate = "";
var daySyncPromise = null;

/** Asia/Shanghai 自然日 00:00 重置（UTC+8，与服务端及 web/preview-api.js 严格一致） */
function logicalDate(nowMs) {
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now();
  return new Date(ts + 8 * 3600000).toISOString().slice(0, 10);
}

function subscribe(fn) {
  listeners.push(fn);
  return function () {
    listeners = listeners.filter(function (f) {
      return f !== fn;
    });
  };
}

function emit() {
  for (var i = 0; i < listeners.length; i++) listeners[i](state);
}

function msgOf(err) {
  return (err && err.message) || "网络好像卡了一下，等会儿再试试";
}

function toast(text) {
  state.toast = text;
  state.toastAt = animation.now();
  emit();
}

function resetToast() {
  state.toast = "";
  emit();
}

/* ---------------- 今日 ---------------- */

function syncRoleTimesFromDraws(list) {
  if (!Array.isArray(list)) return;
  for (var i = 0; i < list.length; i++) {
    var d = list[i];
    if (d && d.role && d.role.id) {
      recordRoleDate(d.role.id, d.date || state.date);
      if (typeof d.times === "number" && d.times > 0) {
        var prev = state.roleTimes[d.role.id] || 0;
        if (d.times > prev) state.roleTimes[d.role.id] = d.times;
      }
      state.roleDays[d.role.id] = resolveRoleDays(d.role.id, state.roleTimes[d.role.id] || 1, d.days);
    }
  }
  syncFusionFromTimes(state.roleTimes);
}

function applyTodayResponse(res, opts) {
  var o = opts || {};
  var prevDate = state.date;
  var dayChanged = Boolean(prevDate && res && res.date && prevDate !== res.date);
  if (dayChanged) {
    invalidateStats();
    calendarDirty = true;
    collectionDirty = true;
    // 跨逻辑日重置旧日残留弹层与滚动位置，避免停留在昨日界面
    state.selected = null;
    state.sharePreview = null;
    state.confirmModal = null;
    state.scroll = 0;
    state.scrollMax = 0;
    state.sheetScroll = 0;
    state.sheetScrollMax = 0;
    state.sheetScrollBeforeExpand = 0;
  state.sheetScrollAfterExpand = 0;
    state.sheetScrollAfterExpand = 0;
    state.sheetAutoScrollTo = "";
    state.sheetFocus = "";
    state.sheetIntroExpanded = false;
    state.sheetStoryReturn = null;
    state.sheetStoryPending = false;
  }
  state.date = res.date;
  lastLoadedLogicalDate = typeof o.nowDate === "string" && o.nowDate ? o.nowDate : logicalDate(o.nowMs);
  var rawList = Array.isArray(res.drawsToday)
    ? res.drawsToday
    : (res.drawn && res.draw ? [res.draw] : []);
  var normalizedList = [];
  for (var i = 0; i < rawList.length; i++) {
    var norm = layout.normalizeDraw(rawList[i]);
    if (norm) {
      // 抽卡结果始终为普卡材料，展示档位统一由 fusion 库存决定（忽略服务端旧 level 字段）
      norm.tier = fusion.TIER_PLAIN;
      norm.level = fusion.TIER_PLAIN;
      normalizedList.push(norm);
    }
  }
  state.drawsToday = normalizedList;
  state.quota = normalizeQuotaState(res.quota || null, normalizedList);
  state.activeDrawIndex = normalizedList.length > 0 ? normalizedList.length - 1 : 0;
  state.draw = normalizedList.length > 0 ? normalizedList[state.activeDrawIndex] : null;
  if (state.draw && state.draw.role && state.draw.role.id) {
    state.lastRoleId = state.draw.role.id;
  }
  state.fusionCelebration = null;
  syncRoleTimesFromDraws(normalizedList);
  var canOffer = state.quota ? state.quota.remaining > 0 : !state.draw;
  var rawOffer = canOffer ? res.offer || [] : [];
  state.offer = rawOffer.length > 9 ? rawOffer.slice(0, 9) : rawOffer;
  state.picked = [];
  state.pickedIndex = -1;
  state.pickedAt = {};
  state.flippedSlots = {};
  state.packTorn = false;
  state.inPackFlow = normalizedList.length === 0;
  state.drawCount = state.quota && state.quota.remaining > 0 ? state.quota.remaining : 1;
  state.selectedPacks = [];
  state.revealDraws = [];
  state.revealSummaryDraws = [];
  state.revealIndex = 0;
  stopRing();
  state.ringSpin = 0;
  state.slot = "";
  state.anim = { kind: state.inPackFlow ? "pack" : "", at: animation.now(), series: (state.anim && state.anim.series) || "" };
  state.status = "ready";
  state.error = "";
  emit();
  return loadStats();
}

function loadToday(opts) {
  var reqId = ++todayReqId;
  state.status = "loading";
  state.error = "";
  emit();
  return api
    .get("/api/draw/today")
    .then(function (res) {
      if (reqId !== todayReqId) return;
      return applyTodayResponse(res, opts);
    })
    .catch(function (err) {
      if (reqId !== todayReqId) return;
      state.status = "error";
      state.error = msgOf(err);
      emit();
    });
}

/**
 * 跨自然日（00:00 Asia/Shanghai）自动刷新：
 * - 页面保持打开跨日：对比上次加载时的自然日，若已跨日则自动重新拉取今日并重置配额与状态；
 * - 切回前台（forceFetch: true）：静默请求 /api/draw/today，仅当服务端/预览端日期变化时才重置到新自然日，同日不打断当前画面。
 */
function refreshIfDayRolled(opts) {
  var o = opts || {};
  var forceFetch = Boolean(o.forceFetch);
  var nowDate = typeof o.nowDate === "string" && o.nowDate ? o.nowDate : logicalDate(o.nowMs);
  if (state.status === "loading") return Promise.resolve(false);
  if (state.status === "error") {
    return loadToday({ nowDate: nowDate, nowMs: o.nowMs }).then(function () {
      return state.status === "ready";
    });
  }
  if (lastLoadedLogicalDate && nowDate && nowDate !== lastLoadedLogicalDate) {
    return loadToday({ nowDate: nowDate, nowMs: o.nowMs }).then(function () {
      return true;
    });
  }
  if (!forceFetch) return Promise.resolve(false);
  if (daySyncPromise) return daySyncPromise;
  var startReqId = todayReqId;
  var syncReq = api
    .get("/api/draw/today")
    .then(function (res) {
      if (startReqId !== todayReqId) return false;
      if (res && res.date && (!state.date || res.date !== state.date)) {
        return applyTodayResponse(res, { nowDate: nowDate, nowMs: o.nowMs }).then(function () {
          return true;
        });
      }
      if (nowDate) lastLoadedLogicalDate = nowDate;
      if (res && res.quota && !state.shifting && !state.adBusy) {
        var nextQ = normalizeQuotaState(res.quota, Array.isArray(res.drawsToday) ? res.drawsToday : state.drawsToday);
        var prevQ = state.quota;
        var quotaChanged = Boolean(
          nextQ && (!prevQ ||
            prevQ.adGrants !== nextQ.adGrants ||
            prevQ.used !== nextQ.used ||
            prevQ.remaining !== nextQ.remaining ||
            prevQ.adMax !== nextQ.adMax ||
            prevQ.cap !== nextQ.cap ||
            prevQ.holiday !== nextQ.holiday)
        );
        if (quotaChanged) {
          state.quota = nextQ;
          emit();
        }
      }
      return false;
    })
    .catch(function () {
      return false;
    })
    .then(function (changed) {
      if (daySyncPromise === syncReq) daySyncPromise = null;
      return changed;
    });
  daySyncPromise = syncReq;
  return syncReq;
}

function invalidateStats() {
  statsUpdatedAt = null;
  statsRequest = null;
  statsVersion++;
}

/** Share fresh stats and in-flight requests between today and collection. */
function fetchStats() {
  if (statsUpdatedAt !== null) {
    var age = Date.now() - statsUpdatedAt;
    if (age >= 0 && age < STATS_TTL_MS) return Promise.resolve(state.stats);
  }
  if (statsRequest) return statsRequest;
  var version = statsVersion;
  var request = api.get("/api/stats")
    .then(function (s) {
      // A draw/checkin may finish while an older stats request is still pending.
      if (version !== statsVersion) return fetchStats();
      state.stats = s;
      if (s && Array.isArray(s.collected)) {
        var nextTimes = {};
        var nextDays = {};
        for (var i = 0; i < s.collected.length; i++) {
          var c = s.collected[i];
          if (c && c.roleId) {
            nextTimes[c.roleId] = c.times || 0;
            nextDays[c.roleId] = resolveRoleDays(c.roleId, c.times || 0, c.days);
          }
        }
        state.roleTimes = nextTimes;
        state.roleDays = nextDays;
        syncFusionFromTimes(nextTimes);
      }
      statsUpdatedAt = Date.now();
      return s;
    })
    .then(function (s) {
      if (statsRequest === request) statsRequest = null;
      return s;
    }, function (err) {
      if (statsRequest === request) statsRequest = null;
      throw err;
    });
  statsRequest = request;
  return request;
}

function loadStats() {
  return fetchStats()
    .then(function () {
      emit();
    })
    .catch(function () {
      /* 统计失败不阻塞主流程 */
    });
}

/* ---------------- 开卡包流程 ---------------- */

function findOffer(roleId) {
  for (var i = 0; i < state.offer.length; i++) {
    if (state.offer[i].id === roleId) return state.offer[i];
  }
  return null;
}

/** 打开卡包：先放大移动到撕包位，再等待玩家撕开；若正处于背面则顺滑翻回正面 */
function availableChances() {
  return state.quota && typeof state.quota.remaining === "number" ? Math.max(0, state.quota.remaining) : (state.draw ? 0 : 1);
}
function canOpenPack() {
  return !state.adBusy && !state.adMock && !state.shifting && availableChances() > 0;
}
function chooseSeries(seriesId) {
  if (state.anim.kind !== "pack" || state.adBusy || state.adMock || state.shifting) return;
  var s = pack.seriesOf(seriesId);
  if (!canOpenPack()) { toast("今日次数已用完，看视频得机会"); return; }
  state.selectedPacks = [];
  state.packCarousel = newPackCarousel(0);
  state.anim = { kind: "packPick", at: animation.now(), series: s.id };
  emit();
}
function newPackCarousel(index) {
  return packFlow.createCarousel(index);
}
/** 按下即冻结当前画面；接管后保持静止，直到重新进入选包页。 */
function pausePackCarousel() {
  var c = state.packCarousel;
  if (!c) return;
  c.position = packFlow.carouselPosition(c, animation.now());
  c.index = packFlow.packIndex(Math.round(c.position));
  c.auto = null;
}
function tickPackCarousel(time) {
  var c = state.packCarousel;
  if (state.anim.kind !== "packPick" || !c || state.pack3dActive) return false;
  if (state.tab !== "today" || !canOpenPack()) {
    c.auto = null;
    return false;
  }
  if (packMotion.reduced()) c.auto = null;
  c.position = packFlow.carouselPosition(c, time);
  c.index = packFlow.packIndex(Math.round(c.position));
  if (c.snap && time >= c.snap.at + c.snap.ms) {
    c.position = c.snap.to;
    c.index = packFlow.packIndex(c.position);
    c.snap = null;
  }
  return packFlow.carouselBusy(c, time);
}
function beginPackCarousel() {
  if (state.anim.kind !== "packPick" || !canOpenPack()) return null;
  if (!state.packCarousel) state.packCarousel = packFlow.createCarousel(0);
  tickPackCarousel(animation.now());
  var c = state.packCarousel;
  c.auto = null;
  c.snap = null; // 按下时从当前画面接管，不跳回上次中心
  c.dragging = true;
  emit();
  return c.position;
}
function dragPackCarousel(position) {
  var c = state.packCarousel;
  if (state.anim.kind !== "packPick" || !canOpenPack() || !c || !c.dragging || !isFinite(position)) return;
  c.position = position;
  emit();
}
function snapPackCarousel(slot, durationMs) {
  var c = state.packCarousel;
  if (state.anim.kind !== "packPick" || !c || !isFinite(slot)) return;
  var time = animation.now();
  c.position = packFlow.carouselPosition(c, time);
  c.auto = null;
  c.dragging = false;
  var target = Math.round(slot);
  if (Math.abs(c.position - target) < 0.000001) {
    c.position = target;
    c.index = packFlow.packIndex(target);
    c.snap = null;
  } else {
    c.snap = { from: c.position, to: target, at: time, ms: durationMs || packFlow.snapDuration(target - c.position) };
  }
  emit();
}
function centerPack(index, slot) {
  if (state.anim.kind !== "packPick" || !canOpenPack()) return;
  if (!Number.isInteger(index) || index < 0 || index >= packFlow.PACK_COUNT) return;
  if (!state.packCarousel) state.packCarousel = packFlow.createCarousel(0);
  var position = packFlow.carouselPosition(state.packCarousel, animation.now());
  // 明确槽位来自侧包命中区；直接调用时取首尾循环的最短路径。
  var target = Number.isInteger(slot) && packFlow.packIndex(slot) === index ? slot :
    index + Math.round((position - index) / packFlow.PACK_COUNT) * packFlow.PACK_COUNT;
  // 2D 点侧包沿用原来的短时居中，拖动松手按剩余槽距吸附。
  snapPackCarousel(target, packFlow.SNAP_MIN_MS);
}
function choosePack(index) {
  if (state.anim.kind !== "packPick" || !canOpenPack()) return;
  if (!Number.isInteger(index) || index < 0 || index >= packFlow.PACK_COUNT) return;
  if (!state.packCarousel) state.packCarousel = packFlow.createCarousel(0);
  tickPackCarousel(animation.now());
  var c = state.packCarousel;
  if (c.dragging || c.snap) return;
  if (index !== c.index) { centerPack(index); return; }
  pausePackCarousel();
  state.selectedPacks = [index];
  state.drawCount = Math.min(availableChances(), packFlow.PACK_COUNT);
  beginOpening(state.anim.series);
}
function beginOpening(seriesId) {
  var now = animation.now();
  var prev = state.anim || {};
  var curFlip = prev.flipP != null ? prev.flipP : flipProgress(prev, now);
  state.anim = {
    kind: "opening",
    at: now,
    series: seriesId,
    packIndex: state.selectedPacks[0],
    from3dRect: prev.kind === "packPick" && state.packCarousel ? state.packCarousel.from3dRect : null,
    fromCarouselOffset: prev.kind === "packPick" && state.packCarousel
      ? Math.round(state.packCarousel.position) - state.packCarousel.position : 0,
    flipFrom: curFlip,
    flipTo: 0,
    flipAt: curFlip > 0.001 ? now : 0,
  };
  emit();
}
function backToPackPick() {
  if (state.adBusy || state.shifting) return;
  if (state.anim.kind !== "packPick") return;
  state.packCarousel = null;
  state.anim = { kind: "pack", at: animation.now(), series: state.anim.series };
  emit();
}
function selectFusionRole(roleId) {
  var id = typeof roleId === "string" ? roleId : (roleId && roleId.id) || "";
  if (!id || !state.collection.cards.some(function (card) { return card.id === id; })) return;
  state.fusionRoleId = id;
  state.fusionSwipeOffset = 0;
  state.lastRoleId = id;
  state.scroll = 0;
  emit();
}
function stepFusionRole(direction) {
  if (state.tab !== "fusion" || state.selected || state.confirmModal || state.fusionCelebration || state.sharePreview || state.adMock) return false;
  var selected = catalog.fusionSelection(state);
  var next = selected.index + (direction > 0 ? 1 : direction < 0 ? -1 : 0);
  if (next === selected.index || next < 0 || next >= selected.cards.length) return false;
  selectFusionRole(selected.cards[next].id);
  return true;
}

/** Move the selected packet into place before accepting tear gestures. */
function enterTear() {
  var a = state.anim;
  if (!a || a.kind !== "opening" || !canOpenPack()) return;
  state.anim = {kind:"tear",at:a.at+pack.OPEN_MS,series:a.series,packIndex:a.packIndex,p:0,doneAt:0,recoilAt:0,tilt:0,tiltAt:0,tearDirection:1,flipAt:0,flipFrom:0,flipTo:0};
  emit();
}

/**
 * 划动距离推进封口剥离，起手位置和划动方向都不受撕线限制。
 * dx 和撕包阶段的投影宽度都使用设计稿单位，随当前视口换算。
 */
function swipeTear(dx,direction) {
  var a = state.anim;
  if (!a || a.kind !== "tear" || a.doneAt || !isFinite(dx) || !canOpenPack()) return;
  if ((a.p || 0) === 0 && (a.flipAt || a.flipTo || a.flipFrom)) { a.flipAt = 0; a.flipFrom = 0; a.flipTo = 0; } // 撕开只撕正面，翻面先回正面
  a.recoilAt = 0; // 手又动了，取消回弹
  var width = pack.tearRect(0, require("./env.js").viewport()).w;
  a.p = pack.clamp01((a.p || 0) + dx / (width * packFlow.TEAR_RATIO));
  // 左划向左倾斜，其余划动保持原来的拉扯倾角，幅度与回正时长不变。
  if (dx > 0) {
    a.tearDirection = direction === -1 ? -1 : 1;
    a.tilt = a.p * 8 * a.tearDirection; a.tiltAt = 0;
  }
  // 像素换算的浮点误差不能挡住刚好划满阈值的手势。
  if (a.p >= 1 - 1e-9) {
    a.p = 1;
    a.doneAt = animation.now(); // 撕通了，那一条开始飘走
    returnTearTilt(a);
    sfx.play("tear");
  }
  emit();
}

/** 整包倾斜独立于撕口进度；手势只改变角度，不改变撕开的距离。 */
function tiltTear(degrees) {
  var a = state.anim;
  if (!a || a.kind !== "tear" || a.doneAt || !isFinite(degrees)) return;
  a.tiltAt = 0;
  a.tilt = Math.max(-8, Math.min(8, degrees));
  emit();
}

function returnTearTilt(a) {
  if (!a.tilt) return;
  a.tiltFrom = a.tilt;
  a.tiltAt = animation.now() || 1;
}

/**
 * 松手：纸弹回去一点，但不会全退 —— 撕到哪儿算哪儿，
 * 玩家不用从头再划一遍。
 */
function releaseTear() {
  var a = state.anim;
  if (!a || a.kind !== "tear" || a.doneAt) return;
  var p = a.p || 0;
  if (p <= 0 && !a.tilt) return;
  if (p > 0) {
    a.recoilFrom = p;
    a.recoilTo = Math.max(0, p - 0.25);
    a.recoilAt = animation.now() || 1;
  }
  returnTearTilt(a);
  emit();
}

var TEAR_TILT_RETURN_MS = 420; // 撕开/松手后倾斜卡包平滑回正时长（替代过快的 260ms 瞬回）

/** 回弹缓动，由 app 每帧推一次；真的在动就返回 true（要连续出帧） */
function tickTear(tms) {
  var a = state.anim;
  if (!a || (a.kind !== "tear" && a.kind !== "tearFinish")) return false;
  var moving = false;
  if (a.recoilAt) {
    var t = animation.progress(a.recoilAt, 260, tms);
    a.p = animation.tween(a.recoilFrom, a.recoilTo, a.recoilAt, 260, "outCubic", tms);
    if (t >= 1) a.recoilAt = 0;
    moving = true;
  }
  if (a.tiltAt) {
    a.tilt = animation.tween(a.tiltFrom, 0, a.tiltAt, TEAR_TILT_RETURN_MS, "outCubic", tms);
    if (animation.progress(a.tiltAt, TEAR_TILT_RETURN_MS, tms) >= 1) a.tiltAt = 0;
    moving = true;
  }
  return moving;
}

/** 单击卡包：3D 翻面（正面 <-> 背面封条），只在还没开始撕时有效 */
function flipProgress(a, now) {
  return pack.sampleFlip(a, now, pack.PACK_FLIP_MS, false);
}
function flipPack() {
  var a = state.anim;
  if (!a || (a.kind !== "tear" && a.kind !== "pack")) return;
  if (a.kind === "tear" && (a.doneAt || (a.p || 0) > 0)) return;
  var now = animation.now();
  var cur = flipProgress(a, now);
  var to = cur >= 0.5 ? 0 : 1;
  a.flipFrom = cur; a.flipTo = to; a.flipAt = now;
  sfx.play("flip");
  emit();
}

/** 拖着翻面（选包页）：复用 pack.js 共享拖翻状态机；松手过半翻过去，不到半弹回来 */
function beginFlipDrag() {
  var a = state.anim;
  if (!a || a.kind !== "pack") return false;
  return pack.beginDragFlip(a, animation.now(), pack.PACK_FLIP_MS, false);
}
function dragFlip(dx, packW) {
  var a = state.anim;
  if (!a || a.kind !== "pack") return;
  if (pack.updateDragFlip(a, dx, packW)) emit();
}
function endFlipDrag() {
  var a = state.anim;
  if (!a || a.kind !== "pack") return;
  var res = pack.endDragFlip(a, animation.now(), { durationMs: pack.PACK_FLIP_MS });
  if (!res.active) return;
  if (res.flipped) sfx.play("flip");
  emit();
}
/** 双击卡包：直接拆包（等同于一次划满的撕开），从正面开始撕 */
function openPack() {
  var a = state.anim;
  if (!a || a.kind !== "tear" || a.doneAt || !canOpenPack()) return;
  a.flipAt = 0; a.flipFrom = 0; a.flipTo = 0;
  a.p = 1;
  a.doneAt = animation.now();
  returnTearTilt(a);
  sfx.play("tear");
  emit();
}
/** 撕通后锁定本次渲染器；慢到的 PAG 不能把 Canvas 完成段切走。 */
function enterTearFinish(mode, durationMs) {
  var a = state.anim;
  if (!a || a.kind !== "tear" || !a.doneAt) return;
  var pag = mode === "pag" && typeof durationMs === "number" && isFinite(durationMs) && durationMs > 0;
  state.anim = Object.assign({}, a, {kind:"tearFinish",finishMode:pag ? "pag" : "fallback",
    finishMs:pag ? durationMs : require("./tear-flight.js").DURATION_MS});
  emit();
}
function fallbackTearFinish() {
  var a = state.anim;
  if (!a || a.kind !== "tearFinish" || a.finishMode !== "pag") return;
  a.finishMode = "fallback"; // Keep the same deadline and extraction progress on renderer failure.
  emit();
}

function applyDrawResult(d) {
  invalidateStats();
  calendarDirty = true;
  collectionDirty = true;
  state.date = d.date;
  var norm = layout.normalizeDraw(d);
  if (norm && norm.role && norm.role.id) {
    recordRoleDate(norm.role.id, norm.date || d.date || state.date);
    var prevKnownTimes = Math.max(state.roleTimes[norm.role.id] || 0, fusion.getRoleCounts(state.fusion, norm.role.id).seenTimes);
    var nextTimesVal = typeof d.times === "number" && d.times > 0 ? d.times : (prevKnownTimes + 1);
    state.roleTimes[norm.role.id] = nextTimesVal;
    state.roleDays[norm.role.id] = resolveRoleDays(norm.role.id, nextTimesVal, d.days);
    norm.times = nextTimesVal;
    norm.days = state.roleDays[norm.role.id];
    norm.tier = fusion.TIER_PLAIN;
    norm.level = fusion.TIER_PLAIN;
    syncFusionFromTimes(state.roleTimes);
  }
  if (!Array.isArray(state.drawsToday)) state.drawsToday = [];
  var dupSeed = norm && norm.seed && state.drawsToday.some(function (item) { return item && item.seed === norm.seed; });
  if (norm && !dupSeed) state.drawsToday.push(norm);
  if (d.quota) state.quota = normalizeQuotaState(d.quota, state.drawsToday);
  else if (state.quota) {
    state.quota = normalizeQuotaState(Object.assign({}, state.quota, {
      used: (Number(state.quota.used) || 0) + 1,
      remaining: Math.max(0, (Number(state.quota.remaining) || 0) - 1),
    }), state.drawsToday);
  }
  return norm;
}
/** 撕通后按可用机会抽取 drawCount 张，每张独立随机（可重复），随后逐张揭晓。 */
function completeTear() {
  if (state.anim.kind !== "tear" && state.anim.kind !== "tearFinish") return Promise.resolve([]);
  if (!state.anim.doneAt) return Promise.resolve([]);
  if (!canOpenPack()) return Promise.resolve([]);
  state.packTorn = true;
  stopRing();
  state.ringSpin = 0;
  var series = state.anim.series;
  var count = Math.min(state.drawCount || 1, availableChances());
  state.shifting = true;
  emit();
  var collected = [];
  var chain = Promise.resolve();
  var ensureOffer = state.offer && state.offer.length ? Promise.resolve() :
    api.get("/api/draw/today").then(function (res) {
      if (res.quota) state.quota = normalizeQuotaState(res.quota, state.drawsToday);
      state.offer = (res.offer || []).slice(0, 9);
    });
  return ensureOffer.then(function () {
    count = Math.min(count, availableChances());
    if (count <= 0) throw { message: "今日次数已用完，看视频得机会" };
    if (!state.offer.length) throw { message: "今天还没有可抽的角色卡" };
    for (var i = 0; i < count; i++) {
      (function () {
        chain = chain.then(function () {
          if (availableChances() <= 0) throw { message: "今日次数已用完" };
          var slot = state.offer[Math.floor(Math.random() * state.offer.length)];
          return api.post("/api/draw", { roleId: slot.id }).then(function (d) {
            var norm = applyDrawResult(d);
            if (norm) collected.push(norm);
          });
        });
      })();
    }
    return chain;
  }).then(function () {
    state.shifting = false;
    if (!collected.length) throw { message: "没抽出来，再试一次" };
    state.revealDraws = collected;
    state.activeDrawIndex = Math.max(0, state.drawsToday.length - 1);
    state.revealIndex = 0;
    state.draw = collected[0];
    if (state.draw && state.draw.role) state.lastRoleId = state.draw.role.id;
    state.inPackFlow = false;
    state.anim = { kind: "reveal", at: animation.now(), series: series, count: collected.length, extracted: true };
    state.scroll = 0;
    sfx.play("settle");
    emit();
    loadStats();
    return collected;
  }).catch(function (err) {
    state.shifting = false;
    if (collected.length) {
      state.revealDraws = collected;
      state.activeDrawIndex = Math.max(0, state.drawsToday.length - 1);
      state.revealIndex = 0;
      state.draw = collected[0];
      state.inPackFlow = false;
      state.anim = { kind: "reveal", at: animation.now(), series: series, count: collected.length, extracted: true };
      emit();
      toast(msgOf(err));
      return collected;
    }
    state.inPackFlow = true;
    state.anim = { kind: "pack", at: animation.now(), series: series };
    emit();
    toast(msgOf(err));
    return [];
  });
}
function enterRing() { return completeTear(); }

// RING_MOTION_BEGIN
var RING_DRAG_K = 0.0062; // 约 1/RING.rx (1/160)，前排卡位移接近 1:1 跟手，单格约 113px
var RING_V_MAX = 0.012; // rad/ms
var RING_V_STOP = 0.00006;
var RING_SAMPLE_MS = 45;
var RING_FRICTION_MS = 520; // 滑行衰减时间常数，太小甩完就停、没手感

function addRingAngle(delta) {
  var next = (state.ringSpin || 0) + delta;
  // 回到 [-2π, 2π]：等价角度，手感连续
  var TAU = Math.PI * 2;
  if (next > TAU || next < -TAU) next = next % TAU;
  state.ringSpin = next;
}

function stopRing() {
  state.ringMotion = null;
}

/** 按下即接管：停在已显示的位置，不追补未显示的滑行。 */
function beginRing(tms) {
  stopRing();
  if (!state.anim || state.anim.kind !== "ring") return;
  if (tms == null) tms = Date.now();
  state.ringMotion = {
    v: 0,
    sampleAt: tms,
    lastAt: tms,
    dragging: true,
    sliding: false,
  };
}

/** 玩家左右拖动环：位移直接跟手，速度按事件间隔平滑。 */
function rotateRing(dx, tms) {
  if (!state.anim || state.anim.kind !== "ring") return;
  if (!isFinite(dx)) return;
  if (tms == null) tms = Date.now();

  var m = state.ringMotion;
  if (!m || !m.dragging) {
    beginRing(tms);
    m = state.ringMotion;
  }

  var dt = Math.max(0, tms - m.sampleAt);
  var delta = dx * RING_DRAG_K;
  addRingAngle(delta);

  // 极密事件限制分母，避免一个事件产生异常高速。
  var raw = delta / Math.max(4, dt);
  raw = Math.max(-RING_V_MAX, Math.min(RING_V_MAX, raw));
  var mix = 1 - Math.exp(-dt / RING_SAMPLE_MS);
  m.v += (raw - m.v) * mix;
  m.sampleAt = tms;
  m.lastAt = tms;
}

/** 松手前若停顿，削弱陈旧速度；超过 120ms 视为主动停住。 */
function releaseRing(tms, reduced) {
  var m = state.ringMotion;
  if (!state.anim || state.anim.kind !== "ring" ||
      !m || !m.dragging || reduced) {
    stopRing();
    return false;
  }
  if (tms == null) tms = Date.now();

  var age = Math.max(0, tms - m.sampleAt);
  m.v = age >= 120 ? 0 : m.v * Math.exp(-age / 80);
  m.dragging = false;
  m.lastAt = tms;

  if (Math.abs(m.v) <= RING_V_STOP) {
    stopRing();
    return false;
  }

  m.sliding = true;
  return true;
}

/** 指数摩擦的解析积分，帧间隔不影响总滑行距离。 */
function tickRing(tms, reduced) {
  if (!state.anim || state.anim.kind !== "ring") {
    stopRing();
    return false;
  }

  var m = state.ringMotion;
  if (!m || !m.sliding) return false;
  if (reduced) {
    stopRing();
    return false;
  }
  if (tms == null) tms = Date.now();

  var dt = Math.max(0, tms - m.lastAt);
  if (dt === 0) return true;

  var speed = Math.abs(m.v);
  if (speed <= RING_V_STOP) {
    stopRing();
    return false;
  }

  // 最后一帧只积分到停止阈值，避免长帧多滑一截。
  var stopDt = RING_FRICTION_MS * Math.log(speed / RING_V_STOP);
  var usedDt = Math.min(dt, stopDt);
  var decay = Math.exp(-usedDt / RING_FRICTION_MS);
  addRingAngle(m.v * RING_FRICTION_MS * (1 - decay));

  m.v *= decay;
  m.lastAt = tms;

  if (dt >= stopDt) {
    stopRing();
    return false;
  }
  return true;
}
// RING_MOTION_END

/** 环里点一张：翻开的这张就是本次抽取，失败后点它可重试；已落定槽位不可再翻 */
function flipCard(roleId, slotIndex) {
  stopRing(); // 翻牌即停环，残余速度不串到下一阶段
  if (state.anim.kind !== "ring") return;
  if (state.shifting || !hasRemainingQuota(state)) return;
  var matchedIdx = -1;
  if (typeof slotIndex === "number" && slotIndex >= 0 && slotIndex < state.offer.length &&
      state.offer[slotIndex] && state.offer[slotIndex].id === roleId) {
    matchedIdx = slotIndex;
  } else {
    for (var i = 0; i < state.offer.length; i++) {
      if (state.offer[i] && state.offer[i].id === roleId && !(state.flippedSlots && state.flippedSlots[i])) {
        matchedIdx = i;
        break;
      }
    }
    if (matchedIdx < 0) {
      for (var j = 0; j < state.offer.length; j++) {
        if (state.offer[j] && state.offer[j].id === roleId) {
          matchedIdx = j;
          break;
        }
      }
    }
  }
  if (matchedIdx < 0) return;
  // 同一槽位只能翻一次
  if (state.flippedSlots && state.flippedSlots[matchedIdx]) {
    toast("这张已经翻过啦，换一张试试");
    return;
  }
  var isRetrySame = state.picked.indexOf(roleId) >= 0 &&
    (typeof slotIndex !== "number" || state.pickedIndex < 0 || state.pickedIndex === matchedIdx);
  if (isRetrySame) {
    // 已翻开的牌重试：保留翻面时间与原槽位，不重复播放翻牌音效。
    if (state.pickedIndex < 0) state.pickedIndex = matchedIdx;
    state.anim = { kind: "top", at: animation.now() + pack.FLIP_MS, series: state.anim.series };
    emit();
    return;
  }
  if (state.picked.length >= 1) return;
  var now = animation.now();
  state.picked.push(roleId);
  state.pickedIndex = matchedIdx;
  state.slot = roleId;
  state.pickedAt[roleId] = now;
  sfx.play("flip");
  state.anim = { kind: "top", at: now + pack.FLIP_MS, series: state.anim.series };
  emit();
}

/** 翻开的这张就是本次抽取，飞起后自动确认；剩余次数 > 0 时揭晓后可继续在环上翻卡。 */
function confirmPick() {
  if (state.shifting || !hasRemainingQuota(state)) return Promise.resolve();
  if (!state.slot || state.picked.indexOf(state.slot) < 0) {
    return Promise.resolve();
  }
  var target = state.slot;
  var slotIndex = state.picked.indexOf(target);
  var ringSlotIndex = state.pickedIndex;
  var series = state.anim.series;
  state.shifting = true;
  emit();
  return api
    .post("/api/draw", { roleId: target })
    .then(function (d) {
      invalidateStats();
      calendarDirty = true;
      collectionDirty = true;
      state.date = d.date;
      var norm = layout.normalizeDraw(d);
      if (norm && norm.role && norm.role.id) {
        recordRoleDate(norm.role.id, norm.date || d.date || state.date);
        var prevKnownTimes = Math.max(
          state.roleTimes[norm.role.id] || 0,
          fusion.getRoleCounts(state.fusion, norm.role.id).seenTimes
        );
        var nextTimesVal = typeof d.times === "number" && d.times > 0
          ? d.times
          : (prevKnownTimes + 1);
        state.roleTimes[norm.role.id] = nextTimesVal;
        state.roleDays[norm.role.id] = resolveRoleDays(norm.role.id, nextTimesVal, d.days);
        norm.times = nextTimesVal;
        norm.days = state.roleDays[norm.role.id];
        // 抽到的永远是普卡材料，不再按重复次数自动升级
        norm.tier = fusion.TIER_PLAIN;
        norm.level = fusion.TIER_PLAIN;
        syncFusionFromTimes(state.roleTimes);
      }
      if (!Array.isArray(state.drawsToday)) state.drawsToday = [];
      var dupSeed = norm && norm.seed && state.drawsToday.some(function (item) { return item && item.seed === norm.seed; });
      if (norm && !dupSeed) state.drawsToday.push(norm);
      state.activeDrawIndex = Math.max(0, state.drawsToday.length - 1);
      state.draw = norm;
      if (norm && norm.role && norm.role.id) {
        state.lastRoleId = norm.role.id;
      }
      if (d.quota) {
        state.quota = normalizeQuotaState(d.quota, state.drawsToday);
      } else if (state.quota) {
        var nextUsed = (Number(state.quota.used) || 0) + 1;
        var nextRem = Math.max(0, (Number(state.quota.remaining) || 0) - 1);
        state.quota = normalizeQuotaState(Object.assign({}, state.quota, { used: nextUsed, remaining: nextRem }), state.drawsToday);
      }
      var moreLeft = Boolean(state.quota && state.quota.remaining > 0);
      if (ringSlotIndex >= 0) {
        if (!state.flippedSlots) state.flippedSlots = {};
        state.flippedSlots[ringSlotIndex] = {
          roleId: target,
          draw: norm,
          times: (norm && norm.times) || state.roleTimes[target] || 1,
          tier: fusion.TIER_PLAIN,
          level: fusion.TIER_PLAIN,
          at: animation.now(),
        };
      }
      state.picked = [];
      state.pickedIndex = -1;
      state.pickedAt = {};
      state.slot = "";
      if (!moreLeft) {
        state.offer = [];
        state.inPackFlow = false;
        stopRing();
        state.ringSpin = 0;
      } else {
        state.inPackFlow = true;
      }
      state.anim = { kind: "reveal", at: animation.now(), series: series, slotIndex: slotIndex, moreLeft: moreLeft };
      state.scroll = 0;
      state.shifting = false;
      sfx.play("settle");
      emit();
      return loadStats();
    })
    .catch(function (err) {
      state.shifting = false;
      if (state.anim.kind === "top") {
        state.anim = { kind: "ring", at: animation.now(), series: series };
      }
      emit();
      toast(msgOf(err));
      throw err;
    });
}

/** 揭晓后去今日看全部（多卡合并 ×N）；剩余机会保留在抽卡页。 */
function finishReveal() {
  if (state.anim.kind !== "reveal") return;
  if (state.revealIndex + 1 < state.revealDraws.length) return;
  if (state.revealDraws.length) state.draw = state.revealDraws[state.revealDraws.length - 1];
  state.activeDrawIndex = Math.max(0, state.drawsToday.length - 1);
  state.revealSummaryDraws = state.revealDraws.length > 1 ? state.revealDraws.slice() : [];
  state.inPackFlow = state.revealSummaryDraws.length > 0;
  state.anim = { kind: state.inPackFlow ? "summary" : "", at: 0, series: "" };
  state.revealDraws = [];
  state.revealIndex = 0;
  state.scroll = 0;
  emit();
}
/** 一次撕开后逐张看卡，最后一张才回今日。 */
function advanceReveal() {
  if (state.anim.kind !== "reveal" || state.adBusy || state.adMock) return false;
  var next = state.revealIndex + 1;
  if (next >= state.revealDraws.length) { finishReveal(); return false; }
  state.revealIndex = next;
  state.draw = state.revealDraws[next];
  if (state.draw && state.draw.role) state.lastRoleId = state.draw.role.id;
  state.anim = Object.assign({}, state.anim, { at: animation.now() });
  emit();
  return true;
}
function finishDrawing() {
  if (state.anim.kind === "reveal") { advanceReveal(); return; }
  state.revealSummaryDraws = [];
  stopRing();
  state.inPackFlow = false;
  state.anim = { kind: "", at: 0, series: "" };
  state.scroll = 0;
  emit();
}
/** 进抽卡页：额度用完/还有都保留此页（选包 + 看视频得机会都在这里）。 */
function resumeDraw(opts) {
  state.tab = "today";
  state.selected = null;
  state.scroll = 0;
  state.inPackFlow = true;
  state.selectedPacks = [];
  state.revealDraws = [];
  state.revealSummaryDraws = [];
  state.revealIndex = 0;
  state.drawCount = availableChances() || 1;
  state.packCarousel = opts && opts.pickPack ? newPackCarousel(0) : null;
  state.anim = { kind: opts && opts.pickPack ? "packPick" : "pack", at: animation.now(), series: (state.anim && state.anim.series) || "joy" };
  emit();
  if (!state.offer || !state.offer.length) {
    return api.get("/api/draw/today").then(function (res) {
      if (res.quota) state.quota = normalizeQuotaState(res.quota, state.drawsToday);
      state.offer = (res.offer || []).slice(0, 9);
      emit();
      return true;
    }).catch(function () { return true; });
  }
  return Promise.resolve(true);
}
/** 纯函数：将今日多张索引限制在合法范围 [0, length - 1]，首尾不越界 */
function clampTodayIndex(index, length) {
  var len = Math.max(0, Math.floor(Number(length) || 0));
  if (len <= 0) return 0;
  var n = Math.floor(Number(index));
  if (!isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n >= len) return len - 1;
  return n;
}

/** 今日页切换查看当天抽到的某张卡 */
function selectTodayDraw(index) {
  if (!Array.isArray(state.drawsToday) || !state.drawsToday.length) return false;
  var next = clampTodayIndex(index, state.drawsToday.length);
  if (next === state.activeDrawIndex && state.draw === state.drawsToday[next]) return false;
  state.activeDrawIndex = next;
  state.draw = state.drawsToday[next];
  if (state.draw && state.draw.role && state.draw.role.id) {
    state.lastRoleId = state.draw.role.id;
  }
  state.scroll = 0;
  emit();
  return true;
}

/** 今日页按步长切换（delta: +1 下一张 / -1 上一张），首尾不越界 */
function stepTodayDraw(delta) {
  var list = Array.isArray(state.drawsToday) ? state.drawsToday : [];
  if (list.length <= 1) {
    return { changed: false, index: clampTodayIndex(state.activeDrawIndex, list.length), count: list.length };
  }
  var cur = clampTodayIndex(state.activeDrawIndex, list.length);
  var next = clampTodayIndex(cur + (Number(delta) || 0), list.length);
  if (next === cur) {
    return { changed: false, index: cur, count: list.length };
  }
  state.activeDrawIndex = next;
  state.draw = list[next];
  if (state.draw && state.draw.role && state.draw.role.id) {
    state.lastRoleId = state.draw.role.id;
  }
  state.scroll = 0;
  emit();
  return { changed: true, index: next, count: list.length };
}

function prevTodayDraw() {
  return stepTodayDraw(-1);
}

function nextTodayDraw() {
  return stepTodayDraw(1);
}

var adSessionSeq = 0;

/** #121 取消预览模拟激励视频（不预扣/不发放 +1，立即失效当前会话令牌并清除播放态，防旧微任务覆盖后续重播） */
function cancelAdMock() {
  var ad = require("./ad.js");
  var mockActive = typeof ad.isMockActive === "function" && ad.isMockActive();
  if (!state.adMock && !mockActive) return false;
  adSessionSeq++;
  var cancelled = typeof ad.cancelMockAd === "function" ? ad.cancelMockAd("cancelled") : false;
  state.adMock = null;
  state.adBusy = false;
  toast("已取消观看，未发放抽卡机会");
  return Boolean(cancelled || mockActive || true);
}

/** 看激励视频领取 +1 次抽卡机会（#121 开始播放绝不预扣，满 3 秒完播才发奖 +1；取消完整无副作用可重看；连点/重入不双发） */
function watchAdForQuota(opts) {
  if (state.adBusy || state.adMock || state.shifting) return Promise.resolve({ ok: false, reason: "busy" });
  if (state.quota && !canWatchAd(state.quota, state.drawsToday)) {
    state.quota = normalizeQuotaState(state.quota, state.drawsToday);
    emit();
    toast("今日视频已用完");
    return Promise.resolve({ ok: false, reason: "limit" });
  }
  var ad = require("./ad.js");
  var mySeq = ++adSessionSeq;
  var grantedOnce = false;
  state.adBusy = true;
  emit();
  var adOpts = Object.assign({}, opts || {}, {
    onProgress: function (info) {
      if (mySeq !== adSessionSeq) return;
      state.adMock = info || null;
      emit();
    },
  });
  return ad
    .showRewardedAd(adOpts)
    .then(function (res) {
      // 若本次会话已被 cancelAdMock 取消或被新会话取代，绝不清理新会话状态、绝不发奖
      if (mySeq !== adSessionSeq) {
        return { ok: false, reason: (res && res.reason) || "cancelled" };
      }
      state.adMock = null;
      if (!res || res.completed !== true || grantedOnce) {
        state.adBusy = false;
        emit();
        if (res && res.message) toast(res.message);
        return { ok: false, reason: (res && res.reason) || "incomplete" };
      }
      grantedOnce = true;
      return api.post("/api/draw/ad-grant", {}).then(function (data) {
        if (mySeq !== adSessionSeq) return { ok: false, reason: "cancelled" };
        if (data && data.quota) {
          state.quota = normalizeQuotaState(data.quota, state.drawsToday);
        } else if (state.quota) {
          var curNorm = normalizeQuotaState(state.quota, state.drawsToday);
          var nextGrants = Math.min(curNorm.adMax, curNorm.adGrants + 1);
          var nextRem = Math.max(0, curNorm.remaining + 1);
          state.quota = normalizeQuotaState(Object.assign({}, curNorm, { adGrants: nextGrants, remaining: nextRem }), state.drawsToday);
        }
        // #166: a reward changes quota only; retain the page and its next-video entry.
        state.adBusy = false;
        state.adMock = null;
        toast("已获得 +1 次抽卡机会");
        emit();
        return { ok: true, quota: state.quota };
      });
    })
    .catch(function (err) {
      if (mySeq !== adSessionSeq) return { ok: false, reason: "cancelled" };
      if (mySeq === adSessionSeq) {
        state.adMock = null;
        state.adBusy = false;
      }
      var isAdLimit = Boolean(err && err.code === "AD_LIMIT");
      if (isAdLimit) {
        // #106 后端/预览端确认 AD_LIMIT 时，立即把客户端 quota 置为已耗尽并触发重绘，随后静默拉取权威配额对账
        var curQ = normalizeQuotaState(state.quota || { base: 1, adMax: 2, cap: 3, holiday: 0, used: 0, remaining: 0 }, state.drawsToday);
        var exhaustedGrants = Math.max(curQ.adGrants, curQ.adMax, Math.max(0, curQ.cap - curQ.base));
        state.quota = normalizeQuotaState(Object.assign({}, curQ, { adGrants: exhaustedGrants }), state.drawsToday);
      }
      emit();
      toast(msgOf(err));
      if (isAdLimit) {
        api.get("/api/draw/today").then(function (tRes) {
          if (tRes && tRes.quota) {
            state.quota = normalizeQuotaState(tRes.quota, Array.isArray(tRes.drawsToday) ? tRes.drawsToday : state.drawsToday);
            emit();
          }
        }).catch(function () {});
      }
      return { ok: false, reason: isAdLimit ? "limit" : "error", error: err };
    });
}

/** 现在流程在哪一步；已落定且揭晓结束、且不在多抽流程中则为空 */
function stage() {
  if (state.anim && state.anim.kind === "reveal") return "reveal";
  if (state.inPackFlow) return (state.anim && state.anim.kind) || "pack";
  if (state.draw) return "";
  return (state.anim && state.anim.kind) || "pack";
}

/* ---------------- 日历 ---------------- */

function loadCalendar(year, month) {
  var reqId = ++calendarReqId;
  var first = new Date(year, month - 1, 1);
  var last = new Date(year, month, 0);
  function d2(n) {
    return n < 10 ? "0" + n : String(n);
  }
  var from = first.getFullYear() + "-" + d2(first.getMonth() + 1) + "-01";
  var to = last.getFullYear() + "-" + d2(last.getMonth() + 1) + "-" + d2(last.getDate());

  state.calendar.year = year;
  state.calendar.month = month;
  state.calendar.loading = true;
  state.calendar.error = "";
  emit();

  return api
    .get("/api/calendar?from=" + from + "&to=" + to)
    .then(function (res) {
      if (reqId !== calendarReqId) return;
      calendarDirty = false;
      state.calendar = {
        year: year,
        month: month,
        cells: buildCells(year, month, res.entries || [], res.today),
        streak: res.streak || 0,
        loading: false,
        error: "",
      };
      emit();
    })
    .catch(function (err) {
      if (reqId !== calendarReqId) return;
      state.calendar.loading = false;
      state.calendar.error = msgOf(err);
      emit();
    });
}

/** 6 行 x 7 列;首格为周一,空白补 null；同日多抽按日分组到 entries[] */
function buildCells(year, month, entries, today) {
  var byDate = {};
  (entries || []).forEach(function (e) {
    if (!e || !e.date) return;
    if (!byDate[e.date]) byDate[e.date] = [];
    byDate[e.date].push(e);
  });
  var daysInMonth = new Date(year, month, 0).getDate();
  var firstWeekday = new Date(year, month - 1, 1).getDay(); // 0=周日
  var lead = (firstWeekday + 6) % 7; // 周一为一周起点
  var mm = month < 10 ? "0" + month : String(month);

  var cells = [];
  for (var i = 0; i < lead; i++) cells.push({ type: "blank" });
  for (var d = 1; d <= daysInMonth; d++) {
    var dd = d < 10 ? "0" + d : String(d);
    var date = year + "-" + mm + "-" + dd;
    var list = byDate[date] || [];
    cells.push({
      type: "day",
      day: d,
      date: date,
      entries: list,
      count: list.length,
      entry: list.length ? list[list.length - 1] : null,
      isToday: date === today,
      future: today ? date > today : false,
    });
  }
  while (cells.length % 7 !== 0) cells.push({ type: "blank" });
  return cells;
}

/* ---------------- 图鉴 ---------------- */

function loadCollection() {
  var reqId = ++collectionReqId;
  if (!state.collection.cards || state.collection.cards.length === 0) state.collection.loading = true;
  state.collection.error = "";
  emit();

  return fetchStats()
    .then(function (s) {
      if (reqId !== collectionReqId) return;
      collectionDirty = false;
      var map = {};
      var daysMap = {};
      (s.collected || []).forEach(function (c) {
        map[c.roleId] = c.times;
        daysMap[c.roleId] = resolveRoleDays(c.roleId, c.times, c.days);
      });
      syncFusionFromTimes(map);
      var inv = state.fusion || fusion.createEmptyInventory();
      state.collection = {
        loading: false,
        error: "",
        cards: catalog.roles().map(function (r) {
          var counts = fusion.getRoleCounts(inv, r.id);
          var owned = Boolean(map[r.id]) || fusion.hasOwned(inv, r.id);
          var maxTier = fusion.tierOf(inv, r.id) || (owned ? 1 : 0);
          var dispTier = fusion.displayTierOf(inv, r.id) || (owned ? 1 : 0);
          var roleTimes = map[r.id] || 0;
          var roleDays = Object.prototype.hasOwnProperty.call(daysMap, r.id)
            ? daysMap[r.id]
            : resolveRoleDays(r.id, roleTimes);
          return {
            id: r.id,
            name: r.name,
            camp: r.camp || "",
            emoji: r.emoji,
            tagline: r.tagline,
            intro: r.intro,
            motto: r.motto,
            series: r.series,
            gradient: r.gradient,
            accent: r.accent,
            taskCount: (r.tasks || []).length,
            days: roleDays,
            times: roleTimes,
            maxTier: maxTier,
            displayTier: dispTier,
            tier: dispTier,
            level: dispTier,
            fusionCounts: counts,
            owned: owned,
          };
        }),
      };
      emit();
    })
    .catch(function (err) {
      if (reqId !== collectionReqId) return;
      state.collection.loading = false;
      state.collection.error = msgOf(err);
      emit();
    });
}

/* ---------------- 通用 ---------------- */

function buildCollectionCardsFromLocal() {
  var inv = state.fusion || fusion.createEmptyInventory();
  var timesMap = state.roleTimes || {};
  var daysMap = state.roleDays || {};
  return catalog.roles().map(function (r) {
    var counts = fusion.getRoleCounts(inv, r.id);
    var roleTimes = Math.max(timesMap[r.id] || 0, counts.seenTimes || 0);
    var owned = roleTimes > 0 || fusion.hasOwned(inv, r.id);
    var maxTier = fusion.tierOf(inv, r.id) || (owned ? 1 : 0);
    var dispTier = fusion.displayTierOf(inv, r.id) || (owned ? 1 : 0);
    var roleDays = Object.prototype.hasOwnProperty.call(daysMap, r.id)
      ? daysMap[r.id]
      : resolveRoleDays(r.id, roleTimes);
    return {
      id: r.id,
      name: r.name,
      camp: r.camp || "",
      emoji: r.emoji,
      tagline: r.tagline,
      intro: r.intro,
      motto: r.motto,
      series: r.series,
      gradient: r.gradient,
      accent: r.accent,
      taskCount: (r.tasks || []).length,
      days: roleDays,
      times: roleTimes,
      maxTier: maxTier,
      displayTier: dispTier,
      tier: dispTier,
      level: dispTier,
      fusionCounts: counts,
      owned: owned,
    };
  });
}

function setTab(tab) {
  var nextTab = normalizeTab(tab);
  // #234：今日始终回到已抽到的卡与任务，抽卡仅由明确的抽卡入口进入。
  if (nextTab === "today" && state.draw && state.inPackFlow &&
      (state.anim.kind === "pack" || state.anim.kind === "packPick" || state.anim.kind === "summary")) {
    state.tab = "today";
    state.selected = null;
    finishDrawing();
    return;
  }
  if (state.tab === nextTab) return;
  state.sheetStoryReturn = null;
  state.sheetStoryPending = false;
  if (state.anim.kind === "packPick") pausePackCarousel();
  state.tab = nextTab;
  state.fusionSwipeOffset = 0;
  state.selected = null;
  state.fusionCelebration = null;
  state.scroll = 0;
  state.scrollMax = 0;
  state.sheetScroll = 0;
  state.sheetScrollMax = 0;
  state.sheetScrollBeforeExpand = 0;
  state.sheetScrollAfterExpand = 0;
  state.sheetAutoScrollTo = "";
  state.sheetFocus = "";
  state.sheetIntroExpanded = false;
  emit();
  if ((nextTab === "collection" || nextTab === "fusion") && (state.collection.cards.length === 0 || state.collection.error || collectionDirty)) {
    var localCards = buildCollectionCardsFromLocal();
    if (localCards.length && state.collection.cards.length === 0) {
      state.collection = { loading: false, error: "", cards: localCards };
    }
    loadCollection();
  } else if (nextTab === "today") {
    refreshIfDayRolled();
  }
}

function openCollectionRole(roleId) {
  state.sheetStoryReturn = null;
  state.sheetStoryPending = false;
  var id = typeof roleId === "string" ? roleId : (roleId && roleId.id) || "";
  state.tab = "fusion";
  if (id) { state.fusionRoleId = id; state.lastRoleId = id; }
  state.selected = null;
  state.scroll = 0;
  state.scrollMax = 0;
  emit();
  if (!state.collection.cards || state.collection.cards.length === 0 || state.collection.error || collectionDirty) {
    var localCards = buildCollectionCardsFromLocal();
    if (localCards.length) {
      state.collection = { loading: false, error: "", cards: localCards };
      collectionDirty = false;
      emit();
      return Promise.resolve(true);
    }
    return loadCollection().then(function () { return true; });
  }
  return Promise.resolve(true);
}
function setCollectionFilter(filter) {
  state.collectionFilter = ['all', 'owned', 'missing', 'fusible'].indexOf(filter) >= 0 ? filter : 'all';
  state.scroll = 0; state.collectionAnchor = null; emit();
}
function setCollectionQuery(query) {
  state.collectionQuery = String(query || '').trim().slice(0, 40);
  state.scroll = 0; state.collectionAnchor = null; emit();
}
function selectCard(card) {
  state.sheetStoryReturn = null;
  state.sheetStoryPending = false;
  if (!state.selected && state.tab === 'collection' && card) {
    state.collectionAnchor = {roleId: card.id, scroll: state.scroll || 0, at: 0};
  }
  state.selected = card;
  state.fusionCelebration = null;
  if (card && card.id && card.owned !== false) {
    state.lastRoleId = card.id;
  }
  state.sheetScroll = 0;
  state.sheetScrollMax = 0;
  state.sheetScrollBeforeExpand = 0;
  state.sheetScrollAfterExpand = 0;
  state.sheetAutoScrollTo = "";
  state.sheetFocus = "";
  state.sheetIntroExpanded = false;
  if (card && card.id) {
    refreshCollectionFusion();
  }
  emit();
}

function closeSelected() {
  state.sheetStoryReturn = null;
  state.sheetStoryPending = false;
  if (state.tab === 'collection' && state.collectionAnchor) {
    state.scroll = state.collectionAnchor.scroll;
    state.collectionAnchor.at = animation.now();
  }
  state.selected = null;
  state.fusionCelebration = null;
  state.sheetScroll = 0;
  state.sheetScrollMax = 0;
  state.sheetScrollBeforeExpand = 0;
  state.sheetScrollAfterExpand = 0;
  state.sheetAutoScrollTo = "";
  state.sheetFocus = "";
  state.sheetIntroExpanded = false;
  emit();
}

function openSheetStory(targetScroll) {
  if (!state.selected || state.selected.owned === false) return false;
  if (!state.sheetStoryReturn) {
    state.sheetStoryReturn = {roleId: state.selected.id, scroll: state.sheetScroll,
      introExpanded: state.sheetIntroExpanded, beforeExpand: state.sheetScrollBeforeExpand, afterExpand: state.sheetScrollAfterExpand};
  }
  state.sheetAutoScrollTo = "";
  state.sheetStoryPending = true;
  state.sheetScroll = Math.max(0, Math.min(state.sheetScrollMax || 0, targetScroll || 0));
  emit();
  return true;
}

function returnToSheetDetail() {
  var saved = state.sheetStoryReturn;
  state.sheetStoryReturn = null;
  state.sheetStoryPending = false;
  state.sheetAutoScrollTo = "";
  state.sheetFocus = "";
  if (saved && state.selected && saved.roleId === state.selected.id) {
    state.sheetScroll = saved.scroll;
    state.sheetIntroExpanded = saved.introExpanded;
    state.sheetScrollBeforeExpand = saved.beforeExpand;
    state.sheetScrollAfterExpand = saved.afterExpand;
  } else state.sheetScroll = 0;
  emit();
}

function toggleSheetIntro(force) {
  if (state.selected && state.selected.owned === false) {
    state.sheetIntroExpanded = false;
    state.sheetAutoScrollTo = "";
    return false;
  }
  var next = typeof force === "boolean" ? force : !state.sheetIntroExpanded;
  state.sheetFocus = "";
  if (next && !state.sheetIntroExpanded) {
    state.sheetScrollBeforeExpand = typeof state.sheetScroll === "number" ? state.sheetScroll : 0;
    state.sheetScrollAfterExpand = state.sheetScrollBeforeExpand;
    state.sheetIntroExpanded = true;
    state.sheetAutoScrollTo = "intro";
  } else if (!next && state.sheetIntroExpanded) {
    state.sheetIntroExpanded = false;
    state.sheetAutoScrollTo = "";
    var pre = typeof state.sheetScrollBeforeExpand === "number" ? state.sheetScrollBeforeExpand : 0;
    var autoAfter = typeof state.sheetScrollAfterExpand === "number" ? state.sheetScrollAfterExpand : (pre + 140);
    if (state.sheetScroll > pre && state.sheetScroll <= Math.max(pre + 180, autoAfter + 24)) {
      state.sheetScroll = pre;
    }
  } else {
    state.sheetIntroExpanded = next;
  }
  emit();
  return state.sheetIntroExpanded;
}

function openConfirm(opts) {
  var o = opts && typeof opts === "object" ? opts : {};
  state.confirmModal = {
    title: String(o.title || "确认操作"),
    message: String(o.message || ""),
    confirmText: String(o.confirmText || "确认"),
    cancelText: String(o.cancelText || "取消"),
    danger: Boolean(o.danger),
    onConfirm: typeof o.onConfirm === "function" ? o.onConfirm : null,
    onCancel: typeof o.onCancel === "function" ? o.onCancel : null,
  };
  emit();
  return state.confirmModal;
}

function resolveConfirm(confirmed) {
  var modal = state.confirmModal;
  if (!modal) return false;
  state.confirmModal = null;
  emit();
  if (confirmed) {
    if (typeof modal.onConfirm === "function") modal.onConfirm();
  } else {
    if (typeof modal.onCancel === "function") modal.onCancel();
  }
  return true;
}

function openSharePreview(role, date) {
  if (!role || !role.id) return false;
  state.sharePreview = { role: role, date: date || "", at: animation.now() };
  emit();
  return true;
}
function closeSharePreview() {
  if (!state.sharePreview) return false;
  state.sharePreview = null;
  emit();
  return true;
}
function closeConfirm() {
  return resolveConfirm(false);
}

module.exports = {
  state: state,
  subscribe: subscribe,
  emit: emit,
  toast: toast,
  openSharePreview: openSharePreview,
  closeSharePreview: closeSharePreview,
  resetToast: resetToast,
  logicalDate: logicalDate,
  quotaRefreshText: layout.quotaRefreshText,
  setCollectionFilter: setCollectionFilter,
  setCollectionQuery: setCollectionQuery,
  loadToday: loadToday,
  refreshIfDayRolled: refreshIfDayRolled,
  loadStats: loadStats,
  chooseSeries: chooseSeries,
  choosePack: choosePack,
  centerPack: centerPack,
  beginPackCarousel: beginPackCarousel,
  dragPackCarousel: dragPackCarousel,
  snapPackCarousel: snapPackCarousel,
  tickPackCarousel: tickPackCarousel,
  pausePackCarousel: pausePackCarousel,
  availableChances: availableChances,
  canOpenPack: canOpenPack,
  backToPackPick: backToPackPick,
  selectFusionRole: selectFusionRole,
  stepFusionRole: stepFusionRole,
  completeTear: completeTear,
  advanceReveal: advanceReveal,
  enterTear: enterTear,
  swipeTear: swipeTear,
  tiltTear: tiltTear,
  releaseTear: releaseTear,
  tickTear: tickTear,
  enterTearFinish: enterTearFinish,
  fallbackTearFinish: fallbackTearFinish,
  enterRing: enterRing,
  rotateRing: rotateRing,
  beginRing: beginRing,
  releaseRing: releaseRing,
  stopRing: stopRing,
  tickRing: tickRing,
  flipCard: flipCard,
  flipPack: flipPack,
  beginFlipDrag: beginFlipDrag,
  dragFlip: dragFlip,
  endFlipDrag: endFlipDrag,
  openPack: openPack,
  flipProgress: flipProgress,
  stage: stage,
  finishReveal: finishReveal,
  finishDrawing: finishDrawing,
  resumeDraw: resumeDraw,
  clampTodayIndex: clampTodayIndex,
  selectTodayDraw: selectTodayDraw,
  stepTodayDraw: stepTodayDraw,
  prevTodayDraw: prevTodayDraw,
  nextTodayDraw: nextTodayDraw,
  watchAdForQuota: watchAdForQuota,
  cancelAdMock: cancelAdMock,
  canWatchAd: canWatchAd,
  levelOf: levelOf,
  normalizeTab: normalizeTab,
  fuseCard: fuseCard,
  closeFusionCelebration: closeFusionCelebration,
  setCardDisplayTier: setCardDisplayTier,
  reloadFusion: reloadFusion,
  syncFusionFromTimes: syncFusionFromTimes,
  openCollectionRole: openCollectionRole,
  confirmPick: confirmPick,
  loadCalendar: loadCalendar,
  loadCollection: loadCollection,
  setTab: setTab,
  selectCard: selectCard,
  closeSelected: closeSelected,
  openSheetStory: openSheetStory,
  saveStoryProgress: saveStoryProgress,
  returnToSheetDetail: returnToSheetDetail,
  toggleSheetIntro: toggleSheetIntro,
  openConfirm: openConfirm,
  resolveConfirm: resolveConfirm,
  closeConfirm: closeConfirm,
  recordRoleDate: recordRoleDate,
  resolveRoleDays: resolveRoleDays,
  clearRoleDates: clearRoleDates,
  buildCells: buildCells,
};
