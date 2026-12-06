// V11 组织管理（Server Actions）：
//  - 邀请码不再直接入队：输码提交「入队申请」，管理员审批通过才成为成员
//  - 退队同样要申请，管理员通过才真正退出（退出时清理该成员在团队内的任务负责人关系）
//  - 管理员可改团队名、解散团队（连带删除项目/任务/文件/聊天，磁盘文件一并清理，不可恢复）
//  - 唯一管理员不能申请退出（团队必须有人管理），只能解散团队
"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { all, get as dbGet, run } from "@/db/db";
import { getCurrentUser } from "./auth";
import { isTeamAdmin, isTeamMember } from "./permissions";
import { teamNameError } from "./teamName";
import { GALLERY_DIR } from "./gallery";
import {
  TEAM_AVATAR_DIR,
  clearTeamAvatar,
  getTeamAvatarName,
  saveTeamAvatar,
} from "./teamAvatarStore";

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

/** 团队关系/名称变了 → 失效全站共享布局缓存（侧边栏团队树在 (app)/layout 里，
 *  Server Action 重定向后客户端路由不会重新渲染共享布局，不刷新侧边栏就还是旧团队）。 */
function revalidateShell() {
  revalidatePath("/", "layout");
}

/** 申请 UPSERT：同 (team, user, kind) 已有记录则刷回 pending 并刷新时间（重新申请），
 *  保留审批历史；无记录则新建。 */
function upsertRequest(teamId: string, userId: string, kind: "join" | "leave") {
  run(
    `INSERT INTO join_requests (id, team_id, user_id, kind) VALUES (?, ?, ?, ?)
     ON CONFLICT(team_id, user_id, kind) DO UPDATE
       SET status = 'pending', reviewer_id = NULL, reviewed_at = NULL,
           created_at = datetime('now')`,
    randomUUID(),
    teamId,
    userId,
    kind
  );
}

/** 团队管理员人数（判断唯一管理员） */
function adminCount(teamId: string): number {
  return (
    dbGet<{ n: number }>(
      "SELECT COUNT(*) AS n FROM team_members WHERE team_id = ? AND role = 'admin'",
      teamId
    )?.n ?? 0
  );
}

/** 组员：提交入队申请（邀请码 → 待管理员审核，不再直接入队） */
export async function applyJoinAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const code = String(formData.get("inviteCode") ?? "").trim().toUpperCase();
  const team = dbGet<{ id: string; name: string }>(
    "SELECT id, name FROM teams WHERE invite_code = ?",
    code
  );
  if (!team) fail("/teams", "邀请码不存在，请检查后重试");

  if (isTeamMember(team.id, user.id)) {
    fail("/teams", `你已经是「${team.name}」的成员了`);
  }

  upsertRequest(team.id, user.id, "join");
  redirect(
    `/teams?ok=${encodeURIComponent(`已向「${team.name}」提交入队申请，等待管理员审核`)}`
  );
}

/** 成员：申请退出团队（唯一管理员不允许——团队必须有人管理） */
export async function applyLeaveAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const teamId = String(formData.get("teamId") ?? "");
  if (!isTeamMember(teamId, user.id)) return;

  const isAdmin = isTeamAdmin(teamId, user.id);
  if (isAdmin && adminCount(teamId) <= 1) {
    fail(`/teams/${teamId}/members`, "你是团队唯一管理员，不能退出；如要解散请使用「解散团队」");
  }

  upsertRequest(teamId, user.id, "leave");
  redirect(
    `/teams/${teamId}/members?ok=${encodeURIComponent("已提交退出申请，等待管理员审核")}`
  );
}

/** 管理员：审批入队/退队申请（approve/reject）。
 *  通过入队 → 建立成员关系；通过退队 → 删除成员关系并清理其团队内任务负责人关系。 */
export async function reviewRequestAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const requestId = String(formData.get("requestId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (decision !== "approve" && decision !== "reject") return;

  const req = dbGet<{ id: string; teamId: string; userId: string; kind: string }>(
    "SELECT id, team_id AS teamId, user_id AS userId, kind FROM join_requests WHERE id = ?",
    requestId
  );
  if (!req) return;
  if (!isTeamAdmin(req.teamId, user.id)) return;
  if (
    dbGet<{ status: string }>(
      "SELECT status FROM join_requests WHERE id = ?",
      requestId
    )?.status !== "pending"
  ) {
    return; // 已被其他管理员处理
  }

  if (decision === "approve") {
    if (req.kind === "leave") {
      // 不能自己批自己的退队；通过前再查一次管理员人数，防止最后一名管理员离开后团队瘫痪
      if (req.userId === user.id) {
        fail(
          `/teams/${req.teamId}/members`,
          "不能审批自己的退队申请，请让其他管理员处理"
        );
      }
      if (isTeamAdmin(req.teamId, req.userId) && adminCount(req.teamId) <= 1) {
        fail(
          `/teams/${req.teamId}/members`,
          "团队至少需要保留一名管理员，不能通过该退队申请"
        );
      }
    }
    if (req.kind === "join") {
      // 已经是成员（如曾被别的管理员处理）：直接标记通过即可
      if (!isTeamMember(req.teamId, req.userId)) {
        run(
          "INSERT INTO team_members (id, team_id, user_id, role) VALUES (?, ?, ?, 'member')",
          randomUUID(),
          req.teamId,
          req.userId
        );
      }
    } else {
      // 通过退队：删成员关系 + 清理该成员在团队内任务的负责人关系（历史文件/聊天保留）
      run("DELETE FROM team_members WHERE team_id = ? AND user_id = ?", req.teamId, req.userId);
      run(
        `DELETE FROM task_assignees WHERE user_id = ?
           AND task_id IN (
             SELECT t.id FROM tasks t
             JOIN projects p ON p.id = t.project_id
             WHERE p.team_id = ?
           )`,
        req.userId,
        req.teamId
      );
    }
  }

  run(
    `UPDATE join_requests
     SET status = ?, reviewer_id = ?, reviewed_at = datetime('now')
     WHERE id = ?`,
    decision === "approve" ? "approved" : "rejected",
    user.id,
    requestId
  );

  // 通过入队/退队会改变成员关系（侧边栏/成员数），失效共享布局缓存
  if (decision === "approve") revalidateShell();

  redirect(
    `/teams/${req.teamId}/members?ok=${encodeURIComponent(
      decision === "approve"
        ? req.kind === "join"
          ? "已通过入队申请，新成员加入团队"
          : "已通过退出申请，成员已离开团队"
        : "已拒绝申请"
    )}`
  );
}

/** 管理员：修改团队名称（2~20 字） */
export async function renameTeamAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const teamId = String(formData.get("teamId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!isTeamAdmin(teamId, user.id)) return;
  const nameError = teamNameError(name);
  if (nameError) fail(`/teams/${teamId}/members`, nameError);

  run("UPDATE teams SET name = ? WHERE id = ?", name, teamId);
  revalidateShell();
  redirect(`/teams/${teamId}/members?ok=${encodeURIComponent(`团队已改名为「${name}」`)}`);
}

/** 管理员：解散团队（不可恢复）。
 *  连带删除项目/任务/文件/聊天记录；磁盘上的上传文件也一并清理。 */
export async function disbandTeamAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const teamId = String(formData.get("teamId") ?? "");
  if (!isTeamAdmin(teamId, user.id)) return;

  // 先清理磁盘文件（best-effort，随后数据库级联删除 files 行）
  const files = all<{ storedName: string }>(
    `SELECT f.stored_name AS storedName
     FROM files f JOIN projects p ON p.id = f.project_id
     WHERE p.team_id = ?`,
    teamId
  );
  const uploadDir = path.join(process.cwd(), "data", "uploads");
  for (const f of files) {
    try {
      fs.unlinkSync(path.join(uploadDir, f.storedName));
    } catch {
      /* 忽略：磁盘文件可能本就不存在 */
    }
  }

  // 相册照片与团队头像的文件不在数据库级联范围里，需要手动清理
  const photos = all<{ storedName: string }>(
    "SELECT stored_name AS storedName FROM team_photos WHERE team_id = ?",
    teamId
  );
  for (const p of photos) {
    if (path.basename(p.storedName) !== p.storedName) continue; // 防御异常库数据
    try {
      fs.unlinkSync(path.join(GALLERY_DIR, p.storedName));
    } catch {
      /* 忽略：文件可能已被手工删除 */
    }
  }
  const teamAvatarName = getTeamAvatarName(teamId);
  if (teamAvatarName && path.basename(teamAvatarName) === teamAvatarName) {
    try {
      fs.unlinkSync(path.join(TEAM_AVATAR_DIR, teamAvatarName));
    } catch {
      /* 忽略 */
    }
  }

  // teams 级联删除：team_members/projects(→tasks→comments/assignees/links/events/submissions)
  // → files/team_messages(→mentions)/join_requests
  run("DELETE FROM teams WHERE id = ?", teamId);

  revalidateShell();
  redirect("/teams?ok=" + encodeURIComponent("团队已解散，相关项目与文件已全部删除"));
}

// ---------- V19 团队头像 ----------

type TeamAvatarResult = { ok: boolean; error?: string; message?: string };

const TEAM_AVATAR_MAX = 2 * 1024 * 1024; // 2MB，团队头像不需要更大
const TEAM_AVATAR_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

/** 管理员：上传 / 恢复默认团队头像。
 *  由客户端头像组件用 useActionState 调用，所以签名是 (上一次结果, 表单)，
 *  返回结果给组件显示提示，不做 redirect（头像换完就留在当前页面）。
 *  intent=remove 时清空头像，回到首字色块。 */
export async function updateTeamAvatarAction(
  _prev: TeamAvatarResult | null,
  formData: FormData
): Promise<TeamAvatarResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "登录已过期，刷新页面再试" };

  const teamId = String(formData.get("teamId") ?? "");
  if (!isTeamAdmin(teamId, user.id)) {
    return { ok: false, error: "只有团队管理员能改团队头像" };
  }

  if (String(formData.get("intent") ?? "") === "remove") {
    try {
      clearTeamAvatar(teamId);
    } catch {
      return { ok: false, error: "恢复默认失败，稍后再试" };
    }
    revalidateShell();
    return { ok: true, message: "已恢复默认头像" };
  }

  const file = formData.get("avatar");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "没有选到图片" };
  }
  if (file.size > TEAM_AVATAR_MAX) {
    return { ok: false, error: "图片超过 2MB，压一下再传" };
  }

  // 必须用 hasOwn：防止 constructor / __proto__ 等原型属性绕过白名单
  const ext = Object.hasOwn(TEAM_AVATAR_EXT, file.type)
    ? TEAM_AVATAR_EXT[file.type]
    : undefined;
  if (!ext) {
    return { ok: false, error: "只支持 PNG / JPG / WebP / GIF" };
  }

  try {
    saveTeamAvatar(teamId, Buffer.from(await file.arrayBuffer()), ext);
  } catch {
    return { ok: false, error: "保存失败，检查 data 目录是否可写" };
  }

  revalidateShell();
  return { ok: true, message: "团队头像已更新" };
}
