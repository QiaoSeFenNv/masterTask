import {
  bumpDrawRound,
  countAllRoleDraws,
  countQuotaGrants,
  countRoleDraws,
  deleteDraw,
  deleteExtraDraws,
  deleteQuotaGrants,
  findDraw,
  getDrawRound,
  insertDraw,
  insertExtraDraw,
  insertQuotaGrant,
  listCheckins,
  listExtraDraws,
  runInTransaction,
  type DrawRow,
  type ExtraDrawRow,
} from "../db/index.ts";
import { newSeed, pickN, seededRandom } from "../lib/random.ts";
import { logicalDate } from "../lib/day.ts";
import {
  canGrantAd,
  computeQuota,
  nextDrawSource,
  roleLevel,
  type DrawSource,
  type QuotaView,
} from "../lib/quota.ts";
import { config } from "../config.ts";
import { ROLES, getRole, getTask, tasksPerDraw, type Role, type Task } from "./roles.ts";

export type DrawView = {
  date: string;
  role: Role;
  tasks: Task[];
  seed: string;
  checkins: { taskId: string; done: boolean; note: string }[];
  isNew: boolean;
  seq: number;
  source: DrawSource;
  times: number;
  level: 0 | 1 | 2 | 3;
  createdAt?: string;
};

export type DrawResult = DrawView & {
  quota: QuotaView;
};

/** 候选卡：只给前端看外观字段，任务列表等服务选定后再给 */
export type RolePreview = {
  id: string;
  name: string;
  emoji: string;
  tagline: string;
  intro: string;
  gradient: string[];
  accent: string;
};

/**
 * 每天摊开一包（常规 10 张，小卡池不足 9 张时循环补齐 9 槽），
 * 前端只负责仪式感，最终落定的 roleId 必须在这包候选里（服务端校验）。
 */
export const OFFER_COUNT = 10;
const MIN_RING_SLOTS = 9;

function preview(role: Role): RolePreview {
  return {
    id: role.id,
    name: role.name,
    emoji: role.emoji,
    tagline: role.tagline,
    intro: role.intro,
    gradient: role.gradient,
    accent: role.accent,
  };
}

/**
 * 今天的候选卡。种子 = userId:date:round，所以同一天怎么刷新都是同样一包，
 * 不会因为重进小程序就换一批；只有重新抽卡（round+1）才会换一包。
 */
export function offerForToday(
  userId: number,
  today: string = logicalDate(),
  round: number = getDrawRound(userId, today),
): RolePreview[] {
  if (!ROLES.length) return [];
  const rand = seededRandom(`${userId}:${today}:${round}:offer`);
  const order = pickN(ROLES, OFFER_COUNT, rand);
  if (order.length > 0 && order.length < MIN_RING_SLOTS) {
    // 小卡池（如希腊 2 卡测试版）交替重复填满 9 槽，保证环上 9 张齐全
    const filled: Role[] = [];
    for (let i = 0; i < MIN_RING_SLOTS; i++) filled.push(order[i % order.length]);
    return filled.map(preview);
  }
  return order.map(preview);
}

function normalizeSource(raw?: string): DrawSource {
  if (raw === "ad" || raw === "holiday") return raw;
  return "base";
}

function buildBaseView(draw: DrawRow, isNew: boolean, times: number): DrawView {
  const role = getRole(draw.role_id);
  if (!role) throw new Error(`角色数据缺失: ${draw.role_id}`);
  const taskIds = JSON.parse(draw.task_ids) as string[];
  const tasks = taskIds.map((id) => getTask(id)).filter((t): t is Task & { roleId: string } => Boolean(t));
  const checkins = listCheckins(draw.id).map((c) => ({
    taskId: c.task_id,
    done: c.done === 1,
    note: c.note,
  }));
  return {
    date: draw.local_date,
    role,
    tasks,
    seed: draw.seed,
    checkins,
    isNew,
    seq: 1,
    source: "base",
    times,
    level: roleLevel(times),
    createdAt: draw.created_at,
  };
}

function buildExtraView(draw: ExtraDrawRow, isNew: boolean, times: number): DrawView {
  const role = getRole(draw.role_id);
  if (!role) throw new Error(`角色数据缺失: ${draw.role_id}`);
  const taskIds = JSON.parse(draw.task_ids) as string[];
  const tasks = taskIds.map((id) => getTask(id)).filter((t): t is Task & { roleId: string } => Boolean(t));
  return {
    date: draw.local_date,
    role,
    tasks,
    seed: draw.seed,
    checkins: [],
    isNew,
    seq: draw.seq,
    source: normalizeSource(draw.source),
    times,
    level: roleLevel(times),
    createdAt: draw.created_at,
  };
}

export class DrawError extends Error {
  status = 400;
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** 列出指定逻辑日当天的全部抽卡（draws 第 1 抽 + extra_draws 后续各抽） */
export function listDrawsForDate(userId: number, date: string): DrawView[] {
  const base = findDraw(userId, date);
  const extras = listExtraDraws(userId, date);
  if (!base && extras.length === 0) return [];
  const counts = countAllRoleDraws(userId);
  const out: DrawView[] = [];
  if (base) {
    const times = counts.get(base.role_id) ?? 1;
    out.push(buildBaseView(base, false, times));
  }
  for (const ex of extras) {
    const times = counts.get(ex.role_id) ?? 1;
    out.push(buildExtraView(ex, false, times));
  }
  return out;
}

/** 获取指定逻辑日的抽卡配额 */
export function quotaForDate(userId: number, date: string = logicalDate()): QuotaView {
  const base = findDraw(userId, date);
  const extras = listExtraDraws(userId, date);
  const used = (base ? 1 : 0) + extras.length;
  const adGrants = countQuotaGrants(userId, date, "ad");
  return computeQuota({ localDate: date, adGrants, used });
}

/** GET /api/draw/today 汇总数据 */
export function getTodayState(userId: number, today: string = logicalDate()) {
  const drawsToday = listDrawsForDate(userId, today);
  const adGrants = countQuotaGrants(userId, today, "ad");
  const quota = computeQuota({ localDate: today, adGrants, used: drawsToday.length });
  const round = getDrawRound(userId, today);
  // 兼容旧字段 draw：取当天最后一抽（未抽时为 null）；客户端以 drawsToday/quota 为准
  const latestDraw = drawsToday.length > 0 ? drawsToday[drawsToday.length - 1] : null;
  return {
    date: today,
    drawn: drawsToday.length > 0,
    draw: latestDraw,
    drawsToday,
    quota,
    // remaining > 0 时照常返回当天候选包（即使已抽过，直到次数用完）
    offer: quota.remaining > 0 ? offerForToday(userId, today, round) : [],
    // 客户端据此决定要不要显示「重新抽卡」；生产环境恒为 false
    canRedraw: config.allowRedraw,
    round,
  };
}

/**
 * 落定今天的一次抽卡：
 * - 剩余次数 remaining > 0 才可抽，超限抛 QUOTA_EXCEEDED
 * - 消耗顺序：base → ad → holiday
 * - 当天第 1 抽写 draws（不改表结构），第 2 抽起写 extra_draws
 * - roleId 必须在当天 offer 内
 */
export function drawForToday(userId: number, today: string = logicalDate(), roleId?: string): DrawResult {
  const round = getDrawRound(userId, today);
  const offer = offerForToday(userId, today, round);
  if (!offer.length) {
    throw new DrawError("OFFER_EMPTY", "今天还没有可抽的角色卡");
  }

  let role: Role | undefined;
  if (roleId) {
    if (!offer.some((o) => o.id === roleId)) {
      throw new DrawError("NOT_IN_OFFER", "只能从今天这包牌里选");
    }
    role = getRole(roleId);
  } else {
    role = getRole(offer[0].id);
  }
  if (!role) throw new DrawError("ROLE_MISSING", `角色数据缺失: ${roleId ?? offer[0].id}`);

  const chosenRole = role;
  return runInTransaction(() => {
    const baseDraw = findDraw(userId, today);
    const extras = listExtraDraws(userId, today);
    const usedSources: DrawSource[] = [];
    if (baseDraw) usedSources.push("base");
    for (const ex of extras) usedSources.push(normalizeSource(ex.source));

    const adGrants = countQuotaGrants(userId, today, "ad");
    const beforeQuota = computeQuota({ localDate: today, adGrants, used: usedSources.length });
    if (beforeQuota.remaining <= 0) {
      throw new DrawError("QUOTA_EXCEEDED", "今日抽卡次数已用完");
    }

    const source = nextDrawSource(beforeQuota, usedSources);
    if (!source) {
      throw new DrawError("QUOTA_EXCEEDED", "今日抽卡次数已用完");
    }

    const seed = newSeed();
    const rand = seededRandom(`${userId}:${today}:${round}:${seed}`);
    const tasks = pickN(chosenRole.tasks, tasksPerDraw(chosenRole), rand);
    const taskIds = tasks.map((t) => t.id);

    let view: DrawView;
    if (!baseDraw) {
      const inserted = insertDraw(userId, today, chosenRole.id, seed, taskIds);
      const times = countRoleDraws(userId, chosenRole.id);
      view = buildBaseView(inserted, true, times);
    } else {
      const seq = usedSources.length + 1;
      const inserted = insertExtraDraw(userId, today, seq, source, chosenRole.id, seed, taskIds);
      const times = countRoleDraws(userId, chosenRole.id);
      view = buildExtraView(inserted, true, times);
    }

    const afterQuota = computeQuota({ localDate: today, adGrants, used: usedSources.length + 1 });
    return {
      ...view,
      quota: afterQuota,
    };
  });
}

/**
 * 激励视频广告发奖（+1 抽卡次数）：
 * - 每日广告最多领取 2 次（且基础 + 广告上限 3 次），超限抛 AD_LIMIT
 * - TODO(wechat-ad): 接入微信激励视频服务端回调/票据校验，确认真实完播后再发奖；当前仅校验上限并记录
 */
export function grantAdQuota(
  userId: number,
  today: string = logicalDate(),
): { date: string; quota: QuotaView } {
  return runInTransaction(() => {
    const adGrants = countQuotaGrants(userId, today, "ad");
    if (!canGrantAd(adGrants)) {
      throw new DrawError("AD_LIMIT", "今日看广告领次数已达上限");
    }

    // TODO(wechat-ad): 接入微信激励视频回调验签（adUnitId / 完播回调票据校验），当前仅做每日上限校验并落库
    insertQuotaGrant(userId, today, "ad");

    const baseDraw = findDraw(userId, today);
    const extras = listExtraDraws(userId, today);
    const used = (baseDraw ? 1 : 0) + extras.length;
    const quota = computeQuota({ localDate: today, adGrants: adGrants + 1, used });
    return { date: today, quota };
  });
}

export function getDrawByIdempotent(userId: number, date: string): DrawView | null {
  const list = listDrawsForDate(userId, date);
  return list.length > 0 ? list[list.length - 1] : null;
}

/**
 * 作废今天已经落定的卡和广告领取记录，重新发一包牌。
 * 仅在 config.allowRedraw 为真时可用（开发环境默认开，生产强制关）。
 */
export function redrawToday(userId: number, today: string = logicalDate()): { date: string; round: number } {
  if (!config.allowRedraw) {
    throw new DrawError("REDRAW_DISABLED", "重新抽卡只在测试环境开放");
  }
  return runInTransaction(() => {
    const existing = findDraw(userId, today);
    const extras = listExtraDraws(userId, today);
    const grants = countQuotaGrants(userId, today, "ad");
    if (!existing && extras.length === 0 && grants === 0) {
      throw new DrawError("NOT_DRAWN_YET", "今天还没有抽卡，直接去抽吧");
    }
    deleteDraw(userId, today);
    deleteExtraDraws(userId, today);
    deleteQuotaGrants(userId, today);
    const round = bumpDrawRound(userId, today);
    return { date: today, round };
  });
}
