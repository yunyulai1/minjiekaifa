// 团队头像文件的落盘与清理（V19）。与用户头像（V16）同一套口径：
// 只在库里存文件名 + 版本号，图片本体放 data/team-avatars/。
import fs from "node:fs";
import path from "node:path";
import { get, run } from "@/db/db";

// 支持 TEAM_AVATAR_DIR 环境变量指向独立目录（自测时避免碰正式文件）
export const TEAM_AVATAR_DIR = process.env.TEAM_AVATAR_DIR
  ? path.resolve(process.env.TEAM_AVATAR_DIR)
  : path.join(process.cwd(), "data", "team-avatars");

/** 同一个团队只保留一张头像：先清掉其它扩展名的旧文件 */
function removeFilesOf(base: string) {
  for (const ext of [".png", ".jpg", ".jpeg", ".webp", ".gif"]) {
    try {
      fs.unlinkSync(base + ext);
    } catch {
      /* 不存在就算了 */
    }
  }
}

export function getTeamAvatarName(teamId: string): string | null {
  const row = get<{ avatarPath: string | null }>(
    "SELECT avatar_path AS avatarPath FROM teams WHERE id = ?",
    teamId
  );
  return row?.avatarPath ?? null;
}

/** 写入团队头像并更新 teams。ext 必须是白名单里的图片扩展名。 */
export function saveTeamAvatar(teamId: string, data: Buffer, ext: string): string {
  fs.mkdirSync(TEAM_AVATAR_DIR, { recursive: true });
  removeFilesOf(path.join(TEAM_AVATAR_DIR, `team-${teamId}`));
  const storedName = `team-${teamId}${ext}`;
  fs.writeFileSync(path.join(TEAM_AVATAR_DIR, storedName), data);
  run(
    "UPDATE teams SET avatar_path = ?, avatar_version = ? WHERE id = ?",
    storedName,
    String(Date.now()),
    teamId
  );
  return storedName;
}

/** 删除团队头像文件并清空列，回到首字色块 */
export function clearTeamAvatar(teamId: string) {
  const current = getTeamAvatarName(teamId);
  if (current) {
    try {
      fs.unlinkSync(path.join(TEAM_AVATAR_DIR, current));
    } catch {
      /* 文件可能已被手工删掉 */
    }
  }
  removeFilesOf(path.join(TEAM_AVATAR_DIR, `team-${teamId}`));
  run("UPDATE teams SET avatar_path = NULL, avatar_version = NULL WHERE id = ?", teamId);
}
