"use client";

// V8：聊天室消息流（客户端组件）——
//  ⑤ 时间分组（今天/昨天/日期分割线）+ ③ 已读回执 + ④ 撤回（软删除占位）
//  + ⑥ 加载更早（分页 API 追加）+ SSE 实时推送（1~2 秒到达）
//  + ② 新消息提示条（翻历史时不打断，点击才跳到最新）
// V9：微信式消息布局——头像 + 带尾巴气泡 + 姓名标签，同一人连续消息合并
//  （只在最新一条显示头像/尾巴/姓名），灰底白气泡，已读回执为气泡下方小徽章
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { splitMentions, type MentionUser } from "@/lib/mentions";
import { withdrawMessageAction } from "@/lib/messageActions";
import { markTeamReadAction } from "@/lib/notificationActions";
import { chatGroupLabel, localToday } from "@/lib/format";
import { nameClass } from "@/lib/colors";
import UserAvatar from "@/components/UserAvatar";
import Icon from "../Icon";
import type { TeamMessageWithUser } from "@/db/types";

export default function ChatFeed({
  teamId,
  userId,
  initialMessages,
  members,
}: {
  teamId: string;
  userId: string;
  initialMessages: TeamMessageWithUser[];
  members: MentionUser[];
}) {
  const router = useRouter();
  const [older, setOlder] = useState<TeamMessageWithUser[]>([]);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(initialMessages.length >= 50);
  const [olderError, setOlderError] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const atTopRef = useRef(true);
  const firstItemRef = useRef<HTMLDivElement | null>(null);
  // 记住上一次的服务端消息窗口：SSE 刷新把窗口整体往前推时，
  // 旧窗口里比新窗口更早的消息要保留，否则第 50~51 条交界处会漏消息。
  const prevInitialRef = useRef<TeamMessageWithUser[]>(initialMessages);

  const messages = [...initialMessages, ...older];
  const earliestMessage = messages.length ? messages[messages.length - 1] : null;

  useEffect(() => {
    const prev = prevInitialRef.current;
    prevInitialRef.current = initialMessages;
    if (prev.length === 0) return;
    const newIds = new Set(initialMessages.map((m) => m.id));
    const oldest = initialMessages[initialMessages.length - 1];
    const retained = prev.filter(
      (m) => !newIds.has(m.id) && (!oldest || m.createdAt <= oldest.createdAt)
    );
    if (retained.length === 0) return;
    setOlder((prevOlder) => {
      const ids = new Set(prevOlder.map((m) => m.id));
      const add = retained.filter((m) => !ids.has(m.id));
      if (add.length === 0) return prevOlder;
      return [...prevOlder, ...add].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
    });
  }, [initialMessages]);

  // 最新一条消息是否在视口内（决定新消息是直接刷出还是显示提示条）
  useEffect(() => {
    const el = firstItemRef.current;
    if (!el) {
      atTopRef.current = true;
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        atTopRef.current = entries[0]?.isIntersecting ?? true;
      },
      { rootMargin: "0px 0px 0px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [initialMessages[0]?.id]);

  // SSE 实时推送：服务端 1.5 秒查一次库，有新消息立刻推到这里
  useEffect(() => {
    const es = new EventSource(`/api/teams/${teamId}/events`);
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        const n = typeof data.n === "number" ? data.n : 1;
        if (document.visibilityState !== "visible") {
          // 页面在后台：只计数，切回来看到提示条
          setNewCount((c) => c + n);
          return;
        }
        if (atTopRef.current) {
          // 正看着最新消息：先刷新已读时间再重渲染，否则侧栏/铃铛会一直显示未读红点
          setNewCount(0);
          void markTeamReadAction(teamId)
            .finally(() => router.refresh())
            .catch(() => {});
        } else {
          // 正在翻历史记录：不打断，浮出提示条
          setNewCount((c) => c + n);
        }
      } catch {
        // 坏数据忽略
      }
    };
    return () => es.close();
  }, [teamId, router]);

  async function loadOlder() {
    if (loadingOlder || !earliestMessage) return;
    setLoadingOlder(true);
    setOlderError(false);
    try {
      const res = await fetch(
        `/api/teams/${teamId}/messages?before=${encodeURIComponent(
          earliestMessage.createdAt
        )}&beforeId=${encodeURIComponent(earliestMessage.id)}`
      );
      if (!res.ok) throw new Error("load failed");
      const data = await res.json();
      setOlder((prev) => {
        const ids = new Set(prev.map((m) => m.id));
        const initialIds = new Set(initialMessages.map((m) => m.id));
        const add = (data.messages as TeamMessageWithUser[]).filter(
          (m) => !ids.has(m.id) && !initialIds.has(m.id)
        );
        return [...prev, ...add].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        );
      });
      setHasMore(!!data.hasMore);
    } catch {
      // 加载失败不能永久判定“没有更早消息”，保留按钮让用户重试
      setOlderError(true);
    } finally {
      setLoadingOlder(false);
    }
  }

  function jumpToNewest() {
    setNewCount(0);
    window.scrollTo({ top: 0, behavior: "smooth" });
    // 用户主动跳到最新消息时也把该团队标记为已读
    void markTeamReadAction(teamId)
      .finally(() => router.refresh())
      .catch(() => {});
  }

  // 时间分组：消息已按最新在前排序，相邻同组消息合并，组间插分割线
  const todayKey = localToday();
  const groups: Array<{ label: string; items: TeamMessageWithUser[] }> = [];
  for (const m of messages) {
    const label = chatGroupLabel(m.createdAt, todayKey);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(m);
    else groups.push({ label, items: [m] });
  }

  return (
    <div className="relative">
      {/* ② 新消息提示条：不打断阅读，点击才跳到最新（V9：渐变 + 浮起阴影） */}
      {newCount > 0 && (
        <button
          onClick={jumpToNewest}
          className="fixed left-1/2 top-20 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-1.5 text-xs font-medium text-white shadow-pop transition hover:from-blue-700 hover:to-indigo-700"
        >
          <Icon name="chevron-down" className="h-3 w-3" />
          有 {newCount} 条新消息
        </button>
      )}

      {messages.length === 0 ? (
        <p className="mt-4 flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-white/60 px-4 py-8 text-center text-sm text-slate-400 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-500">
          <Icon name="message-circle" className="h-8 w-8 text-slate-300 dark:text-slate-600" />
          还没有消息，来开启第一个话题吧
        </p>
      ) : (
        <div className="mt-5 space-y-3">
          {groups.map((g) => (
            <div key={g.label} className="space-y-3">
              {/* ⑤ 时间分割线（V9：微信式居中灰字） */}
              <p className="py-1 text-center text-[10px] text-slate-400 dark:text-slate-500">
                {g.label}
              </p>
              {g.items.map((m, idx) => {
                const mine = m.userId === userId;
                // 微信式连续消息合并：同一人连发时，只在最新一条显示头像/尾巴/姓名，
                // 其余消息头像位置留空对齐（撤回消息单独成段）
                const prev = g.items[idx - 1];
                const isRunStart =
                  !prev ||
                  prev.userId !== m.userId ||
                  !!prev.withdrawnAt ||
                  !!m.withdrawnAt;
                return (
                  <div
                    key={m.id}
                    ref={m.id === initialMessages[0]?.id ? firstItemRef : undefined}
                    className={`flex gap-3 ${mine ? "flex-row-reverse" : ""}`}
                  >
                    {/* 头像：按名字自动取色 */}
                    {isRunStart ? (
                      <UserAvatar
                        userId={m.userId}
                        name={m.userName}
                        size={32}
                        className="mt-4"
                      />
                    ) : (
                      <span className="h-8 w-8 shrink-0" />
                    )}
                    <div
                      className={`flex max-w-[75%] flex-col ${
                        mine ? "items-end" : "items-start"
                      }`}
                    >
                      {/* 姓名标签：仅别人的一段消息开头显示（自己的消息微信不显示名字） */}
                      {isRunStart && !mine && (
                        <p className={`mb-1 text-xs font-medium ${nameClass(m.userName)}`}>
                          {m.userName}
                        </p>
                      )}
                      {/* 气泡（微信式：圆角 + 指向头像的小尾巴） */}
                      <div
                        className={`relative rounded-lg px-3 py-2 shadow-card ${
                          mine
                            ? "bg-gradient-to-br from-blue-500 to-indigo-600"
                            : "bg-white dark:bg-slate-800"
                        }`}
                      >
                        {isRunStart && (
                          <span
                            className={`absolute top-3 h-2.5 w-2.5 rotate-45 rounded-[2px] ${
                              mine
                                ? "-right-1 bg-blue-500"
                                : "-left-1 bg-white dark:bg-slate-800"
                            }`}
                          />
                        )}
                        {/* V7：#任务名 徽章 + ④ 撤回按钮 */}
                        {(m.taskId || m.canWithdraw) && (
                          <div
                            className={`mb-0.5 flex flex-wrap items-center gap-x-2 ${
                              mine ? "justify-end" : ""
                            }`}
                          >
                            {m.taskId && m.taskTitle && (
                              <Link
                                href={
                                  m.taskProjectId
                                    ? `/projects/${m.taskProjectId}?task=${m.taskId}#task-${m.taskId}`
                                    : "#"
                                }
                                className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
                                  mine
                                    ? "bg-white/15 text-blue-50 hover:bg-white/25"
                                    : "bg-blue-100 text-blue-700 hover:bg-blue-200 dark:bg-blue-900/50 dark:text-blue-300 dark:hover:bg-blue-900/70"
                                }`}
                              >
                                #{m.taskTitle}
                              </Link>
                            )}
                            {m.canWithdraw && (
                              <form action={withdrawMessageAction}>
                                <input type="hidden" name="messageId" value={m.id} />
                                <input type="hidden" name="teamId" value={teamId} />
                                <button
                                  type="submit"
                                  className="text-[10px] text-blue-100/80 transition hover:text-white"
                                >
                                  撤回
                                </button>
                              </form>
                            )}
                          </div>
                        )}
                        {m.withdrawnAt ? (
                          <p
                            className={`mt-0.5 text-sm italic leading-relaxed ${
                              mine ? "text-blue-100" : "text-slate-400 dark:text-slate-500"
                            }`}
                          >
                            此消息已撤回
                          </p>
                        ) : (
                          <p
                            className={`mt-0.5 whitespace-pre-wrap text-sm leading-relaxed ${
                              mine ? "text-white" : "text-slate-700 dark:text-slate-200"
                            }`}
                          >
                            {splitMentions(m.content, members).map((seg, i) =>
                              seg.userId ? (
                                <span
                                  key={i}
                                  className="rounded bg-blue-100 px-0.5 font-medium text-blue-700 dark:bg-blue-900/50 dark:text-blue-300"
                                >
                                  {seg.text}
                                </span>
                              ) : (
                                <span key={i}>{seg.text}</span>
                              )
                            )}
                          </p>
                        )}
                      </div>
                      {/* ③ 已读回执徽章：气泡下方，自己的靠右、别人的靠左 */}
                      {!m.withdrawnAt && (
                        <span
                          className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium shadow-card ${
                            mine
                              ? "bg-white/90 text-blue-600 dark:bg-slate-800/90 dark:text-blue-300"
                              : "bg-white/90 text-slate-500 dark:bg-slate-800/90 dark:text-slate-400"
                          }`}
                        >
                          <Icon name="eye" className="h-3.5 w-3.5" />
                          已读 {m.readCount} 人
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* ⑥ 加载更早消息（分页 API，刷新页面回到最近 50 条） */}
      {messages.length > 0 && (
        <div className="mt-4 text-center">
          {hasMore ? (
            <button
              onClick={loadOlder}
              disabled={loadingOlder}
              className="rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs text-slate-500 shadow-card transition hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-indigo-700 dark:hover:text-indigo-300"
            >
              {loadingOlder
                ? "加载中…"
                : olderError
                  ? "加载失败，点此重试"
                  : "加载更早消息"}
            </button>
          ) : (
            <p className="text-xs text-slate-400 dark:text-slate-500">
              没有更早的消息了
            </p>
          )}
        </div>
      )}
    </div>
  );
}
