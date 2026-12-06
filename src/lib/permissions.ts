// 权限校验：管理员 / 组员 / 任务负责人的角色判断
// 所有写操作的权限收敛到这里，页面渲染和 Server Actions 共用同一套判断
import { get } from "@/db/db";
import type { Role } from "@/db/types";

/** 用户在团队中的角色；非成员返回 null */
export function getTeamRole(teamId: string, userId: string): Role | null {
  const row = get<{ role: Role }>(
    "SELECT role FROM team_members WHERE team_id = ? AND user_id = ?",
    teamId,
    userId
  );
  return row?.role ?? null;
}

export function isTeamMember(teamId: string, userId: string): boolean {
  return getTeamRole(teamId, userId) !== null;
}

export function isTeamAdmin(teamId: string, userId: string): boolean {
  return getTeamRole(teamId, userId) === "admin";
}

/** 用户是否是该任务的负责人之一（多负责人） */
export function isTaskAssignee(taskId: string, userId: string): boolean {
  return (
    get<{ id: string }>(
      "SELECT id FROM task_assignees WHERE task_id = ? AND user_id = ?",
      taskId,
      userId
    ) !== undefined
  );
}
