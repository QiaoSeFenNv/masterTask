import { isHoliday, type HolidayRule } from "./holidays.ts";

export type DrawSource = "base" | "ad" | "holiday";

export type QuotaView = {
  base: number;
  adGrants: number;
  adMax: number;
  holiday: 0 | 1;
  cap: number;
  used: number;
  remaining: number;
};

export const BASE_QUOTA = 1;
export const AD_MAX = 2;
export const BASE_AD_CAP = 3;

export type ComputeQuotaInput = {
  localDate: string;
  adGrants: number;
  used: number;
  holiday?: boolean;
  holidayRules?: readonly HolidayRule[];
};

/**
 * 纯函数计算当日抽卡配额：
 * - 基础 1 次
 * - 广告每次 +1，最多 +2，基础 + 广告上限 3 次（cap=3）
 * - 节假日额外赠送 +1，不占 cap=3 上限（节假日最高 4 次）
 */
export function computeQuota(input: ComputeQuotaInput): QuotaView {
  const adGrants = Math.max(0, Math.min(AD_MAX, Math.floor(Number(input.adGrants) || 0)));
  const isHol =
    typeof input.holiday === "boolean"
      ? input.holiday
      : isHoliday(input.localDate, input.holidayRules);
  const holiday: 0 | 1 = isHol ? 1 : 0;
  const used = Math.max(0, Math.floor(Number(input.used) || 0));
  const nonHolidayTotal = Math.min(BASE_AD_CAP, BASE_QUOTA + adGrants);
  const total = nonHolidayTotal + holiday;
  const remaining = Math.max(0, total - used);
  return {
    base: BASE_QUOTA,
    adGrants,
    adMax: AD_MAX,
    holiday,
    cap: BASE_AD_CAP,
    used,
    remaining,
  };
}

/** 今天是否还能通过看广告领取一次抽卡次数 */
export function canGrantAd(adGrants: number): boolean {
  const count = Math.max(0, Math.floor(Number(adGrants) || 0));
  return count < AD_MAX && BASE_QUOTA + count < BASE_AD_CAP;
}

/**
 * 确定下一抽消耗的配额来源。
 * 消耗顺序固定：base → ad → holiday。
 * 通过统计当天已消耗的各来源次数，保证即使在节假日先用掉赠送再看广告也能准确匹配。
 */
export function nextDrawSource(
  quota: QuotaView,
  usedSources: readonly DrawSource[],
): DrawSource | null {
  if (quota.remaining <= 0) return null;
  let usedBase = 0;
  let usedAd = 0;
  let usedHoliday = 0;
  for (const s of usedSources) {
    if (s === "base") usedBase++;
    else if (s === "ad") usedAd++;
    else if (s === "holiday") usedHoliday++;
  }
  if (usedBase < quota.base) return "base";
  if (usedAd < quota.adGrants) return "ad";
  if (usedHoliday < quota.holiday) return "holiday";
  return null;
}

/** 角色累计抽到次数对应的升级等级：>=3 为 Lv3，>=2 为 Lv2，>=1 为 Lv1，0 为未拥有 */
export function roleLevel(times: number): 0 | 1 | 2 | 3 {
  const n = Math.max(0, Math.floor(Number(times) || 0));
  if (n >= 3) return 3;
  if (n >= 2) return 2;
  if (n >= 1) return 1;
  return 0;
}
