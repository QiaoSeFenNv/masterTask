/** Browser-only preview data. Matches the game API without contacting a backend. */
const PROFILE_KEY = 'roles.web-preview.v1';
const BASE_QUOTA = 1;
const AD_MAX = 2;
const BASE_AD_CAP = 3;

/**
 * 节假日赠送 +1 配置表（按 Asia/Shanghai 自然日 YYYY-MM-DD 判断，00:00 重置）。
 * 注意：与服务端 server/src/lib/holidays.ts 中的 HOLIDAY_RULES 保持一致。
 */
export const HOLIDAY_RULES = [
  '2026-12-25', // 圣诞节
  '2027-01-01', // 元旦
  {start: '2027-02-05', end: '2027-02-11', label: '春节'}, // 2027 春节假期（闭区间 7 天）
  '2027-05-01', // 劳动节
  '2027-10-01', // 国庆节
];

function addUtcDays(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

export function expandHolidayDates(rules = HOLIDAY_RULES) {
  const set = new Set();
  for (const rule of rules) {
    if (typeof rule === 'string') {
      const trimmed = rule.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) set.add(trimmed);
    } else if (rule && typeof rule.start === 'string' && typeof rule.end === 'string') {
      const start = rule.start.trim();
      const end = rule.end.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) continue;
      let cursor = start;
      let guard = 0;
      while (cursor <= end && guard < 366) {
        set.add(cursor);
        cursor = addUtcDays(cursor, 1);
        guard++;
      }
    }
  }
  return set;
}

const DEFAULT_HOLIDAY_SET = expandHolidayDates(HOLIDAY_RULES);

export function isHoliday(localDate, rules) {
  if (!localDate) return false;
  if (!rules || rules === HOLIDAY_RULES) return DEFAULT_HOLIDAY_SET.has(localDate);
  return expandHolidayDates(rules).has(localDate);
}

export function roleLevel(times) {
  const n = Math.max(0, Math.floor(Number(times) || 0));
  if (n >= 3) return 3;
  if (n >= 2) return 2;
  if (n >= 1) return 1;
  return 0;
}

export function computeQuota(localDate, adGrants, used, holidayOverride) {
  const grants = Math.max(0, Math.min(AD_MAX, Math.floor(Number(adGrants) || 0)));
  const holiday = (typeof holidayOverride === 'boolean' ? holidayOverride : isHoliday(localDate)) ? 1 : 0;
  const usedCount = Math.max(0, Math.floor(Number(used) || 0));
  const total = Math.min(BASE_AD_CAP, BASE_QUOTA + grants) + holiday;
  return {
    base: BASE_QUOTA,
    adGrants: grants,
    adMax: AD_MAX,
    holiday,
    cap: BASE_AD_CAP,
    used: usedCount,
    remaining: Math.max(0, total - usedCount),
  };
}

function nextDrawSource(quota, usedSources) {
  if (quota.remaining <= 0) return null;
  let usedBase = 0, usedAd = 0, usedHoliday = 0;
  for (const s of usedSources) {
    if (s === 'base') usedBase++;
    else if (s === 'ad') usedAd++;
    else if (s === 'holiday') usedHoliday++;
  }
  if (usedBase < quota.base) return 'base';
  if (usedAd < quota.adGrants) return 'ad';
  if (usedHoliday < quota.holiday) return 'holiday';
  return null;
}

function apiError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

const clone = value => JSON.parse(JSON.stringify(value));
function randomId() {
  if (globalThis.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}
function seeded(seed) {
  let value = 2166136261;
  for (let i = 0; i < seed.length; i++) value = Math.imul(value ^ seed.charCodeAt(i), 16777619);
  return () => {
    value += 0x6D2B79F5;
    let n = Math.imul(value ^ (value >>> 15), value | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled(items, rand) {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
// Asia/Shanghai natural day (UTC+8, resets at 00:00), matching the game server and store.js.
export const defaultToday = (nowMs = Date.now()) => {
  const ts = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  return new Date(ts + 8 * 3600000).toISOString().slice(0, 10);
};
function previous(date) {
  return new Date(Date.parse(date + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10);
}

/** 将旧版 v1 profile（draws[date] 为单条对象）平滑迁移为多抽数组结构，不丢失已有记录。 */
function migrateProfile(raw) {
  if (!raw || typeof raw !== 'object' || (raw.version !== 1 && raw.version !== 2) ||
      typeof raw.visitor !== 'string' || !raw.draws || typeof raw.draws !== 'object' ||
      !raw.rounds || typeof raw.rounds !== 'object') {
    return {version: 2, visitor: randomId(), draws: {}, rounds: {}, adGrants: {}};
  }
  const draws = {};
  for (const [date, value] of Object.entries(raw.draws)) {
    if (!value) continue;
    const list = Array.isArray(value) ? value : [value];
    const normalized = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item || typeof item !== 'object' || !item.role || !item.role.id) continue;
      normalized.push({
        ...item,
        date: item.date || date,
        seq: typeof item.seq === 'number' && item.seq > 0 ? item.seq : normalized.length + 1,
        source: item.source === 'ad' || item.source === 'holiday' ? item.source : 'base',
        tasks: Array.isArray(item.tasks) ? item.tasks : [],
        checkins: Array.isArray(item.checkins) ? item.checkins : [],
      });
    }
    if (normalized.length) draws[date] = normalized;
  }
  const adGrants = {};
  if (raw.adGrants && typeof raw.adGrants === 'object') {
    for (const [date, count] of Object.entries(raw.adGrants)) {
      const n = Math.max(0, Math.min(AD_MAX, Math.floor(Number(count) || 0)));
      if (n > 0) adGrants[date] = n;
    }
  }
  // #106 对账旧版/残缺 profile：若当日抽卡记录已消耗广告次数或超过基础+节假日免费额度，补齐真实 adGrants
  for (const [date, list] of Object.entries(draws)) {
    if (!Array.isArray(list) || !list.length) continue;
    let adSourceCount = 0;
    for (const item of list) {
      if (item && item.source === 'ad') adSourceCount++;
    }
    const freeTotal = BASE_QUOTA + (isHoliday(date) ? 1 : 0);
    const excessDraws = Math.max(0, list.length - freeTotal);
    const reconciled = Math.max(adGrants[date] || 0, Math.min(AD_MAX, Math.max(adSourceCount, excessDraws)));
    if (reconciled > 0) adGrants[date] = reconciled;
  }
  return {
    version: 2,
    visitor: raw.visitor,
    draws,
    rounds: {...raw.rounds},
    adGrants,
  };
}

export function createPreviewAPI(roles, options = {}) {
  const storage = options.storage !== undefined ? options.storage : (typeof localStorage !== 'undefined' ? localStorage : null);
  const today = typeof options.getToday === 'function' ? options.getToday : defaultToday;
  let profile;
  let lastSerialized = null;
  function loadFromStorage() {
    try {
      const stored = storage ? storage.getItem(PROFILE_KEY) : null;
      profile = migrateProfile(JSON.parse(stored || 'null'));
    } catch (_) {
      profile = migrateProfile(null);
    }
  }
  function save() {
    try {
      const serialized = JSON.stringify(profile);
      lastSerialized = serialized;
      if (storage) storage.setItem(PROFILE_KEY, serialized);
    } catch (_) {}
  }
  function syncFromStorage() {
    if (!storage || typeof storage.getItem !== 'function') return;
    try {
      const stored = storage.getItem(PROFILE_KEY);
      if (stored && stored !== lastSerialized) {
        profile = migrateProfile(JSON.parse(stored));
        lastSerialized = stored;
      }
    } catch (_) {}
  }
  loadFromStorage();
  save();

  function drawsFor(date) {
    const list = profile.draws[date];
    return Array.isArray(list) ? list : [];
  }

  function allRoleStats() {
    const counts = new Map();
    const daysByRole = new Map();
    for (const [dateKey, list] of Object.entries(profile.draws)) {
      if (!Array.isArray(list)) continue;
      for (const draw of list) {
        if (!draw || !draw.role || !draw.role.id) continue;
        const rid = draw.role.id;
        counts.set(rid, (counts.get(rid) || 0) + 1);
        const dayStr = draw.date || dateKey;
        if (!daysByRole.has(rid)) daysByRole.set(rid, new Set());
        if (dayStr) daysByRole.get(rid).add(dayStr);
      }
    }
    return {counts, daysByRole};
  }

  function allRoleCounts() {
    return allRoleStats().counts;
  }

  function attachRoleMeta(draw, counts, daysByRole) {
    const times = counts.get(draw.role.id) || 1;
    const daysSet = daysByRole ? daysByRole.get(draw.role.id) : null;
    const days = daysSet && daysSet.size > 0 ? Math.min(daysSet.size, times) : (times > 0 ? 1 : 0);
    return {
      ...draw,
      days,
      times,
      level: roleLevel(times),
    };
  }

  function quotaFor(date) {
    const list = drawsFor(date);
    const grants = profile.adGrants[date] || 0;
    return computeQuota(date, grants, list.length);
  }

  function offer(date) {
    if (!Array.isArray(roles) || !roles.length) return [];
    const rand = seeded(profile.visitor + ':' + date + ':' + (profile.rounds[date] || 0));
    const order = shuffled(roles, rand);
    let pool;
    if (order.length >= 9) {
      pool = order.slice(0, 9);
    } else {
      // 小卡池（如希腊弹测试 2 张）交替重复填满 9 槽，保证环上 9 张齐全且两种卡均匀分布。
      pool = [];
      for (let i = 0; i < 9; i++) pool.push(order[i % order.length]);
    }
    return pool.map(({id, name, camp, emoji, tagline, intro, gradient, accent}) =>
      ({id, name, camp, emoji, tagline, intro, gradient, accent}));
  }

  function streak() {
    let date = today();
    if (!drawsFor(date).length) date = previous(date);
    let count = 0;
    while (drawsFor(date).length) { count++; date = previous(date); }
    return count;
  }

  function stats() {
    const counts = new Map();
    const daysByRole = new Map();
    let totalDays = 0;
    let totalDraws = 0;
    let totalTasks = 0;
    let doneTasks = 0;
    for (const [dateKey, list] of Object.entries(profile.draws)) {
      if (!Array.isArray(list) || !list.length) continue;
      const valid = list.filter(draw => draw && draw.role && draw.role.id);
      if (!valid.length) continue;
      totalDays++;
      for (const draw of valid) {
        totalDraws++;
        const rid = draw.role.id;
        counts.set(rid, (counts.get(rid) || 0) + 1);
        const dayStr = draw.date || dateKey;
        if (!daysByRole.has(rid)) daysByRole.set(rid, new Set());
        if (dayStr) daysByRole.get(rid).add(dayStr);
        const tasks = Array.isArray(draw.tasks) ? draw.tasks : [];
        const checkins = Array.isArray(draw.checkins) ? draw.checkins : [];
        totalTasks += tasks.length;
        doneTasks += checkins.filter(item => item && item.done).length;
      }
    }
    return {
      today: today(),
      streak: streak(),
      totalDays,
      totalDraws,
      totalTasks,
      doneTasks,
      completionRate: totalTasks ? Math.round(doneTasks / totalTasks * 100) : 0,
      collected: [...counts].map(([roleId, times]) => {
        const role = roles.find(item => item.id === roleId);
        if (!role) return null;
        const daySet = daysByRole.get(roleId);
        const days = daySet && daySet.size > 0 ? Math.min(daySet.size, times) : (times > 0 ? 1 : 0);
        return {
          roleId,
          name: role.name,
          emoji: role.emoji,
          gradient: role.gradient,
          tagline: role.tagline,
          days,
          times,
          level: roleLevel(times),
        };
      }).filter(Boolean).sort((a, b) => b.times - a.times),
    };
  }

  function route(method, url, data) {
    syncFromStorage();
    const date = today();
    const path = url.pathname;
    if (method === 'POST' && path === '/api/auth/login') return {token: 'web-preview-' + profile.visitor};

    if (method === 'GET' && path === '/api/draw/today') {
      const list = drawsFor(date);
      const {counts, daysByRole} = allRoleStats();
      const drawsToday = list.map(d => ({...attachRoleMeta(d, counts, daysByRole), isNew: false}));
      const quota = quotaFor(date);
      // 兼容旧字段 draw：取当天最后一抽（未抽时为 null）
      const latest = drawsToday.length ? drawsToday[drawsToday.length - 1] : null;
      return {
        date,
        drawn: drawsToday.length > 0,
        draw: latest,
        drawsToday,
        quota,
        offer: quota.remaining > 0 ? offer(date) : [],
        canRedraw: true,
        round: profile.rounds[date] || 0,
      };
    }

    if (method === 'POST' && path === '/api/draw') {
      const list = drawsFor(date);
      const beforeQuota = quotaFor(date);
      if (beforeQuota.remaining <= 0) {
        throw apiError('QUOTA_EXCEEDED', '今日抽卡次数已用完');
      }
      const source = nextDrawSource(beforeQuota, list.map(d => d.source || 'base'));
      if (!source) {
        throw apiError('QUOTA_EXCEEDED', '今日抽卡次数已用完');
      }
      const todayOffer = offer(date);
      if (!todayOffer.length) throw apiError('OFFER_EMPTY', '今天还没有可抽的角色卡');
      const roleId = data.roleId || todayOffer[0].id;
      if (!todayOffer.some(role => role.id === roleId)) throw apiError('NOT_IN_OFFER', '只能从今天这包牌里选');
      const role = roles.find(item => item.id === roleId);
      if (!role) throw apiError('ROLE_MISSING', '未找到该角色');
      const seed = randomId();
      const rand = seeded(seed);
      const roleTasks = Array.isArray(role.tasks) ? role.tasks : [];
      const tasks = shuffled(roleTasks, rand).slice(0, Math.min(roleTasks.length, 3 + (rand() > 0.65 ? 1 : 0)));
      const record = {
        date,
        seq: list.length + 1,
        source,
        role: clone(role),
        tasks: clone(tasks),
        checkins: [],
        seed,
        createdAt: new Date().toISOString(),
      };
      if (!Array.isArray(profile.draws[date])) profile.draws[date] = [];
      profile.draws[date].push(record);
      save();
      const {counts, daysByRole} = allRoleStats();
      const times = counts.get(role.id) || 1;
      const daySet = daysByRole.get(role.id);
      const days = daySet && daySet.size > 0 ? Math.min(daySet.size, times) : 1;
      const level = roleLevel(times);
      return {
        ...record,
        isNew: true,
        days,
        times,
        level,
        quota: quotaFor(date),
      };
    }

    if (method === 'POST' && path === '/api/draw/ad-grant') {
      const current = profile.adGrants[date] || 0;
      if (current >= AD_MAX || BASE_QUOTA + current >= BASE_AD_CAP) {
        throw apiError('AD_LIMIT', '今日看广告领次数已达上限');
      }
      profile.adGrants[date] = current + 1;
      save();
      return {date, quota: quotaFor(date)};
    }

    if (method === 'POST' && path === '/api/draw/redraw') {
      const hasDraws = drawsFor(date).length > 0;
      const hasGrants = (profile.adGrants[date] || 0) > 0;
      if (!hasDraws && !hasGrants) throw apiError('NOT_DRAWN_YET', '今天还没有抽卡，直接去抽吧');
      delete profile.draws[date];
      delete profile.adGrants[date];
      profile.rounds[date] = (profile.rounds[date] || 0) + 1;
      save();
      return {date, round: profile.rounds[date]};
    }

    if (method === 'PATCH' && path === '/api/checkin') {
      const list = drawsFor(data.date);
      const draw = list.find(d => Array.isArray(d.tasks) && d.tasks.some(task => task.id === data.taskId));
      if (!draw) throw apiError('TASK_NOT_IN_DRAW', '这条任务不属于已抽到的角色');
      if (!Array.isArray(draw.checkins)) draw.checkins = [];
      const checkin = {taskId: data.taskId, done: Boolean(data.done), note: String(data.note || '').slice(0, 200)};
      const index = draw.checkins.findIndex(item => item.taskId === data.taskId);
      if (index < 0) draw.checkins.push(checkin); else draw.checkins[index] = checkin;
      save();
      return {checkin};
    }

    if (method === 'GET' && path === '/api/stats') return stats();

    if (method === 'GET' && path === '/api/calendar') {
      const from = url.searchParams.get('from') || '0000-01-01';
      const to = url.searchParams.get('to') || '9999-12-31';
      const counts = allRoleCounts();
      const entries = [];
      const dates = Object.keys(profile.draws).filter(d => d >= from && d <= to).sort();
      for (const d of dates) {
        const list = drawsFor(d);
        for (let i = 0; i < list.length; i++) {
          const draw = list[i];
          if (!draw || !draw.role) continue;
          const tasks = Array.isArray(draw.tasks) ? draw.tasks : [];
          const checkins = Array.isArray(draw.checkins) ? draw.checkins : [];
          const times = counts.get(draw.role.id) || 1;
          entries.push({
            date: draw.date || d,
            seq: draw.seq || (i + 1),
            source: draw.source || 'base',
            roleId: draw.role.id,
            roleName: draw.role.name,
            emoji: draw.role.emoji,
            gradient: draw.role.gradient,
            tasksTotal: tasks.length,
            tasksDone: checkins.filter(item => item && item.done).length,
            times,
            level: roleLevel(times),
          });
        }
      }
      return {today: date, entries, streak: streak()};
    }

    if (method === 'GET' && path.startsWith('/api/draw/')) {
      const targetDate = path.slice(10);
      const list = drawsFor(targetDate);
      if (!list.length) return null;
      const counts = allRoleCounts();
      const enriched = list.map(d => attachRoleMeta(d, counts));
      return {...enriched[enriched.length - 1], draws: enriched};
    }

    throw apiError('NOT_FOUND', '这个预览入口暂不支持该操作');
  }

  return {
    request(method, address, data = {}) {
      try {
        const base = typeof location !== 'undefined' && location && location.href ? location.href : 'http://preview.local/';
        return {statusCode: 200, data: {ok: true, data: clone(route(method.toUpperCase(), new URL(address, base), data))}};
      } catch (error) {
        return {statusCode: 400, data: {ok: false, error: {code: error.code || 'PREVIEW', message: error.message}}};
      }
    },
    reset() {
      profile = {version: 2, visitor: randomId(), draws: {}, rounds: {}, adGrants: {}};
      save();
    },
    getToday() {
      return today();
    },
  };
}
