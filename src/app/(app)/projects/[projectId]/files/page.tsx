import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  getMembership,
  getProject,
  getProjectTasks,
  getTeamMembers,
} from "@/lib/queries";
import FileLibrary from "@/components/project/FileLibrary";

/** 项目·文件库页：全员可用；组员上传只能关联自己负责的任务（tasks 已按角色过滤）。
 *  V5：搜索/上传人/任务筛选走真实网址参数。 */
export default async function ProjectFilesPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{
    error?: string;
    ok?: string;
    q?: string;
    uploaderId?: string;
    taskId?: string;
  }>;
}) {
  const user = await requireUser();
  const { projectId } = await params;
  const { error, ok, q, uploaderId, taskId } = await searchParams;

  const project = getProject(projectId);
  if (!project) redirect("/teams?error=" + encodeURIComponent("项目不存在或你无权访问"));
  const membership = getMembership(project.teamId, user.id);
  if (!membership) redirect("/teams?error=" + encodeURIComponent("项目不存在或你无权访问"));
  const isAdmin = membership.role === "admin";

  const tasks = getProjectTasks(projectId, {
    role: membership.role,
    userId: user.id,
  });
  const members = getTeamMembers(project.teamId).map((m) => ({
    id: m.id,
    name: m.name,
  }));

  return (
    <div className="space-y-8">
      {error && (
        <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600 dark:bg-red-900/30 dark:text-red-300">
          {error}
        </div>
      )}
      {ok && (
        <div className="rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300">
          {ok}
        </div>
      )}

      <FileLibrary
        projectId={projectId}
        isAdmin={isAdmin}
        userId={user.id}
        tasks={tasks}
        members={members}
        filters={{
          q: q || undefined,
          uploaderId: uploaderId || undefined,
          taskId: taskId || undefined,
        }}
      />
    </div>
  );
}
