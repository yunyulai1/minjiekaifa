"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** 子页面标签栏（下划线式）：base 为默认页地址（精确匹配才高亮），其余标签前缀匹配高亮 */
export default function TabNav({
  base,
  tabs,
}: {
  base: string;
  tabs: { href: string; label: string }[];
}) {
  const pathname = usePathname();

  return (
    <nav className="flex gap-6 border-b border-slate-200 dark:border-slate-800 print:hidden">
      {tabs.map((t) => {
        const active = t.href === base ? pathname === base : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`border-b-2 pb-2 text-sm font-medium transition ${
              active
                ? "border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400"
                : "border-transparent text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
