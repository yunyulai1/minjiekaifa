import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMembership, getProject } from "@/lib/queries";
import ProgressSection from "@/components/project/ProgressSection";
import BurndownSection from "@/components/project/BurndownSection";
import ActivityHeatmapSection from "@/components/project/ActivityHeatmapSection";
import ContributionSection from "@/components/project/ContributionSection";
import MemberWorkloadSection from "@/components/project/MemberWorkloadSection";

/** 项目·进度概览页：完成度进度条 + 贡献度（全员）+ 成员分工明细（仅管理员）。
 *  三个区块各自带查询，页面只负责鉴权与组装。 */
export default async function ProjectProgressPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const { projectId } = await params;
  const { error } = await searchParams;

  const project = getProject(projectId);
  if (!project) redirect("/teams?error=" + encodeURIComponent("项目不存在或你无权访问"));
  const membership = getMembership(project.teamId, user.id);
  if (!membership) redirect("/teams?error=" + encodeURIComponent("项目不存在或你无权访问"));
  const isAdmin = membership.role === "admin";

  return (
    <div className="space-y-8">
      {error && (
        <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600 dark:bg-red-900/30 dark:text-red-300">
          {error}
        </div>
      )}

      <ProgressSection projectId={projectId} isAdmin={isAdmin} />

      {/* 燃尽图 / 热力图会暴露具体加权点数，仅管理员可见；
          组员端保留完成度百分比与贡献度百分比（不泄露星级）。 */}
      {isAdmin && <BurndownSection projectId={projectId} />}
      {isAdmin && <ActivityHeatmapSection projectId={projectId} />}

      {/* 贡献度全员可见（激励组员，星级不外泄）；分工明细仅管理员 */}
      <ContributionSection projectId={projectId} teamId={project.teamId} />
      {isAdmin && <MemberWorkloadSection projectId={projectId} teamId={project.teamId} />}
    </div>
  );
}
