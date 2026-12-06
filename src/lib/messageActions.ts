// 讨论大厅写操作（Server Actions）：发消息 + @提及 落库
"use server";

import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { get, run } from "@/db/db";
import { getCurrentUser } from "./auth";
import { getTeamMembers } from "./queries";
import { isTeamAdmin, isTeamMember, isTaskAssignee } from "./permissions";
import { parseMentions } from "./mentions";

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

/** 发送团队讨论消息；内容中的 @名字 会被解析写入 message_mentions（被@者铃铛+1）。
 *  V7：可选关联一条任务（管理员=团队任意任务；组员=仅自己负责的任务），
 *  关联后任务卡片会汇总这条聊天消息。 */
export async function postTeamMessageAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const teamId = String(formData.get("teamId") ?? "");
  const content = String(formData.get("content") ?? "").trim();

  if (!isTeamMember(teamId, user.id)) redirect("/teams");
  if (!content) fail(`/teams/${teamId}/discussion`, "消息内容不能为空");
  if (content.length > 1000) fail(`/teams/${teamId}/discussion`, "消息最长 1000 字");

  // V7：关联任务校验（任务必须属于本团队；组员只能关联自己负责的任务）
  const taskId = String(formData.get("taskId") ?? "").trim() || null;
  if (taskId) {
    const task = get<{ projectTeamId: string }>(
      `SELECT p.team_id AS projectTeamId
       FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = ?`,
      taskId
    );
    if (!task || task.projectTeamId !== teamId) {
      fail(`/teams/${teamId}/discussion`, "关联的任务不存在或不属于本团队");
    }
    if (!isTeamAdmin(teamId, user.id) && !isTaskAssignee(taskId, user.id)) {
      fail(`/teams/${teamId}/discussion`, "只能关联自己负责的任务");
    }
  }

  const messageId = randomUUID();
  run(
    "INSERT INTO team_messages (id, team_id, user_id, content, task_id) VALUES (?, ?, ?, ?, ?)",
    messageId,
    teamId,
    user.id,
    content,
    taskId
  );

  // 发言者视为已读该团队（避免自己的消息触发侧边栏红点闪烁）
  run(
    "UPDATE team_members SET last_read_at = datetime('now') WHERE team_id = ? AND user_id = ?",
    teamId,
    user.id
  );

  // @提及 解析落库（INSERT OR IGNORE 防重复）
  // 昵称允许重复：纯文本 @名字 无法区分同名成员，所以以下拉选中的精确 ID 为准。
  // 前端会提交 mentionIds（选人时记录）；没有该字段时再退回按名字解析。
  const members = getTeamMembers(teamId).map((m) => ({
    id: m.id,
    name: m.name,
    email: m.email,
  }));
  const memberById = new Map(members.map((m) => [m.id, m]));
  const explicit: Array<{ id: string; name: string }> = [];
  const explicitIds = new Set<string>();
  for (const raw of formData.getAll("mentionIds").map(String)) {
    const m = memberById.get(raw);
    // 文本里已经有 @这个名字 才算有效（用户可能选完人又把文本删了）
    if (!m || explicitIds.has(m.id) || !content.includes(`@${m.name}`)) continue;
    explicitIds.add(m.id);
    explicit.push({ id: m.id, name: m.name });
  }
  // 已用精确 ID 指定过的名字，不再按文本模糊匹配（否则同名成员会被一起通知）
  const explicitNames = new Set(explicit.map((m) => m.name));
  const parsed = parseMentions(content, members).filter(
    (m) => !explicitNames.has(m.name) && !explicitIds.has(m.id)
  );
  for (const mentioned of [...explicit, ...parsed]) {
    run(
      "INSERT OR IGNORE INTO message_mentions (id, message_id, user_id) VALUES (?, ?, ?)",
      randomUUID(),
      messageId,
      mentioned.id
    );
  }

  // 发完留在讨论大厅页
  redirect(`/teams/${teamId}/discussion`);
}

/** V8：撤回自己 2 分钟内发出的消息（软删除：置 withdrawn_at，内容显示"此消息已撤回"）。
 *  连带删除这条消息的 @提及 记录（通知中心同步消失）。服务端二次校验，绕过 UI 也会被拒。 */
export async function withdrawMessageAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const messageId = String(formData.get("messageId") ?? "");
  const teamId = String(formData.get("teamId") ?? "");
  if (!isTeamMember(teamId, user.id)) redirect("/teams");

  const msg = get<{ userId: string; withdrawnAt: string | null }>(
    `SELECT user_id AS userId, withdrawn_at AS withdrawnAt
     FROM team_messages WHERE id = ? AND team_id = ?`,
    messageId,
    teamId
  );
  if (!msg) fail(`/teams/${teamId}/discussion`, "消息不存在");
  if (msg.userId !== user.id) fail(`/teams/${teamId}/discussion`, "只能撤回自己的消息");
  if (msg.withdrawnAt) fail(`/teams/${teamId}/discussion`, "这条消息已经撤回过了");

  const fresh = get<{ ok: 0 | 1 }>(
    `SELECT CASE WHEN created_at >= datetime('now', '-2 minutes') THEN 1 ELSE 0 END AS ok
     FROM team_messages WHERE id = ?`,
    messageId
  );
  if (!fresh?.ok) fail(`/teams/${teamId}/discussion`, "超过 2 分钟的消息不能撤回");

  // 更新时同样带 team_id，防止借用其他团队身份撤回本团队消息
  run(
    "UPDATE team_messages SET withdrawn_at = datetime('now') WHERE id = ? AND team_id = ?",
    messageId,
    teamId
  );
  // 撤回的连带效果：@提及 记录删除（通知中心的提及同步消失）
  run("DELETE FROM message_mentions WHERE message_id = ?", messageId);

  redirect(`/teams/${teamId}/discussion`);
}
