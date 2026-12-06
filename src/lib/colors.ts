// V9 界面优化：头像/标识按名字自动取色（同一人全站同色，代替之前全员蓝色）
// 类名全部静态出现，保证 Tailwind 扫描生成。
const AVATAR_CLASSES = [
  "bg-gradient-to-br from-blue-400 to-blue-600",
  "bg-gradient-to-br from-indigo-400 to-indigo-600",
  "bg-gradient-to-br from-violet-400 to-violet-600",
  "bg-gradient-to-br from-emerald-400 to-emerald-600",
  "bg-gradient-to-br from-amber-400 to-orange-500",
  "bg-gradient-to-br from-rose-400 to-rose-600",
  "bg-gradient-to-br from-cyan-400 to-cyan-600",
  "bg-gradient-to-br from-fuchsia-400 to-fuchsia-600",
] as const;

// 聊天室：发言人姓名文字色（浅色 600 / 深色 400），与头像同色系
const NAME_CLASSES = [
  "text-blue-600 dark:text-blue-400",
  "text-indigo-600 dark:text-indigo-400",
  "text-violet-600 dark:text-violet-400",
  "text-emerald-600 dark:text-emerald-400",
  "text-amber-600 dark:text-amber-400",
  "text-rose-600 dark:text-rose-400",
  "text-cyan-600 dark:text-cyan-400",
  "text-fuchsia-600 dark:text-fuchsia-400",
] as const;

// 聊天室：别人消息的气泡底色（浅色 50 淡彩 / 深色 900 半透明），与头像同色系
// 多人聊天时每人一种气泡底色，一眼分辨是谁在说
const BUBBLE_CLASSES = [
  "bg-blue-50 dark:bg-blue-900/30",
  "bg-indigo-50 dark:bg-indigo-900/30",
  "bg-violet-50 dark:bg-violet-900/30",
  "bg-emerald-50 dark:bg-emerald-900/30",
  "bg-amber-50 dark:bg-amber-900/30",
  "bg-rose-50 dark:bg-rose-900/30",
  "bg-cyan-50 dark:bg-cyan-900/30",
  "bg-fuchsia-50 dark:bg-fuchsia-900/30",
] as const;

/** 名字 → 稳定哈希（同一人全站取到同一组同色系类） */
function hashName(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return h;
}

/** 头像渐变背景 */
export function avatarClass(name: string): string {
  return AVATAR_CLASSES[hashName(name) % AVATAR_CLASSES.length];
}

/** 姓名文字色 */
export function nameClass(name: string): string {
  return NAME_CLASSES[hashName(name) % NAME_CLASSES.length];
}

/** 别人消息的气泡淡彩底色 */
export function bubbleClass(name: string): string {
  return BUBBLE_CLASSES[hashName(name) % BUBBLE_CLASSES.length];
}
