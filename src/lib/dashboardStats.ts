// 工作台用的轻量统计（V17）：本周/上周完成数。
// 口径与项目周报保持一致：
//   只算「当前状态为 done」的任务；
//   完成日期按 状态日志最近一次 done > 审核通过事件 > 任务更新时间（近似）；
//   先转成本地日期（YYYY-MM-DD）再和本地周边界比较，避免 UTC 与东八区差一天。
import { all } from "@/db/db";
import { addDaysToDate, localDateKey, localToday } from "./format";

/** Date → 本地日期 YYYY-MM-DD */
function keyOf(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** 某一天所在周的周一（本地日期 YYYY-MM-DD） */
function mondayOf(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00`);
  const diff = (d.getDay() + 6) % 7; // 周日=0 → 往前 6 天
  d.setDate(d.getDate() - diff);
  return keyOf(d);
}

/** 统计某用户在 [start, end]（本地日期）区间内完成的任务数 */
function countDone(userId: string, start: string, end: string): number {
  const rows = all<{
    id: string;
    updatedAt: string;
    latestDone: string | null;
    approvedAt: string | null;
  }>(
    `SELECT t.id, t.updated_at AS updatedAt,
            (SELECT MAX(l.changed_at) FROM task_status_logs l
              WHERE l.task_id = t.id AND l.to_status = 'done') AS latestDone,
            (SELECT MAX(e.created_at) FROM task_events e
              WHERE e.task_id = t.id AND e.kind = 'approved') AS approvedAt
       FROM tasks t
       WHERE t.status = 'done'
         AND EXISTS (
           SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = ?
         )`,
    userId
  );

  // 按「任务」去重后再计数：任务被反复改回进行中再完成，会产生多条 done 状态日志，
  // 但本周完成数只应算 1 个任务（与项目周报的完成清单口径一致）。
  // 完成日期取最近一次 done：上周完成、本周打回返工后才真正完成的，算本周。
  const counted = new Set<string>();
  for (const r of rows) {
    if (counted.has(r.id)) continue;
    const key = localDateKey(r.latestDone ?? r.approvedAt ?? r.updatedAt);
    if (key >= start && key <= end) counted.add(r.id);
  }
  return counted.size;
}

/** 本周完成数 + 上周完成数（趋势对比用） */
export function getMyWeekDone(userId: string): {
  thisWeek: number;
  lastWeek: number;
} {
  const thisMonday = mondayOf(localToday());
  return {
    thisWeek: countDone(userId, thisMonday, addDaysToDate(thisMonday, 6)),
    lastWeek: countDone(
      userId,
      addDaysToDate(thisMonday, -7),
      addDaysToDate(thisMonday, -1)
    ),
  };
}
