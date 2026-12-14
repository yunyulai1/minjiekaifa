// 全部写操作（Server Actions）：表单提交后在这里完成数据变更
// V2 权限模型：管理员=发任务/改字段/改状态/删除；组员=只看自己的任务+评论+上传交付
"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { get, run, all } from "@/db/db";
import { hashPassword, verifyPassword } from "./password";
import { createSession, destroySession, getCurrentUser } from "./auth";
import { generateInviteCode } from "./format";
import { getProject } from "./queries";
import { isTeamAdmin, isTeamMember, isTaskAssignee } from "./permissions";
import {
  validatePrereqs,
  setTaskPrereqs,
  getIncompletePrereqs,
  notifyUnblocked,
  sanitizePrereqIds,
} from "./taskLinks";
import { teamNameError } from "./teamName";
import { isValidDate } from "./calendar";
import { projectDateError } from "./projectValidation";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** 纯日期（项目起止日期）：YYYY-MM-DD，可直接按字符串比较大小 */
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** 项目名称最长字数（避免超长名称把移动端工作台撑破） */
const PROJECT_NAME_MAX = 30;

/** 任务截止日期校验：格式合法，且不能早于项目开始日期（否则任务一建出来就显示逾期几百天） */
function dueDateError(
  dueDate: string | null,
  projectStartDate: string | null | undefined
): string | null {
  if (!dueDate) return null;
  if (!DATE_ONLY_RE.test(dueDate) || !isValidDate(dueDate)) return "截止日期格式不正确";
  if (projectStartDate && DATE_ONLY_RE.test(projectStartDate) && dueDate < projectStartDate) {
    return `截止日期不能早于项目开始日期（${projectStartDate.replace(/-/g, "/")}）`;
  }
  return null;
}

/** 校验失败：跳回来源页并带错误提示 */
function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

/** 解析星级字段：1~5 整数，非法值回落默认 */
function clampStar(value: FormDataEntryValue | null, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : fallback;
}

/* ---------------- 账号 ---------------- */

export async function registerAction(formData: FormData) {
  const current = await getCurrentUser();
  if (current) redirect("/dashboard");

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const name = String(formData.get("name") ?? "").trim();

  if (!EMAIL_RE.test(email)) fail("/register", "邮箱格式不正确");
  if (password.length < 6) fail("/register", "密码至少 6 位");
  if (!name) fail("/register", "请填写昵称");

  const exists = get<{ id: string }>(
    "SELECT id FROM users WHERE email = ?",
    email
  );
  if (exists) fail("/register", "该邮箱已被注册，请直接登录");

  const id = randomUUID();
  run(
    "INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)",
    id,
    email,
    hashPassword(password),
    name
  );

  await createSession(id);
  redirect("/dashboard"); // V3：登录后落地个人工作台
}

export async function loginAction(formData: FormData) {
  const current = await getCurrentUser();
  if (current) redirect("/dashboard");

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  const user = get<{ id: string; passwordHash: string }>(
    "SELECT id, password_hash AS passwordHash FROM users WHERE email = ?",
    email
  );

  if (!user || !verifyPassword(password, user.passwordHash)) {
    fail("/login", "邮箱或密码错误");
  }

  await createSession(user.id);
  redirect("/dashboard"); // V3：登录后落地个人工作台
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

/* ---------------- 团队 ---------------- */

export async function createTeamAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const name = String(formData.get("name") ?? "").trim();
  const nameError = teamNameError(name);
  if (nameError) fail("/teams/new", nameError);

  const teamId = randomUUID();
  run(
    "INSERT INTO teams (id, name, invite_code) VALUES (?, ?, ?)",
    teamId,
    name,
    generateInviteCode()
  );
  run(
    "INSERT INTO team_members (id, team_id, user_id, role) VALUES (?, ?, ?, 'admin')",
    randomUUID(),
    teamId,
    user.id
  );

  // 侧边栏团队树在共享布局里，Server Action 重定向不会自动重渲它
  revalidatePath("/", "layout");
  redirect(`/teams/${teamId}`);
}

/* ---------------- 项目（仅管理员可建 / 可删） ---------------- */

/** 新建项目校验失败：带错误信息跳回，同时把用户已填的名称/描述/日期带回去，
 *  避免因为一个日期填错就把整张表单清空。 */
function failProject(teamId: string, message: string, formData: FormData): never {
  const qs = new URLSearchParams({ error: message });
  for (const key of ["name", "description", "startDate", "endDate"]) {
    const value = String(formData.get(key) ?? "");
    if (value) qs.set(key, value);
  }
  redirect(`/teams/${teamId}?${qs.toString()}`);
}

export async function createProjectAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const teamId = String(formData.get("teamId") ?? "");
  if (!isTeamAdmin(teamId, user.id)) return;

  const name = String(formData.get("name") ?? "").trim();
  if (!name) failProject(teamId, "请填写项目名称", formData);
  if (name.length > PROJECT_NAME_MAX) {
    failProject(teamId, `项目名称最多 ${PROJECT_NAME_MAX} 个字`, formData);
  }

  const description = String(formData.get("description") ?? "").trim() || null;
  const startDate = String(formData.get("startDate") ?? "").trim() || null;
  const endDate = String(formData.get("endDate") ?? "").trim() || null;

  // 日期校验：格式必须合法且是真实存在的日期，且结束日期不能早于开始日期（前端 date 控件可以被绕过）
  const dateErr = projectDateError(startDate, endDate);
  if (dateErr) failProject(teamId, dateErr, formData);

  const projectId = randomUUID();
  run(
    `INSERT INTO projects (id, team_id, name, description, start_date, end_date)
     VALUES (?, ?, ?, ?, ?, ?)`,
    projectId,
    teamId,
    name,
    description,
    startDate,
    endDate
  );

  // 新项目要出现在侧边栏团队项目树里（共享布局不会随 Server Action 重定向自动刷新）
  revalidatePath("/", "layout");
  redirect(`/projects/${projectId}`);
}

/** 管理员：修改项目起止日期（项目创建后仍可调整）。
 *  校验规则与新建项目完全一致：真实日期、结束日期不能早于开始日期；允许清空其中一个或两个日期。 */
export async function updateProjectDatesAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const projectId = String(formData.get("projectId") ?? "");
  const project = getProject(projectId);
  if (!project) {
    redirect("/teams?error=" + encodeURIComponent("项目不存在或你无权访问"));
  }
  if (!isTeamAdmin(project.teamId, user.id)) {
    redirect(`/projects/${projectId}?error=${encodeURIComponent("只有管理员可以修改项目起止日期")}`);
  }

  const startDate = String(formData.get("startDate") ?? "").trim() || null;
  const endDate = String(formData.get("endDate") ?? "").trim() || null;
  const dateErr = projectDateError(startDate, endDate);
  if (dateErr) {
    redirect(`/projects/${projectId}?error=${encodeURIComponent(dateErr)}`);
  }

  run(
    "UPDATE projects SET start_date = ?, end_date = ? WHERE id = ?",
    startDate,
    endDate,
    projectId
  );

  // 项目页头部/周报/进度页都读起止日期，刷新整站布局缓存
  revalidatePath("/", "layout");
  revalidatePath(`/projects/${projectId}`, "layout");
  redirect(`/projects/${projectId}?ok=${encodeURIComponent("项目起止日期已更新")}`);
}

export async function deleteProjectAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const projectId = String(formData.get("projectId") ?? "");
  const project = getProject(projectId);
  if (!project) return;
  if (!isTeamAdmin(project.teamId, user.id)) return;

  // 聊天消息的 task_id 没有外键级联，删项目前先置空，避免留下悬空任务引用
  run(
    "UPDATE team_messages SET task_id = NULL WHERE task_id IN (SELECT id FROM tasks WHERE project_id = ?)",
    projectId
  );

  // 数据库外键级联只清行，磁盘文件需手动清理（best-effort）
  const files = all<{ storedName: string }>(
    "SELECT stored_name AS storedName FROM files WHERE project_id = ?",
    projectId
  );
  const uploadsDir = path.join(process.cwd(), "data", "uploads");
  for (const f of files) {
    try {
      fs.unlinkSync(path.join(uploadsDir, f.storedName));
    } catch {
      // 文件已不存在则忽略
    }
  }

  run("DELETE FROM projects WHERE id = ?", projectId);
  // 删掉的项目也要从侧边栏团队项目树里消失
  revalidatePath("/", "layout");
  redirect(`/teams/${project.teamId}`);
}

/* ---------------- 任务（仅管理员可建 / 可改 / 可删 / 可流转） ---------------- */

export async function createTaskAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const projectId = String(formData.get("projectId") ?? "");
  const project = getProject(projectId);
  if (!project || !isTeamAdmin(project.teamId, user.id)) return;

  const title = String(formData.get("title") ?? "").trim();
  if (!title) fail(`/projects/${projectId}`, "请填写任务标题");

  const description = String(formData.get("description") ?? "").trim() || null;
  const difficulty = clampStar(formData.get("difficulty"), 1);
  const urgency = clampStar(formData.get("urgency"), 1);
  const dueDate = String(formData.get("dueDate") ?? "").trim() || null;
  const dueErr = dueDateError(dueDate, project.startDate);
  if (dueErr) fail(`/projects/${projectId}`, dueErr);

  // 多负责人：全部校验为团队成员，非成员 ID 静默丢弃；去重防止 UNIQUE 约束 500
  const assigneeIds = [
    ...new Set(
      formData
        .getAll("assigneeIds")
        .map(String)
        .filter((id) => isTeamMember(project.teamId, id))
    ),
  ];

  // V7：前置任务（同项目内多选；新建任务无出边不可能成环，仍走统一校验）
  const prereqIds = formData.getAll("prereqIds").map(String);
  const taskId = randomUUID();
  const linkError = validatePrereqs(taskId, projectId, prereqIds);
  if (linkError) fail(`/projects/${projectId}`, linkError);
  run(
    `INSERT INTO tasks (id, project_id, title, description, difficulty, urgency, due_date)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    taskId,
    projectId,
    title,
    description,
    difficulty,
    urgency,
    dueDate
  );
  for (const id of assigneeIds) {
    run(
      "INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)",
      randomUUID(),
      taskId,
      id
    );
  }
  setTaskPrereqs(taskId, projectId, prereqIds);

  redirect(`/projects/${projectId}`);
}

/** 编辑任务全字段（仅管理员）：标题/描述/负责人/难度/紧急度/截止日期 */
export async function updateTaskAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const taskId = String(formData.get("taskId") ?? "");
  const task = get<{
    id: string;
    projectId: string;
    teamId: string;
    status: string;
    projectStartDate: string | null;
  }>(
    `SELECT t.id, t.project_id AS projectId, p.team_id AS teamId, t.status,
            p.start_date AS projectStartDate
     FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = ?`,
    taskId
  );
  if (!task) return;
  if (!isTeamAdmin(task.teamId, user.id)) return;

  const title = String(formData.get("title") ?? "").trim();
  if (!title) fail(`/projects/${task.projectId}`, "请填写任务标题");

  // V7：先校验前置任务（不成环、同项目），不通过则本次修改整体不生效
  const prereqIds = formData.getAll("prereqIds").map(String);
  const linkError = validatePrereqs(taskId, task.projectId, prereqIds);
  if (linkError) fail(`/projects/${task.projectId}`, linkError);

  // 已完成的任务不能再挂「未完成」的前置任务，否则会出现
  // 「任务在已完成列，卡片上却写着等待前置完成」的矛盾状态。
  if (task.status === "done") {
    const validIds = sanitizePrereqIds(taskId, task.projectId, prereqIds);
    if (validIds.length > 0) {
      const incomplete = all<{ title: string }>(
        `SELECT title FROM tasks
         WHERE id IN (${validIds.map(() => "?").join(",")}) AND status != 'done'`,
        ...validIds
      );
      if (incomplete.length > 0) {
        fail(
          `/projects/${task.projectId}`,
          `任务已完成，不能把未完成的任务「${incomplete[0].title}」设为前置任务`
        );
      }
    }
  }

  const description = String(formData.get("description") ?? "").trim() || null;
  const difficulty = clampStar(formData.get("difficulty"), 1);
  const urgency = clampStar(formData.get("urgency"), 1);
  const dueDate = String(formData.get("dueDate") ?? "").trim() || null;
  const dueErr = dueDateError(dueDate, task.projectStartDate);
  if (dueErr) fail(`/projects/${task.projectId}`, dueErr);

  run(
    `UPDATE tasks SET title = ?, description = ?, difficulty = ?, urgency = ?,
            due_date = ?, updated_at = datetime('now') WHERE id = ?`,
    title,
    description,
    difficulty,
    urgency,
    dueDate,
    taskId
  );

  // 重建负责人集合（先清后插，整体事务性由单连接保证）；
  // 去重是必需的：重复 ID 会触发 task_assignees 的 UNIQUE 约束导致 500。
  const assigneeIds = [
    ...new Set(
      formData
        .getAll("assigneeIds")
        .map(String)
        .filter((id) => isTeamMember(task.teamId, id))
    ),
  ];
  run("DELETE FROM task_assignees WHERE task_id = ?", taskId);
  for (const id of assigneeIds) {
    run(
      "INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)",
      randomUUID(),
      taskId,
      id
    );
  }

  // 重建前置任务集合（校验已通过，此处不会再失败）
  setTaskPrereqs(taskId, task.projectId, prereqIds);

  redirect(`/projects/${task.projectId}`);
}

/** 任务状态流转：管理员任意流转（"已完成"只有管理员能改，根据提交结果判定）；
 *  V10 起组员可自己把负责的任务从「待办」推进到「进行中」（其余流转仍仅管理员）。
 *  任务在「待审核」时必须走审核表单（通过/打回），此处服务端兜底拦截直接改状态。
 *  V7 依赖规则（宽松版）：标记"已完成"前检查前置任务是否全部完成，
 *  未满足则拒绝并提示；允许先推进到"进行中"。 */
export async function updateTaskStatusAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const taskId = String(formData.get("taskId") ?? "");
  const status = String(formData.get("status") ?? "") as "todo" | "doing" | "done";
  if (!["todo", "doing", "done"].includes(status)) return;

  const task = get<{ projectId: string; teamId: string; status: string }>(
    `SELECT t.project_id AS projectId, p.team_id AS teamId, t.status
     FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = ?`,
    taskId
  );
  if (!task) return;

  const isAdmin = isTeamAdmin(task.teamId, user.id);

  // V10：组员仅允许把自己负责的任务「待办 → 进行中」
  if (!isAdmin) {
    const allowed = status === "doing" && task.status === "todo" && isTaskAssignee(taskId, user.id);
    if (!allowed) return;
    run(
      "UPDATE tasks SET status = 'doing', updated_at = datetime('now') WHERE id = ?",
      taskId
    );
    redirect(`/projects/${task.projectId}`);
  }

  // V10：待审核状态必须走审核表单（通过/打回，写审核记录+通知），这里不允许直接改
  if (task.status === "review") return;

  // 已完成的依赖拦截：不能把已完成任务的前置任务退回，
  // 否则下游任务会停在「已完成但前置未完成」的矛盾状态。
  if (task.status === "done" && status !== "done") {
    const dependent = all<{ title: string }>(
      `SELECT t.title
       FROM task_links l JOIN tasks t ON t.id = l.to_task_id
       WHERE l.from_task_id = ? AND t.status = 'done'
       LIMIT 1`,
      taskId
    )[0];
    if (dependent) {
      fail(
        `/projects/${task.projectId}`,
        `「${dependent.title}」已完成并依赖此任务，不能把此任务退回`
      );
    }
  }

  // V7：完成前的依赖拦截（宽松版：只拦"已完成"，不拦"进行中"）
  if (status === "done" && task.status !== "done") {
    const incomplete = getIncompletePrereqs(taskId);
    if (incomplete.length > 0) {
      fail(
        `/projects/${task.projectId}`,
        `前置任务「${incomplete[0]}」尚未完成，不能标记为已完成`
      );
    }
  }

  run(
    "UPDATE tasks SET status = ?, updated_at = datetime('now') WHERE id = ?",
    status,
    taskId
  );

  // V7：前置任务完成 → 通知所有未完成后继任务的负责人（任务解锁，幂等）
  if (status === "done" && task.status !== "done") {
    notifyUnblocked(taskId);
  }

  redirect(`/projects/${task.projectId}`);
}

export async function deleteTaskAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const taskId = String(formData.get("taskId") ?? "");
  const task = get<{ projectId: string; teamId: string }>(
    `SELECT t.project_id AS projectId, p.team_id AS teamId
     FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = ?`,
    taskId
  );
  if (!task) return;
  if (!isTeamAdmin(task.teamId, user.id)) return;

  // V7：讨论消息的 task_id 无外键级联，删除任务前手动清掉关联（防止悬空引用）
  run("UPDATE team_messages SET task_id = NULL WHERE task_id = ?", taskId);
  run("DELETE FROM tasks WHERE id = ?", taskId);
  redirect(`/projects/${task.projectId}`);
}

/* ---------------- 任务讨论区 ---------------- */

export async function addCommentAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const taskId = String(formData.get("taskId") ?? "");
  const content = String(formData.get("content") ?? "").trim();
  if (!taskId || !content) return;

  const task = get<{ projectId: string; teamId: string }>(
    `SELECT t.project_id AS projectId, p.team_id AS teamId
     FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = ?`,
    taskId
  );
  if (!task) return;
  if (!isTeamMember(task.teamId, user.id)) return;
  // 组员只能评论自己负责的任务（组员本来就看不到别人的任务，服务端再兜底）
  if (!isTeamAdmin(task.teamId, user.id) && !isTaskAssignee(taskId, user.id)) {
    return;
  }

  run(
    "INSERT INTO comments (id, task_id, user_id, content) VALUES (?, ?, ?, ?)",
    randomUUID(),
    taskId,
    user.id,
    content
  );

  redirect(`/projects/${task.projectId}`);
}
