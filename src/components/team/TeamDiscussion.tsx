import { getTeamMessages } from "@/lib/queries";
import { postTeamMessageAction } from "@/lib/messageActions";
import type { MentionUser } from "@/lib/mentions";
import ChatFeed from "./ChatFeed";
import MentionTextarea from "./MentionTextarea";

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
      <form
        action={postTeamMessageAction}
        className="mt-4 rounded-xl bg-white p-3 shadow-card dark:bg-slate-800"
      >
        <input type="hidden" name="teamId" value={teamId} />
        <MentionTextarea
          name="content"
          members={members}
          maxLength={1000}
          placeholder="说点什么… 输入 @ 可选择或搜索成员提及，对方会收到提醒"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            {/* V7：关联任务下拉（组员只看到自己负责的任务，由查询层过滤） */}
            {linkableTasks.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                关联任务
                <select
                  name="taskId"
                  defaultValue=""
                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100"
                >
                  <option value="">不关联</option>
                  {linkableTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p className="text-xs text-slate-400 dark:text-slate-500">
              输入 @ 弹出成员列表，可继续输入名字搜索，↑↓ 选择 + Enter 确认
            </p>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-card transition hover:from-blue-700 hover:to-indigo-700 hover:shadow-card-hover"
          >
            发送
          </button>
        </div>
      </form>

      <ChatFeed teamId={teamId} userId={userId} initialMessages={messages} members={members} />
    </section>
  );
}
