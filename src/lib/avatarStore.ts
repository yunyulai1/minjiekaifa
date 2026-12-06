// 头像文件的落盘与清理（V16）。纯函数，不依赖请求上下文，
// 方便 profileActions 与自测脚本复用。
import fs from "node:fs";
import path from "node:path";
import { all, get, run } from "@/db/db";

// 支持 AVATAR_DIR 环境变量指向独立目录（自测时避免碰正式头像文件）
export const AVATAR_DIR = process.env.AVATAR_DIR
  ? path.resolve(process.env.AVATAR_DIR)
  : path.join(process.cwd(), "data", "avatars");

/** 同一用户只保留一张头像：先清掉其它扩展名的旧文件 */
function removeFilesOf(base: string) {
  for (const ext of [".png", ".jpg", ".jpeg", ".webp", ".gif"]) {
    try {
      fs.unlinkSync(base + ext);
    } catch {
      /* 不存在就算了 */
    }
  }
}

export function getAvatarName(userId: string): string | null {
  const row = get<{ avatarPath: string | null }>(
    "SELECT avatar_path AS avatarPath FROM users WHERE id = ?",
    userId
  );
  return row?.avatarPath ?? null;
}

const ALLOWED_AVATAR_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);

/** 写入头像并更新 users。ext 必须是白名单里的图片扩展名。 */
export function saveAvatar(userId: string, data: Buffer, ext: string): string {
  if (!ALLOWED_AVATAR_EXT.has(ext)) {
    throw new Error("unsupported avatar extension");
  }
  fs.mkdirSync(AVATAR_DIR, { recursive: true });
  removeFilesOf(path.join(AVATAR_DIR, userId));
  const storedName = `${userId}${ext}`;
  fs.writeFileSync(path.join(AVATAR_DIR, storedName), data);
  run(
    "UPDATE users SET avatar_path = ?, avatar_version = ? WHERE id = ?",
    storedName,
    String(Date.now()),
    userId
  );
  return storedName;
}

/** 删除头像文件并清空列，回到首字色块 */
export function clearAvatar(userId: string) {
  const current = getAvatarName(userId);
  if (current) {
    try {
      fs.unlinkSync(path.join(AVATAR_DIR, current));
    } catch {
      /* 文件可能已被手工删掉 */
    }
  }
  removeFilesOf(path.join(AVATAR_DIR, userId));
  run("UPDATE users SET avatar_path = NULL, avatar_version = NULL WHERE id = ?", userId);
}

/** 自测/排查用：列出某用户的头像记录 */
export function listAvatarRows(): Array<{ id: string; avatarPath: string | null }> {
  return all<{ id: string; avatarPath: string | null }>(
    "SELECT id, avatar_path AS avatarPath FROM users"
  );
}
