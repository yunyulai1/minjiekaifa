// 项目周报（V13）：把「这一周团队到底干了什么」汇总成一张可导出的报告。
// 口径与燃尽图/热力图保持一致：
//   任务完成日期 = 状态日志最近一次 done > 审核通过事件 > 任务更新时间（近似）
//   时间统一先转本地日期（YYYY-MM-DD）再比较，避免 UTC 与东八区差一天。
import { all, get } from "@/db/db";
import { localDateKey, localToday } from "./format";

export type ReportRange = "week" | "last";

export type ReportTaskItem = {
  id: string;
  title: string;
  assignees: string[];
  assigneeIds: string[];
  weight: number;
  date: string; // 完成日期（本地）
};

export type ReportRiskItem = {
  id: string;
  title: string;
  assignees: string[];
  weight: number;
  /** 逾期天数 / 等待天数 / 待完成的前置任务名 */
  detail: string;
};

export type ReportMemberStat = {
  userId: string;
  name: string;
  role: "admin" | "member";
  doneTasks: number;
  doneWeight: number;
  files: number;
  comments: number;
  messages: number;
};

export type ReportNextItem = {
  id: string;
  title: string;
  assignees: string[];
  weight: number;
  dueDate: string | null;
  status: string;
};

export type WeeklyReportData = {
  projectName: string;
  teamName: string;
  range: ReportRange;
  startDate: string; // 周一
  endDate: string; // 周日
  generatedAt: string; // 本地 yyyy/mm/dd hh:mm
  // 本周数据
  doneTasks: number;
  doneWeight: number;
  createdTasks: number;
  submissions: number;
  approved: number;
  rejected: number;
  files: number;
  comments: number;
  messages: number;
  // 项目整体
  totalTasks: number;
  totalDoneTasks: number;
  /** 当前真正处于「待办」状态的任务数（不含进行中/待审核） */
  todoTasks: number;
  totalWeight: number;
  totalDoneWeight: number;
  completionRate: number; // 0~100，按加权点数
  // 明细
  doneList: ReportTaskItem[];
  memberStats: ReportMemberStat[];
  overdue: ReportRiskItem[];
  reviewing: ReportRiskItem[];
  blocked: ReportRiskItem[];
  nextUp: ReportNextItem[];
  // 本周每天完成的点数（周一~周日）
  dailyWeight: Array<{ date: string; label: string; weight: number }>;
  hasAny: boolean;
};

function fmt(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

/** 本周 / 上周 的周一与周日（本地日期） */
export function reportRangeBounds(range: ReportRange): { start: string; end: string } {
  const today = localToday();
  const t = new Date(`${today}T00:00:00`);
  const dow = (t.getDay() + 6) % 7; // 0 = 周一
  const monday = new Date(t);
  monday.setDate(t.getDate() - dow);
  if (range === "last") monday.setDate(monday.getDate() - 7);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { start: fmt(monday), end: fmt(sunday) };
}

const WEEKDAY = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export function getWeeklyReport(
  projectId: string,
  range: ReportRange
): WeeklyReportData | null {
  const project = get<{ id: string; name: string; teamId: string }>(
    `SELECT id, name, team_id AS teamId FROM projects WHERE id = ?`,
    projectId
  );
  if (!project) return null;

  const team = get<{ name: string }>(`SELECT name FROM teams WHERE id = ?`, project.teamId);
  const { start, end } = reportRangeBounds(range);
  const today = localToday();
  const inRange = (dateKey: string) => dateKey >= start && dateKey <= end;
  // 周报是「那一周」的切片：报表结束之后才创建的任务，不应出现在那一周的风险/下周重点里。
  // （例如 12 月 4 日新建、截止日却填了 12 月 3 日的任务，不能算到上周周报的「逾期」中。）
  const existedByEnd = (t: { createdAt: string }) => localDateKey(t.createdAt) <= end;

  /* ---------- 任务基础数据 ---------- */
  const tasks = all<{
    id: string;
    title: string;
    status: string;
    difficulty: number;
    urgency: number;
    dueDate: string | null;
    createdAt: string;
    updatedAt: string;
  }>(
    `SELECT id, title, status, difficulty, urgency, due_date AS dueDate,
            created_at AS createdAt, updated_at AS updatedAt
     FROM tasks WHERE project_id = ?`,
    projectId
  );

  // 负责人：按 userId 记录（同名成员不会串数据），展示时再取名字
  const assigneesOf = new Map<string, Array<{ userId: string; name: string }>>();
  for (const row of all<{ taskId: string; userId: string; name: string }>(
    `SELECT ta.task_id AS taskId, ta.user_id AS userId, u.name AS name
     FROM task_assignees ta
     JOIN users u ON u.id = ta.user_id
     JOIN tasks t ON t.id = ta.task_id
     WHERE t.project_id = ?
     ORDER BY u.created_at`,
    projectId
  )) {
    const list = assigneesOf.get(row.taskId) ?? [];
    list.push({ userId: row.userId, name: row.name });
    assigneesOf.set(row.taskId, list);
  }
  const namesOf = (taskId: string) => (assigneesOf.get(taskId) ?? []).map((a) => a.name);

  const weightOf = (t: { difficulty: number; urgency: number }) =>
    (Number(t.difficulty) || 0) + (Number(t.urgency) || 0);

  /* ---------- 完成日期（三级回退，与燃尽图一致） ---------- */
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

  const doneDateOf = (t: { id: string; updatedAt: string }) =>
    localDateKey(loggedDone.get(t.id) ?? approvedAt.get(t.id) ?? t.updatedAt);

  /* ---------- 本周完成 ---------- */
  const doneList: ReportTaskItem[] = [];
  let doneWeight = 0;
  for (const t of tasks) {
    if (t.status !== "done") continue;
    if (!existedByEnd(t)) continue;
    const date = doneDateOf(t);
    if (!inRange(date)) continue;
    const owners = assigneesOf.get(t.id) ?? [];
    doneList.push({
      id: t.id,
      title: t.title,
      assignees: owners.map((a) => a.name),
      assigneeIds: owners.map((a) => a.userId),
      weight: weightOf(t),
      date,
    });
    doneWeight += weightOf(t);
  }
  doneList.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  /* ---------- 本周新增任务 ---------- */
  let createdTasks = 0;
  for (const t of tasks) {
    if (inRange(localDateKey(t.createdAt))) createdTasks++;
  }

  /* ---------- 提交与审核 ---------- */
  const subs = all<{
    taskId: string;
    status: string;
    createdAt: string;
    reviewedAt: string | null;
    submitterId: string;
    submitterName: string;
  }>(
    `SELECT s.task_id AS taskId, s.status, s.created_at AS createdAt,
            s.reviewed_at AS reviewedAt,
            s.submitter_id AS submitterId, u.name AS submitterName
     FROM task_submissions s
     JOIN tasks t ON t.id = s.task_id
     JOIN users u ON u.id = s.submitter_id
     WHERE t.project_id = ?`,
    projectId
  );
  let submissions = 0;
  let approved = 0;
  let rejected = 0;
  for (const s of subs) {
    if (inRange(localDateKey(s.createdAt))) submissions++;
    const reviewedDate = s.reviewedAt ? localDateKey(s.reviewedAt) : null;
    if (reviewedDate && inRange(reviewedDate)) {
      if (s.status === "approved") approved++;
      else if (s.status === "rejected") rejected++;
    }
  }

  /* ---------- 完成归属：优先算给真正提交并通过审核的人 ---------- */
  // 任务完成后再改负责人，周报的历史分数不能跟着新负责人跑：
  // 以本周最近一次「审核通过」的提交人为准；没有提交记录（直接标记完成）才回退到当前负责人。
  const approvedContributor = new Map<
    string,
    { userId: string; name: string; reviewedAt: string }
  >();
  for (const s of subs) {
    if (s.status !== "approved" || !s.reviewedAt) continue;
    if (!inRange(localDateKey(s.reviewedAt))) continue;
    const cur = approvedContributor.get(s.taskId);
    if (!cur || s.reviewedAt >= cur.reviewedAt) {
      approvedContributor.set(s.taskId, {
        userId: s.submitterId,
        name: s.submitterName,
        reviewedAt: s.reviewedAt,
      });
    }
  }
  for (const item of doneList) {
    const contributor = approvedContributor.get(item.id);
    if (contributor) {
      item.assigneeIds = [contributor.userId];
      item.assignees = [contributor.name];
    }
  }

  /* ---------- 文件 / 评论 / 聊天 ---------- */
  const files = all<{ uploaderId: string; createdAt: string }>(
    `SELECT uploader_id AS uploaderId, created_at AS createdAt
     FROM files WHERE project_id = ?`,
    projectId
  );
  const comments = all<{ userId: string; createdAt: string }>(
    `SELECT c.user_id AS userId, c.created_at AS createdAt
     FROM comments c JOIN tasks t ON t.id = c.task_id
     WHERE t.project_id = ?`,
    projectId
  );
  const messages = all<{ userId: string; createdAt: string }>(
    `SELECT user_id AS userId, created_at AS createdAt
     FROM team_messages WHERE team_id = ?`,
    project.teamId
  );

  let fileCount = 0;
  let commentCount = 0;
  let messageCount = 0;
  const filesBy = new Map<string, number>();
  const commentsBy = new Map<string, number>();
  const messagesBy = new Map<string, number>();

  for (const f of files) {
    if (!inRange(localDateKey(f.createdAt))) continue;
    fileCount++;
    filesBy.set(f.uploaderId, (filesBy.get(f.uploaderId) ?? 0) + 1);
  }
  for (const c of comments) {
    if (!inRange(localDateKey(c.createdAt))) continue;
    commentCount++;
    commentsBy.set(c.userId, (commentsBy.get(c.userId) ?? 0) + 1);
  }
  for (const m of messages) {
    if (!inRange(localDateKey(m.createdAt))) continue;
    messageCount++;
    messagesBy.set(m.userId, (messagesBy.get(m.userId) ?? 0) + 1);
  }

  /* ---------- 项目整体完成度 ---------- */
  let totalWeight = 0;
  let totalDoneWeight = 0;
  let totalDoneTasks = 0;
  let todoTasks = 0;
  for (const t of tasks) {
    const w = weightOf(t);
    totalWeight += w;
    if (t.status === "done") {
      totalDoneWeight += w;
      totalDoneTasks++;
    } else if (t.status === "todo") {
      todoTasks++;
    }
  }
  const completionRate = totalWeight > 0 ? Math.round((totalDoneWeight / totalWeight) * 100) : 0;

  /* ---------- 成员统计 ---------- */
  const members = all<{ userId: string; name: string; role: "admin" | "member" }>(
    `SELECT u.id AS userId, u.name AS name, m.role AS role
     FROM team_members m
     JOIN users u ON u.id = m.user_id
     WHERE m.team_id = ?
     ORDER BY CASE m.role WHEN 'admin' THEN 0 ELSE 1 END, u.created_at`,
    project.teamId
  );

  const memberStats: ReportMemberStat[] = members.map((m) => {
    const done = doneList.filter((t) => t.assigneeIds.includes(m.userId));
    return {
      userId: m.userId,
      name: m.name,
      role: m.role,
      doneTasks: done.length,
      doneWeight: done.reduce((s, t) => s + t.weight, 0),
      files: filesBy.get(m.userId) ?? 0,
      comments: commentsBy.get(m.userId) ?? 0,
      messages: messagesBy.get(m.userId) ?? 0,
    };
  });

  /* ---------- 风险：逾期 / 待审核积压 / 被前置任务阻塞 ---------- */
  const overdue: ReportRiskItem[] = [];
  for (const t of tasks) {
    if (!existedByEnd(t)) continue;
    if (t.status === "done" || !t.dueDate || t.dueDate >= today) continue;
    const days = Math.floor((Date.parse(today) - Date.parse(t.dueDate)) / 86400000);
    overdue.push({
      id: t.id,
      title: t.title,
      assignees: namesOf(t.id),
      weight: weightOf(t),
      detail: `已逾期 ${days} 天（截止 ${t.dueDate.replace(/-/g, "/")}）`,
    });
  }
  overdue.sort((a, b) => b.weight - a.weight);

  const latestPending = new Map<string, string>();
  for (const s of subs) {
    if (s.status !== "pending") continue;
    const cur = latestPending.get(s.taskId);
    if (!cur || s.createdAt > cur) latestPending.set(s.taskId, s.createdAt);
  }
  const reviewing: ReportRiskItem[] = tasks
    .filter((t) => t.status === "review" && existedByEnd(t))
    .map((t) => {
      const at = latestPending.get(t.id);
      const waitDays = at
        ? Math.max(0, Math.floor((Date.parse(today) - Date.parse(localDateKey(at))) / 86400000))
        : 0;
      return {
        id: t.id,
        title: t.title,
        assignees: namesOf(t.id),
        weight: weightOf(t),
        detail: waitDays > 0 ? `待审核 ${waitDays} 天` : "已提交，等待审核",
      };
    });

  const links = all<{ fromTaskId: string; toTaskId: string }>(
    `SELECT from_task_id AS fromTaskId, to_task_id AS toTaskId
     FROM task_links WHERE project_id = ?`,
    projectId
  );
  const blocked: ReportRiskItem[] = [];
  for (const t of tasks) {
    if (t.status === "done" || !existedByEnd(t)) continue;
    const waiting = links
      .filter((l) => l.toTaskId === t.id)
      .map((l) => tasks.find((x) => x.id === l.fromTaskId))
      .filter((x): x is NonNullable<typeof x> => !!x && x.status !== "done")
      .map((x) => x.title);
    if (waiting.length === 0) continue;
    blocked.push({
      id: t.id,
      title: t.title,
      assignees: namesOf(t.id),
      weight: weightOf(t),
      detail: `等待前置：${waiting.join("、")}`,
    });
  }

  /* ---------- 接下来要做的：未完成任务按截止日期排 ---------- */
  const nextUp: ReportNextItem[] = tasks
    .filter((t) => t.status !== "done" && existedByEnd(t))
    .sort((a, b) => {
      if (a.dueDate && b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return weightOf(b) - weightOf(a);
    })
    .slice(0, 6)
    .map((t) => ({
      id: t.id,
      title: t.title,
      assignees: namesOf(t.id),
      weight: weightOf(t),
      dueDate: t.dueDate,
      status: t.status,
    }));

  /* ---------- 本周每日完成点数 ---------- */
  const dailyWeight: WeeklyReportData["dailyWeight"] = [];
  const monday = new Date(`${start}T00:00:00`);
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const date = fmt(d);
    dailyWeight.push({
      date,
      label: WEEKDAY[i],
      weight: doneList.filter((t) => t.date === date).reduce((s, t) => s + t.weight, 0),
    });
  }

  const now = new Date();
  const generatedAt = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}/${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes()
  ).padStart(2, "0")}`;

  return {
    projectName: project.name,
    teamName: team?.name ?? "",
    range,
    startDate: start,
    endDate: end,
    generatedAt,
    doneTasks: doneList.length,
    doneWeight,
    createdTasks,
    submissions,
    approved,
    rejected,
    files: fileCount,
    comments: commentCount,
    messages: messageCount,
    totalTasks: tasks.length,
    totalDoneTasks,
    todoTasks,
    totalWeight,
    totalDoneWeight,
    completionRate,
    doneList,
    memberStats,
    overdue,
    reviewing,
    blocked,
    nextUp,
    dailyWeight,
    hasAny: tasks.length > 0 || fileCount + commentCount + messageCount > 0,
  };
}
