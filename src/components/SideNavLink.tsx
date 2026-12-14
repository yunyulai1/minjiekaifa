"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Icon, { type IconName } from "./Icon";

/** 侧边栏导航项（客户端组件）：用当前路径判断激活态。
 *  exact：精确匹配（/teams 不被 /teams/xxx 干扰）；默认前缀匹配。
 *  V9：emoji 换成统一 SVG 图标，激活态加渐变底 + 左侧渐变竖条。 */
export default function SideNavLink({
  href,
  icon,
  label,
  exact = false,
  small = false,
  badge = 0,
}: {
  href: string;
  icon?: IconName;
  label: string;
  exact?: boolean;
  small?: boolean;
  /** 未读数字小红点（V5 通知/聊天未读） */
  badge?: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const active = exact
    ? pathname === href
    : pathname === href || pathname.startsWith(href + "/");

  return (
    <Link
      href={href}
      // 即使点击的是当前页，也刷新一次共享布局，保证侧边栏/铃铛是最新数据
      onClick={() => {
        if (pathname === href) router.refresh();
      }}
      className={`relative block truncate rounded-lg transition ${
        small ? "px-2 py-1 text-xs" : "px-2 py-1.5 text-sm"
      } ${
        active
          ? "bg-white font-medium text-blue-700 shadow-card dark:bg-blue-500/15 dark:text-blue-200 dark:shadow-none"
          : "text-slate-600 hover:bg-white/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
      }`}
    >
      {active && (
        <span className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-gradient-to-b from-blue-500 to-indigo-500" />
      )}
      {icon && <Icon name={icon} className={`mr-1.5 inline-block h-4 w-4 align-[-2px]`} />}
      {label}
      {badge > 0 && (
        <span className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 align-middle text-[10px] font-bold leading-none text-white shadow-sm">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </Link>
  );
}
