// 上传文件的 MIME 白名单（服务端按扩展名生成，不信任客户端 File.type）
// 说明：
//  - .svg 不在白名单里：SVG 可以内嵌脚本，若被下载路由 inline 返回会形成存储型 XSS。
//  - 文件库下载只对「安全的内联类型」开放 inline，其余一律 attachment。

export const MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".json": "application/json",
  ".zip": "application/zip",
  ".rar": "application/vnd.rar",
  ".7z": "application/x-7z-compressed",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".js": "text/javascript",
  ".ts": "text/plain",
  ".py": "text/plain",
  ".java": "text/plain",
  ".c": "text/plain",
  ".cpp": "text/plain",
  ".html": "text/html",
  ".css": "text/css",
  ".sql": "text/plain",
};

/** 允许上传的扩展名（小写，含点） */
export const ALLOWED_UPLOAD_EXT = Object.keys(MIME_BY_EXT);

/** 可以在浏览器里安全内联展示的 MIME 类型（不含 SVG / HTML 等可执行类型） */
export const INLINE_SAFE_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
]);

/** 按扩展名取服务端认定的 MIME；不认识返回 null。
 *  Object.hasOwn 防止 constructor / __proto__ 之类的原型属性被当成白名单项。 */
export function mimeForExtension(ext: string): string | null {
  const key = ext.toLowerCase();
  return Object.hasOwn(MIME_BY_EXT, key) ? MIME_BY_EXT[key] : null;
}
