import { getTeamMessages } from "@/lib/queries";
import type { MentionUser } from "@/lib/mentions";
import ChatFeed from "./ChatFeed";
import ChatComposer from "./ChatComposer";

/** 团队聊天室：全员可发言，@名字 可提及成员（被@者收到未读通知）；
 *  V7：发消息可关联一条任务（消息带 #任务名 徽章，任务卡片同步汇总）；
 *  V8：消息流交给 ChatFeed 客户端组件——SSE 实时推送（1~2 秒）、新消息提示条、
 *  已读回执、2 分钟撤回、时间分组、加载更早（默认最近 50 条，15 秒轮询兜底）。 */
export default function TeamDiscussion({
  teamId,
  userId,
  members,
  linkableTasks,
}: {
  teamId: string;
  userId: string;
  members: MentionUser[];
  linkableTasks: Array<{ id: string; title: string }>;
}) {
  // 默认最近 50 条；更早的由 ChatFeed 走分页 API 按需加载
  const messages = getTeamMessages(teamId, { limit: 50, userId });

  return (
    <section className="rounded-2xl border border-slate-200 bg-slate-200/70 p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">
        团队聊天室
      </h2>
      <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
        新消息通过服务端推送实时到达（约 1~2 秒）；团队有新消息时，侧边栏团队名旁会显示未读红点
      </p>

      {/* V9：微信式布局——灰底聊天区 + 白色输入面板 */}
      <ChatComposer teamId={teamId} members={members} linkableTasks={linkableTasks} />

      <ChatFeed teamId={teamId} userId={userId} initialMessages={messages} members={members} />
    </section>
  );
}
