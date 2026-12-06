import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { getCurrentUser } from "@/lib/auth";
import { getFileById } from "@/lib/queries";
import { getTeamRole, isTaskAssignee } from "@/lib/permissions";
import { INLINE_SAFE_MIME, mimeForExtension } from "@/lib/mime";

const UPLOAD_DIR = path.join(process.cwd(), "data", "uploads");

/** GET /api/files/[fileId]：下载文件（流式返回）。
 *  鉴权：登录 + 是文件所属项目团队的成员。 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ fileId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return new Response("未登录", { status: 401 });

  const { fileId } = await params;
  const file = getFileById(fileId);
  if (!file) return new Response("文件不存在", { status: 404 });
  const role = getTeamRole(file.projectTeamId, user.id);
  if (!role) return new Response("无权访问", { status: 403 });

  // 与看板任务隔离一致：组员只能下载公共文件、自己上传的文件、自己负责任务的交付物；
  // 管理员可以下载全团队文件。任务提交物都带 task_id，因此这里会拦住「下载别人的交付物」。
  if (
    role !== "admin" &&
    file.taskId &&
    file.uploaderId !== user.id &&
    !isTaskAssignee(file.taskId, user.id)
  ) {
    return new Response("无权访问该任务的文件", { status: 403 });
  }

  const fullPath = path.join(UPLOAD_DIR, file.storedName);
  if (!existsSync(fullPath)) {
    return new Response("文件已丢失", { status: 404 });
  }

  const stream = createReadStream(fullPath);
  const body = Readable.toWeb(stream) as unknown as ReadableStream;

  // MIME 以服务端按扩展名生成的为准（老数据回退到库里的 mime）；
  // 只对无害的栅格图片和 PDF 内联返回，其余一律 attachment，避免 SVG/HTML 等存储型 XSS。
  const mime =
    mimeForExtension(path.extname(file.storedName)) ??
    file.mime ??
    "application/octet-stream";
  const inline = INLINE_SAFE_MIME.has(mime);
  const disposition = `${inline ? "inline" : "attachment"}; filename="file"; filename*=UTF-8''${encodeURIComponent(
    file.name
  )}`;

  return new Response(body, {
    headers: {
      "Content-Type": mime,
      "Content-Length": String(file.size),
      "X-Content-Type-Options": "nosniff",
      // 即使有旧数据/边缘类型被浏览器当作文档打开，也禁止其中的脚本执行
      "Content-Security-Policy": "default-src 'none'; sandbox",
      // RFC 5987：中文文件名必须用 filename*=UTF-8'' 编码
      "Content-Disposition": disposition,
    },
  });
}
