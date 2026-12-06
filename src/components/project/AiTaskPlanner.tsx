"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { addPlanTasksAction, planTasksAction } from "@/lib/aiActions";
import type { PlanResult } from "@/lib/aiTypes";

/** AI 任务拆解（V14）：写一句需求，拆成可执行子任务，勾选后直接进看板。
 *  没有配置 API Key 时自动走本地规则，界面上会明确标出来，不会假装是模型结果。 */
const EXAMPLES = [
  "做一个在线课程平台：学生选课、老师上传课件、到期提醒",
  "给小组作业加一个进度看板，能拖拽任务、看谁做完了",
  "做一个二手书交易小程序：发布、搜索、私聊卖家",
];

/** 提交按钮：服务端 Action 进行中时禁用，防止连续点击重复写入 */
function AddPlanSubmitButton({ count }: { count: number }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || count === 0}
      className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
    >
      {pending ? "加入中…" : `加入看板（${count}）`}
    </button>
  );
}

function Stars({ level }: { level: number }) {
  return (
    <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
      {"★".repeat(level)}
      {"☆".repeat(5 - level)}
    </span>
  );
}

export default function AiTaskPlanner({
  projectId,
  aiReady,
}: {
  projectId: string;
  aiReady: boolean;
}) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PlanResult | null>(null);
  const [checked, setChecked] = useState<number[]>([]);
  const [error, setError] = useState("");

  async function handlePlan() {
    if (!input.trim()) {
      setError("先用一句话描述你要做什么");
      return;
    }
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const res = await planTasksAction(projectId, input);
      if (!res.ok) {
        setError(res.error);
      } else {
        setResult(res.result);
        setChecked(res.result.items.map((_, i) => i));
        if (res.result.items.length === 0) setError(res.result.note ?? "没有拆出可用的任务");
      }
    } catch {
      setError("请求失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }

  const chosen = result ? result.items.filter((_, i) => checked.includes(i)) : [];

  return (
    <section className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50/60 to-white p-6 shadow-card dark:border-violet-900/60 dark:from-violet-900/10 dark:to-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-slate-100">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-violet-500 to-fuchsia-500 text-[11px] font-bold text-white">
              AI
            </span>
            AI 任务拆解
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            写一句需求，自动拆成可执行的子任务；勾选后直接进看板，难度和紧急度已经估好
          </p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
            aiReady
              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
              : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
          }`}
        >
          {aiReady ? "已接入模型" : "未配置模型 · 本地规则"}
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !loading) handlePlan();
          }}
          placeholder="例如：做一个在线课程平台，学生选课、老师上传课件"
          className="flex-1 rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200 dark:border-violet-900 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
        />
        <button
          type="button"
          onClick={handlePlan}
          disabled={loading}
          className="rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-sm font-medium text-white shadow-card transition hover:from-violet-700 hover:to-fuchsia-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "拆解中…" : "AI 拆解"}
        </button>
      </div>

      <div className="mt-2 flex flex-wrap gap-2">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => setInput(example)}
            className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-500 transition hover:border-violet-300 hover:text-violet-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-violet-700 dark:hover:text-violet-300"
          >
            {example.length > 22 ? `${example.slice(0, 22)}…` : example}
          </button>
        ))}
      </div>

      {error && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-900/30 dark:text-red-300">
          {error}
        </p>
      )}

      {result && result.items.length > 0 && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/50">
          <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            拆出 {result.items.length} 个任务
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] ${
                result.source === "ai"
                  ? "bg-violet-50 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"
                  : "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300"
              }`}
            >
              {result.source === "ai" ? "模型生成" : "本地规则"}
            </span>
            {result.note && <span className="text-slate-400">{result.note}</span>}
          </p>

          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-700">
            {result.items.map((item, index) => (
              <li key={`${item.title}-${index}`} className="flex items-start gap-2 py-2">
                <input
                  type="checkbox"
                  checked={checked.includes(index)}
                  onChange={(e) =>
                    setChecked((prev) =>
                      e.target.checked ? [...prev, index] : prev.filter((i) => i !== index)
                    )
                  }
                  className="mt-1"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-700 dark:text-slate-200">{item.title}</p>
                  <p className="mt-0.5 flex items-center gap-3">
                    <span className="text-[11px] text-slate-400">
                      难度 <Stars level={item.difficulty} />
                    </span>
                    <span className="text-[11px] text-slate-400">
                      紧急 <Stars level={item.urgency} />
                    </span>
                  </p>
                </div>
              </li>
            ))}
          </ul>

          <form action={addPlanTasksAction} className="mt-3 flex items-center justify-between gap-3">
            <input type="hidden" name="projectId" value={projectId} />
            <input type="hidden" name="items" value={JSON.stringify(chosen)} />
            <p className="text-[11px] text-slate-400">
              加入后是「待办」状态，负责人可以之后再分
            </p>
            <AddPlanSubmitButton count={chosen.length} />
          </form>
        </div>
      )}
    </section>
  );
}
