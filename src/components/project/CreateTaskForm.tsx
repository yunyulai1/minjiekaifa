"use client";

import { useRef } from "react";
import { createTaskAction } from "@/lib/actions";
import FormSubmitButton from "@/components/FormSubmitButton";
import FormLock from "@/components/FormLock";
import type { TaskStatus } from "@/db/types";

/** 星级下拉选项："★☆☆☆☆" ~ "★★★★★" */
function starOptions() {
  return [1, 2, 3, 4, 5].map((n) => (
    <option key={n} value={n}>
      {"★".repeat(n) + "☆".repeat(5 - n)}
    </option>
  ));
}

/** 新建任务表单：仅管理员可见（组员没有发任务权限）。
 *  V7：可选勾选前置任务（同项目内多选）。 */
export default function CreateTaskForm({
  projectId,
  members,
  prereqTasks,
  projectStartDate,
}: {
  projectId: string;
  members: Array<{ id: string; name: string }>;
  prereqTasks: Array<{ id: string; title: string; status: TaskStatus }>;
  projectStartDate?: string | null;
}) {
  const lockRef = useRef(false);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">新建任务</h2>
      <form
        action={createTaskAction}
        onSubmit={(e) => {
          // 同步锁：在 React 禁用按钮生效前挡住第二次连点
          if (lockRef.current) {
            e.preventDefault();
            return;
          }
          lockRef.current = true;
        }}
        className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <FormLock lockRef={lockRef} />
        <input type="hidden" name="projectId" value={projectId} />
        <input
          name="title"
          required
          placeholder="任务标题（必填）"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-blue-900 lg:col-span-2"
        />
        <input
          name="description"
          placeholder="描述（可选）"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-blue-900 lg:col-span-2"
        />

        {/* 多负责人：checkbox 多选 */}
        <fieldset className="rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 sm:col-span-2">
          <legend className="px-1 text-xs text-slate-500 dark:text-slate-400">负责人（可多选）</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {members.map((m) => (
              <label key={m.id} className="flex items-center gap-1 text-sm text-slate-700 dark:text-slate-200">
                <input type="checkbox" name="assigneeIds" value={m.id} />
                {m.name}
              </label>
            ))}
          </div>
        </fieldset>

        {/* V7 前置任务：checkbox 多选（全部完成后本任务才能标记完成） */}
        {prereqTasks.length > 0 && (
          <fieldset className="rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 sm:col-span-2">
            <legend className="px-1 text-xs text-slate-500 dark:text-slate-400">
              前置任务（可选，可多选；前置全部完成后本任务才能标记完成）
            </legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {prereqTasks.map((t) => (
                <label key={t.id} className="flex items-center gap-1 text-sm text-slate-700 dark:text-slate-200">
                  <input type="checkbox" name="prereqIds" value={t.id} />
                  {t.title}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <label className="text-sm text-slate-700 dark:text-slate-200">
          难度
          <select
            name="difficulty"
            defaultValue={1}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {starOptions()}
          </select>
        </label>
        <label className="text-sm text-slate-700 dark:text-slate-200">
          紧急度
          <select
            name="urgency"
            defaultValue={1}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {starOptions()}
          </select>
        </label>

        <label className="text-sm text-slate-700 dark:text-slate-200 sm:col-span-2">
          截止日期
          <input
            name="dueDate"
            type="date"
            min={projectStartDate ?? undefined}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </label>

        <FormSubmitButton
          pendingText="添加中…"
          className="rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-card transition hover:from-blue-700 hover:to-indigo-700 sm:col-span-2 lg:col-span-4"
        >
          添加任务
        </FormSubmitButton>
      </form>
    </section>
  );
}
