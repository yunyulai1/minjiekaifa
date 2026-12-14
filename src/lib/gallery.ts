// 团队相册（V18）：写入/读取照片记录。
// 注意：本文件是普通模块（不加 "use server"），页面、Server Action、图片路由共用。
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { all, get, run } from "@/db/db";

/** 照片存放目录（可用 GALLERY_DIR 环境变量覆盖，方便测试） */
export const GALLERY_DIR =
  process.env.GALLERY_DIR ?? path.join(process.cwd(), "data", "gallery");

const MAX_SIZE = 10 * 1024 * 1024; // 单张 10MB
const MAX_PER_BATCH = 9; // 一次最多 9 张
const ALLOWED = new Map([
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".gif", "image/gif"],
]);

export interface TeamPhoto {
  id: string;
  teamId: string;
  uploaderId: string;
  uploaderName: string;
  caption: string | null;
  storedName: string;
  mime: string;
  size: number;
  createdAt: string;
}

/** 某团队的全部照片（新→旧） */
export function listTeamPhotos(teamId: string): TeamPhoto[] {
  return all<TeamPhoto>(
    `SELECT p.id, p.team_id AS teamId, p.uploader_id AS uploaderId,
            u.name AS uploaderName, p.caption, p.stored_name AS storedName,
            p.mime, p.size, p.created_at AS createdAt
       FROM team_photos p
       JOIN users u ON u.id = p.uploader_id
      WHERE p.team_id = ?
      ORDER BY p.created_at DESC`,
    teamId
  );
}

export function getPhoto(id: string): TeamPhoto | undefined {
  return get<TeamPhoto>(
    `SELECT p.id, p.team_id AS teamId, p.uploader_id AS uploaderId,
            u.name AS uploaderName, p.caption, p.stored_name AS storedName,
            p.mime, p.size, p.created_at AS createdAt
       FROM team_photos p
       JOIN users u ON u.id = p.uploader_id
      WHERE p.id = ?`,
    id
  );
}

/** 保存一批照片：返回成功数与逐条错误信息，调用方负责权限与跳转 */
export async function saveTeamPhotos(opts: {
  teamId: string;
  userId: string;
  caption: string | null;
  files: File[];
}): Promise<{ saved: number; errors: string[] }> {
  const { teamId, userId, caption, files } = opts;
  fs.mkdirSync(GALLERY_DIR, { recursive: true });

  const errors: string[] = [];
  let saved = 0;

  if (files.length === 0) errors.push("请选择要上传的照片");

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (i >= MAX_PER_BATCH) {
      // 逐张记录未上传的文件，保证「N 张没成功」与实际失败张数一致
      errors.push(`${file.name}：一次最多上传 ${MAX_PER_BATCH} 张，本次未上传`);
      continue;
    }
    if (file.size === 0) {
      errors.push(`${file.name}：空文件`);
      continue;
    }
    if (file.size > MAX_SIZE) {
      errors.push(`${file.name}：超过 10MB`);
      continue;
    }
    const ext = path.extname(file.name).toLowerCase();
    const mime = ALLOWED.get(ext);
    if (!mime) {
      errors.push(`${file.name}：只支持 JPG / PNG / WebP / GIF`);
      continue;
    }

    // 磁盘名一律用 UUID，不信任用户给的文件名
    const storedName = `${randomUUID()}${ext}`;
    fs.writeFileSync(path.join(GALLERY_DIR, storedName), Buffer.from(await file.arrayBuffer()));

    run(
      `INSERT INTO team_photos (id, team_id, uploader_id, caption, stored_name, mime, size)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      randomUUID(),
      teamId,
      userId,
      caption,
      storedName,
      mime,
      file.size
    );
    saved += 1;
  }

  return { saved, errors };
}

/** 删除一张照片（同时删磁盘文件；文件缺失不影响删记录） */
export function removePhoto(photo: TeamPhoto): void {
  try {
    fs.unlinkSync(path.join(GALLERY_DIR, photo.storedName));
  } catch {
    /* 忽略 */
  }
  run("DELETE FROM team_photos WHERE id = ?", photo.id);
}
