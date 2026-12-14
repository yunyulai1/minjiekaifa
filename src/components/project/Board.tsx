import type { TaskWithLinks, CommentWithUser, TaskStatus, TaskFeedItem, SubmissionWithMeta } from "@/db/types";
import TaskCard from "./TaskCard";

/** 每列的状态配色（V17 第二波：列头带色、计数胶囊改用状态色、列底比页面略深让卡片浮起来） */
const COLUMNS: Array<{
  key: TaskStatus;
  label: string;
  color: string;
  dot: string;
  head: string;
  chip: string;
}> = [
  {
    key: "todo",
    label: "待办",
    color: "border-t-slate-300 dark:border-t-slate-600",
    dot: "bg-slate-400 dark:bg-slate-500",
    head: "bg-slate-200/60 dark:bg-slate-700/40",
    chip: "bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-600",
  },
  {
    key: "doing",
    label: "进行中",
    color: "border-t-blue-500",
    dot: "bg-gradient-to-br from-blue-500 to-indigo-500",
    head: "bg-blue-100/70 dark:bg-blue-500/10",
    chip: "bg-blue-100 text-blue-700 ring-1 ring-blue-200 dark:bg-blue-500/20 dark:text-blue-200 dark:ring-blue-500/30",
  },
  {
    key: "review",
    label: "待审核",
    color: "border-t-amber-500",
    dot: "bg-gradient-to-br from-amber-500 to-orange-500",
    head: "bg-amber-100/70 dark:bg-amber-500/10",
    chip: "bg-amber-100 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/20 dark:text-amber-200 dark:ring-amber-500/30",
  },
  {
    key: "done",
    label: "已完成",
    color: "border-t-emerald-500",
    dot: "bg-emerald-500",
    head: "bg-emerald-100/70 dark:bg-emerald-500/10",
    chip: "bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-200 dark:ring-emerald-500/30",
  },
];

/** 四列看板（V10 加「待审核」列）。任务列表已由查询层按角色过滤：
 *  管理员看到全部，组员只看到自己负责的任务。 */
export default function Board({
  tasks,
  comments,
  chatMessages,
  submissions,
  isAdmin,
  members,
  prereqTasks,
  hasFocusedTask = false,
}: {
  tasks: TaskWithLinks[];
  comments: CommentWithUser[];
  chatMessages: TaskFeedItem[];
  submissions: SubmissionWithMeta[];
  isAdmin: boolean;
  members: Array<{ id: string; name: string }>;
  prereqTasks: Array<{ id: string; title: string; status: TaskStatus }>;
  hasFocusedTask?: boolean;
}) {
  const tasksByStatus = (status: TaskStatus) =>
    tasks.filter((t) => t.status === status);
  const commentsByTask = (taskId: string) =>
    comments.filter((c) => c.taskId === taskId);
  const chatByTask = (taskId: string) =>
    chatMessages.filter((c) => c.taskId === taskId);
  const submissionsByTask = (taskId: string) =>
    submissions.filter((s) => s.taskId === taskId);

  return (
    <section>
      <h2 className="mb-3 text-base font-semibold text-slate-800 dark:text-slate-100">任务看板</h2>
      {!isAdmin && tasks.length === 0 && !hasFocusedTask && (
        <p className="mb-3 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-sm text-slate-400 dark:border-slate-700 dark:bg-slate-900">
          你还没有被分配任务，等待管理员派发
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => (
          <div
            key={col.key}
            className={`rounded-2xl border border-slate-200/80 border-t-4 bg-slate-100/50 p-2.5 shadow-card dark:border-slate-800 dark:bg-slate-900/40 ${col.color}`}
          >
            <div className={`mb-2.5 flex items-center justify-between rounded-xl px-2 py-1.5 ${col.head}`}>
              <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-100">
                <span className={`h-2 w-2 rounded-full ${col.dot}`} />
                {col.label}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${col.chip}`}>
                {tasksByStatus(col.key).length}
              </span>
            </div>
            <div className="space-y-2.5">
              {tasksByStatus(col.key).map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  comments={commentsByTask(task.id)}
                  chatMessages={chatByTask(task.id)}
                  submissions={submissionsByTask(task.id)}
                  isAdmin={isAdmin}
                  members={members}
                  prereqTasks={prereqTasks}
                />
              ))}
              {tasksByStatus(col.key).length === 0 && (
                <p className="rounded-xl border border-dashed border-slate-300/80 bg-white/60 py-7 text-center text-xs text-slate-400 dark:border-slate-700 dark:bg-slate-800/30 dark:text-slate-500">
                  这一列还空着
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
