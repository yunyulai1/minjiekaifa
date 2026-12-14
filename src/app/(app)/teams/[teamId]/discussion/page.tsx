import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMembership, getTeamMembers, getTeamTasksForLink } from "@/lib/queries";
import TeamDiscussion from "@/components/team/TeamDiscussion";
import AutoRefresh from "@/components/AutoRefresh";
import MarkTeamRead from "@/components/MarkTeamRead";

/** 团队·聊天室页：全员可发言，@名字 提及队友（被@者铃铛+1）；
 *  进入页面即标记该团队消息已读（MarkTeamRead）；
 *  V7：发消息可关联任务（管理员=全部，组员=自己负责的）；
 *  V8：SSE 实时推送 + 已读回执 + 撤回 + 时间分组 + 历史分页（AutoRefresh 15 秒轮询保留兜底）。 */
export default async function TeamDiscussionPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const { teamId } = await params;
  const { error } = await searchParams;

  const membership = getMembership(teamId, user.id);
  if (!membership) redirect("/teams?error=" + encodeURIComponent("团队不存在或你无权访问"));

  const members = getTeamMembers(teamId).map((m) => ({
    id: m.id,
    name: m.name,
    email: m.email,
  }));
  const linkableTasks = getTeamTasksForLink(
    teamId,
    user.id,
    membership.role === "admin"
  ).map((t) => ({ id: t.id, title: t.title }));

  return (
    <div className="space-y-8">
      {error && (
        <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600 dark:bg-red-900/30 dark:text-red-300">
          {error}
        </div>
      )}

      <AutoRefresh>
        <TeamDiscussion
          teamId={teamId}
          userId={user.id}
          members={members}
          linkableTasks={linkableTasks}
        />
      </AutoRefresh>
      <MarkTeamRead teamId={teamId} />
    </div>
  );
}
