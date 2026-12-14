import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getMyTasks } from "@/lib/queries";
import {
  formatDate,
  localToday,
  dueState,
  STATUS_LABEL,
} from "@/lib/format";
import type { TaskStatus } from "@/db/types";

const STATUS_OPTIONS: Array<{ key: TaskStatus | "all"; label: string }> = [
  { key: "all", label: "全部" },
  { key: "todo", label: "待办" },
  { key: "doing", label: "进行中" },
  { key: "review", label: "待审核" },
  { key: "done", label: "已完成" },
];

/** 我的任务（V3）：跨团队跨项目汇总我负责的所有任务，按状态过滤 */
export default async function MyTasksPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await requireUser();
  const { status } = await searchParams;
  const tasks = getMyTasks(user.id);
  const todayStr = localToday();

  const filter: TaskStatus | "all" =
    status && ["todo", "doing", "review", "done"].includes(status)
      ? (status as TaskStatus)
      : "all";
  const shown = filter === "all" ? tasks : tasks.filter((t) => t.status === filter);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
          我的任务
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          跨所有团队与项目，共 {tasks.length} 项任务
        </p>
      </div>

      {/* 状态过滤标签（真实链接，可前进/后退） */}
      <nav className="flex gap-2">
        {STATUS_OPTIONS.map((o) => {
          const active = filter === o.key;
          const href =
            o.key === "all" ? "/my-tasks" : `/my-tasks?status=${o.key}`;
          return (
            <Link
              key={o.key}
              href={href}
              className={`rounded-full px-3 py-1.5 text-sm transition ${
                active
                  ? "bg-gradient-to-r from-blue-600 to-indigo-600 font-medium text-white shadow-card"
                  : "border border-slate-200 bg-white text-slate-600 shadow-card hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-700 dark:hover:text-indigo-300"
              }`}
            >
              {o.label}
              <span className="ml-1 text-xs opacity-70">
                {o.key === "all"
                  ? tasks.length
                  : tasks.filter((t) => t.status === o.key).length}
              </span>
            </Link>
          );
        })}
      </nav>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-400 dark:border-slate-700 dark:bg-slate-900">
          {tasks.length === 0
            ? "你还没有被分配任务，去项目看板看看吧"
            : "这个状态下没有任务"}
        </p>
      ) : (
        <ul className="space-y-3">
          {shown.map((t) => {
            const overdue = dueState(t.dueDate, t.status === "done" || t.status === "review");
            const coAssignees = t.assignees.filter((a) => a.id !== user.id);
            return (
              <li
                key={t.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-card-hover dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                      {t.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                      <Link
                        href={`/projects/${t.projectId}`}
                        className="text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {t.projectName}
                      </Link>
                      {" · "}
                      {t.teamName}
                      {coAssignees.length > 0 && (
                        <span> · 搭档：{coAssignees.map((a) => a.name).join("、")}</span>
                      )}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
                      t.status === "done"
                        ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400"
                        : t.status === "review"
                          ? "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
                          : t.status === "doing"
                            ? "bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400"
                            : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {STATUS_LABEL[t.status]}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  {/* 星级/难度/紧急度是管理员信息，组员端不展示 */}
                  <span>
                    截止 {formatDate(t.dueDate)}
                    {overdue !== null ? (
                      <span className="ml-1 font-medium text-red-500">
                        已逾期 {overdue} 天
                      </span>
                    ) : t.status !== "done" && t.status !== "review" && t.dueDate === todayStr ? (
                      <span className="ml-1 font-medium text-red-500">今日截止</span>
                    ) : null}
                  </span>
                  <Link
                    href={`/projects/${t.projectId}`}
                    className="ml-auto font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    去处理 →
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
