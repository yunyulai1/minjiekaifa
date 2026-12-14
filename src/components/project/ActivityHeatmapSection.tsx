import { getActivityHeatmap } from "@/lib/heatmap";
import ActivityHeatmap from "./ActivityHeatmap";

/** 项目活动区块：近 13 周的产出热力图（完成任务 / 上传文件 / 评论） */
export default function ActivityHeatmapSection({ projectId }: { projectId: string }) {
  const data = getActivityHeatmap(projectId);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">项目活动</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            近 13 周每天的产出：完成任务、上传文件、评论讨论都算；颜色越深说明这天越忙
          </p>
        </div>
        {(!data || !data.hasAny) && (
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            暂无活动记录
          </span>
        )}
      </div>

      {!data ? (
        <div className="mt-5 rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400 dark:border-slate-700 dark:text-slate-500">
          项目还没有任务或文件，产生活动后这里会亮起来
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-6 lg:flex-row lg:items-center">
          <div className="min-w-0 lg:flex-1">
            <ActivityHeatmap data={data} />
          </div>
          <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-4 lg:w-64 lg:grid-cols-2">
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500 dark:text-slate-400">有活动天数</div>
              <div className="mt-0.5 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {data.activeDays}
                <span className="ml-1 text-xs font-normal text-slate-400">天</span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500 dark:text-slate-400">完成任务</div>
              <div className="mt-0.5 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {data.totalTasks}
                <span className="ml-1 text-xs font-normal text-slate-400">
                  个 · {data.totalWeight} 点
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500 dark:text-slate-400">上传文件</div>
              <div className="mt-0.5 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {data.totalFiles}
                <span className="ml-1 text-xs font-normal text-slate-400">个</span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500 dark:text-slate-400">评论讨论</div>
              <div className="mt-0.5 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {data.totalComments}
                <span className="ml-1 text-xs font-normal text-slate-400">条</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
