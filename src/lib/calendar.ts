// V20 个人日历：数据查询与网格计算
// 约定：日期一律用纯日期字符串 YYYY-MM-DD（本地口径，不做 UTC 转换），
// 与 tasks.due_date / format.localToday 保持一致。

import { all } from "@/db/db";

export type CalendarEvent = {
  id: string;
  title: string;
  note: string | null;
  date: string;
  startTime: string | null;
  endTime: string | null;
  color: string;
};

/** 我负责的未完成任务在当月截止的条目（只读，点进去跳看板） */
export type TaskDue = {
  taskId: string;
  title: string;
  date: string;
  status: string;
  projectId: string;
  projectName: string;
};

/** 日程色标：与飞书日历的色板同一思路（蓝/紫/绿/橙），深色模式下降低亮度 */
export const EVENT_COLORS: Array<{ key: string; label: string; dot: string; bar: string }> = [
  {
    key: "blue",
    label: "蓝",
    dot: "bg-blue-500",
    bar: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-200 dark:border-blue-500/40",
  },
  {
    key: "violet",
    label: "紫",
    dot: "bg-violet-500",
    bar: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-200 dark:border-violet-500/40",
  },
  {
    key: "emerald",
    label: "绿",
    dot: "bg-emerald-500",
    bar: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-500/40",
  },
  {
    key: "amber",
    label: "橙",
    dot: "bg-amber-500",
    bar: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/40",
  },
];

export function colorBar(color: string): string {
  return (EVENT_COLORS.find((c) => c.key === color) ?? EVENT_COLORS[0]).bar;
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** 合法月份 YYYY-MM（01~12） */
export function isValidMonth(month: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(month)) return false;
  const [y, m] = month.split("-").map(Number);
  return y >= 1970 && y <= 2100 && m >= 1 && m <= 12;
}

/** 合法日期 YYYY-MM-DD，并且要真实存在（2026-02-99、2026-13-99 都不算） */
export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [y, m, d] = date.split("-").map(Number);
  if (y < 1970 || y > 2100) return false;
  const dt = new Date(y, m - 1, d);
  return (
    dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
  );
}

/** 月份字符串（YYYY-MM）与日期字符串互转 */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number);
  const start = `${y}-${pad2(m)}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  return { start, end: `${y}-${pad2(m)}-${pad2(lastDay)}` };
}

/** 上一个月 / 下一个月（跨年自动进位） */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export type GridCell = {
  date: string;
  day: number;
  inMonth: boolean; // false = 上月尾/下月头（灰字）
};

/** 月视图格子：从周一开始排，最多 6 行 42 格 */
export function monthGrid(month: string): GridCell[] {
  const { start, end } = monthRange(month);
  const first = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);
  // JS 的 getDay(): 0=周日…6=周六；这里以周一为首列
  const lead = (first.getDay() + 6) % 7;
  const cells: GridCell[] = [];

  for (let i = lead; i > 0; i--) {
    const d = new Date(first);
    d.setDate(d.getDate() - i);
    cells.push({
      date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
      day: d.getDate(),
      inMonth: false,
    });
  }
  for (let i = 1; i <= last.getDate(); i++) {
    cells.push({ date: `${month}-${pad2(i)}`, day: i, inMonth: true });
  }
  // 补到整周（末尾补齐到下周日）
  const total = lead + last.getDate();
  const need = Math.ceil(total / 7) * 7 - total;
  for (let i = 1; i <= need; i++) {
    const d = new Date(last);
    d.setDate(last.getDate() + i);
    cells.push({
      date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
      day: d.getDate(),
      inMonth: false,
    });
  }
  return cells;
}

/** 当月个人日程：跨月也按 date 字段精确过滤（不按时间戳） */
export function getMonthEvents(userId: string, month: string): CalendarEvent[] {
  const { start, end } = monthRange(month);
  return all<CalendarEvent>(
    `SELECT id, title, note, date, start_time AS startTime,
            end_time AS endTime, color
     FROM calendar_events
     WHERE user_id = ? AND date BETWEEN ? AND ?
     ORDER BY COALESCE(start_time, end_time, ''), created_at`,
    userId,
    start,
    end
  );
}

/** 当月我负责任务的截止日（已完成的不再显示，避免日历被历史数据塞满） */
export function getMonthTaskDues(userId: string, month: string): TaskDue[] {
  const { start, end } = monthRange(month);
  return all<TaskDue>(
    `SELECT t.id AS taskId, t.title, t.due_date AS date, t.status,
            p.id AS projectId, p.name AS projectName
     FROM tasks t
     JOIN projects p ON p.id = t.project_id
     WHERE t.due_date IS NOT NULL
       AND t.due_date BETWEEN ? AND ?
       AND t.status <> 'done'
       AND EXISTS (
         SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = ?
       )
     ORDER BY t.due_date, t.title`,
    start,
    end,
    userId
  );
}

/** 某一天的日程（右侧面板用；按开始时间排，全天条目排最前） */
export function getDayEvents(userId: string, date: string): CalendarEvent[] {
  return all<CalendarEvent>(
    `SELECT id, title, note, date, start_time AS startTime,
            end_time AS endTime, color
     FROM calendar_events
     WHERE user_id = ? AND date = ?
     ORDER BY COALESCE(start_time, end_time, ''), created_at`,
    userId,
    date
  );
}

/** 某一天我负责任务的截止条目 */
export function getDayTaskDues(userId: string, date: string): TaskDue[] {
  return all<TaskDue>(
    `SELECT t.id AS taskId, t.title, t.due_date AS date, t.status,
            p.id AS projectId, p.name AS projectName
     FROM tasks t
     JOIN projects p ON p.id = t.project_id
     WHERE t.due_date = ? AND t.status <> 'done'
       AND EXISTS (
         SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = ?
       )
     ORDER BY t.title`,
    date,
    userId
  );
}
