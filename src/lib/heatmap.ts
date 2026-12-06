// 项目活动热力图：近 13 周每天有多少「产出」
// 口径：当天完成任务数（加权点数）+ 当天上传文件数 + 当天任务评论数
// 完成日期优先级与燃尽图一致：最近一次 done 状态日志 > 审核通过事件 > 任务更新时间（估算）
import { all, get } from "@/db/db";
import { localDateKey, localToday } from "./format";

const WEEKS = 13;

export type HeatCell = {
  date: string;
  tasks: number; // 当天完成的任务数
  weight: number; // 当天完成任务的加权点数（难度 + 紧急度）
  files: number;
  comments: number;
  score: number; // 色阶用：weight + files + comments
};

export type HeatmapData = {
  columns: Array<Array<HeatCell | null>>; // 13 列（周）× 7 行（周一~周日）；null = 尚未发生
  monthLabels: Array<{ index: number; label: string }>;
  startDate: string;
  endDate: string;
  activeDays: number;
  totalTasks: number;
  totalWeight: number;
  totalFiles: number;
  totalComments: number;
  hasAny: boolean;
};

function toDate(s: string): Date {
  return new Date(`${s}T00:00:00`);
}

function fmt(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

/** 项目活动热力图数据；项目什么都没有时返回 null（页面不渲染） */
export function getActivityHeatmap(projectId: string): HeatmapData | null {
  const project = get<{ id: string }>("SELECT id FROM projects WHERE id = ?", projectId);
  if (!project) return null;

  const byDay = new Map<
    string,
    { tasks: number; weight: number; files: number; comments: number }
  >();
  const bump = (date: string, key: "tasks" | "weight" | "files" | "comments", v: number) => {
    const cur = byDay.get(date) ?? { tasks: 0, weight: 0, files: 0, comments: 0 };
    cur[key] += v;
    byDay.set(date, cur);
  };

  // 完成任务：任务 id → 权重 / 完成日期（与燃尽图同一套优先级）
  const tasks = all<{
    id: string;
    status: string;
    updatedAt: string;
    weight: number;
  }>(
    `SELECT id, status, updated_at AS updatedAt, (difficulty + urgency) AS weight
     FROM tasks WHERE project_id = ?`,
    projectId
  );

  const loggedDone = new Map<string, string>();
  for (const row of all<{ taskId: string; at: string }>(
    `SELECT l.task_id AS taskId, MAX(l.changed_at) AS at
     FROM task_status_logs l JOIN tasks t ON t.id = l.task_id
     WHERE t.project_id = ? AND l.to_status = 'done'
     GROUP BY l.task_id`,
    projectId
  )) {
    loggedDone.set(row.taskId, row.at);
  }

  const approvedAt = new Map<string, string>();
  for (const row of all<{ taskId: string; at: string }>(
    `SELECT e.task_id AS taskId, MAX(e.created_at) AS at
     FROM task_events e JOIN tasks t ON t.id = e.task_id
     WHERE t.project_id = ? AND e.kind = 'approved'
     GROUP BY e.task_id`,
    projectId
  )) {
    approvedAt.set(row.taskId, row.at);
  }

  for (const t of tasks) {
    if (t.status !== "done") continue;
    const raw = loggedDone.get(t.id) ?? approvedAt.get(t.id) ?? t.updatedAt;
    const date = localDateKey(raw);
    bump(date, "tasks", 1);
    bump(date, "weight", Number(t.weight) || 0);
  }

  // 文件上传
  for (const row of all<{ createdAt: string }>(
    "SELECT created_at AS createdAt FROM files WHERE project_id = ?",
    projectId
  )) {
    bump(localDateKey(row.createdAt), "files", 1);
  }

  // 任务评论
  for (const row of all<{ createdAt: string }>(
    `SELECT c.created_at AS createdAt
     FROM comments c JOIN tasks t ON t.id = c.task_id
     WHERE t.project_id = ?`,
    projectId
  )) {
    bump(localDateKey(row.createdAt), "comments", 1);
  }

  const today = localToday();

  // 网格右端对齐本周：最后一列是「本周一 ~ 本周日」
  const t = toDate(today);
  const dow = (t.getDay() + 6) % 7; // 0 = 周一
  const thisMonday = new Date(t);
  thisMonday.setDate(t.getDate() - dow);
  const startMonday = new Date(thisMonday);
  startMonday.setDate(thisMonday.getDate() - (WEEKS - 1) * 7);

  const columns: Array<Array<HeatCell | null>> = [];
  let activeDays = 0;
  let totalTasks = 0;
  let totalWeight = 0;
  let totalFiles = 0;
  let totalComments = 0;

  for (let c = 0; c < WEEKS; c++) {
    const col: Array<HeatCell | null> = [];
    for (let r = 0; r < 7; r++) {
      const d = new Date(startMonday);
      d.setDate(startMonday.getDate() + c * 7 + r);
      const date = fmt(d);
      if (date > today) {
        col.push(null); // 未来还没到
        continue;
      }
      const agg = byDay.get(date) ?? { tasks: 0, weight: 0, files: 0, comments: 0 };
      const score = agg.weight + agg.files + agg.comments;
      if (score > 0) activeDays++;
      totalTasks += agg.tasks;
      totalWeight += agg.weight;
      totalFiles += agg.files;
      totalComments += agg.comments;
      col.push({ date, ...agg, score });
    }
    columns.push(col);
  }

  // 月份标签：每列第一天所在月份变化时标一次
  const monthLabels: Array<{ index: number; label: string }> = [];
  let lastMonth = -1;
  columns.forEach((col, index) => {
    const first = col.find((c): c is HeatCell => !!c);
    if (!first) return;
    const m = toDate(first.date).getMonth();
    if (m !== lastMonth) {
      monthLabels.push({ index, label: `${m + 1}月` });
      lastMonth = m;
    }
  });

  return {
    columns,
    monthLabels,
    startDate: fmt(startMonday),
    endDate: today,
    activeDays,
    totalTasks,
    totalWeight,
    totalFiles,
    totalComments,
    hasAny: totalTasks + totalFiles + totalComments > 0,
  };
}
