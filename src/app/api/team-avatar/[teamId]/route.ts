import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { getCurrentUser } from "@/lib/auth";
import { TEAM_AVATAR_DIR } from "@/lib/teamAvatarStore";
import { isTeamMember } from "@/lib/permissions";
import { get } from "@/db/db";

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

/** 1×1 透明 PNG：团队没设头像时返回它（原因同用户头像：404 会让浏览器
 *  画出「裂开的图片」，和底下的首字色块叠成一个坏头像）。 */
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

/** GET /api/team-avatar/[teamId]：返回团队头像（V19）。
 *  鉴权：要登录，且必须是这个团队的成员（和团队内其它内容一个口径）。
 *  没设置头像 → 200 + 1×1 透明 PNG；缓存 no-cache + ETag（avatar_version），
 *  换了头像立即生效，没换就不重复传图。 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ teamId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return new Response("未登录", { status: 401 });

  const { teamId } = await params;
  if (!isTeamMember(teamId, user.id)) return new Response("无权访问", { status: 403 });

  const row = get<{ avatarPath: string | null; avatarVersion: string | null }>(
    `SELECT avatar_path AS avatarPath, avatar_version AS avatarVersion
     FROM teams WHERE id = ?`,
    teamId
  );
  const storedName = row?.avatarPath;
  if (!storedName) return emptyAvatar(req, row?.avatarVersion ?? null);

  // 只允许 data/team-avatars 下的纯文件名，挡住 ../ 之类
  if (storedName.includes("/") || storedName.includes("\\") || storedName.includes("..")) {
    return emptyAvatar(req, row?.avatarVersion ?? null);
  }

  const filePath = path.join(TEAM_AVATAR_DIR, storedName);
  if (!existsSync(filePath)) return emptyAvatar(req, row?.avatarVersion ?? null);

  const etag = `"${row.avatarVersion ?? "0"}"`;
  if (req.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { ETag: etag } });
  }

  const ext = path.extname(storedName).toLowerCase();
  const body = Readable.toWeb(createReadStream(filePath)) as unknown as ReadableStream;

  return new Response(body, {
    headers: {
      "Content-Type": MIME[ext] ?? "application/octet-stream",
      "Cache-Control": "private, no-cache",
      ETag: etag,
    },
  });
}
