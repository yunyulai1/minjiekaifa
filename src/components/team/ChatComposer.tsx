"use client";

import { useRef } from "react";
import { postTeamMessageAction } from "@/lib/messageActions";
import type { MentionUser } from "@/lib/mentions";
import MentionTextarea from "./MentionTextarea";
import FormSubmitButton from "@/components/FormSubmitButton";
import FormLock from "@/components/FormLock";

/** 聊天室输入表单（客户端）：发送期间禁用按钮 + 同步提交锁，
 *  手快连点两下不会把同一条消息发两遍。 */
export default function ChatComposer({
  teamId,
  members,
  linkableTasks,
}: {
  teamId: string;
  members: MentionUser[];
  linkableTasks: Array<{ id: string; title: string }>;
}) {
  const lockRef = useRef(false);

  return (
    <form
      action={postTeamMessageAction}
      onSubmit={(e) => {
        if (lockRef.current) {
          e.preventDefault();
          return;
        }
        lockRef.current = true;
      }}
      className="mt-4 rounded-xl bg-white p-3 shadow-card dark:bg-slate-800"
    >
      <FormLock lockRef={lockRef} />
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
                className="max-w-[12rem] rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100"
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
        <FormSubmitButton
          pendingText="发送中…"
          className="rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-card transition hover:from-blue-700 hover:to-indigo-700 hover:shadow-card-hover"
        >
          发送
        </FormSubmitButton>
      </div>
    </form>
  );
}
