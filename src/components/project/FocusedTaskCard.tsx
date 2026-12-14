import Link from "next/link";
import { formatDate, STATUS_LABEL } from "@/lib/format";
import UserAvatar from "@/components/UserAvatar";
import Icon from "@/components/Icon";
import type { TaskWithLinks } from "@/db/types";

/** 从聊天室任务链接跳过来的定向任务视图（只读）：
 *  被 @ 来协助的组员即使不是任务负责人，也能看到任务完整要求，
 *  不会再落到空的看板里。 */
export default function FocusedTaskCard({
  task,
  projectId,
}: {
  task: TaskWithLinks;
  projectId: string;
}) {
  return (
    <section
      id={`task-${task.id}`}
      className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-card dark:border-indigo-900/60 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            来自聊天室分享的任务
          </p>
          <h2 className="mt-1 break-words text-lg font-semibold text-slate-800 dark:text-slate-100">
            {task.title}
          </h2>
        </div>
        <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {STATUS_LABEL[task.status] ?? task.status}
        </span>
      </div>

      {task.description ? (
        <p className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
          {task.description}
        </p>
      ) : (
        <p className="mt-3 text-sm text-slate-400 dark:text-slate-500">这个任务没有填写详细要求</p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
        {task.assignees.length > 0 ? (
          <span className="flex items-center gap-1">
            <span className="flex -space-x-1.5">
              {task.assignees.map((a) => (
                <UserAvatar
                  key={a.id}
                  userId={a.id}
                  name={a.name}
                  size={20}
                  className="border border-white dark:border-slate-800"
                />
              ))}
            </span>
            负责人：{task.assignees.map((a) => a.name).join("、")}
          </span>
        ) : (
          <span>未指派</span>
        )}
        {task.dueDate && <span>截止 {formatDate(task.dueDate)}</span>}
      </div>

      {task.prerequisites.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {task.prerequisites.map((p) => (
            <span
              key={p.id}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                p.status === "done"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                  : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
              }`}
            >
              {p.status === "done" ? (
                <Icon name="check" className="h-3 w-3" />
              ) : (
                <Icon name="clock" className="h-3 w-3" />
              )}
              前置：{p.title}
            </span>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
        <Link
          href={`/projects/${projectId}`}
          className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-600 transition hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:text-slate-300"
        >
          查看完整看板
        </Link>
        <span className="text-slate-400 dark:text-slate-500">
          你没有被分配到这个任务，此页为只读视图
        </span>
      </div>
    </section>
  );
}
