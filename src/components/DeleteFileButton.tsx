"use client";

import { deleteFileAction } from "@/lib/fileActions";

/** 删除文件按钮（客户端小组件）：提交前弹确认框，防误触。
 *  from 字段告诉 action 删除后回哪个页面："all"=个人文件库 / "project"=项目文件库 */
export default function DeleteFileButton({
  fileId,
  fileName,
  from,
}: {
  fileId: string;
  fileName: string;
  from?: "all" | "project";
}) {
  return (
    <form
      action={deleteFileAction}
      onSubmit={(e) => {
        if (!window.confirm(`确认删除「${fileName}」？删除后无法恢复`)) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="fileId" value={fileId} />
      <input type="hidden" name="from" value={from ?? "project"} />
      <button
        type="submit"
        className="shrink-0 rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:text-slate-500 dark:hover:bg-red-900/30"
      >
        删除
      </button>
    </form>
  );
}
