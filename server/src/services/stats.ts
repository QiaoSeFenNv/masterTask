import {
  countAllRoleDraws,
  findDraw,
  listAllDrawDates,
  listCheckins,
  listDrawsInRange,
  listExtraDrawsInRange,
  upsertCheckin,
} from "../db/index.ts";
import { computeStreak, logicalDate } from "../lib/day.ts";
import { roleLevel, type DrawSource } from "../lib/quota.ts";
import { getRole, getTask } from "./roles.ts";

export function checkinTask(userId: number, date: string, taskId: string, done: boolean, note: string) {
  const draw = findDraw(userId, date);
  if (!draw) return { ok: false as const, error: "NOT_DRAWN" };

  const taskIds = JSON.parse(draw.task_ids) as string[];
  if (!taskIds.includes(taskId)) return { ok: false as const, error: "TASK_NOT_IN_DRAW" };

  const row = upsertCheckin(draw.id, taskId, done, note);
  return { ok: true as const, checkin: { taskId: row.task_id, done: row.done === 1, note: row.note } };
}

export type CalendarEntry = {
  date: string;
  seq: number;
  source: DrawSource;
  roleId: string;
  roleName: string;
  emoji: string;
  gradient: string[];
  tasksTotal: number;
  tasksDone: number;
  times: number;
  level: 0 | 1 | 2 | 3;
};

function normalizeSource(raw?: string): DrawSource {
  if (raw === "ad" || raw === "holiday") return raw;
  return "base";
}

export function calendar(userId: number, from: string, to: string, today: string = logicalDate()) {
  const baseDraws = listDrawsInRange(userId, from, to);
  const extraDraws = listExtraDrawsInRange(userId, from, to);
  const roleCounts = countAllRoleDraws(userId);

  const combined: CalendarEntry[] = [];
  for (const d of baseDraws) {
    const role = getRole(d.role_id);
    const taskIds = JSON.parse(d.task_ids) as string[];
    const doneCount = listCheckins(d.id).filter((c) => c.done === 1).length;
    const times = roleCounts.get(d.role_id) ?? 1;
    combined.push({
      date: d.local_date,
      seq: 1,
      source: "base",
      roleId: d.role_id,
      roleName: role?.name ?? d.role_id,
      emoji: role?.emoji ?? "🎴",
      gradient: role?.gradient ?? ["#333", "#555", "#222"],
      tasksTotal: taskIds.length,
      tasksDone: doneCount,
      times,
      level: roleLevel(times),
    });
  }
  for (const ex of extraDraws) {
    const role = getRole(ex.role_id);
    const taskIds = JSON.parse(ex.task_ids) as string[];
    const times = roleCounts.get(ex.role_id) ?? 1;
    combined.push({
      date: ex.local_date,
      seq: ex.seq,
      source: normalizeSource(ex.source),
      roleId: ex.role_id,
      roleName: role?.name ?? ex.role_id,
      emoji: role?.emoji ?? "🎴",
      gradient: role?.gradient ?? ["#333", "#555", "#222"],
      tasksTotal: taskIds.length,
      tasksDone: 0,
      times,
      level: roleLevel(times),
    });
  }

  combined.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.seq - b.seq;
  });

  return { entries: combined, streak: computeStreak(listAllDrawDates(userId), today) };
}

export function stats(userId: number, today: string = logicalDate()) {
  const dates = listAllDrawDates(userId);
  const baseDraws = listDrawsInRange(userId, "0000-01-01", "9999-12-31");
  const extraDraws = listExtraDrawsInRange(userId, "0000-01-01", "9999-12-31");

  const roleCounts = new Map<string, number>();
  let totalTasks = 0;
  let doneTasks = 0;

  for (const d of baseDraws) {
    roleCounts.set(d.role_id, (roleCounts.get(d.role_id) ?? 0) + 1);
    const ids = JSON.parse(d.task_ids) as string[];
    totalTasks += ids.length;
    doneTasks += listCheckins(d.id).filter((c) => c.done === 1).length;
  }
  for (const ex of extraDraws) {
    roleCounts.set(ex.role_id, (roleCounts.get(ex.role_id) ?? 0) + 1);
    const ids = JSON.parse(ex.task_ids) as string[];
    totalTasks += ids.length;
  }

  const collected = [...roleCounts.entries()]
    .map(([roleId, times]) => {
      const role = getRole(roleId);
      return {
        roleId,
        name: role?.name ?? roleId,
        emoji: role?.emoji ?? "🎴",
        gradient: role?.gradient ?? ["#333", "#555", "#222"],
        tagline: role?.tagline ?? "",
        times,
        level: roleLevel(times),
      };
    })
    .sort((a, b) => b.times - a.times);

  return {
    today,
    streak: computeStreak(dates, today),
    totalDays: dates.length,
    totalDraws: baseDraws.length + extraDraws.length,
    totalTasks,
    doneTasks,
    completionRate: totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100),
    collected,
  };
}

export { getTask };
