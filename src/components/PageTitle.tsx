"use client";

import { usePathname } from "next/navigation";

/** 顶栏标题：按当前路径映射出所属区块名（客户端组件） */
const TITLES: Array<[RegExp, string]> = [
  [/^\/dashboard$/, "工作台"],
  [/^\/my-tasks$/, "我的任务"],
  [/^\/files$/, "文件库"],
  [/^\/notifications$/, "通知中心"],
  [/^\/teams$/, "我的团队"],
  [/^\/calendar$/, "日历"],
  [/^\/teams\/new$/, "创建团队"],
  [/^\/teams\/[^/]+\/discussion/, "聊天室"],
  [/^\/teams\/[^/]+\/members/, "团队成员"],
  [/^\/teams\/[^/]+\/gallery/, "团队相册"],
  [/^\/teams\/[^/]+$/, "团队项目"],
  [/^\/projects\/[^/]+\/progress/, "进度概览"],
  [/^\/projects\/[^/]+\/report/, "项目周报"],
  [/^\/projects\/[^/]+\/files/, "文件库"],
  [/^\/projects\/[^/]+$/, "任务看板"],
];

export default function PageTitle() {
  const pathname = usePathname();
  const title = TITLES.find(([re]) => re.test(pathname))?.[1] ?? "你说的队";
  return (
    <h1 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
      {title}
    </h1>
  );
}
