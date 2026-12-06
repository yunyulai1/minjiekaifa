import Link from "next/link";
import { applyJoinAction } from "@/lib/teamAdminActions";
import { requireUser } from "@/lib/auth";
import { getUserTeams, getMyRequests } from "@/lib/queries";
import { formatDateTime } from "@/lib/format";
import TeamAvatar from "@/components/TeamAvatar";

export default async function TeamsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireUser();
  const { error, ok } = await searchParams;
  const teams = getUserTeams(user.id);
  const myRequests = getMyRequests(user.id);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">我的团队</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            你好，{user.name}！加入或创建团队，开始项目管理
          </p>
        </div>
        <Link
          href="/teams/new"
          className="rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-card transition hover:from-blue-700 hover:to-indigo-700 hover:shadow-card-hover"
        >
          + 创建团队
        </Link>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600 dark:bg-red-900/30 dark:text-red-300">
          {error}
        </div>
      )}
      {ok && (
        <div className="rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300">
          {ok}
        </div>
      )}

      {teams.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-slate-500 dark:text-slate-400">你还没有加入任何团队</p>
          <p className="mt-1 text-sm text-slate-400 dark:text-slate-500">
            创建团队，或输入组长发你的邀请码加入
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((team) => (
            <Link
              key={team.id}
              href={`/teams/${team.id}`}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-card-hover dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <TeamAvatar teamId={team.id} name={team.name} size={40} />
                  <h2 className="truncate text-lg font-semibold text-slate-800 group-hover:text-indigo-700 dark:text-slate-100 dark:group-hover:text-indigo-400">
                    {team.name}
                  </h2>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    team.role === "admin"
                      ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {team.role === "admin" ? "管理员" : "成员"}
                </span>
              </div>
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                {team.memberCount} 位成员
              </p>
            </Link>
          ))}
        </div>
      )}

      {/* 加入团队（V11：输码提交申请，管理员审核通过后才入队） */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">通过邀请码加入团队</h2>
        <form action={applyJoinAction} className="mt-4 flex flex-wrap items-center gap-3">
          <input
            name="inviteCode"
            required
            placeholder="输入 8 位邀请码，如 AB12CD34"
            className="min-w-56 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-blue-900"
          />
          <button
            type="submit"
            className="rounded-lg border border-blue-600 px-4 py-2 text-sm font-medium text-blue-600 transition hover:bg-blue-50 dark:border-indigo-400 dark:text-indigo-300 dark:hover:bg-blue-900/30"
          >
            提交入队申请
          </button>
        </form>
        <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
          提交后由团队管理员审核，通过即可加入；可在下方查看申请进度
        </p>
      </div>

      {/* 我的申请进度（V11） */}
      {myRequests.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">
            我的申请（{myRequests.length}）
          </h2>
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {myRequests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    {r.kind === "join" ? "申请加入" : "申请退出"}
                    <span className="ml-1 text-slate-500 dark:text-slate-300">「{r.teamName}」</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                    {formatDateTime(r.createdAt)}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    r.status === "pending"
                      ? "bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                      : r.status === "approved"
                        ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300"
                        : "bg-red-50 text-red-600 dark:bg-red-900/40 dark:text-red-300"
                  }`}
                >
                  {r.status === "pending" ? "待审核" : r.status === "approved" ? "已通过" : "已拒绝"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
