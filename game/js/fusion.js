/**
 * 卡牌合成与本地库存纯逻辑模块（零画布依赖，可直接 Node 单测）。
 *
 * 规则：
 * - 三档：普卡(plain, tier=1) / 彩光卡(holo, tier=2) / 特效卡(effect, tier=3)
 * - 合成配方：由单一配置常量 COST_HOLO / COST_EFFECT 决定（当前测试档：普卡 ×2 -> 彩光 ×1；彩光 ×2 -> 特效 ×1）
 * - 特效卡只能合成兑换、不能直接抽到；抽到的永远是普卡材料
 * - 已拥有特效卡（effect === 1）时禁止再合成特效，不扣材料
 * - 最高已拥有档位 tierOf：effect(3) > holo(2) > plain(1) > none(0)
 * - 图鉴展示档位 displayTierOf：支持按卡持久保存用户选择的展示档位（entry.displayTier，0/缺省=跟随最高档）；
 *   合成会消耗低档材料（plain/holo 可能变 0），但低档是该卡的基础/前置形态，因此最高档 >= 目标档即算已解锁可选；
 *   若所选档位未解锁则安全回退至最高档。
 * - 同步水位：以累计抽卡次数 times 为水位 seenTimes，times > seenTimes 时 plain += (times - seenTimes)
 *   首次迁移无记录时 plain = times；times 变小（换账号/重置）不扣材料不崩溃，保留原水位与材料
 */

var env = require("./env.js");

var STORAGE_KEY = "roles.fusion.v1";
var VERSION = 1;
var TIER_NONE = 0;
var TIER_PLAIN = 1;
var TIER_HOLO = 2;
var TIER_EFFECT = 3;
var COST_HOLO = 2;
var COST_EFFECT = 2;

var TIER_NAMES = {
  0: "未拥有",
  1: "普卡",
  2: "彩光",
  3: "特效",
};

var PARALLAX_ROLES = {
  psycheeros: true,
};

var ATHENA_FX_ROLES = {
  athena: true,
};

function toNonNegInt(v) {
  var n = Math.floor(Number(v));
  if (!isFinite(n) || n < 0) return 0;
  return n;
}

function roleIdOf(roleOrId) {
  if (!roleOrId) return "";
  if (typeof roleOrId === "string") return roleOrId.trim();
  if (typeof roleOrId === "object") {
    if (typeof roleOrId.id === "string" && roleOrId.id) return roleOrId.id.trim();
    if (typeof roleOrId.roleId === "string" && roleOrId.roleId) return roleOrId.roleId.trim();
  }
  return "";
}

function normalizeDisplayTier(v) {
  var n = Math.floor(Number(v));
  if (n === TIER_PLAIN || n === TIER_HOLO || n === TIER_EFFECT) return n;
  return TIER_NONE;
}

function createEmptyInventory() {
  return { version: VERSION, roles: {} };
}

function normalizeRoleEntry(entry) {
  if (!entry || typeof entry !== "object") {
    return { plain: 0, holo: 0, effect: 0, seenTimes: 0, displayTier: TIER_NONE };
  }
  return {
    plain: toNonNegInt(entry.plain),
    holo: toNonNegInt(entry.holo),
    effect: toNonNegInt(entry.effect) >= 1 ? 1 : 0,
    seenTimes: toNonNegInt(entry.seenTimes),
    displayTier: normalizeDisplayTier(entry.displayTier),
  };
}

function normalizeInventory(raw) {
  var parsed = raw;
  if (typeof raw === "string") {
    if (!raw.trim()) return createEmptyInventory();
    try {
      parsed = JSON.parse(raw);
    } catch (_) {
      return createEmptyInventory();
    }
  }
  if (!parsed || typeof parsed !== "object") return createEmptyInventory();
  var roles = {};
  if (parsed.roles && typeof parsed.roles === "object") {
    var keys = Object.keys(parsed.roles);
    for (var i = 0; i < keys.length; i++) {
      var id = String(keys[i] || "").trim();
      if (!id) continue;
      roles[id] = normalizeRoleEntry(parsed.roles[id]);
    }
  }
  return { version: VERSION, roles: roles };
}

function cloneInventory(inv) {
  var norm = normalizeInventory(inv);
  var out = { version: VERSION, roles: {} };
  var keys = Object.keys(norm.roles);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var r = norm.roles[k];
    out.roles[k] = {
      plain: r.plain,
      holo: r.holo,
      effect: r.effect,
      seenTimes: r.seenTimes,
      displayTier: r.displayTier,
    };
  }
  return out;
}

function resolveStorage(customStorage) {
  if (customStorage && typeof customStorage.getStorageSync === "function" && typeof customStorage.setStorageSync === "function") {
    return customStorage;
  }
  try {
    var w = env.getWx();
    if (w && typeof w.getStorageSync === "function" && typeof w.setStorageSync === "function") {
      return w;
    }
  } catch (_) {}
  return null;
}

function loadInventory(customStorage) {
  var st = resolveStorage(customStorage);
  if (!st) return createEmptyInventory();
  try {
    var raw = st.getStorageSync(STORAGE_KEY);
    if (!raw) return createEmptyInventory();
    return normalizeInventory(raw);
  } catch (_) {
    return createEmptyInventory();
  }
}

function saveInventory(inv, customStorage) {
  var norm = normalizeInventory(inv);
  var st = resolveStorage(customStorage);
  if (!st) return false;
  try {
    st.setStorageSync(STORAGE_KEY, JSON.stringify(norm));
    return true;
  } catch (_) {
    return false;
  }
}

function clearInventory(customStorage) {
  var st = resolveStorage(customStorage);
  if (!st) return false;
  try {
    if (typeof st.removeStorageSync === "function") {
      st.removeStorageSync(STORAGE_KEY);
    } else {
      st.setStorageSync(STORAGE_KEY, "");
    }
    return true;
  } catch (_) {
    return false;
  }
}

/** 同步单个角色的累计抽卡次数水位；返回 { inventory, changed }，不修改原入参 */
function syncRoleTimes(inv, roleId, times) {
  var id = roleIdOf(roleId);
  var norm = normalizeInventory(inv);
  var t = toNonNegInt(times);
  if (!id) return { inventory: norm, changed: false };

  var prev = norm.roles[id];
  if (!prev) {
    if (t <= 0) return { inventory: norm, changed: false };
    var firstInv = cloneInventory(norm);
    firstInv.roles[id] = {
      plain: t,
      holo: 0,
      effect: 0,
      seenTimes: t,
      displayTier: TIER_NONE,
    };
    return { inventory: firstInv, changed: true };
  }

  if (t > prev.seenTimes) {
    var delta = t - prev.seenTimes;
    var nextInv = cloneInventory(norm);
    nextInv.roles[id].plain += delta;
    nextInv.roles[id].seenTimes = t;
    return { inventory: nextInv, changed: true };
  }

  // t <= prev.seenTimes（含换账号/重置导致 times 变小）：不扣材料、不崩、保持 seenTimes 水位不变
  return { inventory: norm, changed: false };
}

/** 批量同步 { [roleId]: times } 映射表 */
function syncFromTimesMap(inv, timesMap) {
  var cur = normalizeInventory(inv);
  if (!timesMap || typeof timesMap !== "object") {
    return { inventory: cur, changed: false };
  }
  var keys = Object.keys(timesMap);
  var anyChanged = false;
  for (var i = 0; i < keys.length; i++) {
    var id = keys[i];
    var res = syncRoleTimes(cur, id, timesMap[id]);
    if (res.changed) {
      cur = res.inventory;
      anyChanged = true;
    }
  }
  return { inventory: cur, changed: anyChanged };
}

/** 从 stats 或 stats.collected 同步累计抽卡次数 */
function syncFromStats(inv, statsOrCollected) {
  var list = Array.isArray(statsOrCollected)
    ? statsOrCollected
    : (statsOrCollected && Array.isArray(statsOrCollected.collected) ? statsOrCollected.collected : []);
  if (!list.length) return { inventory: normalizeInventory(inv), changed: false };
  var map = {};
  for (var i = 0; i < list.length; i++) {
    var item = list[i];
    if (!item) continue;
    var id = roleIdOf(item);
    if (!id) continue;
    var t = toNonNegInt(item.times);
    if (!map[id] || t > map[id]) map[id] = t;
  }
  return syncFromTimesMap(inv, map);
}

/** 查询某角色三档库存数量 */
function getRoleCounts(inv, roleId) {
  var id = roleIdOf(roleId);
  var norm = inv && inv.roles ? inv : normalizeInventory(inv);
  var entry = id && norm.roles && norm.roles[id] ? normalizeRoleEntry(norm.roles[id]) : { plain: 0, holo: 0, effect: 0, seenTimes: 0 };
  return {
    plain: entry.plain,
    holo: entry.holo,
    effect: entry.effect,
    seenTimes: entry.seenTimes,
    total: entry.plain + entry.holo + entry.effect,
  };
}

/** 是否已拥有该角色（任一档位有库存或曾经抽到过） */
function hasOwned(inv, roleId) {
  var c = getRoleCounts(inv, roleId);
  return c.plain > 0 || c.holo > 0 || c.effect > 0 || c.seenTimes > 0;
}

/** 返回某角色已拥有的最高档位：effect(3) > holo(2) > plain(1) > none(0) */
function tierOf(inv, roleId) {
  var c = getRoleCounts(inv, roleId);
  if (c.effect >= 1) return TIER_EFFECT;
  if (c.holo >= 1) return TIER_HOLO;
  if (c.plain >= 1) return TIER_PLAIN;
  return TIER_NONE;
}

/**
 * 判定某角色的目标展示档位是否已解锁可选：
 * - 合成会消耗普卡/彩光材料（plain 或 holo 数量可能归 0），但普卡是基础形态、彩光是前置形态，
 *   因此只要角色已拥有的最高档位 >= 目标档（含曾拥有过时的普卡档），该档位即算已解锁可选。
 * - tier 必须为 1(普卡) / 2(彩光) / 3(特效)，其余返回 false。
 */
function isTierUnlocked(inv, roleId, tier) {
  var target = normalizeDisplayTier(tier);
  if (target < TIER_PLAIN) return false;
  var maxTier = tierOf(inv, roleId);
  if (maxTier === TIER_NONE && hasOwned(inv, roleId)) maxTier = TIER_PLAIN;
  return maxTier >= target;
}

/**
 * 纯函数：返回某角色在图鉴中实际应展示的档位（普卡1 / 彩光2 / 特效3 / 未拥有0）。
 * - 未拥有（maxTier === 0）-> 返回 0。
 * - 未主动选择（entry.displayTier 为 0 或缺省）-> 回退最高档 maxTier。
 * - 选过某档位 -> 若该档位已解锁（maxTier >= 所选档）则返回所选档，否则安全回退最高档。
 */
function displayTierOf(inv, roleId) {
  var id = roleIdOf(roleId);
  if (!id) return TIER_NONE;
  var maxTier = tierOf(inv, id);
  if (maxTier === TIER_NONE && hasOwned(inv, id)) maxTier = TIER_PLAIN;
  if (maxTier === TIER_NONE) return TIER_NONE;
  var norm = inv && inv.roles ? inv : normalizeInventory(inv);
  var rawEntry = norm.roles && norm.roles[id];
  var chosen = rawEntry ? normalizeDisplayTier(rawEntry.displayTier) : TIER_NONE;
  if (chosen >= TIER_PLAIN && maxTier >= chosen) return chosen;
  return maxTier;
}

/**
 * 纯函数：设置某角色在图鉴中的展示档位（1=普卡 / 2=彩光 / 3=特效；0=恢复默认跟随最高档）。
 * - 若目标档位未解锁，拒绝切换且不修改库存。
 */
function setDisplayTier(inv, roleId, tier) {
  var id = roleIdOf(roleId);
  var norm = normalizeInventory(inv);
  if (!id) {
    return { ok: false, code: "INVALID_ROLE", reason: "无效的角色", inventory: norm, displayTier: TIER_NONE, maxTier: TIER_NONE };
  }
  var maxTier = tierOf(norm, id);
  if (maxTier === TIER_NONE && hasOwned(norm, id)) maxTier = TIER_PLAIN;
  var rawTier = Math.floor(Number(tier));
  if (rawTier === TIER_NONE) {
    var resetInv = cloneInventory(norm);
    if (resetInv.roles[id]) resetInv.roles[id].displayTier = TIER_NONE;
    return { ok: true, code: "OK", reason: "", inventory: resetInv, displayTier: maxTier, maxTier: maxTier };
  }
  var target = normalizeDisplayTier(rawTier);
  if (target < TIER_PLAIN) {
    return { ok: false, code: "INVALID_TIER", reason: "无效的档位", inventory: norm, displayTier: displayTierOf(norm, id), maxTier: maxTier };
  }
  if (!isTierUnlocked(norm, id, target)) {
    return {
      ok: false,
      code: "LOCKED_TIER",
      reason: tierNameOf(target) + "档需合成解锁",
      inventory: norm,
      displayTier: displayTierOf(norm, id),
      maxTier: maxTier,
    };
  }
  var next = cloneInventory(norm);
  if (!next.roles[id]) {
    next.roles[id] = { plain: 0, holo: 0, effect: 0, seenTimes: 0, displayTier: target };
  } else {
    next.roles[id].displayTier = target;
  }
  return {
    ok: true,
    code: "OK",
    reason: "",
    inventory: next,
    displayTier: target,
    maxTier: maxTier,
  };
}

function tierNameOf(tier) {
  if (tier >= TIER_EFFECT) return TIER_NAMES[TIER_EFFECT];
  if (tier === TIER_HOLO) return TIER_NAMES[TIER_HOLO];
  if (tier === TIER_PLAIN) return TIER_NAMES[TIER_PLAIN];
  return TIER_NAMES[TIER_NONE];
}

/** 计算合成目标档位还差几张材料 */
function missingFor(inv, roleId, target) {
  var c = getRoleCounts(inv, roleId);
  if (target === "holo") {
    return Math.max(0, COST_HOLO - c.plain);
  }
  if (target === "effect") {
    if (c.effect >= 1) return 0;
    return Math.max(0, COST_EFFECT - c.holo);
  }
  return 0;
}

/** 校验是否可合成（纯函数，不修改库存） */
function canFuse(inv, roleId, target) {
  var id = roleIdOf(roleId);
  if (!id) {
    return { ok: false, code: "INVALID_ROLE", reason: "无效的角色", target: target, cost: 0, have: 0, missing: 0 };
  }
  var c = getRoleCounts(inv, id);
  if (target === "holo") {
    var missH = Math.max(0, COST_HOLO - c.plain);
    if (missH > 0) {
      return {
        ok: false,
        code: "INSUFFICIENT",
        reason: "普卡不足，还差 " + missH + " 张",
        target: "holo",
        cost: COST_HOLO,
        have: c.plain,
        missing: missH,
      };
    }
    return {
      ok: true,
      code: "OK",
      reason: "",
      target: "holo",
      cost: COST_HOLO,
      have: c.plain,
      missing: 0,
    };
  }
  if (target === "effect") {
    if (c.effect >= 1) {
      return {
        ok: false,
        code: "ALREADY_OWNED",
        reason: "已拥有特效卡，无需重复合成",
        target: "effect",
        cost: COST_EFFECT,
        have: c.holo,
        missing: 0,
      };
    }
    var missE = Math.max(0, COST_EFFECT - c.holo);
    if (missE > 0) {
      return {
        ok: false,
        code: "INSUFFICIENT",
        reason: "彩光卡不足，还差 " + missE + " 张",
        target: "effect",
        cost: COST_EFFECT,
        have: c.holo,
        missing: missE,
      };
    }
    return {
      ok: true,
      code: "OK",
      reason: "",
      target: "effect",
      cost: COST_EFFECT,
      have: c.holo,
      missing: 0,
    };
  }
  return {
    ok: false,
    code: "INVALID_TARGET",
    reason: "无效的合成目标",
    target: target,
    cost: 0,
    have: 0,
    missing: 0,
  };
}

/** 执行合成（纯函数，返回新库存对象；失败时不扣材料且返回原库存） */
function fuse(inv, roleId, target) {
  var id = roleIdOf(roleId);
  var norm = normalizeInventory(inv);
  var check = canFuse(norm, id, target);
  if (!check.ok) {
    return {
      ok: false,
      code: check.code,
      reason: check.reason,
      target: target,
      inventory: norm,
      counts: getRoleCounts(norm, id),
      tier: tierOf(norm, id),
    };
  }
  var next = cloneInventory(norm);
  var entry = next.roles[id] || { plain: 0, holo: 0, effect: 0, seenTimes: 0, displayTier: TIER_NONE };
  var fusedTier = TIER_NONE;
  if (target === "holo") {
    entry.plain -= COST_HOLO;
    entry.holo += 1;
    fusedTier = TIER_HOLO;
  } else if (target === "effect") {
    entry.holo -= COST_EFFECT;
    entry.effect = 1;
    fusedTier = TIER_EFFECT;
  }
  if (entry.displayTier > TIER_NONE && entry.displayTier < fusedTier) {
    entry.displayTier = fusedTier;
  }
  next.roles[id] = entry;
  return {
    ok: true,
    code: "OK",
    reason: "",
    target: target,
    inventory: next,
    counts: getRoleCounts(next, id),
    tier: tierOf(next, id),
  };
}

/**
 * 判定指定角色在给定档位与阶段是否启用 2.5D 视差：
 * - 抽卡揭晓（reveal）与环上翻开/飞起（ring/top）永远不启用视差（抽到的永远是普卡）
 * - 仅普绪克（或具备视差资产的特效档）在 tier >= 3 时启用视差
 */
function shouldUseParallax(roleOrId, tier, stage) {
  var stg = String(stage || "").toLowerCase();
  if (stg === "reveal" || stg === "ring" || stg === "top") return false;
  var id = roleIdOf(roleOrId);
  if (!id || !PARALLAX_ROLES[id]) return false;
  return Number(tier) >= TIER_EFFECT;
}

/**
 * 判定指定角色在给定档位与阶段是否绘制雅典娜动态特效：
 * - 仅雅典娜（athena）且 tier >= 3，且不在揭晓/环上阶段
 */
function shouldUseAthenaFx(roleOrId, tier, stage) {
  var stg = String(stage || "").toLowerCase();
  if (stg === "reveal" || stg === "ring" || stg === "top") return false;
  var id = roleIdOf(roleOrId);
  if (!id || !ATHENA_FX_ROLES[id]) return false;
  return Number(tier) >= TIER_EFFECT;
}

/** 三档通俗短说明（不堆技术术语，让玩家一眼看懂普卡/彩光/特效区别） */
var TIER_PLAIN_DESC = {
  1: "静态原画",
  2: "晃动泛彩",
  3: "专属动态",
};

/** 从单一配方常量生成图鉴合成规则人话说明，禁止硬编码数量 */
function recipeText() {
  return COST_HOLO + " 张普卡合 1 张彩光，" + COST_EFFECT + " 张彩光合 1 张特效";
}

/** 三档区别与升级路径一句大白话 */
function tierExplainText() {
  return "普卡" + TIER_PLAIN_DESC[1] + " → 彩光" + TIER_PLAIN_DESC[2] + " → 特效" + TIER_PLAIN_DESC[3];
}

/**
 * 今日页克制合成提示（所有数量与文案均由 COST_HOLO / COST_EFFECT 动态生成）：
 * - 已可合成特效卡 -> 优先提示可合成特效
 * - 已可合成彩光卡 -> 提示可合成彩光
 * - 普卡 >= 2 且未达 COST_HOLO -> 提示集齐 COST_HOLO 张可在图鉴合成彩光
 * - 已有彩光且未达 COST_EFFECT 且未拥有特效 -> 提示集齐 COST_EFFECT 张可在图鉴合成特效
 * - 其他情况返回 null（不打扰首屏赏卡）
 */
function fusionHintFor(inv, roleId) {
  var id = roleIdOf(roleId);
  if (!id) return null;
  var roleName = (roleId && typeof roleId === "object" && typeof roleId.name === "string")
    ? roleId.name.trim()
    : "";
  var c = getRoleCounts(inv, id);
  if (c.effect < 1 && c.holo >= COST_EFFECT) {
    return {
      actionable: true,
      target: "effect",
      roleId: id,
      roleName: roleName,
      have: c.holo,
      cost: COST_EFFECT,
      text: roleName
        ? (roleName + " 彩光 " + c.holo + "/" + COST_EFFECT + " · 已可合成特效卡，去合成")
        : ("彩光 ×" + c.holo + " · 已可合成特效卡，去图鉴合成"),
    };
  }
  if (c.plain >= COST_HOLO) {
    return {
      actionable: true,
      target: "holo",
      roleId: id,
      roleName: roleName,
      have: c.plain,
      cost: COST_HOLO,
      text: roleName
        ? (roleName + " 普卡 " + c.plain + "/" + COST_HOLO + " · 已可合成彩光卡，去合成")
        : ("普卡 ×" + c.plain + " · 已可合成彩光卡，去图鉴合成"),
    };
  }
  if (c.plain >= 2 && c.plain < COST_HOLO) {
    return {
      actionable: false,
      target: "holo",
      roleId: id,
      roleName: roleName,
      have: c.plain,
      cost: COST_HOLO,
      text: roleName
        ? (roleName + " 普卡 " + c.plain + "/" + COST_HOLO + " · 集齐 " + COST_HOLO + " 张可在图鉴合成彩光")
        : ("普卡 ×" + c.plain + " · 集齐 " + COST_HOLO + " 张可在图鉴合成彩光"),
    };
  }
  if (c.holo >= 1 && c.holo < COST_EFFECT && c.effect < 1) {
    return {
      actionable: false,
      target: "effect",
      roleId: id,
      roleName: roleName,
      have: c.holo,
      cost: COST_EFFECT,
      text: roleName
        ? (roleName + " 彩光 " + c.holo + "/" + COST_EFFECT + " · 集齐 " + COST_EFFECT + " 张可在图鉴合成特效")
        : ("彩光 ×" + c.holo + " · 集齐 " + COST_EFFECT + " 张可在图鉴合成特效"),
    };
  }
  return null;
}

module.exports = {
  STORAGE_KEY: STORAGE_KEY,
  VERSION: VERSION,
  TIER_NONE: TIER_NONE,
  TIER_PLAIN: TIER_PLAIN,
  TIER_HOLO: TIER_HOLO,
  TIER_EFFECT: TIER_EFFECT,
  COST_HOLO: COST_HOLO,
  COST_EFFECT: COST_EFFECT,
  TIER_NAMES: TIER_NAMES,
  TIER_PLAIN_DESC: TIER_PLAIN_DESC,
  createEmptyInventory: createEmptyInventory,
  normalizeInventory: normalizeInventory,
  cloneInventory: cloneInventory,
  loadInventory: loadInventory,
  saveInventory: saveInventory,
  clearInventory: clearInventory,
  syncRoleTimes: syncRoleTimes,
  syncFromTimesMap: syncFromTimesMap,
  syncFromStats: syncFromStats,
  getRoleCounts: getRoleCounts,
  hasOwned: hasOwned,
  tierOf: tierOf,
  isTierUnlocked: isTierUnlocked,
  displayTierOf: displayTierOf,
  setDisplayTier: setDisplayTier,
  tierNameOf: tierNameOf,
  missingFor: missingFor,
  canFuse: canFuse,
  fuse: fuse,
  shouldUseParallax: shouldUseParallax,
  shouldUseAthenaFx: shouldUseAthenaFx,
  recipeText: recipeText,
  tierExplainText: tierExplainText,
  fusionHintFor: fusionHintFor,
};
