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

/** 统计某用户在 [start, end]（本地日期）区间内完成的任务数。
 *  以完成事件（task_status_logs.to_status='done'）为准：之后任务被改回进行中、
 *  或被改星级/改负责人，也不会抹掉已经发生的历史完成记录；同一任务在本区间内多次完成只算 1 个。 */
function countDone(userId: string, start: string, end: string): number {
  const counted = new Set<string>();
  const inRange = (raw: string) => {
    const key = localDateKey(raw);
    return key >= start && key <= end;
  };

  const logs = all<{
    taskId: string;
    changedAt: string;
    assigneeIds: string | null;
    currentAssigneeIds: string | null;
  }>(
    `SELECT l.task_id AS taskId, l.changed_at AS changedAt,
            l.assignee_ids AS assigneeIds,
            (SELECT group_concat(ta.user_id, ',') FROM task_assignees ta
              WHERE ta.task_id = l.task_id) AS currentAssigneeIds
     FROM task_status_logs l
     WHERE l.to_status = 'done'`
  );
  for (const r of logs) {
    const ids = (r.assigneeIds || r.currentAssigneeIds || "")
      .split(",")
      .filter(Boolean);
    if (!ids.includes(userId)) continue;
    if (inRange(r.changedAt)) counted.add(r.taskId);
  }

  // 兼容「直接以 done 状态插入、没有状态日志」的历史数据
  const fallback = all<{
    id: string;
    updatedAt: string;
    approvedAt: string | null;
    currentAssigneeIds: string | null;
  }>(
    `SELECT t.id, t.updated_at AS updatedAt,
            (SELECT MAX(e.created_at) FROM task_events e
              WHERE e.task_id = t.id AND e.kind = 'approved') AS approvedAt,
            (SELECT group_concat(ta.user_id, ',') FROM task_assignees ta
              WHERE ta.task_id = t.id) AS currentAssigneeIds
     FROM tasks t
     WHERE t.status = 'done'
       AND NOT EXISTS (
         SELECT 1 FROM task_status_logs l
         WHERE l.task_id = t.id AND l.to_status = 'done'
       )`
  );
  for (const r of fallback) {
    const ids = (r.currentAssigneeIds || "").split(",").filter(Boolean);
    if (!ids.includes(userId)) continue;
    if (inRange(r.approvedAt ?? r.updatedAt)) counted.add(r.id);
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
