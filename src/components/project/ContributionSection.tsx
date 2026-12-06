import { getContributions } from "@/lib/queries";

/** 成员贡献度：全员可见（用于互相激励）。
 *  贡献度根据各成员完成的任务综合计算。
 *  注意：本组件只接收百分比，不接收任何星级/权重数字——隐藏评分约定。 */
export default function ContributionSection({
  projectId,
  teamId,
}: {
  projectId: string;
  teamId: string;
}) {
  const contributions = getContributions(projectId, teamId);
  if (contributions.length === 0) return null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">成员贡献度</h2>
      <div className="mt-4 space-y-3">
        {contributions.map((c) => (
          <div key={c.userId} className="flex items-center gap-3">
            <span className="w-20 truncate text-sm text-slate-600 dark:text-slate-300">
              {c.name}
            </span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500"
                style={{ width: `${c.percent}%` }}
              />
            </div>
            <span className="w-12 text-right text-sm font-semibold text-violet-700 dark:text-violet-400">
              {c.percent}%
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
