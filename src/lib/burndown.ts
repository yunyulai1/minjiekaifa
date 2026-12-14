// 燃尽图数据：按天回放项目「剩余加权工作量」的下降曲线
// 口径与项目完成度一致：加权点数 = 难度 + 紧急度（星级 1~5）
//
// 完成时间的可信度优先级：
//   ① task_status_logs 最近一次 done（V12 起由触发器自动记录；打回返工后以最后完成时间为准）
//   ② task_events(approved)（审核通过时间，V10 已有）
//   ③ tasks.updated_at（历史数据没有前两者时的近似值，图上会标「估算」）
import { all, get } from "@/db/db";
import { addDaysToDate, localDateKey, localToday } from "./format";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_POINTS = 120; // 跨度太长时抽稀，避免折线过密看不清

export type BurndownPoint = {
  date: string; // 本地日期 YYYY-MM-DD
  remaining: number | null; // 当日结束的剩余权重点数；今天之后为 null（尚未发生）
  ideal: number; // 理想剩余（从总权重线性降到 0）
};

export type BurndownState = "done" | "ahead" | "healthy" | "slow" | "danger";

export type BurndownData = {
  points: BurndownPoint[];
  totalWeight: number; // 项目全部任务加权点数
  doneWeight: number; // 已完成任务的加权点数
  remainingNow: number; // 今天还剩多少点
  idealNow: number; // 今天理想应剩多少点
  gap: number; // 实际 - 理想（正数 = 落后）
  taskCount: number;
  startDate: string;
  endDate: string; // 计划结束日（项目 end_date 或最晚截止日期）
  daysLeft: number; // 距计划结束天数（负数 = 已超期）
  state: BurndownState;
  estimated: boolean; // 是否含「用更新时间推算」的历史完成时间
  sampledStep: number; // >1 表示按 N 天抽稀过
  overdueCount: number; // 未完成且已过截止日期的任务数
};

/** 两个 YYYY-MM-DD 之间的天数差（本地零点解析，避免时区偏移） */
function dayDiff(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00`) - Date.parse(`${from}T00:00:00`)) / 86400000
  );
}

function bump(map: Map<string, number>, key: string, delta: number) {
  if (delta <= 0) return;
  map.set(key, (map.get(key) ?? 0) + delta);
}

function sumBefore(map: Map<string, number>, date: string): number {
  let sum = 0;
  for (const [d, v] of map) if (d < date) sum += v;
  return sum;
}

/**
 * 取项目的燃尽数据。项目没有任务时返回 null（页面显示空状态）。
 * 纯读操作，不改任何数据；smoke 测试可直接断言。
 */
export function getBurndown(projectId: string): BurndownData | null {
  const project = get<{ startDate: string | null; endDate: string | null }>(
    "SELECT start_date AS startDate, end_date AS endDate FROM projects WHERE id = ?",
    projectId
  );
  if (!project) return null;

  const tasks = all<{
    id: string;
    createdAt: string;
    updatedAt: string;
    status: string;
    dueDate: string | null;
    weight: number;
  }>(
    `SELECT id, created_at AS createdAt, updated_at AS updatedAt, status,
            due_date AS dueDate, (difficulty + urgency) AS weight
     FROM tasks WHERE project_id = ?`,
    projectId
  );
  if (tasks.length === 0) return null;

  // ① 状态日志里每个任务最近一次进入 done 的时间（打回返工后按最后完成算）
  const loggedDone = new Map<string, string>();
  for (const row of all<{ taskId: string; at: string }>(
    `SELECT l.task_id AS taskId, MAX(l.changed_at) AS at
     FROM task_status_logs l
     JOIN tasks t ON t.id = l.task_id
     WHERE t.project_id = ? AND l.to_status = 'done'
     GROUP BY l.task_id`,
    projectId
  )) {
    loggedDone.set(row.taskId, row.at);
  }

  // ② 审核通过事件（老数据没有状态日志时用）
  const approvedAt = new Map<string, string>();
  for (const row of all<{ taskId: string; at: string }>(
    `SELECT e.task_id AS taskId, MAX(e.created_at) AS at
     FROM task_events e
     JOIN tasks t ON t.id = e.task_id
     WHERE t.project_id = ? AND e.kind = 'approved'
     GROUP BY e.task_id`,
    projectId
  )) {
    approvedAt.set(row.taskId, row.at);
  }

  const createdByDay = new Map<string, number>();
  const doneByDay = new Map<string, number>();
  let totalWeight = 0;
  let estimated = false;

  for (const t of tasks) {
    const weight = Number(t.weight) || 0;
    totalWeight += weight;
    bump(createdByDay, localDateKey(t.createdAt), weight);

    if (t.status !== "done") continue;
    const raw = loggedDone.get(t.id) ?? approvedAt.get(t.id);
    if (!raw) estimated = true; // 既无日志也无审核事件 → 用更新时间近似
    const doneDate = localDateKey(raw ?? t.updatedAt);
    bump(doneByDay, doneDate, weight);
  }

  const today = localToday();

  // 起始日：项目开始日期 > 第一个任务创建日期
  const firstCreated = [...createdByDay.keys()].sort()[0];
  const startFromProject =
    project.startDate && DATE_RE.test(project.startDate) ? project.startDate : null;
  let start = startFromProject ?? firstCreated;
  if (start > today) start = today; // 还没开始的项目，从今天画起

  // 结束日：项目结束日期 > 最晚任务截止日期 > 默认 14 天
  const dueDates = tasks
    .map((t) => t.dueDate)
    .filter((d): d is string => !!d && DATE_RE.test(d))
    .sort();
  const endFromProject =
    project.endDate && DATE_RE.test(project.endDate) ? project.endDate : null;
  const planEnd = endFromProject ?? dueDates[dueDates.length - 1] ?? addDaysToDate(start, 14);
  const chartEnd = planEnd < today ? today : planEnd; // 超期项目把实际线画到今天

  const totalPlanDays = Math.max(1, dayDiff(start, planEnd));
  const spanDays = dayDiff(start, chartEnd) + 1;
  const sampledStep = Math.max(1, Math.ceil(spanDays / MAX_POINTS));

  // 理想线：从总权重线性降到 0（计划结束后保持 0）
  const idealAt = (date: string) => {
    const gone = dayDiff(start, date);
    if (gone <= 0) return totalWeight;
    if (gone >= totalPlanDays) return 0;
    return Math.round(totalWeight * (1 - gone / totalPlanDays));
  };

  const points: BurndownPoint[] = [];
  let cumCreated = sumBefore(createdByDay, start);
  let cumDone = sumBefore(doneByDay, start);

  for (let i = 0; i <= dayDiff(start, chartEnd); i++) {
    const date = addDaysToDate(start, i);
    cumCreated += createdByDay.get(date) ?? 0;
    cumDone += doneByDay.get(date) ?? 0;
    if (i % sampledStep === 0 || date === chartEnd || date === today) {
      points.push({
        date,
        remaining: date <= today ? Math.max(0, cumCreated - cumDone) : null,
        ideal: idealAt(date),
      });
    }
  }

  const undoneWeight = tasks
    .filter((t) => t.status !== "done")
    .reduce((sum, t) => sum + (Number(t.weight) || 0), 0);
  const doneWeight = totalWeight - undoneWeight;
  const idealNow = idealAt(today);
  const gap = undoneWeight - idealNow;

  // 有已逾期且未完成的任务时，即使默认计划周期（项目没填起止日期）让理想线还没开始下降，
  // 也不能判定为「领先计划」——实际已经逾期，至少按进度告急处理。
  const overdueCount = tasks.filter(
    (t) =>
      t.status !== "done" &&
      t.status !== "review" &&
      !!t.dueDate &&
      DATE_RE.test(t.dueDate) &&
      t.dueDate < today
  ).length;
  const hasOverdueUndone = overdueCount > 0;

  let state: BurndownState;
  if (undoneWeight === 0 && doneWeight > 0) state = "done";
  else if (hasOverdueUndone) state = "danger";
  else if (gap <= 0) state = "ahead";
  else if (totalWeight > 0 && gap / totalWeight <= 0.15) state = "healthy";
  else if (totalWeight > 0 && gap / totalWeight <= 0.35) state = "slow";
  else state = "danger";

  return {
    points,
    totalWeight,
    doneWeight,
    remainingNow: undoneWeight,
    idealNow,
    gap,
    taskCount: tasks.length,
    startDate: start,
    endDate: planEnd,
    daysLeft: dayDiff(today, planEnd),
    state,
    estimated,
    sampledStep,
    overdueCount,
  };
}
