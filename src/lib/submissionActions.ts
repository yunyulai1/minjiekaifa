// V10 任务提交流转（Server Actions）：
//  组员：开始任务（待办→进行中）→ 提交审核（必须带文件，进「待审核」列，可反复补充提交）
//  管理员：审核（通过→已完成 / 打回→进行中），只有管理员能把任务判定为已完成
//  每一轮提交永久保留（含打回的旧轮次），文件全部入文件库，实现交付物可回溯。
"use server";

import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { db, all, get as dbGet, run } from "@/db/db";
import { getCurrentUser } from "./auth";
import { isTeamAdmin, isTaskAssignee } from "./permissions";
import { getIncompletePrereqs, notifyUnblocked } from "./taskLinks";
import { discardSavedFiles, saveFilesToProject, validateUploadFiles } from "./uploadFile";

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

/** 任务 + 所属项目/团队（提交/审核共用的基础校验） */
function getTaskContext(taskId: string) {
  return dbGet<{ projectId: string; teamId: string; status: string }>(
    `SELECT t.project_id AS projectId, p.team_id AS teamId, t.status
     FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = ?`,
    taskId
  );
}

/** 事件 UPSERT：同 (task, user, kind) 已存在则刷新时间为现在（重新变未读），
 *  不存在则新建——保持幂等的同时让重复提交/反复审核重新提醒。 */
function upsertEvent(taskId: string, userId: string, kind: string) {
  run(
    `INSERT INTO task_events (id, task_id, user_id, kind) VALUES (?, ?, ?, ?)
     ON CONFLICT(task_id, user_id, kind) DO UPDATE SET created_at = datetime('now')`,
    randomUUID(),
    taskId,
    userId,
    kind
  );
}

/** 通知团队全部管理员（提交待审核） */
function notifyAdmins(taskId: string, teamId: string, kind: string) {
  const rows = all<{ userId: string }>(
    "SELECT user_id AS userId FROM team_members WHERE team_id = ? AND role = 'admin'",
    teamId
  );
  for (const r of rows) upsertEvent(taskId, r.userId, kind);
}

/** 通知任务全部负责人（审核结果） */
function notifyAssignees(taskId: string, kind: string) {
  const rows = all<{ userId: string }>(
    "SELECT user_id AS userId FROM task_assignees WHERE task_id = ?",
    taskId
  );
  for (const r of rows) upsertEvent(taskId, r.userId, kind);
}

/** 组员：开始任务（待办 → 进行中）。仅本人负责的任务。 */
export async function startTaskAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const taskId = String(formData.get("taskId") ?? "");
  const task = getTaskContext(taskId);
  if (!task) return;
  if (!isTaskAssignee(taskId, user.id)) return;
  if (task.status !== "todo") return;

  run(
    "UPDATE tasks SET status = 'doing', updated_at = datetime('now') WHERE id = ?",
    taskId
  );
  redirect(`/projects/${task.projectId}?ok=${encodeURIComponent("任务已开始，完成后记得提交审核")}`);
}

/** 组员：提交审核（进行中 → 待审核）或补充提交（待审核期间更新交付物）。
 *  必须至少上传一个文件；每轮提交旧轮次保留（pending 的旧轮标记为 superseded）。 */
export async function submitTaskAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const taskId = String(formData.get("taskId") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  const files = formData
    .getAll("file")
    .filter((f): f is File => f instanceof File);

  const task = getTaskContext(taskId);
  if (!task) return;
  if (!isTaskAssignee(taskId, user.id)) return;
  // 只允许从「进行中」首次提交或「待审核」补充提交
  if (task.status !== "doing" && task.status !== "review") return;
  if (files.length === 0) {
    fail(`/projects/${task.projectId}`, "提交审核必须至少上传一个文件（交付物入文件库）");
  }

  // 先做整批校验：只要有一个文件不合格（空文件 / 超限 / 类型不支持），
  // 本次提交整体不生效，旧一轮提交保持「待审核」，不会被误标为 superseded。
  const fileErrors = validateUploadFiles(files);
  if (fileErrors.length > 0) {
    fail(
      `/projects/${task.projectId}`,
      `本次提交未生效：${fileErrors.join("；")}。原来提交的版本仍然保留，请重新选择文件后再提交。`
    );
  }

  const submissionId = randomUUID();
  // 落盘 + 入库（files 表）放在事务之前完成；只有文件全部保存成功后，
  // 才在事务里作废旧轮次、插入新提交、把任务推进到「待审核」。
  const { saved, errors } = await saveFilesToProject({
    projectId: task.projectId,
    userId: user.id,
    taskId,
    submissionId,
    files,
  });
  if (saved.length === 0) {
    fail(`/projects/${task.projectId}`, errors.join("；") || "文件保存失败");
  }

  let round = 0;
  db.exec("BEGIN IMMEDIATE");
  try {
    round =
      (dbGet<{ n: number }>(
        "SELECT COALESCE(MAX(round), 0) AS n FROM task_submissions WHERE task_id = ?",
        taskId
      )?.n ?? 0) + 1;

    // 新文件已成功落库，这时才作废旧轮次：只作废「同一提交人」自己仍待审核的旧轮次。
    // 多负责人各交各的文件（小林交问卷、小周交分析报告）互不覆盖。
    run(
      "UPDATE task_submissions SET status = 'superseded' WHERE task_id = ? AND submitter_id = ? AND status = 'pending'",
      taskId,
      user.id
    );

    run(
      `INSERT INTO task_submissions (id, task_id, submitter_id, round, note)
       VALUES (?, ?, ?, ?, ?)`,
      submissionId,
      taskId,
      user.id,
      round,
      note || null
    );
    run(
      "UPDATE tasks SET status = 'review', updated_at = datetime('now') WHERE id = ?",
      taskId
    );
    db.exec("COMMIT");
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* 事务可能已经结束，忽略 */
    }
    // 事务失败：把这一轮已经落库的文件清理掉，避免留下没有提交记录的悬空交付物
    discardSavedFiles(saved);
    throw e;
  }

  // 通知团队管理员：有新提交待审核
  notifyAdmins(taskId, task.teamId, "submitted");

  const extra =
    errors.length > 0 ? `；${errors.length} 个文件未通过：${errors.join("；")}` : "";
  const qs = new URLSearchParams({
    ok: `第 ${round} 次提交成功，已进入待审核，管理员审核后任务才会完成${extra}`,
    okKind: "submitted",
    okTask: taskId,
  });
  redirect(`/projects/${task.projectId}?${qs.toString()}`);
}

/** 管理员：审核最新一轮提交。approve → 任务已完成；reject → 任务回进行中（附打回意见）。 */
export async function reviewSubmissionAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const taskId = String(formData.get("taskId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reviewNote = String(formData.get("reviewNote") ?? "").trim();
  if (decision !== "approve" && decision !== "reject") return;

  const task = getTaskContext(taskId);
  if (!task) return;
  if (!isTeamAdmin(task.teamId, user.id)) return;
  if (task.status !== "review") return;

  // V22 审核并发保护：页面上的「通过/打回」按钮会带上当时看到的提交 ID。
  // 如果组员在看页面期间又补交了一版，旧版本已被标记为 superseded，
  // 服务端必须拒绝按旧页面审核，避免「管理员看到第 1 版、实际通过第 2 版」。
  const submissionId = String(formData.get("submissionId") ?? "");
  const hasSubmissionField = formData.has("submissionId");

  const latestPending = dbGet<{ id: string; round: number }>(
    `SELECT id, round FROM task_submissions
     WHERE task_id = ? AND status = 'pending' ORDER BY round DESC LIMIT 1`,
    taskId
  );

  let sub: { id: string; round: number } | null = null;

  if (submissionId) {
    const selected = dbGet<{ id: string; round: number; status: string }>(
      `SELECT id, round, status FROM task_submissions WHERE id = ? AND task_id = ?`,
      submissionId,
      taskId
    );
    if (selected && selected.status === "pending") {
      if (latestPending && latestPending.id !== selected.id) {
        fail(
          `/projects/${task.projectId}`,
          "组员已补充提交了新版本，你正在审核的版本已经过期。请刷新页面后审核最新版本。"
        );
      }
      sub = { id: selected.id, round: selected.round };
    } else if (latestPending) {
      fail(
        `/projects/${task.projectId}`,
        "你正在审核的提交版本已被组员更新，请刷新页面后审核最新版本。"
      );
    }
    // 没有 pending 提交时走下面的兜底分支（兼容历史异常数据），保证按钮不会没反应
  } else if (hasSubmissionField && latestPending) {
    fail(
      `/projects/${task.projectId}`,
      "页面已过期，组员已经补充提交了新版本。请刷新页面后重新审核。"
    );
  } else {
    sub = latestPending ?? null;
  }

  if (!sub) {
    // 兜底：历史数据/异常中断可能让任务停在「待审核」却没有 pending 提交。
    // 以前这里直接 return，界面上的「通过/打回」会静默无反应；现在按管理员决策直接流转。
    if (decision === "approve") {
      const incomplete = getIncompletePrereqs(taskId);
      if (incomplete.length > 0) {
        fail(
          `/projects/${task.projectId}`,
          `前置任务「${incomplete[0]}」尚未完成，不能通过审核`
        );
      }
      run(
        "UPDATE tasks SET status = 'done', updated_at = datetime('now') WHERE id = ?",
        taskId
      );
      notifyUnblocked(taskId);
    } else {
      run(
        "UPDATE tasks SET status = 'doing', updated_at = datetime('now') WHERE id = ?",
        taskId
      );
    }
    // 审核完成：管理员收到的「待审核」事件就此结束，避免之后打开通知中心仍显示为新消息
    run("DELETE FROM task_events WHERE task_id = ? AND kind = 'submitted'", taskId);
    notifyAssignees(taskId, decision === "approve" ? "approved" : "rejected");
    redirect(
      `/projects/${task.projectId}?ok=${encodeURIComponent(
        decision === "approve"
          ? "已通过（该任务没有待审核提交，已按直接完成处理）"
          : "已打回（该任务没有待审核提交，已退回进行中）"
      )}`
    );
  }

  if (decision === "approve") {
    // 与标记已完成同一套前置依赖拦截
    const incomplete = getIncompletePrereqs(taskId);
    if (incomplete.length > 0) {
      fail(
        `/projects/${task.projectId}`,
        `前置任务「${incomplete[0]}」尚未完成，不能通过审核`
      );
    }
    run(
      "UPDATE tasks SET status = 'done', updated_at = datetime('now') WHERE id = ?",
      taskId
    );
    // 通过也触发后继任务解锁（复用 V7 逻辑）
    notifyUnblocked(taskId);
  } else {
    run(
      "UPDATE tasks SET status = 'doing', updated_at = datetime('now') WHERE id = ?",
      taskId
    );
  }

  // 审核结果会结束整条任务的待审核流程：同一任务下其他共同负责人仍处于 pending 的提交一并结案，
  // 避免任务已完成/已打回后时间线上仍挂着「待审核」或误显示「已被新版本取代」。
  run(
    `UPDATE task_submissions
     SET status = ?, reviewer_id = ?, review_note = ?, reviewed_at = datetime('now')
     WHERE task_id = ? AND status = 'pending'`,
    decision === "approve" ? "approved" : "rejected",
    user.id,
    reviewNote || null,
    taskId
  );

  // 审核完成：清除管理员侧的「待审核」事件（否则直接在看板审核后，通知中心仍显示新提醒）
  run("DELETE FROM task_events WHERE task_id = ? AND kind = 'submitted'", taskId);

  // 通知任务负责人审核结果
  notifyAssignees(taskId, decision === "approve" ? "approved" : "rejected");

  redirect(
    `/projects/${task.projectId}?ok=${encodeURIComponent(
      decision === "approve"
        ? `已通过第 ${sub.round} 次提交，任务完成 🎉`
        : `已打回第 ${sub.round} 次提交，任务回到进行中，组员可修改后重新提交`
    )}`
  );
}
