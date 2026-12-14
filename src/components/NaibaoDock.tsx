"use client";

// 奶包（V15）：侧边栏常驻入口 + 浮层面板，一个元气型问答 AI。
// 对话只存在浏览器本地（localStorage），不写数据库，也不进通知/聊天记录。
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { askNaibaoAction } from "@/lib/naibaoActions";
import type { ChatMessage } from "@/lib/naibao";
import Icon from "./Icon";

/** 对话按用户隔离：同一浏览器切号后不能看到上一位用户的 AI 对话 */
const storageKey = (userId: string) => `naibao.chat.v1:${userId}`;

type UiMessage = ChatMessage & { local?: boolean };

const WELCOME: UiMessage = {
  role: "assistant",
  content:
    "嗨，我是奶包～ 排期、报错、周报怎么写、这页怎么用，都可以问我。先说你现在卡在哪一步？",
};

const QUICK = [
  "本周该交什么？",
  "我该先做什么？",
  "进度落后了怎么办",
  "骂我两句",
];

export default function NaibaoDock({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<UiMessage[]>([WELCOME]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [strict, setStrict] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // 标记已加载过哪个用户的本地记录，避免加载前的默认欢迎语把旧对话覆盖掉
  const loadedUserRef = useRef<string | null>(null);

  // 打开时恢复当前用户上一次的对话（切号后加载各自的记录）
  useEffect(() => {
    setNote(null);
    let restored: UiMessage[] = [WELCOME];
    try {
      const raw = localStorage.getItem(storageKey(userId));
      if (raw) {
        const parsed = JSON.parse(raw) as UiMessage[];
        if (Array.isArray(parsed) && parsed.length) {
          restored = parsed.filter((m) => m && m.content && m.role);
        }
      }
    } catch {
      /* 本地数据坏了就用默认欢迎语 */
    }
    loadedUserRef.current = userId;
    setMessages(restored);
  }, [userId]);

  useEffect(() => {
    // 还没为该用户加载完本地记录时不要写，避免覆盖上一次对话
    if (loadedUserRef.current !== userId) return;
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify(messages.slice(-30)));
    } catch {
      /* 存不下不影响使用 */
    }
  }, [messages, userId]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, pending]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 80);
  }, [open]);

  async function send(text?: string, forceStrict = false) {
    const content = (text ?? input).trim();
    if (!content || pending) return;

    const useStrict = forceStrict || strict;
    if (forceStrict) setStrict(true);

    const next: UiMessage[] = [...messages, { role: "user", content }];
    setMessages(next);
    setInput("");
    setPending(true);
    setNote(null);

    try {
      const res = await askNaibaoAction(
        next.map((m) => ({ role: m.role, content: m.content })) as ChatMessage[],
        typeof window !== "undefined" ? window.location.pathname : "/",
        useStrict ? "strict" : "normal"
      );

      if (!res.ok) {
        setMessages([
          ...next,
          { role: "assistant", content: `奶包暂时连不上：${res.error}` },
        ]);
        return;
      }
      setMessages([
        ...next,
        {
          role: "assistant",
          content: res.result.reply,
          local: res.result.source === "local",
        },
      ]);
      if (res.result.note) setNote(res.result.note);
    } catch {
      // 网络异常/超时也要解除“正在想”，否则面板会永久锁死
      setMessages([
        ...next,
        { role: "assistant", content: "奶包暂时连不上，稍后再试一次。" },
      ]);
    } finally {
      setPending(false);
    }
  }

  function clearChat() {
    setMessages([WELCOME]);
    setNote(null);
    try {
      localStorage.removeItem(storageKey(userId));
    } catch {
      /* ignore */
    }
  }

  return (
    <>
      {/* 桌面端：贴在侧栏用户卡片上方 */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="问问奶包"
        className="fixed bottom-[76px] left-3 z-30 hidden w-[216px] items-center gap-2.5 rounded-xl border border-amber-200/70 bg-white/80 px-2.5 py-2 text-left shadow-card transition hover:bg-white md:flex dark:border-amber-300/20 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] print:hidden"
      >
        <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full ring-2 ring-amber-200 dark:ring-amber-400/40">
          <Image src="/naibao.png" alt="奶包" fill sizes="36px" className="object-cover" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">奶包</span>
          <span className="block truncate text-[11px] text-amber-600 dark:text-amber-400">
            元气 AI · 在线
          </span>
        </span>
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
      </button>

      {/* 移动端：右下角悬浮球（侧栏在 md 以下隐藏） */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="问问奶包"
        className="fixed bottom-4 right-4 z-40 flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-2 border-white shadow-lg md:hidden dark:border-slate-700 print:hidden"
      >
        <Image src="/naibao.png" alt="奶包" fill sizes="48px" className="object-cover" />
      </button>

      {open && (
        <div className="fixed bottom-3 left-3 right-3 z-50 flex max-h-[78vh] flex-col overflow-hidden rounded-2xl border border-amber-200/70 bg-white shadow-2xl md:bottom-4 md:left-64 md:right-auto md:w-[380px] dark:border-slate-700 dark:bg-slate-900 print:hidden">
          {/* 头部 */}
          <div className="flex shrink-0 items-center gap-2.5 bg-gradient-to-r from-amber-100 via-yellow-50 to-orange-100 px-3.5 py-2.5 dark:from-amber-500/15 dark:via-slate-800 dark:to-slate-800">
            <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full ring-2 ring-white dark:ring-slate-700">
              <Image src="/naibao.png" alt="奶包" fill sizes="36px" className="object-cover" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
                奶包
                <span className="rounded-full bg-white/70 px-1.5 py-0.5 text-[10px] font-normal text-amber-700 dark:bg-slate-700 dark:text-amber-300">
                  元气 AI
                </span>
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                问一句，先动起来
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStrict((v) => !v)}
              title={strict ? "切回正常语气" : "让奶包说话更直接一点"}
              className={
                strict
                  ? "shrink-0 rounded-md bg-orange-500 px-1.5 py-1 text-[11px] font-medium text-white transition hover:bg-orange-600"
                  : "shrink-0 rounded-md border border-slate-300/70 px-1.5 py-1 text-[11px] text-slate-600 transition hover:bg-white/70 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
              }
            >
              {strict ? "上强度中" : "上强度"}
            </button>
            <button
              type="button"
              onClick={clearChat}
              title="清空对话"
              className="rounded-md px-1.5 py-1 text-[11px] text-slate-500 transition hover:bg-white/70 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700"
            >
              清空
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="关闭"
              className="rounded-md px-1.5 py-1 text-slate-500 transition hover:bg-white/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"
            >
              <Icon name="x" className="h-4 w-4" />
            </button>
          </div>

          {/* 消息区 */}
          <div
            ref={listRef}
            className="min-h-[140px] flex-1 space-y-2.5 overflow-y-auto bg-slate-50/70 px-3 py-3 dark:bg-slate-950/40"
          >
            {messages.map((m, i) => (
              <div key={i} className={m.role === "user" ? "flex justify-end" : "flex items-start gap-2"}>
                {m.role === "assistant" && (
                  <span className="relative mt-0.5 h-6 w-6 shrink-0 overflow-hidden rounded-full ring-1 ring-amber-200 dark:ring-amber-400/40">
                    <Image src="/naibao.png" alt="" fill sizes="24px" className="object-cover" />
                  </span>
                )}
                <div className={m.role === "user" ? "max-w-[85%]" : "max-w-[82%]"}>
                  <div
                    className={
                      m.role === "user"
                        ? "whitespace-pre-wrap rounded-2xl rounded-br-sm bg-blue-600 px-3 py-2 text-[13px] leading-relaxed text-white"
                        : "whitespace-pre-wrap rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3 py-2 text-[13px] leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    }
                  >
                    {m.content}
                  </div>
                  {m.local && (
                    <p className="mt-1 pl-1 text-[10px] text-slate-400 dark:text-slate-500">
                      本地话术 · 模型未接入时也能回应
                    </p>
                  )}
                </div>
              </div>
            ))}

            {pending && (
              <div className="flex items-start gap-2">
                <span className="relative mt-0.5 h-6 w-6 shrink-0 overflow-hidden rounded-full ring-1 ring-amber-200 dark:ring-amber-400/40">
                  <Image src="/naibao.png" alt="" fill sizes="24px" className="object-cover" />
                </span>
                <div className="rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3 py-2 text-[12px] text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                  奶包正在想…
                </div>
              </div>
            )}
          </div>

          {/* 快捷问题 */}
          {messages.length <= 2 && !pending && (
            <div className="shrink-0 border-t border-slate-100 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap gap-1.5">
                {QUICK.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void send(q, q === "骂我两句")}
                    className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-amber-500/50 dark:hover:bg-amber-500/10"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {note && (
            <p className="shrink-0 bg-amber-50 px-3 py-1 text-[10px] leading-snug text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
              {note}
            </p>
          )}

          {/* 输入区 */}
          <div className="shrink-0 border-t border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                  if (e.key === "Escape") setOpen(false);
                }}
                rows={2}
                maxLength={800}
                placeholder="问奶包：这步该从哪开始？"
                className="max-h-24 min-h-[42px] flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-[13px] leading-snug text-slate-800 outline-none transition focus:border-amber-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => void send()}
                disabled={pending || !input.trim()}
                className="shrink-0 rounded-xl bg-amber-500 px-3 py-2 text-[13px] font-medium text-white transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                发送
              </button>
            </div>
            <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
              Enter 发送 · Shift+Enter 换行 · 对话只存在本机
            </p>
          </div>
        </div>
      )}
    </>
  );
}
