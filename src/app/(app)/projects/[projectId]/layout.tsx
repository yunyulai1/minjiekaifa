import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMembership, getProject } from "@/lib/queries";
import { formatDate } from "@/lib/format";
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
