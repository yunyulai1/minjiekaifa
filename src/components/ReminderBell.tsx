import Link from "next/link";
import { getUnreadCounts } from "@/lib/queries";
import Icon from "./Icon";

/** 通知铃铛（服务端组件，点击进入 /notifications 通知中心）：
 *  红点 = 未读 @提及 + 未读截止提醒 + 各团队未读消息的总和
 *  V9：emoji 换成 SVG 图标 */
export default function ReminderBell({ userId }: { userId: string }) {
  const { total } = getUnreadCounts(userId);

  return (
    <Link
      href="/notifications"
      title="通知中心"
      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 shadow-card transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400 dark:hover:border-indigo-500/60 dark:hover:text-indigo-300"
    >
      <span className="relative">
        <Icon name="bell" className="h-4 w-4" />
        {total > 0 && (
          <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white shadow-card">
            {total > 99 ? "99+" : total}
          </span>
        )}
      </span>
    </Link>
  );
}
