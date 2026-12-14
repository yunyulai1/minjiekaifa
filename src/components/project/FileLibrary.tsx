import Link from "next/link";
import { getProjectFiles } from "@/lib/queries";
import { uploadFileAction } from "@/lib/fileActions";
import { formatDateTime, formatSize } from "@/lib/format";
import DeleteFileButton from "@/components/DeleteFileButton";
import UploadSubmitButton from "@/components/UploadSubmitButton";
import FileTypeIcon from "@/components/FileTypeIcon";
import type { TaskWithAssignees } from "@/db/types";

/** 项目文件库：全员可用。
 *  上传：团队成员；组员可选关联自己负责的任务（tasks 已按角色过滤）。
 *  删除：管理员任意；组员仅自己上传的。
 *  V5：批量上传 + 同名自动改名 + 搜索/上传人/任务筛选（真实网址）+ 类型图标 + 统计行 + 删除确认 */
export default function FileLibrary({
  projectId,
  isAdmin,
  userId,
  tasks,
  members,
  filters,
}: {
  projectId: string;
  isAdmin: boolean;
  userId: string;
  tasks: TaskWithAssignees[];
  members: Array<{ id: string; name: string }>;
  filters: { q?: string; uploaderId?: string; taskId?: string };
}) {
  const files = getProjectFiles(projectId, filters, {
    role: isAdmin ? "admin" : "member",
    userId,
  });
  const totalSize = files.reduce((s, f) => s + f.size, 0);
  const hasFilter = !!(filters.q || filters.uploaderId || filters.taskId);
  const base = `/projects/${projectId}/files`;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">
          文件库
        </h2>
        <p className="text-xs text-slate-400 dark:text-slate-500">
          共 {files.length} 个文件 · 总占用 {formatSize(totalSize)}
        </p>
      </div>

      {/* 搜索 + 筛选（GET 表单：结果走真实网址，可前进/后退） */}
      <form
        method="get"
        action={base}
        className="mt-4 flex flex-wrap items-center gap-2"
      >
        <input
          name="q"
          defaultValue={filters.q ?? ""}
          placeholder="搜索文件名…"
          className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 sm:w-44"
        />
        <select
          name="uploaderId"
          defaultValue={filters.uploaderId ?? ""}
          className="w-full min-w-0 rounded-lg border border-slate-300 px-2 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-40"
        >
          <option value="">全部上传人</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <select
          name="taskId"
          defaultValue={filters.taskId ?? ""}
          className="w-full min-w-0 rounded-lg border border-slate-300 px-2 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-56"
        >
          <option value="">全部任务</option>
          {tasks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="submit"
            className="shrink-0 whitespace-nowrap rounded-lg bg-slate-100 px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            筛选
          </button>
          {hasFilter && (
            <Link
              href={base}
              className="shrink-0 whitespace-nowrap text-sm text-blue-600 hover:underline dark:text-blue-400"
            >
              清除筛选
            </Link>
          )}
        </div>
      </form>

      {/* 上传表单（批量）：窄屏纵向堆叠、宽屏一行；下拉框限制最大宽度，
          长任务名不会把「选择文件」/上传按钮挤出屏幕 */}
      <form
        action={uploadFileAction}
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
      >
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="from" value="project" />
        <label className="min-w-0 w-full cursor-pointer sm:flex-1">
          <input
            name="file"
            type="file"
            multiple
            required
            className="block w-full text-sm text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-blue-600 hover:file:bg-blue-100 dark:text-slate-400 dark:file:bg-blue-900/40 dark:file:text-blue-300"
          />
        </label>
        <select
          name="taskId"
          className="w-full min-w-0 max-w-full rounded-lg border border-slate-300 px-2 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-auto sm:max-w-[13rem]"
        >
          <option value="">关联任务：不关联</option>
          {tasks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
        <div className="shrink-0">
          <UploadSubmitButton />
        </div>
      </form>
      <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
        可一次选择多个文件；单个文件不超过 20MB；同名文件自动改名（如 周报(1).docx）
      </p>

      {/* 文件列表 */}
      {files.length === 0 ? (
        <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-400 dark:bg-slate-800/60 dark:text-slate-500">
          {hasFilter ? "没有符合筛选条件的文件" : "还没有文件，上传第一份交付材料吧"}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800">
                <FileTypeIcon name={f.name} className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`/api/files/${f.id}`}
                    className="truncate text-sm font-medium text-slate-800 hover:text-blue-600 hover:underline dark:text-slate-100 dark:hover:text-blue-400"
                  >
                    {f.name}
                  </a>
                  {f.taskTitle && (
                    <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] text-violet-600 dark:bg-violet-900/40 dark:text-violet-300">
                      {f.taskTitle}
                    </span>
                  )}
                  {f.submissionRound != null && (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                      第 {f.submissionRound} 轮提交
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                  {f.uploaderName ?? "已注销用户"} · {formatSize(f.size)} ·{" "}
                  {formatDateTime(f.createdAt)}
                </p>
              </div>
              {/* 提交审核的交付文件属于审核记录，不提供删除入口（服务端同样拦截） */}
              {!f.submissionId && (isAdmin || f.uploaderId === userId) && (
                <DeleteFileButton fileId={f.id} fileName={f.name} from="project" />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
