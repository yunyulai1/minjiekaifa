import Link from "next/link";
import { requireUser } from "@/lib/auth";
import {
  getMyFiles,
  getMyProjects,
  getMyTeamMembers,
  getUserTeams,
  getProjectTasks,
} from "@/lib/queries";
import { formatDateTime, formatSize } from "@/lib/format";
import UploadFilesForm from "@/components/UploadFilesForm";
import DeleteFileButton from "@/components/DeleteFileButton";
import FileTypeIcon from "@/components/FileTypeIcon";
import type { MyFileItem, TaskWithAssignees } from "@/db/types";

/** 个人文件库（V5）：跨团队汇总我所在团队所有项目的文件，按团队分组。
 *  上传（批量、选项目）、搜索与四种筛选都走真实网址，可前进/后退。 */
export default async function FilesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    teamId?: string;
    projectId?: string;
    uploaderId?: string;
    taskId?: string;
    error?: string;
    ok?: string;
  }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;

  const filters = {
    q: sp.q || undefined,
    teamId: sp.teamId || undefined,
    projectId: sp.projectId || undefined,
    uploaderId: sp.uploaderId || undefined,
    taskId: sp.taskId || undefined,
  };
  const hasFilter = Object.values(filters).some(Boolean);

  const files = getMyFiles(user.id, filters);
  const teams = getUserTeams(user.id);
  const projects = getMyProjects(user.id);
  const members = getMyTeamMembers(user.id);

  // 上传表单用：每个项目的可关联任务（按我在该团队的角色过滤，组员只有自己的任务）
  const roleByTeam = new Map(teams.map((t) => [t.id, t.role]));
  const tasksByProject: Record<string, TaskWithAssignees[]> = {};
  for (const p of projects) {
    const role = roleByTeam.get(p.teamId) ?? "member";
    tasksByProject[p.id] = getProjectTasks(p.id, { role, userId: user.id });
  }
  // 筛选下拉用：全部任务（带项目名前缀区分同名任务）
  const allTasks = projects.flatMap((p) =>
    (tasksByProject[p.id] ?? []).map((t) => ({ ...t, projectName: p.name }))
  );

  const totalSize = files.reduce((s, f) => s + f.size, 0);

  // 按团队分组（组顺序 = 最新上传文件的团队在前）
  const byTeam = new Map<
    string,
    { teamId: string; teamName: string; files: MyFileItem[] }
  >();
  for (const f of files) {
    if (!byTeam.has(f.teamId)) {
      byTeam.set(f.teamId, {
        teamId: f.teamId,
        teamName: f.teamName,
        files: [],
      });
    }
    byTeam.get(f.teamId)!.files.push(f);
  }
  const groups = [...byTeam.values()];

  return (
    <div className="space-y-5">
      {/* 页头 + 统计行 */}
      <div>
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
          文件库
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          跨所有团队与项目，共 {files.length} 个文件 · 总占用{" "}
          {formatSize(totalSize)}
        </p>
      </div>

      {sp.error && (
        <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600 dark:bg-red-900/30 dark:text-red-300">
          {sp.error}
        </div>
      )}
      {sp.ok && (
        <div className="rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300">
          {sp.ok}
        </div>
      )}

      {/* 搜索 + 筛选（GET 表单：保留全部筛选参数，结果走真实网址） */}
      <form
        method="get"
        action="/files"
        className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,11rem)_repeat(4,minmax(0,1fr))_auto] lg:items-center"
      >
        <input
          name="q"
          defaultValue={filters.q ?? ""}
          placeholder="搜索文件名…"
          className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
        />
        <select
          name="teamId"
          defaultValue={filters.teamId ?? ""}
          className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="">全部团队</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select
          name="projectId"
          defaultValue={filters.projectId ?? ""}
          className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="">全部项目</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.teamName} · {p.name}
            </option>
          ))}
        </select>
        <select
          name="uploaderId"
          defaultValue={filters.uploaderId ?? ""}
          className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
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
          className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="">全部任务</option>
          {allTasks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.projectName} · {t.title}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-1">
          <button
            type="submit"
            className="shrink-0 whitespace-nowrap rounded-lg bg-slate-100 px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            筛选
          </button>
          {hasFilter && (
            <Link
              href="/files"
              className="shrink-0 whitespace-nowrap text-sm text-blue-600 hover:underline dark:text-blue-400"
            >
              清除筛选
            </Link>
          )}
        </div>
      </form>

      {/* 上传区（选项目 → 关联任务联动 → 批量选文件） */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
          上传文件
        </h3>
        <UploadFilesForm projects={projects} tasksByProject={tasksByProject} />
        <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
          可一次选择多个文件；单个文件不超过 20MB；同名文件自动改名（如
          周报(1).docx）
        </p>
      </section>

      {/* 按团队分组的文件列表 */}
      {groups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-400 dark:border-slate-700 dark:bg-slate-900">
          {hasFilter
            ? "没有符合筛选条件的文件"
            : "你所在团队的文件库还是空的，上传第一份交付材料吧"}
        </p>
      ) : (
        groups.map((g) => (
          <section
            key={g.teamId}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
                {g.teamName}
              </h3>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {g.files.length} 个文件 ·{" "}
                {formatSize(g.files.reduce((s, f) => s + f.size, 0))}
              </p>
            </div>
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {g.files.map((f) => (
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
                      <Link
                        href={`/projects/${f.projectId}/files`}
                        className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] text-sky-600 hover:underline dark:bg-sky-900/40 dark:text-sky-300"
                      >
                        {f.projectName}
                      </Link>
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
                      <Link
                        href={`/files?uploaderId=${f.uploaderId}`}
                        className="hover:text-blue-600 hover:underline dark:hover:text-blue-400"
                      >
                        {f.uploaderName ?? "已注销用户"}
                      </Link>
                      {" · "}
                      {formatSize(f.size)}
                      {" · "}
                      {formatDateTime(f.createdAt)}
                    </p>
                  </div>
                  {/* 提交审核的交付文件属于审核记录，不提供删除入口（服务端同样拦截） */}
                  {!f.submissionId &&
                    (roleByTeam.get(f.teamId) === "admin" ||
                      f.uploaderId === user.id) && (
                      <DeleteFileButton fileId={f.id} fileName={f.name} from="all" />
                    )}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
