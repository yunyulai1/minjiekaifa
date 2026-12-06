import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { getCurrentUser } from "@/lib/auth";
import { AVATAR_DIR } from "@/lib/avatarStore";
import { get } from "@/db/db";

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

/** 1×1 透明 PNG：没头像时返回它，而不是 404。
 *  原因：空 src 或 404 会让浏览器把「裂开的图片」占位图标画在头像位上，
 *  再叠上首字色块，看起来就是个坏掉的头像。返回一张 200 的透明图，
 *  头像层的 <img> 会被拉伸成全透明，底下的首字色块自然露出来，
 *  即使前端 JS 还没加载完也一样好看。 */
const TRANSPARENT_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

function emptyAvatar(req: Request, version: string | null): Response {
  const etag = `"empty-${version ?? "0"}"`;
  if (req.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { ETag: etag } });
  }
  return new Response(TRANSPARENT_PNG, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-cache",
      ETag: etag,
    },
  });
}

/** GET /api/avatar/[userId]：返回用户头像。
 *  鉴权：需登录（同一套后台，头像不算敏感数据，但不给游客爬）。
 *  没设置头像返回 1×1 透明 PNG（200），前端头像层直接透出首字色块。
 *  缓存：no-cache + ETag（avatar_version），换头像立即生效又不重复传图。 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return new Response("未登录", { status: 401 });

  const { userId } = await params;
  // 头像只对本人或「同团队的人」开放，禁止跨团队按 userId 枚举头像（IDOR）
  if (user.id !== userId) {
    const sharesTeam = get<{ ok: number }>(
      `SELECT 1 AS ok
       FROM team_members a
       JOIN team_members b ON b.team_id = a.team_id
       WHERE a.user_id = ? AND b.user_id = ?
       LIMIT 1`,
      user.id,
      userId
    );
    if (!sharesTeam) return new Response("无权访问", { status: 403 });
  }

  const row = get<{ avatarPath: string | null; avatarVersion: string | null }>(
    `SELECT avatar_path AS avatarPath, avatar_version AS avatarVersion
     FROM users WHERE id = ?`,
    userId
  );
  const storedName = row?.avatarPath;
  if (!storedName) return emptyAvatar(req, row?.avatarVersion ?? null);

  // 只允许 data/avatars 下的纯文件名，挡住 ../ 之类
  if (storedName.includes("/") || storedName.includes("\\") || storedName.includes("..")) {
    return emptyAvatar(req, row?.avatarVersion ?? null);
  }

  const filePath = path.join(AVATAR_DIR, storedName);
  if (!existsSync(filePath)) return emptyAvatar(req, row?.avatarVersion ?? null);

  const etag = `"${row.avatarVersion ?? "0"}"`;
  if (req.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { ETag: etag } });
  }

  const ext = path.extname(storedName).toLowerCase();
  const body = Readable.toWeb(createReadStream(filePath)) as unknown as ReadableStream;

  return new Response(body, {
    headers: {
      "Content-Type": Object.hasOwn(MIME, ext)
        ? MIME[ext]
        : "application/octet-stream",
      "Cache-Control": "private, no-cache",
      ETag: etag,
    },
  });
}
