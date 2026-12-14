// 奶包问答的 Server Action：客户端只发对话，上下文由服务端从真实数据里拼
"use server";

import { getCurrentUser } from "./auth";
import { getMyTasks, getUserTeams, getTeamProjects, getProjectTasks } from "./queries";
import { getMyWeekDone } from "./dashboardStats";
import { addDaysToDate } from "./format";
import { askNaibao, type AskResult, type ChatMessage, type Tone } from "./naibao";

/** 把 UUID 路径翻译成人话，奶包才知道用户在看哪一页 */
function pageLabel(pathname: string): string {
  const p = (pathname || "/").split("?")[0];
  if (p === "/dashboard") return "工作台";
  if (p === "/my-tasks") return "我的任务";
  if (p === "/files") return "文件库";
  if (p === "/notifications") return "通知中心";
  if (p === "/teams") return "我的团队";
  if (/^\/teams\/[^/]+$/.test(p)) return "团队详情页";
  if (/^\/projects\/[^/]+$/.test(p)) return "项目任务看板";
  if (/^\/projects\/[^/]+\/progress$/.test(p)) return "项目进度页（燃尽图 / 热力图）";
  if (/^\/projects\/[^/]+\/report$/.test(p)) return "项目周报页";
  if (/^\/projects\/[^/]+\/files$/.test(p)) return "项目文件页";
  if (/^\/projects\/[^/]+\/discussion$/.test(p)) return "项目讨论区";
  return "平台内页";
}

function todayKey(): string {
  return keyOf(new Date());
}

function keyOf(d: Date): string {
  const mm = `${d.getMonth() + 1}`.padStart(2, "0");
  const dd = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** 本周一（周一为一周起点） */
function mondayKey(): string {
  const d = new Date();
  const day = d.getDay(); // 0 = 周日
  const back = day === 0 ? 6 : day - 1;
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back);
  return keyOf(monday);
}

export async function askNaibaoAction(
  messages: ChatMessage[],
  pathname = "/",
  tone: Tone = "normal"
): Promise<{ ok: true; result: AskResult } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "登录已过期，刷新页面再试一次" };
  if (!Array.isArray(messages) || messages.length === 0) {
    return { ok: false, error: "消息是空的" };
  }

  const today = todayKey();
  const monday = mondayKey();
  const teams = getUserTeams(user.id);
  const open = getMyTasks(user.id).filter((t) => t.status !== "done");
  const overdue = open.filter(
    (t) => t.status !== "review" && t.dueDate && t.dueDate < today
  );

  // 本周完成数：与工作台/周报共用同一套口径
  const weekDone = getMyWeekDone(user.id).thisWeek;

  // 「本周该交什么」要覆盖整个本周（周一到周日），不能只到今天就截断
  const sunday = addDaysToDate(monday, 6);
  const weekDue = open
    .filter((t) => t.dueDate && t.dueDate >= monday && t.dueDate <= sunday)
    .map((t) => ({ title: t.title, due: t.dueDate as string }))
    .slice(0, 6);

  // 需要审核的积压：我作为管理员的团队里所有处于「待审核」的任务
  // （普通组员没有审核权限，不能把别人的待审核任务算成「等我审核」）
  let pendingReview = 0;
  for (const team of teams) {
    if (team.role !== "admin") continue;
    for (const project of getTeamProjects(team.id)) {
      pendingReview += getProjectTasks(project.id).filter((t) => t.status === "review").length;
    }
  }

  const result = await askNaibao(
    messages,
    {
      userName: user.name,
      teams: teams.map((t) => t.name).slice(0, 3),
      openTasks: open.slice(0, 6).map((t) => `${t.title}（${t.projectName}）`),
      overdueCount: overdue.length,
      today,
      page: pageLabel(pathname),
      weekDone,
      weekDue,
      pendingReview,
    },
    tone === "strict" ? "strict" : "normal"
  );

  return { ok: true, result };
}
