// 小工具：日期格式化、邀请码生成等
// 时区约定：数据库统一存 UTC（SQLite datetime('now')），显示层转换为本地时间。
// 纯日期字段（due_date 等 YYYY-MM-DD）不做时区转换，字符串直用。

/** 生成 8 位邀请码（大写字母 + 数字，去掉易混淆字符） */
export function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

/** 本地日期 YYYY-MM-DD。
 *  不能用 toISOString().slice(0,10)：那是 UTC 日期，东八区每天 0~8 点会差一天。 */
export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 本地日期加天数（输入输出均为 YYYY-MM-DD，按本地零点解析） */
export function addDaysToDate(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** 把 YYYY-MM-DD 或 SQLite UTC datetime 显示为 2026/09/16 格式。
 *  - 纯日期字符串：直接转斜杠，不走 Date（避免按 UTC 解析产生偏移）
 *  - datetime 字符串（"YYYY-MM-DD HH:MM:SS"，UTC）：按 UTC 解析后转本地日期 */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.replace(/-/g, "/");
  const d = new Date(value.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return value;
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

/** 把 SQLite UTC datetime 显示为本地时间 2026/10/19 15:30 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return value;
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

/* ---------------- V8：聊天室时间分组 ---------------- */

/** SQLite UTC datetime → 本地日期 YYYY-MM-DD（消息按天分组的键） */
export function localDateKey(createdAt: string): string {
  const d = new Date(createdAt.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return createdAt.slice(0, 10);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** SQLite UTC datetime → 本地时:分（组内时间，如 15:30） */
export function formatClock(createdAt: string): string {
  const d = new Date(createdAt.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return createdAt;
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const WEEK_LABELS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

/** 消息时间分组标签：今天 / 昨天 / M月D日 周X。
 *  todayKey 由调用方传（服务端/客户端各自取本地日期，便于测试固定基准） */
export function chatGroupLabel(createdAt: string, todayKey: string): string {
  const key = localDateKey(createdAt);
  if (key === todayKey) return "今天";
  if (key === addDaysToDate(todayKey, -1)) return "昨天";
  const d = new Date(createdAt.replace(" ", "T") + "Z");
  return `${d.getMonth() + 1}月${d.getDate()}日 ${WEEK_LABELS[d.getDay()]}`;
}

/** 任务逾期状态：null=正常；数字=已逾期天数（本地日期比较） */
export function dueState(dueDate: string | null, done: boolean): number | null {
  if (!dueDate || done) return null;
  const today = localToday();
  if (dueDate >= today) return null;
  const days = Math.floor((Date.parse(today) - Date.parse(dueDate)) / 86400000);
  return days;
}

/** 任务状态的中文标签 */
export const STATUS_LABEL: Record<string, string> = {
  todo: "待办",
  doing: "进行中",
  review: "待审核",
  done: "已完成",
};

/** V10：提交轮次的审核状态标签 */
export const SUBMISSION_STATUS_LABEL: Record<string, string> = {
  pending: "待审核",
  approved: "已通过",
  rejected: "已打回",
  superseded: "已被新版本取代",
};

/** 任务优先级的中文标签（V2 起 UI 不再使用，保留兼容旧代码） */
export const PRIORITY_LABEL: Record<string, string> = {
  low: "低",
  medium: "中",
  high: "高",
};

/* ---------------- 文件库展示工具 ---------------- */

/** 文件大小展示：B / KB / MB */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const FILE_ICONS: Array<[string[], string]> = [
  [["pdf"], "📕"],
  [["doc", "docx"], "📘"],
  [["xls", "xlsx", "csv"], "📊"],
  [["ppt", "pptx"], "📙"],
  [["zip", "rar", "7z"], "📦"],
  [["png", "jpg", "jpeg", "gif", "webp", "svg"], "🖼️"],
  [["mp4", "mov"], "🎬"],
  [["txt", "md"], "📝"],
  [["js", "ts", "py", "java", "c", "cpp", "html", "css", "sql", "json"], "💻"],
];

/** 按扩展名返回文件图标（纯展示层，一眼识别文件类型） */
export function fileIcon(name: string): string {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  for (const [exts, icon] of FILE_ICONS) if (exts.includes(ext)) return icon;
  return "📄";
}

/** 同名文件自动改名：已存在 → xxx(1).ext、(2)、(3)…
 *  大小写不敏感；纯函数便于测试 */
export function uniqueFileName(existingNames: string[], name: string): string {
  const lower = new Set(existingNames.map((n) => n.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let i = 1; ; i++) {
    const candidate = `${base}(${i})${ext}`;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
}
