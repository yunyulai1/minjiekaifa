import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { getCurrentUser } from "@/lib/auth";
import { getPhoto, GALLERY_DIR } from "@/lib/gallery";
import { isTeamMember } from "@/lib/permissions";

/** GET /api/gallery/[photoId]：返回团队相册里的一张原图（流式）。
 *  鉴权：登录 + 是该照片所属团队的成员（相册只在团队内部可见）。 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ photoId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return new Response("未登录", { status: 401 });

  const { photoId } = await params;
  const photo = getPhoto(photoId);
  if (!photo) return new Response("照片不存在", { status: 404 });
  if (!isTeamMember(photo.teamId, user.id)) {
    return new Response("无权访问", { status: 403 });
  }

  // 只允许 data/gallery 下的纯文件名
  if (
    photo.storedName.includes("/") ||
    photo.storedName.includes("\\") ||
    photo.storedName.includes("..")
  ) {
    return new Response("照片不存在", { status: 404 });
  }

  const filePath = path.join(GALLERY_DIR, photo.storedName);
  if (!existsSync(filePath)) return new Response("照片不存在", { status: 404 });

  const stream = createReadStream(filePath);
  const body = Readable.toWeb(stream) as unknown as ReadableStream;

  return new Response(body, {
    headers: {
      "Content-Type": photo.mime,
      "Content-Length": String(photo.size),
      // 图片内容按 id 不变（删除即 404），给一段私有缓存减少重复传输
      "Cache-Control": "private, max-age=600",
    },
  });
}
