// 文件库写操作（Server Actions）
// 权限：上传=团队成员（组员关联任务限自己负责的）；删除=管理员任意 / 组员仅自己上传的
// V5：批量上传（一次多文件）+ 同名自动改名（周报(1).docx）+ 完成后留在来源页
//     from 字段：hidden input，只接受 "all"（个人文件库）或 "project"（项目文件库），防开放重定向
// V10：落盘/入库逻辑抽到 lib/uploadFile.ts，与任务提交审核共用
"use server";

import { redirect } from "next/navigation";
import fs from "node:fs";
import path from "node:path";
import { get as dbGet, run } from "@/db/db";
import { getCurrentUser } from "./auth";
import { getProject, getFileById } from "./queries";
import { isTeamMember, isTeamAdmin, isTaskAssignee } from "./permissions";
import { saveFilesToProject } from "./uploadFile";

const UPLOAD_DIR = path.join(process.cwd(), "data", "uploads");

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

/** 根据 from 字段算出操作完成后的返回页（只接受白名单取值） */
function backPath(fromRaw: string, projectId: string): string {
  return fromRaw === "all" ? "/files" : `/projects/${projectId}/files`;
}

export async function uploadFileAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const projectId = String(formData.get("projectId") ?? "");
  const taskIdRaw = String(formData.get("taskId") ?? "").trim();
  const from = String(formData.get("from") ?? "project");
  // 批量上传：file 字段可提交多个
  const files = formData
    .getAll("file")
    .filter((f): f is File => f instanceof File);
  const target = backPath(from, projectId);

  const project = getProject(projectId);
  if (!project) fail(from === "all" ? "/files" : "/teams", "项目不存在");
  if (!isTeamMember(project.teamId, user.id)) fail("/teams", "你不在该项目团队中");

  if (files.length === 0) fail(target, "请选择要上传的文件");

  // 可选关联任务：批量上传对这批文件统一生效
  let taskId: string | null = null;
  if (taskIdRaw) {
    const t = getProjectTasksOwned(projectId, taskIdRaw);
    if (!t) fail(target, "关联的任务不存在");
    if (!isTeamAdmin(project.teamId, user.id) && !isTaskAssignee(taskIdRaw, user.id)) {
      fail(target, "只能关联自己负责的任务");
    }
    taskId = taskIdRaw;
  }

  const { saved, errors } = await saveFilesToProject({
    projectId,
    userId: user.id,
    taskId,
    submissionId: null,
    files,
  });

  if (saved.length === 0) fail(target, errors.join("；"));
  const okMsg =
    errors.length > 0
      ? `已上传 ${saved.length} 个文件；${errors.length} 个未通过：${errors.join("；")}`
      : `已上传 ${saved.length} 个文件`;
  // 传完留在来源页（个人文件库或项目文件库）
  redirect(`${target}?ok=${encodeURIComponent(okMsg)}`);
}

export async function deleteFileAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const fileId = String(formData.get("fileId") ?? "");
  const from = String(formData.get("from") ?? "project");
  const file = getFileById(fileId);
  if (!file) fail("/teams", "文件不存在");
  const target = backPath(from, file.projectId);

  // 已退队成员即使曾是上传者，也不能再删除原团队文件
  if (!isTeamMember(file.projectTeamId, user.id)) {
    fail(target, "你已不在该项目团队中，无法删除文件");
  }

  // 管理员任意删除；组员仅能删自己上传的文件
  if (!isTeamAdmin(file.projectTeamId, user.id) && file.uploaderId !== user.id) {
    fail(target, "只能删除自己上传的文件");
  }

  // V22：任务提交审核的交付文件已经进入提交记录（可能是审核依据），
  // 文件库删除会让「已通过」的记录里出现空附件，因此一律禁止删除（管理员也不能删）。
  if (file.submissionId) {
    fail(
      target,
      "这是任务提交的交付文件，已纳入提交/审核记录，不能从文件库删除"
    );
  }

  // best-effort 删磁盘文件（不存在也继续删数据库行）
  try {
    fs.unlinkSync(path.join(UPLOAD_DIR, file.storedName));
  } catch {
    /* 忽略 */
  }

  run("DELETE FROM files WHERE id = ?", fileId);
  // 删完留在来源页
  redirect(`${target}?ok=${encodeURIComponent(`已删除「${file.name}」`)}`);
}

/** 任务是否属于某项目（供关联校验） */
function getProjectTasksOwned(projectId: string, taskId: string) {
  return dbGet<{ id: string }>(
    "SELECT id FROM tasks WHERE id = ? AND project_id = ?",
    taskId,
    projectId
  );
}
