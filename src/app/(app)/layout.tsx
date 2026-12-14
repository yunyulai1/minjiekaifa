import Link from "next/link";
import { cookies } from "next/headers";
import { logoutAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import ThemeToggle from "@/components/ThemeToggle";
import ReminderBell from "@/components/ReminderBell";
import SideNavLink from "@/components/SideNavLink";
import NaibaoDock from "@/components/NaibaoDock";
import PageTitle from "@/components/PageTitle";
import ProfileDialog from "@/components/ProfileDialog";
import MobileNav from "@/components/MobileNav";
import IntroSplash from "@/components/IntroSplash";
import RefreshOnNavigate from "@/components/RefreshOnNavigate";
import { getUserTeams, getTeamProjects, getUnreadCounts } from "@/lib/queries";

/** 登录后的全局布局（V3 个人化改版）：
 *  左侧固定侧边栏（个人导航 + 团队项目树 + 用户卡片，参考 Jira/Teambition）
 *  右侧主区：顶栏（区块标题 + 铃铛 + 主题切换）+ 内容 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const cookieStore = await cookies();
  // 片头每个浏览器会话只播一次：首次播完/开始后写入 session cookie，刷新或直接打开链接不再重播
  const introSeen = cookieStore.get("intro_seen")?.value === "1";
  const teams = getUserTeams(user.id);
  // 团队项目树：每个团队下面列出其项目（同步 SQLite，直接循环查询即可）
  const projectsByTeam = new Map(teams.map((t) => [t.id, getTeamProjects(t.id)]));
  // 未读：铃铛红点 + 团队名旁的聊天未读红点
  const unread = getUnreadCounts(user.id);
  const teamUnreadMap = new Map(unread.teamUnread.map((u) => [u.teamId, u.unread]));

  return (
    <div className="app-surface min-h-screen print:bg-white">
      {/* V23：路由切换后刷新共享布局（侧边栏团队树 / 通知铃铛红点） */}
      <RefreshOnNavigate />
      {/* V21：进入站点的开场加载动画（片头 6 秒，可跳过；同一会话只播一次） */}
      {!introSeen && <IntroSplash />}
      {/* ---------- 左侧固定侧边栏 ---------- */}
      {/* V9：蓝色渐变底（blue-100 → blue-50，再加深一档色度）与白色工作区区分开，深色模式保持 slate-900 */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-slate-200 bg-gradient-to-b from-blue-100 to-blue-50 dark:border-slate-800 dark:bg-gradient-to-b dark:from-slate-900 dark:to-slate-950 md:flex print:hidden">
        {/* Logo（V9：渐变底 + 微阴影） */}
        <Link
          href="/dashboard"
          className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 px-4 dark:border-slate-800"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 text-sm font-bold text-white shadow-card">
            队
          </span>
          <span className="bg-gradient-to-r from-blue-900 to-indigo-700 bg-clip-text font-bold text-transparent dark:from-slate-100 dark:to-slate-300">
            你说的队
          </span>
        </Link>

        {/* 底部多留一段滚动空间：奶包入口固定在左下角，避免盖住最后一个团队/项目链接 */}
        <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-24 pt-4">
          {/* 个人导航 */}
          <div>
            <p className="px-2 pb-1 text-xs font-semibold text-blue-500/80 dark:text-slate-400">
              个人
            </p>
            <SideNavLink href="/dashboard" icon="home" label="工作台" exact />
            <SideNavLink href="/my-tasks" icon="check-circle" label="我的任务" exact />
            <SideNavLink href="/files" icon="folder" label="文件库" exact />
            <SideNavLink
              href="/notifications"
              icon="bell"
              label="通知"
              exact
              badge={unread.total}
            />
            <SideNavLink href="/teams" icon="users" label="我的团队" exact />
            {/* V20：个人日历（放在「我的团队」下面，点进去是月视图） */}
            <SideNavLink href="/calendar" icon="calendar" label="日历" exact />
          </div>

          {/* 团队项目树 */}
          <div>
            <p className="px-2 pb-1 text-xs font-semibold text-blue-500/80 dark:text-slate-400">
              团队项目
            </p>
            {teams.length === 0 ? (
              <p className="px-2 py-2 text-xs text-slate-400 dark:text-slate-500">
                还没有加入团队，
                <Link href="/teams" className="text-blue-600 dark:text-blue-400">
                  去加入或创建
                </Link>
              </p>
            ) : (
              teams.map((team) => {
                const projects = projectsByTeam.get(team.id) ?? [];
                return (
                  <details key={team.id}>
                    <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg px-2 py-1.5 text-sm text-slate-700 transition hover:bg-white/80 dark:text-slate-200 dark:hover:bg-white/5">
                      <span className="truncate font-medium">{team.name}</span>
                      <span className="ml-2 flex shrink-0 items-center gap-1.5">
                        {(teamUnreadMap.get(team.id) ?? 0) > 0 && (
                          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
                            {teamUnreadMap.get(team.id)! > 99
                              ? "99+"
                              : teamUnreadMap.get(team.id)}
                          </span>
                        )}
                        <span className="rounded-full bg-white px-1.5 text-xs text-blue-500 shadow-card dark:bg-white/10 dark:text-slate-300">
                          {projects.length}
                        </span>
                      </span>
                    </summary>
                    <div className="ml-2 border-l border-slate-200 pl-2 dark:border-slate-800">
                      {projects.length === 0 && (
                        <p className="px-2 py-1 text-xs text-slate-400 dark:text-slate-400">
                          暂无项目
                        </p>
                      )}
                      {projects.map((p) => (
                        <SideNavLink
                          key={p.id}
                          href={`/projects/${p.id}`}
                          icon="clipboard"
                          label={p.name}
                          small
                          exact
                        />
                      ))}
                      <Link
                        href={`/teams/${team.id}`}
                        className="block rounded-lg px-2 py-1 text-xs text-blue-600 transition hover:bg-white/80 dark:text-blue-400 dark:hover:bg-white/5"
                      >
                        进入团队页 →
                      </Link>
                    </div>
                  </details>
                );
              })
            )}
          </div>
        </nav>

        {/* 用户卡片（V9：头像按名字自动取色；V16：点开可设置头像） */}
        <div className="shrink-0 border-t border-slate-200 p-3 dark:border-slate-800 dark:bg-white/[0.02]">
          <div className="flex items-center gap-2">
            <ProfileDialog userId={user.id} name={user.name} email={user.email} />
            <form action={logoutAction}>
              <button
                type="submit"
                title="退出登录"
                className="rounded-lg px-2 py-1.5 text-xs text-slate-400 transition hover:bg-white/80 hover:text-red-500 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-red-400"
              >
                退出
              </button>
            </form>
          </div>
        </div>
      </aside>

      {/* V15：奶包——侧边栏常驻的元气问答 AI（面板自己 fixed 定位，不占布局） */}
      <NaibaoDock userId={user.id} />

      {/* ---------- 右侧主区 ---------- */}
      <div className="flex min-h-screen min-w-0 flex-col md:ml-60 print:ml-0">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 print:hidden">
          {/* 第一行：桌面端标题 / 移动端品牌 + 右侧操作按钮 */}
          <div className="flex h-14 items-center justify-between gap-2 px-3 md:px-6">
            <div className="hidden min-w-0 md:block">
              <PageTitle />
            </div>
            <Link
              href="/dashboard"
              className="flex items-center gap-1.5 text-sm font-bold text-slate-800 md:hidden dark:text-slate-100"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 text-xs font-bold text-white">
                队
              </span>
              你说的队
            </Link>
            <div className="flex shrink-0 items-center gap-1 md:gap-2">
              {/* 移动端没有侧边栏：头像入口 + 退出登录都放在顶栏 */}
              <div className="flex items-center gap-1 md:hidden">
                <ProfileDialog
                  userId={user.id}
                  name={user.name}
                  email={user.email}
                  compact
                />
                <form action={logoutAction}>
                  <button
                    type="submit"
                    title="退出登录"
                    className="rounded-lg px-2 py-1.5 text-xs text-slate-400 transition hover:bg-slate-100 hover:text-red-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-red-400"
                  >
                    退出
                  </button>
                </form>
              </div>
              <ReminderBell userId={user.id} />
              <ThemeToggle />
            </div>
          </div>
          {/* 第二行（仅移动端）：独立的横向导航行，避免被右侧头像/按钮压住 */}
          <div className="border-t border-slate-100 px-3 dark:border-slate-800 md:hidden">
            <MobileNav />
          </div>
        </header>
        <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-5 md:px-6 md:py-6 print:max-w-none print:px-0 print:py-0">{children}</main>
      </div>
    </div>
  );
}
