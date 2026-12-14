// 业务查询：页面渲染需要的所有数据读取函数
import { all, get } from "@/db/db";
import { localToday, localDateKey, addDaysToDate } from "./format";
import type {
  TeamRow,
  TeamMemberRow,
  ProjectRow,
  TaskWithAssignees,
  TaskWithLinks,
  TaskPrerequisite,
  Assignee,
  CommentWithUser,
  Role,
  FileRow,
  FileWithMeta,
  TeamMessageWithUser,
  ReminderItem,
  Contribution,
  MyTaskItem,
  MentionItem,
  MyProjectItem,
  MyFileItem,
  TaskFeedItem,
  UnblockedItem,
  TaskStatus,
  SubmissionWithMeta,
  SubmissionFile,
  ReviewEventItem,
  PendingRequestItem,
  AdminRequestItem,
  MyRequestItem,
} from "@/db/types";

/** 当前用户加入的所有团队（含自己在团队中的角色） */
export function getUserTeams(userId: string): Array<
  TeamRow & { role: Role; memberCount: number }
> {
  return all(
      `SELECT t.id, t.name, t.invite_code AS inviteCode, t.created_at AS createdAt,
              t.avatar_path AS avatarPath, t.avatar_version AS avatarVersion,
              m.role AS role,
              (SELECT COUNT(*) FROM team_members mc WHERE mc.team_id = t.id) AS memberCount
       FROM teams t
       JOIN team_members m ON m.team_id = t.id
       WHERE m.user_id = ?
       ORDER BY t.created_at DESC`
    , userId) as Array<TeamRow & { role: Role; memberCount: number }>;
}

/** 团队是否存在，以及当前用户是否为成员（含角色与团队邀请码） */
export function getMembership(
  teamId: string,
  userId: string
): (
  | (TeamMemberRow & {
      teamName: string;
      inviteCode: string;
      avatarPath: string | null;
      avatarVersion: string | null;
    })
  | null
) {
  return (
    (get(
        `SELECT m.id, m.team_id AS teamId, m.user_id AS userId, m.role, m.created_at AS createdAt,
                t.name AS teamName, t.invite_code AS inviteCode,
                t.avatar_path AS avatarPath, t.avatar_version AS avatarVersion
         FROM team_members m
         JOIN teams t ON t.id = m.team_id
         WHERE m.team_id = ? AND m.user_id = ?`
      , teamId, userId) as
      | (TeamMemberRow & {
          teamName: string;
          inviteCode: string;
          avatarPath: string | null;
          avatarVersion: string | null;
        })
      | undefined) ?? null
  );
}

/** 团队成员列表（含成员姓名） */
export function getTeamMembers(teamId: string): Array<{
  id: string;
  name: string;
  email: string;
  role: Role;
}> {
  return all(
      `SELECT u.id, u.name, u.email, m.role
       FROM team_members m
       JOIN users u ON u.id = m.user_id
       WHERE m.team_id = ?
       ORDER BY CASE m.role WHEN 'admin' THEN 0 ELSE 1 END, u.created_at`
    , teamId) as Array<{ id: string; name: string; email: string; role: Role }>;
}

/** 团队的项目列表 */
export function getTeamProjects(teamId: string): ProjectRow[] {
  return all(
      `SELECT id, team_id AS teamId, name, description, start_date AS startDate,
              end_date AS endDate, created_at AS createdAt
       FROM projects WHERE team_id = ? ORDER BY created_at DESC`
    , teamId) as ProjectRow[];
}

/** 单个项目（调用方需自行校验权限） */
export function getProject(projectId: string): ProjectRow | null {
  return (
    (get(
        `SELECT id, team_id AS teamId, name, description, start_date AS startDate,
                end_date AS endDate, created_at AS createdAt
         FROM projects WHERE id = ?`
      , projectId) as ProjectRow | undefined) ?? null
  );
}

/** 项目下任务（带多负责人列表 + V7 前置任务列表）。
 *  viewer 为组员时只返回其负责的任务（服务端过滤，防止信息泄漏）；
 *  viewer 为管理员或不传（smoke 用）时返回全部。
 *  前置任务信息对任务负责人可见（被阻塞时需要知道在等谁）。 */
export function getProjectTasks(
  projectId: string,
  viewer?: { role: Role; userId: string }
): TaskWithLinks[] {
  const memberOnly = viewer !== undefined && viewer.role !== "admin";
  const params: unknown[] = [projectId];
  if (memberOnly) params.push(viewer!.userId);

  const tasks = all(
      `SELECT t.id, t.project_id AS projectId, t.title, t.description,
              t.assignee_id AS assigneeId, t.status, t.priority, t.due_date AS dueDate,
              t.difficulty, t.urgency,
              t.created_at AS createdAt, t.updated_at AS updatedAt
       FROM tasks t
       WHERE t.project_id = ?${
         memberOnly
           ? ` AND EXISTS (
               SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = ?
             )`
           : ""
       }
       ORDER BY t.created_at DESC`
    , ...params) as Array<Omit<TaskWithAssignees, "assignees">>;

  // 一次查出所有相关任务的负责人，按任务分组
  const assignees = tasks.length
    ? all(
        `SELECT ta.task_id AS taskId, u.id, u.name
         FROM task_assignees ta
         JOIN users u ON u.id = ta.user_id
         WHERE ta.task_id IN (${tasks.map(() => "?").join(",")})`
      , ...tasks.map((t) => t.id)) as Array<{
        taskId: string;
        id: string;
        name: string;
      }>
    : [];
  const byTask = new Map<string, Assignee[]>();
  for (const a of assignees) {
    if (!byTask.has(a.taskId)) byTask.set(a.taskId, []);
    byTask.get(a.taskId)!.push({ id: a.id, name: a.name });
  }

  // 同样一次查出前置任务（附标题与状态），按后继任务分组
  const prereqs = tasks.length
    ? all(
        `SELECT l.to_task_id AS toTaskId, l.from_task_id AS fromTaskId,
                t.title, t.status
         FROM task_links l
         JOIN tasks t ON t.id = l.from_task_id
         WHERE l.to_task_id IN (${tasks.map(() => "?").join(",")})`
      , ...tasks.map((t) => t.id)) as Array<{
        toTaskId: string;
        fromTaskId: string;
        title: string;
        status: TaskStatus;
      }>
    : [];
  const prereqByTask = new Map<string, TaskPrerequisite[]>();
  for (const p of prereqs) {
    if (!prereqByTask.has(p.toTaskId)) prereqByTask.set(p.toTaskId, []);
    prereqByTask.get(p.toTaskId)!.push({ id: p.fromTaskId, title: p.title, status: p.status });
  }

  return tasks.map((t) => ({
    ...t,
    assignees: byTask.get(t.id) ?? [],
    prerequisites: prereqByTask.get(t.id) ?? [],
  }));
}

/** 单个任务详情（供聊天室任务链接定向查看用；调用方须先校验项目成员身份）。
 *  与 getProjectTasks 不同：不按「是否负责人」过滤，让被 @ 来协助的组员也能看到任务内容。 */
export function getProjectTaskDetail(
  projectId: string,
  taskId: string
): TaskWithLinks | null {
  const task = get(
      `SELECT t.id, t.project_id AS projectId, t.title, t.description,
              t.assignee_id AS assigneeId, t.status, t.priority, t.due_date AS dueDate,
              t.difficulty, t.urgency,
              t.created_at AS createdAt, t.updated_at AS updatedAt
       FROM tasks t
       WHERE t.id = ? AND t.project_id = ?`
    , taskId, projectId) as Omit<TaskWithAssignees, "assignees"> | undefined;
  if (!task) return null;

  const assignees = all(
      `SELECT ta.task_id AS taskId, u.id, u.name
       FROM task_assignees ta
       JOIN users u ON u.id = ta.user_id
       WHERE ta.task_id = ?`
    , taskId) as Array<{ taskId: string; id: string; name: string }>;
  const prerequisites = all(
      `SELECT l.to_task_id AS toTaskId, l.from_task_id AS fromTaskId,
              t.title, t.status
       FROM task_links l
       JOIN tasks t ON t.id = l.from_task_id
       WHERE l.to_task_id = ?`
    , taskId) as Array<{
    toTaskId: string;
    fromTaskId: string;
    title: string;
    status: TaskStatus;
  }>;

  return {
    ...task,
    assignees: assignees.map((a) => ({ id: a.id, name: a.name })),
    prerequisites: prerequisites.map((p) => ({
      id: p.fromTaskId,
      title: p.title,
      status: p.status,
    })),
  };
}

/** 我作为管理员的团队里，当前处于待审核状态的任务（工作台待审核 KPI / 继续处理入口用） */
export function getAdminPendingReviewTasks(userId: string): Array<{
  id: string;
  title: string;
  projectId: string;
  projectName: string;
}> {
  return all(
      `SELECT t.id, t.title, p.id AS projectId, p.name AS projectName
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       JOIN team_members m ON m.team_id = p.team_id AND m.user_id = ? AND m.role = 'admin'
       WHERE t.status = 'review'
       ORDER BY t.updated_at ASC`
    , userId) as Array<{
    id: string;
    title: string;
    projectId: string;
    projectName: string;
  }>;
}

/** 项目内全部任务（标题+状态）：管理员新建/编辑任务时选前置任务的候选项 */
export function getProjectTasksForLink(
  projectId: string
): Array<{ id: string; title: string; status: TaskStatus }> {
  return all(
      `SELECT id, title, status FROM tasks WHERE project_id = ? ORDER BY created_at ASC`
    , projectId) as Array<{ id: string; title: string; status: TaskStatus }>;
}

/** 团队下可关联的任务（讨论区"关联任务"下拉用）：
 *  管理员=团队全部任务；组员=自己负责的任务（与看板可见范围一致）。 */
export function getTeamTasksForLink(
  teamId: string,
  userId: string,
  isAdmin: boolean
): Array<{ id: string; title: string; status: TaskStatus }> {
  return all(
      `SELECT t.id, t.title, t.status
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       WHERE p.team_id = ?${
         isAdmin
           ? ""
           : ` AND EXISTS (
               SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = ?
             )`
       }
       ORDER BY t.created_at ASC`
    , teamId, ...(isAdmin ? [] : [userId])) as Array<{
    id: string;
    title: string;
    status: TaskStatus;
  }>;
}

/** 项目进度统计：按星级权重（difficulty + urgency）加权计算完成度 */
export function getProjectStats(projectId: string) {
  const row = get(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done,
         SUM(CASE WHEN status = 'review' THEN 1 ELSE 0 END) AS review,
         SUM(CASE WHEN status = 'doing' THEN 1 ELSE 0 END) AS doing,
         SUM(CASE WHEN status = 'todo' THEN 1 ELSE 0 END) AS todo,
         COALESCE(SUM(difficulty + urgency), 0) AS totalWeight,
         COALESCE(SUM(CASE WHEN status = 'done' THEN difficulty + urgency ELSE 0 END), 0) AS doneWeight,
         COALESCE(SUM(CASE WHEN status = 'review' THEN difficulty + urgency ELSE 0 END), 0) AS reviewWeight,
         COALESCE(SUM(CASE WHEN status = 'doing' THEN difficulty + urgency ELSE 0 END), 0) AS doingWeight,
         COALESCE(SUM(CASE WHEN status = 'todo' THEN difficulty + urgency ELSE 0 END), 0) AS todoWeight
       FROM tasks WHERE project_id = ?`
    , projectId) as {
    total: number;
    done: number;
    review: number;
    doing: number;
    todo: number;
    totalWeight: number;
    doneWeight: number;
    reviewWeight: number;
    doingWeight: number;
    todoWeight: number;
  };

  return {
    total: row.total ?? 0,
    done: row.done ?? 0,
    review: row.review ?? 0,
    doing: row.doing ?? 0,
    todo: row.todo ?? 0,
    totalWeight: row.totalWeight ?? 0,
    doneWeight: row.doneWeight ?? 0,
    // 四段进度条按加权点数展示，与旁边的加权完成率口径一致
    weights: {
      done: row.doneWeight ?? 0,
      review: row.reviewWeight ?? 0,
      doing: row.doingWeight ?? 0,
      todo: row.todoWeight ?? 0,
    },
    percent:
      (row.totalWeight ?? 0) > 0
        ? Math.round(((row.doneWeight ?? 0) / row.totalWeight) * 100)
        : 0,
  };
}

/** 成员分工统计（仅管理员可见）：每人负责任务数与完成数，走 task_assignees */
export function getMemberStats(teamId: string, projectId: string): Array<{
  userId: string;
  name: string;
  assigned: number;
  done: number;
}> {
  return all(
      `SELECT u.id AS userId, u.name AS name,
              COUNT(t.id) AS assigned,
              COALESCE(SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END), 0) AS done
       FROM team_members m
       JOIN users u ON u.id = m.user_id
       LEFT JOIN task_assignees ta ON ta.user_id = u.id
       LEFT JOIN tasks t ON t.id = ta.task_id AND t.project_id = ?
       WHERE m.team_id = ?
       GROUP BY u.id
       ORDER BY assigned DESC`
    , projectId, teamId) as Array<{
    userId: string;
    name: string;
    assigned: number;
    done: number;
  }>;
}

/** 贡献度（全员可见）：每人已完成任务的权重占全员已完成权重之和的百分比。
 *  只返回百分比，不返回权重数字（隐藏星级评分）。 */
export function getContributions(
  projectId: string,
  teamId: string
): Contribution[] {
  const rows = all(
      `SELECT u.id AS userId, u.name AS name,
              COALESCE(SUM(CASE WHEN t.status = 'done' THEN t.difficulty + t.urgency ELSE 0 END), 0) AS doneWeight
       FROM team_members m
       JOIN users u ON u.id = m.user_id
       LEFT JOIN task_assignees ta ON ta.user_id = u.id
       LEFT JOIN tasks t ON t.id = ta.task_id AND t.project_id = ?
       WHERE m.team_id = ?
       GROUP BY u.id
       ORDER BY doneWeight DESC`
    , projectId, teamId) as Array<{ userId: string; name: string; doneWeight: number }>;

  const total = rows.reduce((s, r) => s + r.doneWeight, 0);
  return rows.map((r) => ({
    userId: r.userId,
    name: r.name,
    percent: total > 0 ? Math.round((r.doneWeight / total) * 100) : 0,
  }));
}

/** 项目下所有任务的评论（按时间正序，附评论人姓名） */
export function getProjectComments(projectId: string): CommentWithUser[] {
  return all(
      `SELECT c.id, c.task_id AS taskId, c.user_id AS userId, c.content,
              c.created_at AS createdAt, u.name AS userName
       FROM comments c
       JOIN tasks t ON t.id = c.task_id
       JOIN users u ON u.id = c.user_id
       WHERE t.project_id = ?
       ORDER BY c.created_at ASC`
    , projectId) as CommentWithUser[];
}

/* ---------------- V2：文件库 ---------------- */

/** 转义 SQL LIKE 的通配符（% _ \），让文件名搜索按用户输入的字面值匹配。
 *  例如搜索「接口_终稿」时，下划线不能再当成“任意一个字符”匹配到「接口A终稿」。 */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** 项目文件列表（附上传人姓名与关联任务标题），可按关键词/上传人/任务筛选 */
export function getProjectFiles(
  projectId: string,
  filters?: { q?: string; uploaderId?: string; taskId?: string },
  viewer?: { role: Role; userId: string }
): FileWithMeta[] {
  const where = ["f.project_id = ?"];
  const params: unknown[] = [projectId];
  // 组员只能看到「不关联任务 / 自己上传 / 自己负责的任务」的文件；
  // 管理员看全项目。与看板的任务可见范围保持一致。
  if (viewer && viewer.role !== "admin") {
    where.push(
      `(f.task_id IS NULL OR f.uploader_id = ? OR EXISTS (
         SELECT 1 FROM task_assignees ta WHERE ta.task_id = f.task_id AND ta.user_id = ?
       ))`
    );
    params.push(viewer.userId, viewer.userId);
  }
  if (filters?.uploaderId) {
    where.push("f.uploader_id = ?");
    params.push(filters.uploaderId);
  }
  if (filters?.taskId) {
    where.push("f.task_id = ?");
    params.push(filters.taskId);
  }
  if (filters?.q) {
    where.push("f.name LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLike(filters.q)}%`);
  }
  return all(
      `SELECT f.id, f.project_id AS projectId, f.name, f.stored_name AS storedName,
              f.mime, f.size, f.uploader_id AS uploaderId, f.task_id AS taskId,
              f.submission_id AS submissionId, f.created_at AS createdAt,
              u.name AS uploaderName, t.title AS taskTitle,
              s.round AS submissionRound
       FROM files f
       LEFT JOIN users u ON u.id = f.uploader_id
       LEFT JOIN tasks t ON t.id = f.task_id
       LEFT JOIN task_submissions s ON s.id = f.submission_id
       WHERE ${where.join(" AND ")}
       ORDER BY f.created_at DESC`
    , ...params) as FileWithMeta[];
}

/** 项目内已有文件名列表（上传时重名自动改名用） */
export function getProjectFileNames(projectId: string): string[] {
  return (
    all(`SELECT name FROM files WHERE project_id = ?`, projectId) as Array<{
      name: string;
    }>
  ).map((r) => r.name);
}

/** 单个文件（含所属团队，供下载路由鉴权） */
export function getFileById(
  fileId: string
): (FileRow & { projectTeamId: string }) | null {
  return (
    (get(
        `SELECT f.id, f.project_id AS projectId, f.name, f.stored_name AS storedName,
                f.mime, f.size, f.uploader_id AS uploaderId, f.task_id AS taskId,
                f.submission_id AS submissionId, f.created_at AS createdAt,
                p.team_id AS projectTeamId
         FROM files f
         JOIN projects p ON p.id = f.project_id
         WHERE f.id = ?`
      , fileId) as (FileRow & { projectTeamId: string }) | undefined) ?? null
  );
}

/* ---------------- V2：讨论大厅 + 提醒 ---------------- */

/** 团队讨论大厅消息（最新在前，页面渲染时反转），附 V7 关联任务信息 */
export function getTeamMessages(
  teamId: string,
  options?: {
    limit?: number;
    before?: string | null;
    /** 同一秒多条消息时用 id 做次级游标，避免漏页 */
    beforeId?: string | null;
    userId?: string;
  }
): TeamMessageWithUser[] {
  const limit = options?.limit ?? 50;
  const before = options?.before ?? null;
  const beforeId = options?.beforeId ?? null;
  const userId = options?.userId ?? "";
  const cursorSql = before
    ? beforeId
      ? " AND (m.created_at < ? OR (m.created_at = ? AND m.id < ?))"
      : " AND m.created_at < ?"
    : "";
  const cursorParams = before ? (beforeId ? [before, before, beforeId] : [before]) : [];
  const rows = all(
      `SELECT m.id, m.team_id AS teamId, m.user_id AS userId,
              CASE WHEN m.withdrawn_at IS NOT NULL THEN '' ELSE m.content END AS content,
              m.created_at AS createdAt, m.withdrawn_at AS withdrawnAt,
              u.name AS userName,
              m.task_id AS taskId, t.title AS taskTitle, t.project_id AS taskProjectId,
              CASE WHEN m.user_id = ? AND m.withdrawn_at IS NULL
                   AND m.created_at >= datetime('now', '-2 minutes')
                   THEN 1 ELSE 0 END AS canWithdraw
       FROM team_messages m
       JOIN users u ON u.id = m.user_id
       LEFT JOIN tasks t ON t.id = m.task_id
       WHERE m.team_id = ?${cursorSql}
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT ?`
    , userId, teamId, ...cursorParams, limit) as Array<
      Omit<TeamMessageWithUser, "canWithdraw" | "readCount"> & { canWithdraw: 0 | 1 }
    >;
  // V8 已读回执：团队成员 last_read_at ≥ 消息时间的人数（实时算，不建表）
  const readTimes = all(
    `SELECT COALESCE(last_read_at, '') AS at FROM team_members WHERE team_id = ?`
  , teamId) as Array<{ at: string }>;
  return rows.map((r) => ({
    ...r,
    canWithdraw: r.canWithdraw === 1,
    readCount: readTimes.filter((t) => t.at >= r.createdAt).length,
  }));
}

/** 项目内任务关联的团队聊天消息（V7：任务卡片合并讨论流用，按时间正序）
 *  V8：附带撤回状态（已撤回的在卡片显示占位） */
export function getTaskChatMessages(projectId: string): TaskFeedItem[] {
  return (
    all(
      `SELECT m.id, u.name AS userName,
              CASE WHEN m.withdrawn_at IS NOT NULL THEN '' ELSE m.content END AS content,
              m.created_at AS createdAt,
              m.task_id AS taskId, m.withdrawn_at AS withdrawnAt
       FROM team_messages m
       JOIN users u ON u.id = m.user_id
       JOIN tasks t ON t.id = m.task_id
       WHERE t.project_id = ?
       ORDER BY m.created_at ASC`
    , projectId) as Array<Omit<TaskFeedItem, "source">>
  ).map((r) => ({ ...r, source: "chat" as const }));
}

/** 截止提醒（实时计算，不建提醒表）：
 *  - 我负责的未完成任务，且截止日期 ≤ dueSoon（含已逾期）
 *  - 加上我作为管理员所在团队的全部此类任务（管理员全量可视）
 *  dueSoon 由调用方用 localToday() + 48 小时算出传入 */
export function getReminders(userId: string, dueSoon: string): ReminderItem[] {
  return all(
      `SELECT t.id AS taskId, t.title, t.due_date AS dueDate,
              p.id AS projectId, p.name AS projectName,
              COALESCE(t.updated_at, t.created_at) AS taskUpdatedAt
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       JOIN task_assignees ta ON ta.task_id = t.id
       WHERE ta.user_id = ?
         AND t.status NOT IN ('done', 'review')
         AND t.due_date IS NOT NULL
         AND t.due_date <= ?
       UNION
       SELECT t.id, t.title, t.due_date, p.id, p.name,
              COALESCE(t.updated_at, t.created_at)
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       WHERE t.status NOT IN ('done', 'review')
         AND t.due_date IS NOT NULL
         AND t.due_date <= ?
         AND p.team_id IN (
           SELECT team_id FROM team_members WHERE user_id = ? AND role = 'admin'
         )
       ORDER BY dueDate`
    , userId, dueSoon, dueSoon, userId) as ReminderItem[];
}

/** 任务解锁事件列表（V7：前置任务完成 → 后继任务负责人收到，最新在前） */
export function getUnblockedEvents(userId: string, limit = 50): UnblockedItem[] {
  return all(
      `SELECT e.id AS eventId, e.created_at AS createdAt,
              t.id AS taskId, t.title, p.id AS projectId, p.name AS projectName
       FROM task_events e
       JOIN tasks t ON t.id = e.task_id
       JOIN projects p ON p.id = t.project_id
       JOIN team_members mem ON mem.team_id = p.team_id AND mem.user_id = e.user_id
       WHERE e.user_id = ? AND e.kind = 'unblocked'
         AND NOT EXISTS (
           SELECT 1 FROM task_links l
           JOIN tasks pre ON pre.id = l.from_task_id
           WHERE l.to_task_id = t.id AND pre.status != 'done'
         )
       ORDER BY e.created_at DESC
       LIMIT ?`
    , userId, limit) as UnblockedItem[];
}

/* ---------------- V10：任务提交流转 ---------------- */

/** 项目内全部提交记录（附提交人/审核人姓名与该轮文件），按提交时间升序。
 *  看板卡片提交时间线与通知中心共用。 */
export function getProjectSubmissions(projectId: string): SubmissionWithMeta[] {
  const subs = all(
      `SELECT s.id, s.task_id AS taskId, s.submitter_id AS submitterId, s.round,
              s.note, s.status, s.reviewer_id AS reviewerId, s.review_note AS reviewNote,
              s.created_at AS createdAt, s.reviewed_at AS reviewedAt,
              u1.name AS submitterName, u2.name AS reviewerName
       FROM task_submissions s
       JOIN tasks t ON t.id = s.task_id
       JOIN users u1 ON u1.id = s.submitter_id
       LEFT JOIN users u2 ON u2.id = s.reviewer_id
       WHERE t.project_id = ?
       ORDER BY s.created_at ASC, s.round ASC`
    , projectId) as Array<Omit<SubmissionWithMeta, "files">>;

  const files = subs.length
    ? all(
        `SELECT f.id, f.submission_id AS submissionId, f.name, f.size
         FROM files f
         WHERE f.submission_id IN (${subs.map(() => "?").join(",")})`
      , ...subs.map((s) => s.id)) as Array<SubmissionFile & { submissionId: string }>
    : [];
  const bySub = new Map<string, SubmissionFile[]>();
  for (const f of files) {
    if (!bySub.has(f.submissionId)) bySub.set(f.submissionId, []);
    bySub.get(f.submissionId)!.push({ id: f.id, name: f.name, size: f.size });
  }

  return subs.map((s) => ({ ...s, files: bySub.get(s.id) ?? [] }));
}

/** 通知中心"提交与审核"事件（V10）：
 *  - submitted：管理员收到（组员提交，等待审核）
 *  - approved / rejected：任务负责人收到（管理员审核结果）
 *  actorName：submitted = 最新一轮提交人；approved/rejected = 对应审核的审核人 */
export function getReviewEvents(userId: string, limit = 50): ReviewEventItem[] {
  const events = all(
      `SELECT e.id AS eventId, e.kind, e.created_at AS createdAt,
              t.id AS taskId, t.title, p.id AS projectId, p.name AS projectName
       FROM task_events e
       JOIN tasks t ON t.id = e.task_id
       JOIN projects p ON p.id = t.project_id
       JOIN team_members mem ON mem.team_id = p.team_id AND mem.user_id = e.user_id
       WHERE e.user_id = ? AND e.kind IN ('submitted', 'approved', 'rejected')
         AND (e.kind <> 'submitted' OR t.status = 'review')
       ORDER BY e.created_at DESC
       LIMIT ?`
    , userId, limit) as Array<
    Omit<ReviewEventItem, "actorName" | "reviewNote"> & { kind: string }
  >;
  if (events.length === 0) return [];

  const taskIds = [...new Set(events.map((e) => e.taskId))];
  const subs = all(
      `SELECT s.task_id AS taskId, s.status, s.round,
              u1.name AS submitterName, u2.name AS reviewerName,
              s.review_note AS reviewNote
       FROM task_submissions s
       JOIN users u1 ON u1.id = s.submitter_id
       LEFT JOIN users u2 ON u2.id = s.reviewer_id
       WHERE s.task_id IN (${taskIds.map(() => "?").join(",")})
       ORDER BY s.round DESC`
    , ...taskIds) as Array<{
    taskId: string;
    status: string;
    round: number;
    submitterName: string;
    reviewerName: string | null;
    reviewNote: string | null;
  }>;

  // 每事件对应一轮提交：submitted → 该任务最新一轮（提交人）；approved/rejected → 最新一次对应审核（审核人+意见）
  const latestAny = new Map<string, string>(); // taskId → 最新一轮提交人
  const latestByStatus = new Map<string, { actorName: string | null; reviewNote: string | null }>();
  for (const s of subs) {
    if (!latestAny.has(s.taskId)) latestAny.set(s.taskId, s.submitterName);
    const key = `${s.taskId}:${s.status}`;
    if (!latestByStatus.has(key)) {
      latestByStatus.set(key, {
        actorName: s.status === "pending" || s.status === "superseded" ? s.submitterName : s.reviewerName,
        reviewNote: s.reviewNote,
      });
    }
  }

  return events.map((e) => {
    const statusKey =
      e.kind === "submitted" ? null : `${e.taskId}:${e.kind === "approved" ? "approved" : "rejected"}`;
    const meta = statusKey
      ? latestByStatus.get(statusKey) ?? { actorName: null, reviewNote: null }
      : { actorName: latestAny.get(e.taskId) ?? null, reviewNote: null };
    return {
      eventId: e.eventId,
      kind: e.kind as ReviewEventItem["kind"],
      taskId: e.taskId,
      title: e.title,
      projectId: e.projectId,
      projectName: e.projectName,
      actorName: meta.actorName,
      reviewNote: e.kind === "rejected" ? meta.reviewNote : null,
      createdAt: e.createdAt,
    };
  });
}

/* ---------------- V11：组织管理（入队/退队审批） ---------------- */

/** 团队内待审核的入队/退队申请（成员页审批列表用，附申请人姓名） */
export function getPendingRequests(teamId: string): PendingRequestItem[] {
  return all(
      `SELECT r.id, r.team_id AS teamId, r.user_id AS userId, r.kind, r.status,
              r.reviewer_id AS reviewerId, r.created_at AS createdAt, r.reviewed_at AS reviewedAt,
              u.name AS requesterName
       FROM join_requests r
       JOIN users u ON u.id = r.user_id
       WHERE r.team_id = ? AND r.status = 'pending'
       ORDER BY r.created_at ASC`
    , teamId) as PendingRequestItem[];
}

/** 我作为管理员的团队里，全部待审核申请（通知中心用，附团队名与申请人，最新在前） */
export function getAdminPendingRequests(userId: string, limit = 50): AdminRequestItem[] {
  return all(
      `SELECT r.id, r.team_id AS teamId, r.user_id AS userId, r.kind, r.status,
              r.reviewer_id AS reviewerId, r.created_at AS createdAt, r.reviewed_at AS reviewedAt,
              u.name AS requesterName, t.name AS teamName
       FROM join_requests r
       JOIN users u ON u.id = r.user_id
       JOIN teams t ON t.id = r.team_id
       JOIN team_members m ON m.team_id = r.team_id AND m.user_id = ? AND m.role = 'admin'
       WHERE r.status = 'pending'
       ORDER BY r.created_at DESC
       LIMIT ?`
    , userId, limit) as AdminRequestItem[];
}

/** 我发出的全部申请（我的团队页展示申请进度，附团队名，最新在前） */
export function getMyRequests(userId: string): MyRequestItem[] {
  return all(
      `SELECT r.id, r.team_id AS teamId, r.user_id AS userId, r.kind, r.status,
              r.reviewer_id AS reviewerId, r.created_at AS createdAt, r.reviewed_at AS reviewedAt,
              t.name AS teamName
       FROM join_requests r
       JOIN teams t ON t.id = r.team_id
       WHERE r.user_id = ?
       ORDER BY r.created_at DESC`
    , userId) as MyRequestItem[];
}

/** 未读汇总（V5 已读/未读，"最后查看时间"方案）：
 *  - mentionUnread：未读 @提及（基准 users.notif_seen_at，null 视为全部未读）
 *  - reminderUnread：未读截止提醒（按任务最后更新时间判断：任务新建/被改动过即算新提醒）
 *  - unblockUnread：未读任务解锁事件（V7，基准 users.notif_seen_at）
 *  - reviewUnread：未读提交/审核事件（V10，基准 users.notif_seen_at）
 *  - joinUnread：未读入队/退队申请（V11，我是管理员的团队，基准 users.notif_seen_at）
 *  - teamUnread：各团队未读讨论消息（基准 team_members.last_read_at），仅返回有未读的团队
 *  - total：六者之和（铃铛红点） */
export function getUnreadCounts(userId: string): {
  mentionUnread: number;
  reminderUnread: number;
  unblockUnread: number;
  reviewUnread: number;
  joinUnread: number;
  teamUnread: Array<{ teamId: string; teamName: string; unread: number }>;
  total: number;
} {
  const seenRow = get(
    `SELECT notif_seen_at AS seenAt FROM users WHERE id = ?`,
    userId
  ) as { seenAt: string | null } | undefined;
  const seenAt = seenRow?.seenAt ?? null;

  // 未读 @提及（不限 7 天：没看过就是未读）
  const mentionRow = get(
      `SELECT COUNT(*) AS n
       FROM message_mentions mm
       JOIN team_messages m ON m.id = mm.message_id
       JOIN team_members mem ON mem.team_id = m.team_id AND mem.user_id = mm.user_id
       WHERE mm.user_id = ?${seenAt ? " AND m.created_at > ?" : ""}`
    , userId, ...(seenAt ? [seenAt] : [])) as { n: number };
  const mentionUnread = mentionRow?.n ?? 0;

  // 未读截止提醒：除了任务本身被改动，还要考虑「进入 48 小时窗口」和「刚逾期」
  // 这两个时间点——即使任务没被改，临期/逾期也应该重新亮红点。
  const today = localToday();
  const reminders = getReminders(userId, addDaysToDate(today, 2));
  const reminderUnread = reminders.filter((r) => {
    if (!seenAt || r.taskUpdatedAt > seenAt) return true;
    const seenKey = localDateKey(seenAt);
    const activeDate = addDaysToDate(r.dueDate, -2);
    const overdueDate = addDaysToDate(r.dueDate, 1);
    return (
      (today >= activeDate && seenKey < activeDate) ||
      (today >= overdueDate && seenKey < overdueDate)
    );
  }).length;

  // 未读任务解锁事件（V7）
  const unblockRow = get(
      `SELECT COUNT(*) AS n
       FROM task_events e
       JOIN tasks t ON t.id = e.task_id
       JOIN projects p ON p.id = t.project_id
       JOIN team_members mem ON mem.team_id = p.team_id AND mem.user_id = e.user_id
       WHERE e.user_id = ? AND e.kind = 'unblocked'
         AND NOT EXISTS (
           SELECT 1 FROM task_links l
           JOIN tasks pre ON pre.id = l.from_task_id
           WHERE l.to_task_id = t.id AND pre.status != 'done'
         )${seenAt ? " AND e.created_at > ?" : ""}`
    , userId, ...(seenAt ? [seenAt] : [])) as { n: number };
  const unblockUnread = unblockRow?.n ?? 0;

  // 未读提交/审核事件（V10）
  const reviewRow = get(
      `SELECT COUNT(*) AS n
       FROM task_events e
       JOIN tasks t ON t.id = e.task_id
       JOIN projects p ON p.id = t.project_id
       JOIN team_members mem ON mem.team_id = p.team_id AND mem.user_id = e.user_id
       WHERE e.user_id = ? AND e.kind IN ('submitted', 'approved', 'rejected')
         AND (e.kind <> 'submitted' OR t.status = 'review')${seenAt ? " AND e.created_at > ?" : ""}`
    , userId, ...(seenAt ? [seenAt] : [])) as { n: number };
  const reviewUnread = reviewRow?.n ?? 0;

  // 未读入队/退队申请（V11：我是管理员的团队里的待审核申请）
  const joinRow = get(
      `SELECT COUNT(*) AS n
       FROM join_requests r
       JOIN team_members m ON m.team_id = r.team_id AND m.user_id = ? AND m.role = 'admin'
       WHERE r.status = 'pending'${seenAt ? " AND r.created_at > ?" : ""}`
    , userId, ...(seenAt ? [seenAt] : [])) as { n: number };
  const joinUnread = joinRow?.n ?? 0;

  // 各团队未读消息（last_read_at 为 null → ''；只算别人发的、未撤回的消息，
  // 自己发的消息和已撤回的消息不能算作未读）
  const teamUnread = all(
      `SELECT t.id AS teamId, t.name AS teamName,
              COUNT(CASE WHEN m.user_id <> mem.user_id
                          AND m.withdrawn_at IS NULL
                          AND m.created_at > COALESCE(mem.last_read_at, '')
                         THEN 1 END) AS unread
       FROM team_members mem
       JOIN teams t ON t.id = mem.team_id
       LEFT JOIN team_messages m ON m.team_id = t.id
       WHERE mem.user_id = ?
       GROUP BY t.id, t.name
       ORDER BY t.created_at DESC`
    , userId) as Array<{ teamId: string; teamName: string; unread: number }>;
  const teamsWithUnread = teamUnread.filter((t) => t.unread > 0);

  return {
    mentionUnread,
    reminderUnread,
    unblockUnread,
    reviewUnread,
    joinUnread,
    teamUnread: teamsWithUnread,
    total:
      mentionUnread +
      reminderUnread +
      unblockUnread +
      reviewUnread +
      joinUnread +
      teamsWithUnread.reduce((s, t) => s + t.unread, 0),
  };
}

/* ---------------- V3：个人工作台 ---------------- */

/** 个人工作台：我负责的任务（跨团队跨项目，附项目/团队名）。
 *  排序：待办 → 进行中 → 已完成；同状态内截止日期近的在前。 */
export function getMyTasks(userId: string): MyTaskItem[] {
  const tasks = all(
      `SELECT t.id, t.project_id AS projectId, t.title, t.description,
              t.assignee_id AS assigneeId, t.status, t.priority, t.due_date AS dueDate,
              t.difficulty, t.urgency,
              t.created_at AS createdAt, t.updated_at AS updatedAt,
              p.name AS projectName, tm.name AS teamName
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       JOIN teams tm ON tm.id = p.team_id
       WHERE EXISTS (
         SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = ?
       )
       ORDER BY CASE t.status WHEN 'todo' THEN 0 WHEN 'doing' THEN 1 ELSE 2 END,
                t.due_date IS NULL, t.due_date, t.created_at DESC`
    , userId) as Array<Omit<MyTaskItem, "assignees">>;

  // 一次查出所有相关任务的负责人，按任务分组（与 getProjectTasks 同款两步查询）
  const assignees = tasks.length
    ? all(
        `SELECT ta.task_id AS taskId, u.id, u.name
         FROM task_assignees ta
         JOIN users u ON u.id = ta.user_id
         WHERE ta.task_id IN (${tasks.map(() => "?").join(",")})`
      , ...tasks.map((t) => t.id)) as Array<{
        taskId: string;
        id: string;
        name: string;
      }>
    : [];
  const byTask = new Map<string, Assignee[]>();
  for (const a of assignees) {
    if (!byTask.has(a.taskId)) byTask.set(a.taskId, []);
    byTask.get(a.taskId)!.push({ id: a.id, name: a.name });
  }

  return tasks.map((t) => ({ ...t, assignees: byTask.get(t.id) ?? [] }));
}

/** 个人工作台：最近 @ 我的消息（最新在前） */
export function getMyMentions(userId: string, limit = 5): MentionItem[] {
  return all(
      `SELECT m.id AS messageId, m.content, m.created_at AS createdAt,
              u.name AS userName, t.id AS teamId, t.name AS teamName
       FROM message_mentions mm
       JOIN team_messages m ON m.id = mm.message_id
       JOIN users u ON u.id = m.user_id
       JOIN teams t ON t.id = m.team_id
       JOIN team_members mem ON mem.team_id = m.team_id AND mem.user_id = mm.user_id
       WHERE mm.user_id = ? AND m.withdrawn_at IS NULL
       ORDER BY m.created_at DESC
       LIMIT ?`
    , userId, limit) as MentionItem[];
}

/** 个人工作台：我参与的项目（附团队名与任务数） */
export function getMyProjects(userId: string): MyProjectItem[] {
  const rows = all(
      `SELECT p.id, p.team_id AS teamId, p.name, p.description,
              p.start_date AS startDate, p.end_date AS endDate, p.created_at AS createdAt,
              tm.name AS teamName,
              (SELECT COUNT(*) FROM tasks WHERE project_id = p.id) AS taskCount
       FROM projects p
       JOIN teams tm ON tm.id = p.team_id
       WHERE p.team_id IN (SELECT team_id FROM team_members WHERE user_id = ?)
       ORDER BY p.created_at DESC`
    , userId) as MyProjectItem[];
  // 浅拷贝成普通对象：node:sqlite 返回 null-prototype 行，传给客户端组件会被 React 序列化拒绝
  return rows.map((r) => ({ ...r }));
}

/* ---------------- V5：个人文件库 ---------------- */

/** 个人文件库筛选参数（全部可选） */
export interface MyFileFilters {
  q?: string; // 文件名关键词
  teamId?: string;
  projectId?: string;
  uploaderId?: string;
  taskId?: string;
}

/** 个人文件库：我所在团队所有项目的文件（附项目/团队名），支持筛选。
 *  主条件永远是"我所在的团队"，筛选参数只是在其上收紧，防止枚举他人数据。 */
export function getMyFiles(userId: string, filters: MyFileFilters = {}): MyFileItem[] {
  const where = [
    "p.team_id IN (SELECT team_id FROM team_members WHERE user_id = ?)",
  ];
  const params: unknown[] = [userId];
  // 组员（在该团队不是管理员）只看公共文件、自己上传的文件、自己负责任务的交付物；
  // 管理员保持全团队可见。
  where.push(
    `(p.team_id IN (SELECT team_id FROM team_members WHERE user_id = ? AND role = 'admin')
      OR f.task_id IS NULL
      OR f.uploader_id = ?
      OR EXISTS (
        SELECT 1 FROM task_assignees ta WHERE ta.task_id = f.task_id AND ta.user_id = ?
      ))`
  );
  params.push(userId, userId, userId);
  if (filters.teamId) {
    where.push("p.team_id = ?");
    params.push(filters.teamId);
  }
  if (filters.projectId) {
    where.push("f.project_id = ?");
    params.push(filters.projectId);
  }
  if (filters.uploaderId) {
    where.push("f.uploader_id = ?");
    params.push(filters.uploaderId);
  }
  if (filters.taskId) {
    where.push("f.task_id = ?");
    params.push(filters.taskId);
  }
  if (filters.q) {
    where.push("f.name LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLike(filters.q)}%`);
  }
  return all(
      `SELECT f.id, f.project_id AS projectId, f.name, f.stored_name AS storedName,
              f.mime, f.size, f.uploader_id AS uploaderId, f.task_id AS taskId,
              f.submission_id AS submissionId, f.created_at AS createdAt,
              u.name AS uploaderName, t.title AS taskTitle,
              s.round AS submissionRound,
              p.name AS projectName, p.team_id AS teamId, tm.name AS teamName
       FROM files f
       LEFT JOIN users u ON u.id = f.uploader_id
       LEFT JOIN tasks t ON t.id = f.task_id
       LEFT JOIN task_submissions s ON s.id = f.submission_id
       JOIN projects p ON p.id = f.project_id
       JOIN teams tm ON tm.id = p.team_id
       WHERE ${where.join(" AND ")}
       ORDER BY f.created_at DESC`
    , ...params) as MyFileItem[];
}

/** 我所在团队的全部成员（个人文件库"上传人"筛选下拉用） */
export function getMyTeamMembers(userId: string): Array<{ id: string; name: string }> {
  return all(
      `SELECT DISTINCT u.id, u.name
       FROM team_members tm
       JOIN users u ON u.id = tm.user_id
       WHERE tm.team_id IN (SELECT team_id FROM team_members WHERE user_id = ?)
       ORDER BY u.name`
    , userId) as Array<{ id: string; name: string }>;
}
