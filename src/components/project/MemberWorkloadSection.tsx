import { getMemberStats } from "@/lib/queries";

/** 成员分工明细：仅管理员渲染（页面层控制）。
 *  每位成员：负责任务数 / 已完成数 / 完成率。 */
export default function MemberWorkloadSection({
  projectId,
  teamId,
}: {
  projectId: string;
  teamId: string;
}) {
  const stats = getMemberStats(teamId, projectId);
  if (stats.length === 0) return null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">成员分工</h2>
      <table className="mt-3 w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-400 dark:border-slate-700 dark:text-slate-500">
            <th className="py-2 font-medium">成员</th>
            <th className="py-2 font-medium">负责任务</th>
            <th className="py-2 font-medium">已完成</th>
            <th className="py-2 font-medium">完成率</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((s) => (
            <tr key={s.userId} className="border-b border-slate-100 dark:border-slate-800">
              <td className="py-2 text-slate-700 dark:text-slate-200">{s.name}</td>
              <td className="py-2 text-slate-600 dark:text-slate-300">{s.assigned}</td>
              <td className="py-2 text-emerald-600 dark:text-emerald-400">{s.done}</td>
              <td className="py-2 text-slate-600 dark:text-slate-300">
                {s.assigned > 0 ? Math.round((s.done / s.assigned) * 100) : 0}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
