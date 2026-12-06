import { getProjectStats } from "@/lib/queries";

/** 项目进度总览：加权完成度进度条。
 *  管理员看到状态计数，组员只看到进度条和百分比（信息收敛）。 */
export default function ProgressSection({
  projectId,
  isAdmin,
}: {
  projectId: string;
  isAdmin: boolean;
}) {
  const stats = getProjectStats(projectId);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">项目进度</h2>
        {isAdmin && (
          <div className="flex gap-4 text-sm text-slate-500 dark:text-slate-400">
            <span>待办 <b className="text-slate-700 dark:text-slate-200">{stats.todo}</b></span>
            <span>进行中 <b className="text-blue-600 dark:text-blue-400">{stats.doing}</b></span>
            <span>待审核 <b className="text-amber-600 dark:text-amber-400">{stats.review}</b></span>
            <span>已完成 <b className="text-emerald-600 dark:text-emerald-400">{stats.done}</b></span>
            <span>共 <b className="text-slate-700 dark:text-slate-200">{stats.total}</b> 项</span>
          </div>
        )}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-500 transition-all"
            style={{ width: `${stats.percent}%` }}
          />
        </div>
        <span className="w-12 text-right text-lg font-bold text-blue-700 dark:text-blue-400">
          {stats.percent}%
        </span>
      </div>
    </section>
  );
}
