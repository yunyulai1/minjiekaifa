import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { localToday } from "@/lib/format";
import {
  EVENT_COLORS,
  colorBar,
  getDayEvents,
  getDayTaskDues,
  getMonthEvents,
  getMonthTaskDues,
  isValidDate,
  isValidMonth,
  monthGrid,
  shiftMonth,
} from "@/lib/calendar";
import { createCalendarEvent, deleteCalendarEvent } from "@/lib/calendarActions";
import Icon from "@/components/Icon";

/** V20 个人日历（侧边栏「日历」入口）：
 *  飞书日历式的月视图 —— 上面是整月格子，点哪天就切到哪天的详情；
 *  右侧是当天日程（可增删）与我负责任务的截止日（只读，点进去跳看板）。
 *  全部状态走网址参数（m=月份、d=选中日），可前进后退，不做客户端状态。 */

const WEEK_LABELS = ["一", "二", "三", "四", "五", "六", "日"];

/** 12 个月的中文写法 */
function monthTitle(month: string): string {
  const [y, m] = month.split("-");
  return `${y} 年 ${Number(m)} 月`;
}

/** 2026-11-25 → 11月25日 周三 */
function dayTitle(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  const w = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getDay()];
  return `${d.getMonth() + 1}月${d.getDate()}日 ${w}`;
}

/** 日程的时间文案：全天 / 09:00 / 09:00–10:30 / 至 10:30
 *  只填结束时间的旧数据也要把具体时间显示出来，不能一律当成「全天」。 */
function timeText(startTime: string | null, endTime: string | null): string {
  if (startTime) return endTime ? `${startTime}–${endTime}` : startTime;
  if (endTime) return `至 ${endTime}`;
  return "全天";
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{
    m?: string;
    d?: string;
    error?: string;
    ok?: string;
    t?: string;
    n?: string;
    st?: string;
    et?: string;
    c?: string;
  }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = localToday();

  // 非法月份/日期（2026-99、2026-02-99）一律回退到本月/今天，避免 NaN 渲染崩溃
  const month = isValidMonth(sp.m ?? "") ? (sp.m as string) : today.slice(0, 7);
  let selected = isValidDate(sp.d ?? "")
    ? (sp.d as string)
    : month === today.slice(0, 7)
      ? today
      : `${month}-01`;
  // 网址里的 m 与 d 不在同一个月时，把选中日归一到该月，避免月视图没有高亮格
  if (selected.slice(0, 7) !== month) {
    selected = month === today.slice(0, 7) ? today : `${month}-01`;
  }

  const cells = monthGrid(month);
  const monthEvents = getMonthEvents(user.id, month);
  const monthDues = getMonthTaskDues(user.id, month);
  const dayEvents = getDayEvents(user.id, selected);
  const dayDues = getDayTaskDues(user.id, selected);

  // 按日期聚合（格子渲染用）
  const eventsByDate = new Map<string, typeof monthEvents>();
  for (const e of monthEvents) {
    if (!eventsByDate.has(e.date)) eventsByDate.set(e.date, []);
    eventsByDate.get(e.date)!.push(e);
  }
  const duesByDate = new Map<string, typeof monthDues>();
  for (const t of monthDues) {
    if (!duesByDate.has(t.date)) duesByDate.set(t.date, []);
    duesByDate.get(t.date)!.push(t);
  }

  const monthHref = (m: string) => `/calendar?m=${m}&d=${m === today.slice(0, 7) ? today : `${m}-01`}`;

  return (
    <div className="space-y-5">
      {/* ---------- 提示条（新建/删除后的反馈） ---------- */}
      {sp.error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-900/25 dark:text-red-300">
          {sp.error}
        </p>
      )}
      {sp.ok && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-900/25 dark:text-emerald-300">
          {sp.ok}
        </p>
      )}

      {/* ---------- 顶部：月份切换 + 今天 ---------- */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            href={monthHref(shiftMonth(month, -1))}
            aria-label="上一个月"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-blue-600 dark:hover:text-blue-400"
          >
            <span className="rotate-90">
              <Icon name="chevron-down" className="h-4 w-4" />
            </span>
          </Link>
          <h1 className="min-w-[7.5rem] text-center text-xl font-bold text-slate-800 dark:text-slate-100">
            {monthTitle(month)}
          </h1>
          <Link
            href={monthHref(shiftMonth(month, 1))}
            aria-label="下一个月"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-blue-600 dark:hover:text-blue-400"
          >
            <span className="-rotate-90">
              <Icon name="chevron-down" className="h-4 w-4" />
            </span>
          </Link>
          <Link
            href={`/calendar?m=${today.slice(0, 7)}&d=${today}`}
            className="ml-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-600 dark:hover:text-blue-400"
          >
            回到今天
          </Link>
        </div>

        <p className="text-xs text-slate-400 dark:text-slate-500">
          本月 <span className="font-semibold text-slate-600 dark:text-slate-300">{monthEvents.length}</span> 个日程 ·
          <span className="ml-1 font-semibold text-slate-600 dark:text-slate-300">{monthDues.length}</span> 个任务截止
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* ---------- 月视图 ---------- */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-7 border-b border-slate-100 dark:border-slate-800">
            {WEEK_LABELS.map((w) => (
              <div
                key={w}
                className="py-2 text-center text-[11px] font-semibold tracking-wider text-slate-400 dark:text-slate-500"
              >
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {cells.map((cell, idx) => {
              const isToday = cell.date === today;
              const isSelected = cell.date === selected;
              const events = eventsByDate.get(cell.date) ?? [];
              const dues = duesByDate.get(cell.date) ?? [];
              const shownEvents = events.slice(0, 2);
              const showDue = dues.length > 0 && shownEvents.length < 2;
              const hiddenEvents = Math.max(0, events.length - 2);
              const hiddenDues = showDue ? Math.max(0, dues.length - 1) : dues.length;
              const hidden = hiddenEvents + hiddenDues;
              const targetMonth = cell.date.slice(0, 7);

              return (
                <Link
                  key={cell.date}
                  href={`/calendar?m=${targetMonth}&d=${cell.date}`}
                  className={`min-h-[5.5rem] border-b border-r border-slate-100 p-1.5 align-top transition dark:border-slate-800 ${
                    idx % 7 === 6 ? "border-r-0" : ""
                  } ${
                    isSelected
                      ? "bg-blue-50/70 ring-1 ring-inset ring-blue-300 dark:bg-blue-500/10 dark:ring-blue-500/50"
                      : "hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                  } ${cell.inMonth ? "" : "opacity-45"}`}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                        isToday
                          ? "bg-blue-600 font-bold text-white"
                          : isSelected
                            ? "font-bold text-blue-700 dark:text-blue-300"
                            : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {cell.day}
                    </span>
                    {dues.length > 0 && (
                      <span className="flex h-1.5 w-1.5 rounded-full bg-amber-400" title="有任务截止" />
                    )}
                  </div>

                  <div className="space-y-1">
                    {shownEvents.map((e) => (
                      <p
                        key={e.id}
                        className={`truncate rounded-md border px-1 py-0.5 text-[10px] leading-tight ${colorBar(e.color)}`}
                      >
                        {(e.startTime || e.endTime) && (
                          <span className="font-medium">
                            {e.startTime ?? `至${e.endTime}`}
                          </span>
                        )}{" "}
                        {e.title}
                      </p>
                    ))}
                    {showDue && (
                      <p
                        title={`任务截止：${dues[0].title}`}
                        className="line-clamp-2 break-all rounded-md border border-dashed border-slate-300 bg-slate-50 px-1 py-0.5 text-[9px] leading-tight text-slate-500 dark:border-slate-600 dark:bg-slate-800/60 dark:text-slate-400"
                      >
                        {dues[0].title}
                      </p>
                    )}
                    {hidden > 0 && (
                      <p className="pl-1 text-[10px] text-slate-400 dark:text-slate-500">
                        还有 {hidden} 项
                      </p>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* ---------- 当天详情 + 新建 ---------- */}
        <aside className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">
                {dayTitle(selected)}
              </h2>
              {selected === today && (
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-600 dark:bg-blue-500/15 dark:text-blue-300">
                  今天
                </span>
              )}
            </div>

            {dayEvents.length === 0 && dayDues.length === 0 ? (
              <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-400 dark:bg-slate-800/60 dark:text-slate-500">
                这天还是空的，下面加一条日程
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {dayEvents.map((e) => (
                  <li
                    key={e.id}
                    className={`rounded-xl border px-3 py-2 ${colorBar(e.color)}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium opacity-80">
                          {timeText(e.startTime, e.endTime)}
                        </p>
                        <p className="truncate text-sm font-semibold">{e.title}</p>
                        {e.note && (
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs opacity-80">
                            {e.note}
                          </p>
                        )}
                      </div>
                      <form action={deleteCalendarEvent}>
                        <input type="hidden" name="id" value={e.id} />
                        <input type="hidden" name="date" value={e.date} />
                        <button
                          type="submit"
                          title="删除这条日程"
                          className="rounded-lg p-1 text-current/60 transition hover:bg-white/60 hover:text-red-600 dark:hover:bg-white/10"
                        >
                          <Icon name="x" className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    </div>
                  </li>
                ))}

                {dayDues.map((t) => (
                  <li key={t.taskId}>
                    <Link
                      href={`/projects/${t.projectId}`}
                      className="block rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-3 py-2 transition hover:border-amber-400 hover:bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10 dark:hover:bg-amber-500/15"
                    >
                      <p className="flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        <Icon name="flag" className="h-3 w-3" /> 任务截止
                      </p>
                      <p className="mt-0.5 truncate text-sm font-semibold text-slate-700 dark:text-slate-200">
                        {t.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t.projectName}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 新建日程 */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
              <Icon name="plus" className="h-4 w-4 text-blue-500" />
              新建日程
            </h2>
            <form action={createCalendarEvent} className="mt-3 space-y-2.5">
              <input type="hidden" name="date" value={selected} />
              <input
                name="title"
                required
                maxLength={60}
                defaultValue={sp.t ?? ""}
                placeholder="日程标题，如「组会 · 过一遍看板」"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/20"
              />
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  name="startTime"
                  aria-label="开始时间"
                  defaultValue={sp.st ?? ""}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 outline-none focus:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                />
                <span className="text-xs text-slate-400">至</span>
                <input
                  type="time"
                  name="endTime"
                  aria-label="结束时间"
                  defaultValue={sp.et ?? ""}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 outline-none focus:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                />
              </div>
              <textarea
                name="note"
                rows={2}
                defaultValue={sp.n ?? ""}
                placeholder="备注（可选）：地点、要带的东西"
                className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/20"
              />
              <div className="flex items-center gap-2 pt-0.5">
                {EVENT_COLORS.map((c, i) => (
                  <label key={c.key} className="cursor-pointer" title={`${c.label}色`}>
                    <input
                      type="radio"
                      name="color"
                      value={c.key}
                      defaultChecked={sp.c ? sp.c === c.key : i === 0}
                      className="peer sr-only"
                    />
                    <span
                      className={`block h-6 w-6 rounded-full ring-offset-2 transition ${c.dot} peer-checked:ring-2 peer-checked:ring-slate-700 dark:peer-checked:ring-slate-200`}
                    />
                  </label>
                ))}
                <button
                  type="submit"
                  className="ml-auto rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-card transition hover:bg-blue-700 active:scale-[0.98] dark:bg-blue-500 dark:hover:bg-blue-400"
                >
                  加入日程
                </button>
              </div>
            </form>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
              日历只属于你自己；任务截止日由看板自动带入，完工后自动消失。
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
