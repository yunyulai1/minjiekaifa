import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  getMembership,
  getProject,
  getProjectTasks,
  getProjectComments,
  getProjectSubmissions,
  getTeamMembers,
  getProjectTasksForLink,
  getTaskChatMessages,
} from "@/lib/queries";
import CreateTaskForm from "@/components/project/CreateTaskForm";
import AiTaskPlanner from "@/components/project/AiTaskPlanner";
import Board from "@/components/project/Board";
import { isAiConfigured } from "@/lib/ai";

/** 项目·看板页（默认子页）：
 *  四列看板 + 管理员建任务表单；任务/评论数据经查询层按角色过滤（组员只见自己负责的任务）。
 *  V7：任务带前置依赖徽章，卡片讨论区合并关联的团队聊天消息。
 *  V10：任务提交流转——组员提交审核（带文件），管理员通过/打回，提交时间线可回溯。 */
export default async function ProjectBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireUser();
  const { projectId } = await params;
  const { error, ok } = await searchParams;

  const project = getProject(projectId);
  if (!project) redirect("/teams");
  const membership = getMembership(project.teamId, user.id);
  if (!membership) redirect("/teams");
  const isAdmin = membership.role === "admin";

  const tasks = getProjectTasks(projectId, {
    role: membership.role,
    userId: user.id,
  });
  const comments = getProjectComments(projectId);
  const chatMessages = getTaskChatMessages(projectId);
  const submissions = getProjectSubmissions(projectId);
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

      {isAdmin && (
        <>
          {/* V14 AI 任务拆解：一句需求拆成可执行子任务，勾选后进看板 */}
          <AiTaskPlanner projectId={projectId} aiReady={isAiConfigured()} />
          <CreateTaskForm
            projectId={projectId}
            members={members}
            prereqTasks={getProjectTasksForLink(projectId)}
          />
        </>
      )}

      <Board
        tasks={tasks}
        comments={comments}
        chatMessages={chatMessages}
        submissions={submissions}
        isAdmin={isAdmin}
        members={members}
        prereqTasks={getProjectTasksForLink(projectId)}
      />
    </div>
  );
}
