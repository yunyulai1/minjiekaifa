import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMembership, getProject } from "@/lib/queries";
import { formatDate } from "@/lib/format";
import { updateProjectDatesAction } from "@/lib/actions";
import TabNav from "@/components/TabNav";

/** 项目区共享布局：鉴权挡人 + 项目头部 + 子页面标签栏 */
export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const user = await requireUser();
  const { projectId } = await params;

  const project = getProject(projectId);
  if (!project) redirect("/teams?error=" + encodeURIComponent("项目不存在或你无权访问"));
  const membership = getMembership(project.teamId, user.id);
  if (!membership) redirect("/teams?error=" + encodeURIComponent("项目不存在或你无权访问"));

  return (
    <div className="space-y-6">
      {/* 项目信息（V3：返回链接由左侧边栏承担，这里只留标题与信息） */}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="min-w-0 break-words text-2xl font-bold text-slate-800 dark:text-slate-100">{project.name}</h1>
          <span className="text-sm text-slate-400 dark:text-slate-500">
            {project.startDate || project.endDate
              ? `${formatDate(project.startDate)} ~ ${formatDate(project.endDate)}`
              : "未设置起止时间"}
          </span>
        </div>
        {project.description && (
          <p className="mt-1 break-words text-sm text-slate-500 dark:text-slate-400">{project.description}</p>
        )}

        {/* 项目创建后仍可修改起止日期：仅团队管理员可见 */}
        {membership.role === "admin" && (
          <details className="mt-2">
            <summary className="inline-block cursor-pointer list-none rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-500 transition hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-blue-700 dark:hover:text-blue-300">
              编辑项目起止日期
            </summary>
            <form
              action={updateProjectDatesAction}
              className="mt-2 flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-card dark:border-slate-800 dark:bg-slate-900"
            >
              <input type="hidden" name="projectId" value={projectId} />
              <label className="flex flex-col gap-1 text-slate-500 dark:text-slate-400">
                开始日期
                <input
                  name="startDate"
                  type="date"
                  defaultValue={project.startDate ?? ""}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-1 text-slate-500 dark:text-slate-400">
                结束日期
                <input
                  name="endDate"
                  type="date"
                  defaultValue={project.endDate ?? ""}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </label>
              <button
                type="submit"
                className="rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-card transition hover:from-blue-700 hover:to-indigo-700"
              >
                保存起止日期
              </button>
            </form>
          </details>
        )}
      </div>

      <TabNav
        base={`/projects/${projectId}`}
        tabs={[
          { href: `/projects/${projectId}`, label: "看板" },
          { href: `/projects/${projectId}/progress`, label: "进度概览" },
          // 周报含全项目点数，仅管理员可见（组员页签不展示，服务端也会拦截）
          ...(membership.role === "admin"
            ? [{ href: `/projects/${projectId}/report`, label: "周报" }]
            : []),
          { href: `/projects/${projectId}/files`, label: "文件库" },
        ]}
      />

      {children}
    </div>
  );
}
