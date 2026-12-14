import Link from "next/link";
import { redirect } from "next/navigation";
import { createProjectAction, deleteProjectAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import {
  getMembership,
  getTeamProjects,
} from "@/lib/queries";
import { formatDate } from "@/lib/format";
import Icon from "@/components/Icon";

/** 团队·项目列表页（默认子页）：项目卡片网格 + 管理员新建/删除项目 */
export default async function TeamProjectsPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{
    error?: string;
    name?: string;
    description?: string;
    startDate?: string;
    endDate?: string;
  }>;
}) {
  const user = await requireUser();
  const { teamId } = await params;
  const { error, name: draftName, description: draftDesc, startDate: draftStart, endDate: draftEnd } =
    await searchParams;

  const membership = getMembership(teamId, user.id);
  if (!membership) redirect("/teams?error=" + encodeURIComponent("团队不存在或你无权访问"));
  const isAdmin = membership.role === "admin";

  const projects = getTeamProjects(teamId);

  return (
    <div className="space-y-8">
      {error && (
        <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600 dark:bg-red-900/30 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 项目列表 + 创建项目 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">
          项目（{projects.length}）
        </h2>

        {projects.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-400 dark:bg-slate-800/60 dark:text-slate-500">
            还没有项目，创建第一个吧
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <div
                key={p.id}
                className="group relative min-w-0 rounded-xl border border-slate-200 transition hover:border-blue-300 hover:shadow-sm dark:border-slate-700 dark:hover:border-blue-700"
              >
                <Link href={`/projects/${p.id}`} className="block min-w-0 p-4">
                  <h3 className="break-words font-semibold text-slate-800 group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-400">
                    {p.name}
                  </h3>
                  {p.description && (
                    <p className="mt-1 line-clamp-2 break-words text-sm text-slate-500 dark:text-slate-400">
                      {p.description}
                    </p>
                  )}
                  <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
                    {p.startDate || p.endDate
                      ? `${formatDate(p.startDate)} ~ ${formatDate(p.endDate)}`
                      : "未设置起止时间"}
                  </p>
                </Link>
                {/* 删除项目：仅管理员；details 折叠二次确认（零 JS） */}
                {isAdmin && (
                  <details className="absolute right-2 top-2">
                    <summary className="cursor-pointer list-none rounded-lg px-2 py-0.5 text-xs text-slate-300 opacity-0 transition hover:bg-red-50 hover:text-red-500 group-hover:opacity-100 dark:text-slate-600 dark:hover:bg-red-900/30">
                      <Icon name="x" className="h-3 w-3" />
                    </summary>
                    <div className="absolute right-0 top-7 z-10 rounded-xl border border-red-200 bg-white p-3 shadow-lg dark:border-red-900 dark:bg-slate-800">
                      <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">
                        删除项目「{p.name}」？
                        <br />
                        将同时删除其全部任务与文件。
                      </p>
                      <form action={deleteProjectAction}>
                        <input type="hidden" name="projectId" value={p.id} />
                        <button
                          type="submit"
                          className="w-full rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-red-700"
                        >
                          确认删除
                        </button>
                      </form>
                    </div>
                  </details>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 创建项目表单：仅管理员（组员没有创建/删除项目权限） */}
        {isAdmin && (
          <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">新建项目</h3>
            <form action={createProjectAction} className="mt-3 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="teamId" value={teamId} />
              <input
                name="name"
                required
                maxLength={30}
                defaultValue={draftName ?? ""}
                placeholder="项目名称（必填，最多 30 字）"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-blue-900"
              />
              <input
                name="description"
                defaultValue={draftDesc ?? ""}
                placeholder="一句话描述（可选）"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-blue-900"
              />
              <div className="flex items-center gap-2 text-sm">
                <label className="shrink-0 text-slate-500 dark:text-slate-400">开始</label>
                <input
                  name="startDate"
                  type="date"
                  defaultValue={draftStart ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div className="flex items-center gap-2 text-sm">
                <label className="shrink-0 text-slate-500 dark:text-slate-400">截止</label>
                <input
                  name="endDate"
                  type="date"
                  defaultValue={draftEnd ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-card transition hover:from-blue-700 hover:to-indigo-700 sm:col-span-2"
              >
                创建项目
              </button>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}
