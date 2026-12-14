// 已读/未读写操作（Server Actions）
"use server";

import { revalidatePath } from "next/cache";
import { run } from "@/db/db";
import { getCurrentUser } from "./auth";
import { isTeamMember } from "./permissions";

/** 进入通知中心：把用户的通知查看时间刷到当前时刻（@提及/截止提醒全部变已读） */
export async function markNotificationsReadAction() {
  const user = await getCurrentUser();
  if (!user) return;
  run("UPDATE users SET notif_seen_at = datetime('now') WHERE id = ?", user.id);
  revalidatePath("/", "layout");
}

/** 进入团队聊天室：把该团队的消息已读时间刷到当前时刻（清侧边栏红点） */
export async function markTeamReadAction(teamId: string) {
  const user = await getCurrentUser();
  if (!user) return;
  if (!isTeamMember(teamId, user.id)) return;
  run(
    "UPDATE team_members SET last_read_at = datetime('now') WHERE team_id = ? AND user_id = ?",
    teamId,
    user.id
  );
  revalidatePath("/", "layout");
}
