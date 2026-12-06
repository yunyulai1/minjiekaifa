// AI 拆解的 Server Actions：生成建议 + 批量落库
"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { run } from "@/db/db";
import { getCurrentUser } from "./auth";
import { getProject, getProjectTasks } from "./queries";
import { isTeamAdmin } from "./permissions";
import { decomposeTask } from "./ai";
import type { PlanItem, PlanResult } from "./aiTypes";

/** 生成拆解建议（不落库）。只有团队管理员能用。 */
export async function planTasksAction(
  projectId: string,
  input: string
): Promise<{ ok: true; result: PlanResult } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "登录已过期，请重新登录" };

  const project = getProject(projectId);
  if (!project) return { ok: false, error: "项目不存在" };
  if (!isTeamAdmin(project.teamId, user.id)) return { ok: false, error: "只有团队管理员可以拆解任务" };

  const existingTitles = getProjectTasks(projectId).map((t) => t.title);
  const result = await decomposeTask(input, {
    projectName: project.name,
    existingTitles,
  });
  return { ok: true, result };
}

/** 把勾选后的建议批量写入看板（待办、未指派，负责人之后再分） */
export async function addPlanTasksAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const projectId = String(formData.get("projectId") ?? "");
  const project = getProject(projectId);
  if (!project) redirect("/teams");
  if (!isTeamAdmin(project.teamId, user.id)) redirect("/teams");

  let items: PlanItem[] = [];
  try {
    const parsed = JSON.parse(String(formData.get("items") ?? "[]"));
    if (Array.isArray(parsed)) {
      items = parsed
        .filter((x): x is PlanItem => !!x && typeof x.title === "string" && x.title.trim().length > 0)
        .slice(0, 10);
    }
  } catch {
    items = [];
  }

  const existing = new Set(getProjectTasks(projectId).map((t) => t.title.trim()));
  let added = 0;
  for (const item of items) {
    const title = item.title.trim().slice(0, 60);
    if (!title || existing.has(title)) continue;
    const difficulty = Math.max(1, Math.min(5, Math.round(Number(item.difficulty) || 3)));
    const urgency = Math.max(1, Math.min(5, Math.round(Number(item.urgency) || 3)));
    run(
      `INSERT INTO tasks (id, project_id, title, description, difficulty, urgency)
       VALUES (?, ?, ?, NULL, ?, ?)`,
      randomUUID(),
      projectId,
      title,
      difficulty,
      urgency
    );
    existing.add(title);
    added++;
  }

  redirect(`/projects/${projectId}?ok=${encodeURIComponent(`已加入 ${added} 个任务`)}`);
}
