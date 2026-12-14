import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMembership, getProject } from "@/lib/queries";
import { getWeeklyReport, type WeeklyReportData } from "@/lib/weeklyReport";
import { STATUS_LABEL, localToday } from "@/lib/format";
import PrintReportButton from "@/components/project/PrintReportButton";

/** 项目周报（V13）：一键把本周工作汇总成一张可打印 / 可另存为 PDF 的报告。
 *  数据全部来自平台里的真实操作（任务流转、提交审核、文件、评论、讨论）。 */

function buildSummary(r: WeeklyReportData): string {
  const rangeLabel = r.range === "week" ? "本周" : "上周";
  if (!r.hasAny) {
    return `${rangeLabel}项目还没有任何记录。先在看板里建几个任务、开一次讨论，下周就能生成有内容的周报了。`;
  }
  const parts: string[] = [];
  parts.push(
    r.doneTasks > 0
      ? `${rangeLabel}完成 ${r.doneTasks} 个任务（${r.doneWeight} 点）`
      : `${rangeLabel}暂无任务完成`
  );
  if (r.createdTasks > 0) parts.push(`${rangeLabel}新增 ${r.createdTasks} 个任务`);
  if (r.submissions > 0) {
    parts.push(
      `${rangeLabel}提交审核 ${r.submissions} 次（通过 ${r.approved}、打回 ${r.rejected}）`
    );
  }
  const collab: string[] = [];
  if (r.files > 0) collab.push(`上传文件 ${r.files} 个`);
  if (r.comments > 0) collab.push(`任务评论 ${r.comments} 条`);
  if (r.messages > 0) collab.push(`团队讨论 ${r.messages} 条`);
  if (collab.length > 0) parts.push(collab.join("、"));

  let text = `${parts.join("；")}。项目整体完成 ${r.completionRate}%（${r.totalDoneTasks}/${r.totalTasks} 个任务）。`;
  if (r.overdue.length > 0) text += ` 当前有 ${r.overdue.length} 个任务已逾期，需要优先处理。`;
  else if (r.blocked.length > 0) text += ` 当前有 ${r.blocked.length} 个任务还在等待前置任务。`;
  return text;
}

function shortDate(d: string): string {
  return d.replace(/-/g, "/");
}

export default async function ProjectReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ range?: string }>;
}) {
  const user = await requireUser();
  const { projectId } = await params;
  const { range: rangeParam } = await searchParams;
  const range = rangeParam === "last" ? "last" : "week";
  const rangeLabel = range === "week" ? "本周" : "上周";

  const project = getProject(projectId);
  if (!project) redirect("/teams?error=" + encodeURIComponent("项目不存在或你无权访问"));
  const membership = getMembership(project.teamId, user.id);
  if (!membership) redirect("/teams?error=" + encodeURIComponent("项目不存在或你无权访问"));
  // 周报包含全项目任务、成员分工和具体点数（隐藏星级口径的一部分），
  // 只允许管理员查看；组员访问直接回到看板。
  if (membership.role !== "admin") {
    redirect(`/projects/${projectId}`);
  }

  const report = getWeeklyReport(projectId, range);
  if (!report) redirect("/teams?error=" + encodeURIComponent("项目不存在或你无权访问"));

  const todayKey = localToday();
  const maxDaily = Math.max(1, ...report.dailyWeight.map((d) => d.weight));
  const hasRisks =
    report.overdue.length + report.reviewing.length + report.blocked.length > 0;

  return (
    <div className="space-y-4">
      {/* ---------- 工具条（只给屏幕上的人看，打印时不出现） ---------- */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-lg font-semibold text-slate-800 dark:text-slate-100">项目周报</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            汇总本周的任务、协作与风险；点右侧按钮即可导出成 PDF 交给老师
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700">
            {[
              { key: "week", label: "本周" },
              { key: "last", label: "上周" },
            ].map((item) => (
              <Link
                key={item.key}
                href={`/projects/${projectId}/report?range=${item.key}`}
                className={`rounded-md px-3 py-1.5 text-sm transition ${
                  range === item.key
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </div>
          <PrintReportButton />
        </div>
      </div>

      {/* ---------- 报告主体 ---------- */}
      <article className="rounded-2xl border border-slate-200 bg-white p-8 shadow-card dark:border-slate-800 dark:bg-slate-900 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        {/* 报头 */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-5 dark:border-slate-100">
          <div>
            <p className="text-xs font-semibold tracking-widest text-slate-400 dark:text-slate-500">
              你说的队 · 敏捷协作平台
            </p>
            <h2 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-50">
              {report.projectName} · 项目周报
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              {shortDate(report.startDate)} ~ {shortDate(report.endDate)}（
              {range === "week" ? "本周" : "上周"}）
            </p>
          </div>
          <div className="text-right text-xs leading-relaxed text-slate-400 dark:text-slate-500">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {report.teamName}
            </p>
            <p>生成于 {report.generatedAt}</p>
            <p>数据来源：平台内真实操作记录</p>
          </div>
        </div>

        {/* 一句话摘要 */}
        <p className="mt-5 rounded-xl bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700 dark:bg-slate-800/60 dark:text-slate-200 print:bg-slate-50">
          {buildSummary(report)}
        </p>

        {/* KPI */}
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
          <div className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
            <p className="text-xs text-slate-500 dark:text-slate-400">{rangeLabel}完成</p>
            <p className="mt-1 text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {report.doneTasks}
              <span className="ml-1 text-xs font-normal text-slate-400">个</span>
            </p>
            <p className="text-xs text-slate-400">{report.doneWeight} 点工作量</p>
          </div>
          <div className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
            <p className="text-xs text-slate-500 dark:text-slate-400">新增任务</p>
            <p className="mt-1 text-xl font-bold text-indigo-600 dark:text-indigo-400">
              {report.createdTasks}
              <span className="ml-1 text-xs font-normal text-slate-400">个</span>
            </p>
            <p className="text-xs text-slate-400">
              当前待办 {report.todoTasks} 个
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
            <p className="text-xs text-slate-500 dark:text-slate-400">提交 / 审核</p>
            <p className="mt-1 text-xl font-bold text-blue-600 dark:text-blue-400">
              {report.submissions}
              <span className="ml-1 text-xs font-normal text-slate-400">次</span>
            </p>
            <p className="text-xs text-slate-400">
              通过 {report.approved} · 打回 {report.rejected}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
            <p className="text-xs text-slate-500 dark:text-slate-400">团队协作</p>
            <p className="mt-1 text-xl font-bold text-violet-600 dark:text-violet-400">
              {report.files + report.comments + report.messages}
              <span className="ml-1 text-xs font-normal text-slate-400">条</span>
            </p>
            <p className="text-xs text-slate-400">
              文件 {report.files} · 评论 {report.comments} · 讨论 {report.messages}
            </p>
          </div>
        </div>

        {/* 本周产出节奏 */}
        <section className="mt-7 break-inside-avoid">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {rangeLabel}产出节奏
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">每天完成任务的加权点数</p>
          <div className="mt-3 flex items-end gap-3">
            {report.dailyWeight.map((d) => (
              <div key={d.date} className="flex flex-1 flex-col items-center">
                <span className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  {d.weight > 0 ? d.weight : ""}
                </span>
                <div
                  className={`w-full rounded-t-md ${
                    d.weight > 0
                      ? "bg-gradient-to-t from-indigo-500 to-violet-400"
                      : "bg-slate-100 dark:bg-slate-800"
                  }`}
                  style={{ height: `${d.weight > 0 ? Math.max(10, (d.weight / maxDaily) * 72) : 6}px` }}
                />
                <span
                  className={`mt-1.5 text-xs ${
                    d.date === report.endDate
                      ? "text-slate-400 dark:text-slate-500"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {d.label}
                </span>
                <span className="text-[10px] text-slate-400">{d.date.slice(5).replace("-", "/")}</span>
              </div>
            ))}
          </div>
        </section>

        {/* 本周完成清单 */}
        <section className="mt-7 break-inside-avoid">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            {rangeLabel}完成清单
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-normal text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
              {report.doneTasks} 项
            </span>
          </h3>
          {report.doneList.length === 0 ? (
            <p className="mt-3 rounded-lg border border-dashed border-slate-200 py-6 text-center text-sm text-slate-400 dark:border-slate-700 dark:text-slate-500">
              这一周没有任务流转到「已完成」
            </p>
          ) : (
            <table className="mt-3 w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <th className="py-2 pr-2 font-medium">任务</th>
                  <th className="py-2 pr-2 font-medium">完成人</th>
                  <th className="py-2 pr-2 text-right font-medium">点数</th>
                  <th className="py-2 text-right font-medium">完成日期</th>
                </tr>
              </thead>
              <tbody>
                {report.doneList.map((t) => (
                  <tr
                    key={t.id}
                    className="border-b border-slate-100 text-slate-700 dark:border-slate-800 dark:text-slate-200"
                  >
                    <td className="py-2 pr-2">{t.title}</td>
                    <td className="py-2 pr-2 text-slate-500 dark:text-slate-400">
                      {t.assignees.length > 0 ? t.assignees.join("、") : "未指派"}
                    </td>
                    <td className="py-2 pr-2 text-right tabular-nums">{t.weight}</td>
                    <td className="py-2 text-right text-slate-500 tabular-nums dark:text-slate-400">
                      {shortDate(t.date).slice(5)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* 成员投入 */}
        <section className="mt-7 break-inside-avoid">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">成员投入</h3>
          <p className="mt-0.5 text-xs text-slate-400">
            本周每人完成的任务点数，以及文件、评论、讨论的参与情况
          </p>
          <table className="mt-3 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <th className="py-2 pr-2 font-medium">成员</th>
                <th className="py-2 pr-2 text-right font-medium">完成任务</th>
                <th className="py-2 pr-2 text-right font-medium">点数</th>
                <th className="py-2 pr-2 text-right font-medium">文件</th>
                <th className="py-2 pr-2 text-right font-medium">评论</th>
                <th className="py-2 text-right font-medium">讨论</th>
              </tr>
            </thead>
            <tbody>
              {report.memberStats.map((m) => (
                <tr
                  key={m.userId}
                  className="border-b border-slate-100 text-slate-700 dark:border-slate-800 dark:text-slate-200"
                >
                  <td className="py-2 pr-2">
                    {m.name}
                    {m.role === "admin" && (
                      <span className="ml-1.5 rounded bg-slate-100 px-1 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        管理员
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-2 text-right tabular-nums">{m.doneTasks}</td>
                  <td className="py-2 pr-2 text-right font-medium tabular-nums text-violet-700 dark:text-violet-400">
                    {m.doneWeight}
                  </td>
                  <td className="py-2 pr-2 text-right tabular-nums">{m.files}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{m.comments}</td>
                  <td className="py-2 text-right tabular-nums">{m.messages}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* 风险与问题 */}
        <section className="mt-7 break-inside-avoid">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            风险与问题（当前）
            {hasRisks && (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-normal text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                需关注
              </span>
            )}
          </h3>

          {!hasRisks ? (
            <p className="mt-3 rounded-lg border border-dashed border-emerald-200 bg-emerald-50/50 py-5 text-center text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-900/20 dark:text-emerald-300">
              本周没有逾期、积压或阻塞的任务
            </p>
          ) : (
            <div className="mt-3 grid gap-3 sm:grid-cols-3 print:grid-cols-3">
              {[
                { title: "逾期任务", items: report.overdue, tone: "red" },
                { title: "待审核积压", items: report.reviewing, tone: "amber" },
                { title: "被前置任务卡住", items: report.blocked, tone: "blue" },
              ].map((group) => (
                <div
                  key={group.title}
                  className={`rounded-xl border p-3 ${
                    group.tone === "red"
                      ? "border-red-200 bg-red-50/60 dark:border-red-900 dark:bg-red-900/20"
                      : group.tone === "amber"
                        ? "border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-900/20"
                        : "border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-900/20"
                  }`}
                >
                  <p
                    className={`text-xs font-semibold ${
                      group.tone === "red"
                        ? "text-red-700 dark:text-red-300"
                        : group.tone === "amber"
                          ? "text-amber-700 dark:text-amber-300"
                          : "text-blue-700 dark:text-blue-300"
                    }`}
                  >
                    {group.title}（{group.items.length}）
                  </p>
                  {group.items.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-400">无</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {group.items.map((item) => (
                        <li key={item.id}>
                          <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.detail}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 下周重点 */}
        <section className="mt-7 break-inside-avoid">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">接下来要做的</h3>
          <p className="mt-0.5 text-xs text-slate-400">未完成任务按截止日期排序</p>
          {report.nextUp.length === 0 ? (
            <p className="mt-3 rounded-lg border border-dashed border-slate-200 py-6 text-center text-sm text-slate-400 dark:border-slate-700 dark:text-slate-500">
              {report.totalTasks === 0
                ? "项目还没有任务，先去看板新建几个任务吧"
                : "所有任务都完成了，可以准备复盘和答辩了"}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {report.nextUp.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-700 dark:text-slate-200">{t.title}</p>
                    <p className="text-xs text-slate-400">
                      {t.assignees.length > 0 ? t.assignees.join("、") : "未指派"} · {t.weight} 点
                      · {STATUS_LABEL[t.status] ?? t.status}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-xs ${
                      t.dueDate && t.dueDate < todayKey
                        ? "text-red-500"
                        : "text-slate-400"
                    }`}
                  >
                    {t.dueDate ? `截止 ${shortDate(t.dueDate)}` : "未设截止"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 页脚 */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-xs text-slate-400 dark:border-slate-800">
          <span>由「你说的队 · 敏捷协作平台」自动生成 · 数据来自平台内真实操作记录</span>
          <span>
            {report.teamName} · {report.projectName}
          </span>
        </div>
      </article>

      <p className="text-xs text-slate-400 print:hidden">
        导出说明：点「打印 / 另存为 PDF」，在弹出的打印窗口里把「目标」选成「另存为 PDF」，保存即可。
      </p>
    </div>
  );
}
