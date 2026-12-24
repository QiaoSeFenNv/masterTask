/**
 * 节假日赠送 +1 配置表（按 Asia/Shanghai 自然日 YYYY-MM-DD 判断，00:00 重置）。
 * 可直接增删单日字符串或 { start, end } 闭区间。
 * 注意：与 Web 预览端 web/preview-api.js 中的 HOLIDAY_RULES 保持一致。
 */

export type HolidayRule = string | { start: string; end: string; label?: string };

export const HOLIDAY_RULES: HolidayRule[] = [
  "2026-12-25", // 圣诞节
  "2027-01-01", // 元旦
  { start: "2027-02-05", end: "2027-02-11", label: "春节" }, // 2027 春节假期（闭区间展开 7 天）
  "2027-05-01", // 劳动节
  "2027-10-01", // 国庆节
];

function addUtcDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

/** 将单日与闭区间配置展开为去重且升序的 YYYY-MM-DD 集合 */
export function expandHolidayDates(rules: readonly HolidayRule[] = HOLIDAY_RULES): Set<string> {
  const set = new Set<string>();
  for (const rule of rules) {
    if (typeof rule === "string") {
      const trimmed = rule.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) set.add(trimmed);
      continue;
    }
    if (rule && typeof rule.start === "string" && typeof rule.end === "string") {
      const start = rule.start.trim();
      const end = rule.end.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) continue;
      if (start > end) continue;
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

/** 判断某个逻辑日（YYYY-MM-DD）是否为节假日 */
export function isHoliday(localDate: string, rules?: readonly HolidayRule[]): boolean {
  if (!localDate) return false;
  if (!rules || rules === HOLIDAY_RULES) return DEFAULT_HOLIDAY_SET.has(localDate);
  return expandHolidayDates(rules).has(localDate);
}
