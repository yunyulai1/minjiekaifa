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
  getProjectTaskDetail,
} from "@/lib/queries";
import CreateTaskForm from "@/components/project/CreateTaskForm";
import AiTaskPlanner from "@/components/project/AiTaskPlanner";
import Board from "@/components/project/Board";
import FocusedTaskCard from "@/components/project/FocusedTaskCard";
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
  searchParams: Promise<{
    error?: string;
    ok?: string;
    okKind?: string;
    okTask?: string;
    task?: string;
  }>;
}) {
  const user = await requireUser();
  const { projectId } = await params;
  const { error, ok, okKind, okTask, task: focusTaskId } = await searchParams;

  const project = getProject(projectId);
  if (!project) redirect("/teams?error=" + encodeURIComponent("项目不存在或你无权访问"));
  const membership = getMembership(project.teamId, user.id);
  if (!membership) redirect("/teams?error=" + encodeURIComponent("项目不存在或你无权访问"));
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
  // 传给客户端组件（CreateTaskForm）的数据必须是普通对象：
  // node:sqlite 返回的行是 null 原型对象，直接跨 Server→Client 边界会序列化报错。
  const prereqTasks = getProjectTasksForLink(projectId).map((t) => ({
    id: t.id,
    title: t.title,
    status: t.status,
  }));

  // 聊天室消息里的任务链接携带 ?task=任务ID：允许团队成员定向查看该任务完整要求
  const focusedTask = focusTaskId ? getProjectTaskDetail(projectId, focusTaskId) : null;

  // 提交成功提示会残留在网址 ?ok= 里；如果任务已经被打回/完成，刷新旧页面时不能再显示
  // 「提交成功、已进入待审核」误导组员。
  const okLooksSubmitted =
    !!ok && (ok.includes("提交成功") || ok.includes("已进入待审核"));
  const okTaskCurrent = okTask ? tasks.find((t) => t.id === okTask) : undefined;
  let showOk = !!ok;
  if (okLooksSubmitted) {
    // 只有「这次提交对应的任务当前仍处于待审核」才展示提交成功提示
    showOk = okKind === "submitted" && okTaskCurrent?.status === "review";
  }

  return (
    <div className="space-y-8">
      {error && (
        <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600 dark:bg-red-900/30 dark:text-red-300">
          {error}
        </div>
      )}
      {showOk && (
        <div className="rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300">
          {ok}
        </div>
      )}

      {focusedTask && <FocusedTaskCard task={focusedTask} projectId={projectId} />}

      {isAdmin && (
        <>
          {/* V14 AI 任务拆解：一句需求拆成可执行子任务，勾选后进看板 */}
          <AiTaskPlanner projectId={projectId} aiReady={isAiConfigured()} />
          <CreateTaskForm
            projectId={projectId}
            members={members}
            prereqTasks={prereqTasks}
            projectStartDate={project.startDate}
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
        prereqTasks={prereqTasks}
        hasFocusedTask={!!focusedTask}
      />
    </div>
  );
}
