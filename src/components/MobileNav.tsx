"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** 移动端顶栏导航（V17）：窄屏没有侧边栏，用它替代。
 *  之前是五个平铺文字链接，看不出当前在哪；现在加选中色 + 底部短横线。 */
const ITEMS = [
  { href: "/dashboard", label: "工作台" },
  { href: "/my-tasks", label: "我的任务" },
  { href: "/files", label: "文件库" },
  { href: "/notifications", label: "通知" },
  { href: "/calendar", label: "日历" },
  { href: "/teams", label: "我的团队" },
];

export default function MobileNav() {
  const pathname = usePathname();

  return (
    <div className="relative min-w-0">
      <nav
        aria-label="移动端导航"
        className="flex items-center gap-3 overflow-x-auto whitespace-nowrap py-2 pr-4 text-sm font-medium [scrollbar-width:thin] md:hidden"
      >
        {ITEMS.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative shrink-0 py-1 transition ${
                active
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              {item.label}
              {active && (
                <span className="absolute inset-x-0 -bottom-1 h-0.5 rounded-full bg-gradient-to-r from-blue-500 to-indigo-500" />
              )}
            </Link>
          );
        })}
      </nav>
      {/* 横向滚动渐隐提示：屏幕更窄时提示右边还有导航项 */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-5 bg-gradient-to-l from-white to-transparent dark:from-slate-900 md:hidden"
      />
    </div>
  );
}
