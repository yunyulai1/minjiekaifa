import { updateTaskAction } from "@/lib/actions";
import type { TaskWithLinks, TaskStatus } from "@/db/types";

/** 任务编辑面板：仅管理员可见，<details> 折叠（零客户端 JS）。
 *  可改：标题/描述/负责人（多选）/难度星级/紧急度星级/截止日期/前置任务（多选，V7）。 */
export default function TaskEditForm({
  task,
  members,
  prereqTasks,
}: {
  task: TaskWithLinks;
  members: Array<{ id: string; name: string }>;
  prereqTasks: Array<{ id: string; title: string; status: TaskStatus }>;
}) {
  const starOptions = [1, 2, 3, 4, 5].map((n) => (
    <option key={n} value={n}>
      {"★".repeat(n) + "☆".repeat(5 - n)}
    </option>
  ));

  return (
    <details className="mt-3 border-t border-slate-100 pt-2 dark:border-slate-700">
      <summary className="cursor-pointer text-xs text-slate-400 hover:text-blue-600 dark:text-slate-500">
        编辑任务
      </summary>
      <form action={updateTaskAction} className="mt-2 grid gap-2">
        <input type="hidden" name="taskId" value={task.id} />
        <input
          name="title"
          required
          defaultValue={task.title}
          placeholder="任务标题（必填）"
          className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100"
        />
        <input
          name="description"
          defaultValue={task.description ?? ""}
          placeholder="描述（可选）"
          className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100"
        />
        <fieldset className="rounded-lg border border-slate-200 px-2 py-1 dark:border-slate-600">
          <legend className="px-1 text-[10px] text-slate-400">负责人（可多选）</legend>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5">
            {members.map((m) => (
              <label key={m.id} className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  name="assigneeIds"
                  value={m.id}
                  defaultChecked={task.assignees.some((a) => a.id === m.id)}
                />
                {m.name}
              </label>
            ))}
          </div>
        </fieldset>
        {(() => {
          const others = prereqTasks.filter((t) => t.id !== task.id);
          return others.length > 0 ? (
            <fieldset className="rounded-lg border border-slate-200 px-2 py-1 dark:border-slate-600">
              <legend className="px-1 text-[10px] text-slate-400">
                前置任务（可多选，全部完成后本任务才能完成）
              </legend>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                {others.map((t) => (
                  <label key={t.id} className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      name="prereqIds"
                      value={t.id}
                      defaultChecked={task.prerequisites.some((p) => p.id === t.id)}
                    />
                    {t.title}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null;
        })()}
        <div className="grid grid-cols-3 gap-2">
          <label className="text-xs text-slate-500 dark:text-slate-400">
            难度
            <select
              name="difficulty"
              defaultValue={task.difficulty}
              className="mt-0.5 w-full rounded-lg border border-slate-200 px-1.5 py-1 text-xs dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100"
            >
              {starOptions}
            </select>
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            紧急度
            <select
              name="urgency"
              defaultValue={task.urgency}
              className="mt-0.5 w-full rounded-lg border border-slate-200 px-1.5 py-1 text-xs dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100"
            >
              {starOptions}
            </select>
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            截止日期
            <input
              name="dueDate"
              type="date"
              defaultValue={task.dueDate ?? ""}
              className="mt-0.5 w-full rounded-lg border border-slate-200 px-1.5 py-1 text-xs dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100"
            />
          </label>
        </div>
        <button
          type="submit"
          className="rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-2 py-1.5 text-xs font-medium text-white shadow-card transition hover:from-blue-700 hover:to-indigo-700"
        >
          保存修改
        </button>
      </form>
    </details>
  );
}
