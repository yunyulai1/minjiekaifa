import Icon, { type IconName } from "@/components/Icon";

/** 文件类型图标（SVG 线性图标，替代旧版 emoji 图标）
 *  根据扩展名返回对应的图标与配色。 */
type FileTypeMeta = { icon: IconName; className: string };

function metaOf(name: string): FileTypeMeta {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  if (["pdf"].includes(ext)) return { icon: "file", className: "text-rose-500" };
  if (["doc", "docx"].includes(ext)) return { icon: "file", className: "text-blue-500" };
  if (["xls", "xlsx", "csv"].includes(ext))
    return { icon: "file", className: "text-emerald-500" };
  if (["ppt", "pptx"].includes(ext)) return { icon: "file", className: "text-orange-500" };
  if (["zip", "rar", "7z"].includes(ext))
    return { icon: "archive", className: "text-violet-500" };
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"].includes(ext))
    return { icon: "image", className: "text-emerald-500" };
  if (["mp4", "mov", "avi", "mkv", "webm"].includes(ext))
    return { icon: "video", className: "text-fuchsia-500" };
  if (["txt", "md"].includes(ext)) return { icon: "file", className: "text-slate-500" };
  if (["js", "ts", "tsx", "jsx", "py", "java", "c", "cpp", "html", "css", "sql", "json"].includes(ext))
    return { icon: "code", className: "text-sky-500" };
  return { icon: "file", className: "text-slate-400" };
}

export default function FileTypeIcon({
  name,
  className = "h-4 w-4",
}: {
  name: string;
  className?: string;
}) {
  const meta = metaOf(name);
  return <Icon name={meta.icon} className={`${className} ${meta.className}`} />;
}
