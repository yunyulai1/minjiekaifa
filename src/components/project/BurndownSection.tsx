import { getBurndown, type BurndownState } from "@/lib/burndown";
import BurndownChart from "./BurndownChart";

/** 项目燃尽图区块：把「说好的进度」和「真实进度」画在同一张图上。
 *  数据来自 lib/burndown（只读），图表由纯 SVG 组件绘制，不引入任何图表库。 */
const STATE_META: Record<BurndownState, { label: string; cls: string }> = {
  done: {
    label: "已燃尽",
    cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  },
  ahead: {
    label: "领先计划",
    cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  },
  healthy: {
    label: "按计划",
    cls: "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  },
  slow: {
    label: "落后计划",
    cls: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  },
  danger: {
    label: "进度告急",
    cls: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  },
};

export default function BurndownSection({ projectId }: { projectId: string }) {
  const data = getBurndown(projectId);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">燃尽图</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            剩余加权工作量（难度 + 紧急度）随时间的走势；灰色虚线是按全部任务总量平摊到计划周期的理想节奏
          </p>
        </div>
        {data && (
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-medium ${STATE_META[data.state].cls}`}
          >
            {STATE_META[data.state].label}
          </span>
        )}
      </div>

      {!data ? (
        <div className="mt-5 rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400 dark:border-slate-700 dark:text-slate-500">
          项目还没有任务，创建任务后这里会出现燃尽曲线
        </div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500 dark:text-slate-400">今日剩余</div>
              <div className="mt-0.5 text-lg font-bold text-indigo-600 dark:text-indigo-400">
                {data.remainingNow}
                <span className="ml-1 text-xs font-normal text-slate-400">点</span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500 dark:text-slate-400">已燃尽</div>
              <div className="mt-0.5 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {data.doneWeight}
                <span className="ml-1 text-xs font-normal text-slate-400">
                  / {data.totalWeight} 点
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500 dark:text-slate-400">与理想线相比</div>
              <div
                className={`mt-0.5 text-lg font-bold ${
                  data.state === "danger"
                    ? "text-red-600 dark:text-red-400"
                    : data.state === "slow"
                      ? "text-amber-600 dark:text-amber-400"
                      : data.state === "healthy"
                        ? "text-blue-600 dark:text-blue-400"
                        : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {data.overdueCount > 0 && data.gap <= 0 ? (
                  `有 ${data.overdueCount} 个逾期任务`
                ) : data.state === "healthy" ? (
                  data.gap > 0 ? `接近计划（差 ${data.gap} 点）` : "按计划推进"
                ) : (
                  <>
                    {data.gap > 0 ? `落后 ${data.gap}` : data.gap < 0 ? `领先 ${-data.gap}` : "持平"}
                    <span className="ml-1 text-xs font-normal text-slate-400">点</span>
                  </>
                )}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500 dark:text-slate-400">计划结束</div>
              <div
                className={`mt-0.5 text-lg font-bold ${
                  data.daysLeft < 0
                    ? "text-red-600 dark:text-red-400"
                    : "text-slate-700 dark:text-slate-200"
                }`}
              >
                {data.daysLeft > 0
                  ? `还剩 ${data.daysLeft} 天`
                  : data.daysLeft === 0
                    ? "今天到期"
                    : `已超期 ${-data.daysLeft} 天`}
              </div>
            </div>
          </div>

          <BurndownChart data={data} />
        </>
      )}
    </section>
  );
}
