"use client";

import { deleteTaskAction } from "@/lib/actions";

/** 删除任务按钮：提交前弹确认框，避免误删任务。 */
export default function DeleteTaskButton({
  taskId,
  taskTitle,
}: {
  taskId: string;
  taskTitle: string;
}) {
  return (
    <form
      action={deleteTaskAction}
      onSubmit={(e) => {
        if (!window.confirm(`确认删除任务「${taskTitle}」？删除后无法恢复`)) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="taskId" value={taskId} />
      <button
        type="submit"
        className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:text-slate-500 dark:hover:bg-red-900/30"
      >
        删除
      </button>
    </form>
  );
}
