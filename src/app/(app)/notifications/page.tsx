import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getUnreadCounts, getReminders, getMyMentions, getUnblockedEvents, getReviewEvents, getAdminPendingRequests, getUserTeams } from "@/lib/queries";
import { localToday, addDaysToDate, formatDate, formatDateTime, dueState } from "@/lib/format";
import MarkNotificationsRead from "@/components/MarkNotificationsRead";
import Icon from "@/components/Icon";

/** 通知中心（独立页面，侧边栏 🔔 入口）：
 *  汇总 @提及（全部）+ 任务解锁（V7）+ 截止提醒 + 各团队未读消息；
 *  进入本页即自动标记全部通知已读（客户端 effect）。 */
export default async function NotificationsPage() {
  const user = await requireUser();
  const seenAt = user.notifSeenAt;
  const todayStr = localToday();

  // @提及不再截断在 50 条：全部展示，避免第 51 条（最早的未读）看不到也无处翻页
  const mentions = getMyMentions(user.id, 1000);
  const unblocked = getUnblockedEvents(user.id, 50);
  const reviewEvents = getReviewEvents(user.id, 50);
  const joinRequests = getAdminPendingRequests(user.id, 50);
  const reminders = getReminders(user.id, addDaysToDate(localToday(), 2));
  const { teamUnread } = getUnreadCounts(user.id);
  const isAnyAdmin = getUserTeams(user.id).some((t) => t.role === "admin");

  const isUnread = (createdAt: string) => !seenAt || createdAt > seenAt;
  const mentionUnreadCount = mentions.filter((m) => isUnread(m.createdAt)).length;
  const unblockUnreadCount = unblocked.filter((e) => isUnread(e.createdAt)).length;
  const reviewUnreadCount = reviewEvents.filter((e) => isUnread(e.createdAt)).length;
  const joinUnreadCount = joinRequests.filter((r) => isUnread(r.createdAt)).length;
  const reminderUnreadCount = reminders.filter((r) =>
    isUnread(r.taskUpdatedAt)
  ).length;

  /** V10：提交/审核事件的中文描述 */
  const reviewEventText = (kind: "submitted" | "approved" | "rejected") =>
    kind === "submitted"
      ? "有新的提交待审核"
      : kind === "approved"
        ? "的提交已通过，任务完成"
        : "的提交被打回";

  return (
    <div className="space-y-6">
      <MarkNotificationsRead />

      <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-2.5 text-xs text-blue-700 dark:border-blue-900/50 dark:bg-blue-900/30 dark:text-blue-300">
        进入本页会自动把 @提及、截止提醒和任务事件{isAnyAdmin ? "、入队/退队申请" : ""}标记为已读；团队聊天的未读需要进入聊天室后清除
      </div>

      {/* ---------- @提及 ---------- */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-slate-100">
          <Icon name="at" className="h-4.5 w-4.5 text-violet-500" />
          @ 我的提及
          {mentionUnreadCount > 0 && (
            <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white">
              {mentionUnreadCount} 条未读
            </span>
          )}
        </h2>

        {mentions.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-400 dark:bg-slate-800/60 dark:text-slate-500">
            还没有人 @ 你，去聊天室冒个泡吧
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {mentions.map((m) => {
              const unread = isUnread(m.createdAt);
              return (
                <li key={m.messageId}>
                  <Link
                    href={`/teams/${m.teamId}/discussion`}
                    className={`block rounded-xl border px-4 py-3 transition ${
                      unread
                        ? "border-blue-200 bg-blue-50/70 hover:border-blue-400 dark:border-blue-800 dark:bg-blue-900/20 dark:hover:border-blue-600"
                        : "border-slate-100 hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:hover:border-blue-700"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        {m.teamName}
                      </span>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        {m.userName}
                      </span>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500">
                        {formatDateTime(m.createdAt)}
                      </span>
                      {unread && (
                        <span className="ml-auto rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          新
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-sm text-slate-700 dark:text-slate-200">
                      {m.content}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ---------- 任务解锁（V7） ---------- */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-slate-100">
          <Icon name="rocket" className="h-4.5 w-4.5 text-emerald-500" />
          任务解锁
          {unblockUnreadCount > 0 && (
            <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white">
              {unblockUnreadCount} 条未读
            </span>
          )}
        </h2>
        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
          我负责的任务的前置任务已全部完成，可以开工/交付了
        </p>

        {unblocked.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-400 dark:bg-slate-800/60 dark:text-slate-500">
            没有任务解锁通知
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {unblocked.map((e) => {
              const unread = isUnread(e.createdAt);
              return (
                <li key={e.eventId}>
                  <Link
                    href={`/projects/${e.projectId}`}
                    className={`block rounded-xl border px-4 py-3 transition ${
                      unread
                        ? "border-blue-200 bg-blue-50/70 hover:border-blue-400 dark:border-blue-800 dark:bg-blue-900/20 dark:hover:border-blue-600"
                        : "border-slate-100 hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:hover:border-blue-700"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        任务「{e.title}」已解锁，可以开工了
                      </p>
                      {unread && (
                        <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          新
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                      {e.projectName} · {formatDateTime(e.createdAt)}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ---------- 提交与审核（V10） ---------- */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-slate-100">
          <Icon name="clipboard" className="h-4.5 w-4.5 text-amber-500" />
          提交与审核
          {reviewUnreadCount > 0 && (
            <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white">
              {reviewUnreadCount} 条未读
            </span>
          )}
        </h2>
        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
          {isAnyAdmin
            ? "组员提交交付物待你审核；你自己的提交被审核后也会通知你"
            : "你提交的作业被通过或打回后会在这里通知你"}
        </p>

        {reviewEvents.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-400 dark:bg-slate-800/60 dark:text-slate-500">
            没有提交与审核通知
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {reviewEvents.map((e) => {
              const unread = isUnread(e.createdAt);
              return (
                <li key={e.eventId}>
                  <Link
                    href={`/projects/${e.projectId}`}
                    className={`block rounded-xl border px-4 py-3 transition ${
                      unread
                        ? "border-blue-200 bg-blue-50/70 hover:border-blue-400 dark:border-blue-800 dark:bg-blue-900/20 dark:hover:border-blue-600"
                        : "border-slate-100 hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:hover:border-blue-700"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          e.kind === "approved"
                            ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300"
                            : e.kind === "rejected"
                              ? "bg-red-50 text-red-600 dark:bg-red-900/40 dark:text-red-300"
                              : "bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                        }`}
                      >
                        {e.kind === "submitted" ? "待审核" : e.kind === "approved" ? "已通过" : "已打回"}
                      </span>
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        任务「{e.title}」
                        {reviewEventText(e.kind)}
                      </p>
                      {unread && (
                        <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          新
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                      {e.projectName}
                      {e.actorName && (
                        <span>
                          {" · "}
                          {e.kind === "submitted" ? "提交人" : "审核人"}：
                          <span className="text-slate-500 dark:text-slate-400">{e.actorName}</span>
                        </span>
                      )}
                      {" · "}
                      {formatDateTime(e.createdAt)}
                    </p>
                    {e.reviewNote && (
                      <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                        打回原因：{e.reviewNote}
                      </p>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ---------- 入队与退出申请（V11）：仅管理员会收到审批类通知 ---------- */}
      {isAnyAdmin && (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-slate-100">
          <Icon name="users" className="h-4.5 w-4.5 text-emerald-500" />
          入队与退出申请
          {joinUnreadCount > 0 && (
            <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white">
              {joinUnreadCount} 条未读
            </span>
          )}
        </h2>
        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
          你作为管理员的团队收到的待审核申请，到成员页审批
        </p>

        {joinRequests.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-400 dark:bg-slate-800/60 dark:text-slate-500">
            没有待审核的入队/退队申请
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {joinRequests.map((r) => {
              const unread = isUnread(r.createdAt);
              return (
                <li key={r.id}>
                  <Link
                    href={`/teams/${r.teamId}/members`}
                    className={`block rounded-xl border px-4 py-3 transition ${
                      unread
                        ? "border-blue-200 bg-blue-50/70 hover:border-blue-400 dark:border-blue-800 dark:bg-blue-900/20 dark:hover:border-blue-600"
                        : "border-slate-100 hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:hover:border-blue-700"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          r.kind === "join"
                            ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300"
                            : "bg-orange-50 text-orange-600 dark:bg-orange-900/40 dark:text-orange-300"
                        }`}
                      >
                        {r.kind === "join" ? "申请加入" : "申请退出"}
                      </span>
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        {r.requesterName} · 团队「{r.teamName}」
                      </p>
                      {unread && (
                        <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          新
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                      {formatDateTime(r.createdAt)} · 点击前往成员页审批
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      )}

      {/* ---------- 截止提醒 ---------- */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-slate-100">
          <Icon name="clock" className="h-4.5 w-4.5 text-amber-500" />
          截止提醒
          {reminderUnreadCount > 0 && (
            <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white">
              {reminderUnreadCount} 条未读
            </span>
          )}
        </h2>
        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
          我负责的未完成任务（截止 ≤ 未来 48 小时或已逾期）；管理员额外看到所在团队全部
        </p>

        {reminders.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-400 dark:bg-slate-800/60 dark:text-slate-500">
            没有待处理的截止提醒 🎉
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {reminders.map((r) => {
              const unread = isUnread(r.taskUpdatedAt);
              const overdue = dueState(r.dueDate, false);
              return (
                <li key={r.taskId}>
                  <Link
                    href={`/projects/${r.projectId}`}
                    className={`block rounded-xl border px-4 py-3 transition ${
                      unread
                        ? "border-blue-200 bg-blue-50/70 hover:border-blue-400 dark:border-blue-800 dark:bg-blue-900/20 dark:hover:border-blue-600"
                        : "border-slate-100 hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:hover:border-blue-700"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        {r.title}
                      </p>
                      {unread && (
                        <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          新
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                      {r.projectName} · 截止 {formatDate(r.dueDate)}
                      {overdue !== null ? (
                        <span className="ml-1 font-medium text-red-500">
                          已逾期 {overdue} 天
                        </span>
                      ) : r.dueDate === todayStr ? (
                        <span className="ml-1 font-medium text-red-500">今日截止</span>
                      ) : null}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ---------- 团队未读消息 ---------- */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-slate-100">
          <Icon name="message-circle" className="h-4.5 w-4.5 text-blue-500" />
          团队聊天室未读
        </h2>

        {teamUnread.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-400 dark:bg-slate-800/60 dark:text-slate-500">
            所有团队的聊天室都已读到最新
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {teamUnread.map((t) => (
              <li key={t.teamId}>
                <Link
                  href={`/teams/${t.teamId}/discussion`}
                  className="flex items-center justify-between rounded-xl border border-slate-100 px-4 py-3 transition hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:hover:border-blue-700"
                >
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    {t.teamName}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      有 {t.unread} 条未读消息
                    </span>
                    <span className="text-blue-600 dark:text-blue-400">→</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
