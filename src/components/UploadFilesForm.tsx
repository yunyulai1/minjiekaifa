"use client";

import { useState } from "react";
import { uploadFileAction } from "@/lib/fileActions";
import { formatSize } from "@/lib/format";
import UploadSubmitButton from "@/components/UploadSubmitButton";
import type { MyProjectItem, TaskWithAssignees } from "@/db/types";

/** 个人文件库上传表单：
 *  - 选项目后联动过滤"关联任务"下拉（任务列表已按当前团队角色过滤：组员只有自己的任务）
 *  - 支持一次选多个文件批量上传，选择后即时显示文件数与总大小 */
export default function UploadFilesForm({
  projects,
  tasksByProject,
}: {
  projects: MyProjectItem[];
  tasksByProject: Record<string, TaskWithAssignees[]>;
}) {
  const [projectId, setProjectId] = useState("");
  const [fileInfo, setFileInfo] = useState("");
  const tasks = projectId ? (tasksByProject[projectId] ?? []) : [];

  return (
    <form
      action={uploadFileAction}
      className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
    >
      <input type="hidden" name="from" value="all" />
      <select
        name="projectId"
        value={projectId}
        onChange={(e) => setProjectId(e.target.value)}
        required
        className="w-full min-w-0 max-w-full rounded-lg border border-slate-300 px-2 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-auto sm:max-w-56"
      >
        <option value="" disabled>
          选择上传到的项目…
        </option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.teamName} · {p.name}
          </option>
        ))}
      </select>
      <select
        name="taskId"
        disabled={!projectId || tasks.length === 0}
        className="w-full min-w-0 max-w-full rounded-lg border border-slate-300 px-2 py-2 text-sm outline-none focus:border-blue-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-auto sm:max-w-56"
      >
        <option value="">关联任务：不关联</option>
        {tasks.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title}
          </option>
        ))}
      </select>
      <label className="min-w-0 w-full cursor-pointer sm:flex-1">
        <input
          name="file"
          type="file"
          multiple
          required
          onChange={(e) => {
            const fs = [...(e.target.files ?? [])];
            if (fs.length === 0) {
              setFileInfo("");
              return;
            }
            const total = fs.reduce((s, f) => s + f.size, 0);
            setFileInfo(`${fs.length} 个文件 · 共 ${formatSize(total)}`);
          }}
          className="block w-full text-sm text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-blue-600 hover:file:bg-blue-100 dark:text-slate-400 dark:file:bg-blue-900/40 dark:file:text-blue-300"
        />
      </label>
      <UploadSubmitButton />
      {fileInfo && (
        <p className="w-full text-xs text-slate-400 dark:text-slate-500">
          已选：{fileInfo}
        </p>
      )}
    </form>
  );
}
