import Link from "next/link";
import { requireUser } from "@/lib/auth";
import {
  getMyTasks,
  getMyProjects,
  getMyMentions,
  getReminders,
  getProjectStats,
  getAdminPendingReviewTasks,
} from "@/lib/queries";
import {
  addDaysToDate,
  localToday,
  formatDate,
  formatDateTime,
  dueState,
} from "@/lib/format";
import { avatarClass } from "@/lib/colors";
import { getMyWeekDone } from "@/lib/dashboardStats";
import NaibaoEmpty from "@/components/NaibaoEmpty";
import Icon from "@/components/Icon";
import type { MyTaskItem } from "@/db/types";

/** 未完成任务排序：逾期最优先，其次已在做的，再看截止日与权重。
 *  用于 hero 里的「继续上次的活」——给一个现在就能动手的入口。 */
function taskScore(t: MyTaskItem, today: string): number {
  const overdue = t.dueDate && t.dueDate < today ? 1000 : 0;
  const statusScore = t.status === "doing" ? 120 : t.status === "review" ? 40 : 0;
  const daysUntil = t.dueDate
    ? Math.round(
        (new Date(`${t.dueDate}T00:00:00`).getTime() -
          new Date(`${today}T00:00:00`).getTime()) /
          86400000
      )
    : null;
  const dueScore = daysUntil !== null ? Math.max(0, 40 - daysUntil) : 0;
  return overdue + statusScore + dueScore + t.difficulty + t.urgency;
}

/** 个人工作台（V3）：登录后的默认落地页，个人视角一览
 *  - KPI：我的待办/进行中/已完成/加权完成率
 *  - 我参与的项目（进度条 + 任务数）
 *  - 待办提醒（48h 内截止 + 已逾期）与最近 @ 我的消息
 *  参考 Jira 的 Your Work / 禅道的"我的地盘"
 *  V9：渐变 hero 横幅 + KPI 图标化 + 项目卡彩色封面 + 进度条生长动画
 *      （只升级视觉，布局与信息不变） */
export default async function DashboardPage() {
  const user = await requireUser();
  const tasks = getMyTasks(user.id);
  const projects = getMyProjects(user.id);
  const reminders = getReminders(user.id, addDaysToDate(localToday(), 2));
  const mentions = getMyMentions(user.id, 5);

  // 个人任务统计：完成率沿用星级权重（difficulty + urgency），与项目页口径一致
  const counts = { todo: 0, doing: 0, review: 0, done: 0 };
  let totalWeight = 0;
  let doneWeight = 0;
  for (const t of tasks) {
    counts[t.status]++;
    totalWeight += t.difficulty + t.urgency;
    if (t.status === "done") doneWeight += t.difficulty + t.urgency;
  }
  const percent = totalWeight > 0 ? Math.round((doneWeight / totalWeight) * 100) : 0;

  // 管理员视角：所在团队里等待我审核的提交也属于「待审核」工作，
  // 不能因为没有分配给我的任务就显示 0 项 /「手上没活了」。
  const adminReviews = getAdminPendingReviewTasks(user.id);
  const myReviewIds = new Set(tasks.filter((t) => t.status === "review").map((t) => t.id));
  const extraReviews = adminReviews.filter((r) => !myReviewIds.has(r.id));
  const reviewTotal = counts.review + extraReviews.length;
  const focusReview = extraReviews[0] ?? null;

  const today = new Date(`${localToday()}T00:00:00`);
  const weekday = `星期${"日一二三四五六"[today.getDay()]}`;

  // V17：本周完成趋势 + 「继续上次的活」的候选（逾期 > 进行中 > 临近截止 > 权重）
  const todayStr = localToday();
  const weekDone = getMyWeekDone(user.id);
  const openTasks = tasks.filter((t) => t.status !== "done");
  const nextTask =
    [...openTasks].sort((a, b) => taskScore(b, todayStr) - taskScore(a, todayStr))[0] ?? null;

  // 最近截止的项目（只算还没到期的），hero 里显示还剩几天
  const upcomingProject = projects
    .filter((p) => p.endDate && p.endDate >= todayStr)
    .sort((a, b) => (a.endDate! < b.endDate! ? -1 : 1))[0];
  const daysLeft = upcomingProject
    ? Math.round(
        (new Date(`${upcomingProject.endDate}T00:00:00`).getTime() -
          new Date(`${todayStr}T00:00:00`).getTime()) /
          86400000
      )
    : null;

  const totalTasks = tasks.length || 1;
  const kpis = [
    { label: "待办", value: String(counts.todo), icon: "inbox" as const, cls: "text-slate-700 dark:text-slate-200", bar: "bg-slate-400", hint: `占全部 ${Math.round((counts.todo / totalTasks) * 100)}%` },
    { label: "进行中", value: String(counts.doing), icon: "clock" as const, cls: "text-blue-600 dark:text-blue-400", bar: "bg-blue-500", hint: counts.doing > 0 ? "别让它们停在半路" : "挑一个开始" },
    { label: "待审核", value: String(reviewTotal), icon: "clipboard" as const, cls: "text-amber-600 dark:text-amber-400", bar: "bg-amber-500", hint: reviewTotal > 0 ? (extraReviews.length > 0 ? "有提交等你审核" : "等管理员确认") : "没有卡在评审" },
    { label: "已完成", value: String(counts.done), icon: "check-circle" as const, cls: "text-emerald-600 dark:text-emerald-400", bar: "bg-emerald-500", hint: `本周 +${weekDone.thisWeek} · 上周 ${weekDone.lastWeek}` },
  ];

  return (
    <div className="space-y-6">
      {/* 问候语（V9：渐变 hero 横幅；V17：右侧补本周完成 / 项目剩余天数 / 继续上次的活） */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 p-6 text-white shadow-card">
        {/* 装饰光斑：右上/左下两团柔光，让渐变更有层次 */}
        <span className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
        <span className="pointer-events-none absolute -bottom-20 right-1/3 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="text-xl font-bold">你好，{user.name}</h2>
            <p className="mt-1 text-sm text-blue-100">
              {formatDate(localToday())} {weekday}
            </p>
            <p className="mt-2 text-sm text-blue-100">
              你有{" "}
              <span className="text-2xl font-bold tabular-nums text-white">
                {counts.todo + counts.doing + extraReviews.length}
              </span>{" "}
              项任务待处理
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-xl bg-white/10 px-3 py-2 text-xs backdrop-blur-sm">
              本周完成{" "}
              <b className="ml-1 text-base tabular-nums text-white">{weekDone.thisWeek}</b>
              <span className="ml-1 text-blue-100">· 上周 {weekDone.lastWeek}</span>
            </span>
            <span className="rounded-xl bg-white/10 px-3 py-2 text-xs backdrop-blur-sm">
              {daysLeft !== null ? (
                daysLeft === 0 ? (
                  <>有项目今天截止</>
                ) : (
                  <>
                    最近截止剩{" "}
                    <b className="ml-1 text-base tabular-nums text-white">{daysLeft}</b> 天
                  </>
                )
              ) : projects.length > 0 ? (
                // 有项目但没填截止日期（或截止日期已过）时，不能谎报「暂无进行中的项目」，
                // 否则和旁边「继续：某任务」的入口自相矛盾。
                "暂无临近截止的项目"
              ) : (
                "暂无进行中的项目"
              )}
            </span>
            {focusReview || nextTask ? (
              <Link
                href={`/projects/${focusReview ? focusReview.projectId : nextTask!.projectId}`}
                className="group flex max-w-[260px] items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-medium text-blue-700 shadow-sm transition hover:bg-blue-50"
              >
                <span className="truncate">
                  {focusReview ? `待审核：${focusReview.title}` : `继续：${nextTask!.title}`}
                </span>
                <span className="shrink-0 transition group-hover:translate-x-0.5">→</span>
              </Link>
            ) : (
              <span className="rounded-xl bg-white/10 px-3 py-2 text-xs text-blue-100">
                手上没活了，歇会儿吧
              </span>
            )}
          </div>
        </div>
      </div>

      {/* KPI 统计卡（V9：彩色图标 + 等宽数字；V17：顶部色条 + 真实趋势小字 + 完成率环形） */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {kpis.map((k, i) => (
          <div
            key={k.label}
            className="animate-fade-in-up relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover dark:border-slate-800 dark:bg-slate-900"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <span className={`absolute inset-x-0 top-0 h-[3px] ${k.bar}`} />
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-400 dark:text-slate-500">{k.label}</p>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-50 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
                <Icon name={k.icon} className="h-3.5 w-3.5" />
              </span>
            </div>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${k.cls}`}>{k.value}</p>
            <p className="mt-1 truncate text-[11px] text-slate-400 dark:text-slate-500">
              {k.hint}
            </p>
          </div>
        ))}

        {/* 完成率：环形进度，比单写一个百分比更容易一眼看懂
            窄屏（2 列网格）时独占一行铺满，避免第 5 张卡右侧留一大块空白 */}
        <div
          className="animate-fade-in-up relative col-span-2 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover dark:border-slate-800 dark:bg-slate-900 lg:col-span-1"
          style={{ animationDelay: "240ms" }}
        >
          <span className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-blue-500 to-violet-500" />
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400 dark:text-slate-500">完成率</p>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-50 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
              <Icon name="flag" className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2 flex items-center gap-4">
            <svg viewBox="0 0 40 40" className="h-10 w-10 shrink-0 -rotate-90">
              <defs>
                <linearGradient id="kpiRing" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#3b82f6" />
                  <stop offset="100%" stopColor="#8b5cf6" />
                </linearGradient>
              </defs>
              <circle
                cx="20"
                cy="20"
                r="16"
                fill="none"
                strokeWidth="4"
                pathLength={100}
                className="stroke-slate-100 dark:stroke-slate-800"
              />
              <circle
                cx="20"
                cy="20"
                r="16"
                fill="none"
                strokeWidth="4"
                strokeLinecap="round"
                pathLength={100}
                stroke="url(#kpiRing)"
                strokeDasharray={`${percent} ${100 - percent}`}
              />
            </svg>
            <div className="min-w-0">
              <p className="text-2xl font-bold tabular-nums text-blue-700 dark:text-blue-400">
                {percent}%
              </p>
              <p className="truncate text-[11px] text-slate-400 dark:text-slate-500">
                按难度+紧急度加权
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* 左 2/3：我参与的项目 */}
        <section className="space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
              我参与的项目（{projects.length}）
            </h3>
            <Link
              href="/teams"
              className="text-xs text-blue-600 hover:underline dark:text-blue-400"
            >
              管理团队 →
            </Link>
          </div>

          {projects.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-400 dark:border-slate-700 dark:bg-slate-900">
              还没有参与任何项目，
              <Link href="/teams" className="text-blue-600 dark:text-blue-400">
                加入或创建一个团队
              </Link>
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {projects.map((p) => {
                const stats = getProjectStats(p.id);
                return (
                  <Link
                    key={p.id}
                    href={`/projects/${p.id}`}
                    className="group min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-card-hover dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        {/* V9：项目彩色首字母封面 */}
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white shadow-card ${avatarClass(p.name)}`}
                        >
                          {p.name.slice(0, 1)}
                        </span>
                        <h4 className="min-w-0 flex-1 truncate font-semibold text-slate-800 group-hover:text-indigo-700 dark:text-slate-100 dark:group-hover:text-indigo-400">
                          {p.name}
                        </h4>
                      </div>
                      <span className="max-w-[40%] shrink-0 truncate rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        {p.teamName}
                      </span>
                    </div>
                    {p.description && (
                      <p className="mt-2 line-clamp-2 break-words text-sm text-slate-500 dark:text-slate-400">
                        {p.description}
                      </p>
                    )}
                    <div className="mt-3 flex items-center gap-2">
                      {/* V17：进度条拆成四段状态色（已完成/待审核/进行中/待办）；
                          V23：每段宽度按加权点数占比计算，与旁边加权完成率口径一致 */}
                      <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        {(["done", "review", "doing", "todo"] as const).map((key) => {
                          const n = stats.weights[key];
                          if (!stats.totalWeight || n === 0) return null;
                          const color =
                            key === "done"
                              ? "bg-emerald-500"
                              : key === "review"
                                ? "bg-amber-500"
                                : key === "doing"
                                  ? "bg-blue-500"
                                  : "bg-slate-300 dark:bg-slate-600";
                          return (
                            <div
                              key={key}
                              className={`h-full ${color}`}
                              style={{ width: `${(n / stats.totalWeight) * 100}%` }}
                            />
                          );
                        })}
                      </div>
                      <span className="w-10 text-right text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                        {stats.percent}%
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                      {stats.total} 项任务 ·{" "}
                      {p.startDate || p.endDate
                        ? `${formatDate(p.startDate)} ~ ${formatDate(p.endDate)}`
                        : "未设置起止时间"}
                    </p>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* 右 1/3：待办提醒 + 最近 @ 我 */}
        <div className="space-y-6">
          {/* 待办提醒 */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
              <Icon name="clock" className="h-4 w-4 text-amber-500" />
              待办提醒（{reminders.length}）
            </h3>
            {reminders.length === 0 ? (
              <NaibaoEmpty
                text="未来 48 小时没有截止的活，正好把卡住的那件事往前挪一步。"
                actionLabel="去我的任务"
                actionHref="/my-tasks"
              />
            ) : (
              <ul className="mt-3 space-y-2">
                {reminders.map((r) => {
                  const overdue = dueState(r.dueDate, false);
                  return (
                    <li key={r.taskId}>
                      <Link
                        href={`/projects/${r.projectId}`}
                        className="block rounded-xl border border-slate-100 px-3 py-2 transition hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-800 dark:hover:border-blue-700 dark:hover:bg-blue-900/20"
                      >
                        <p className="truncate text-sm font-medium text-slate-700 dark:text-slate-200">
                          {r.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                          {r.projectName} · 截止 {formatDate(r.dueDate)}
                          {overdue !== null ? (
                            <span className="ml-1 font-medium text-red-500">
                              已逾期 {overdue} 天
                            </span>
                          ) : r.dueDate === todayStr ? (
                            <span className="ml-1 font-medium text-red-500">今日截止</span>
                          ) : null}
                        </p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* 最近 @ 我 */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
              <Icon name="at" className="h-4 w-4 text-violet-500" />
              最近 @ 我
            </h3>
            {mentions.length === 0 ? (
              <NaibaoEmpty
                text="还没人 @ 你。去讨论区冒个泡，让组员记得你还在。"
                actionLabel="去团队讨论区"
                actionHref="/teams"
              />
            ) : (
              <ul className="mt-3 space-y-2">
                {mentions.map((m) => (
                  <li key={m.messageId}>
                    <Link
                      href={`/teams/${m.teamId}/discussion`}
                      className="block rounded-xl border border-violet-100 bg-violet-50/50 px-3 py-2 transition hover:border-violet-300 dark:border-violet-900/50 dark:bg-violet-900/20 dark:hover:border-violet-700"
                    >
                      <p className="line-clamp-2 text-sm text-slate-700 dark:text-slate-200">
                        <span className="font-medium">{m.userName}</span>：{m.content}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                        {m.teamName} · {formatDateTime(m.createdAt)}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
