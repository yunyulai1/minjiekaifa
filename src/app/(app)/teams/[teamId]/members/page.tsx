import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMembership, getTeamMembers, getPendingRequests } from "@/lib/queries";
import { formatDateTime } from "@/lib/format";
import UserAvatar from "@/components/UserAvatar";
import {
  reviewRequestAction,
  applyLeaveAction,
  renameTeamAction,
  disbandTeamAction,
} from "@/lib/teamAdminActions";

/** 团队·成员列表页（V11 组织管理）：
 *  - 管理员：审批入队/退队申请（通过/拒绝）+ 团队设置（改名/解散）
 *  - 成员：申请退出（唯一管理员不允许退出） */
export default async function TeamMembersPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireUser();
  const { teamId } = await params;
  const { error, ok } = await searchParams;

  const membership = getMembership(teamId, user.id);
  if (!membership) redirect("/teams?error=" + encodeURIComponent("团队不存在或你无权访问"));
  const isAdmin = membership.role === "admin";

  const members = getTeamMembers(teamId);
  const adminIds = new Set(members.filter((m) => m.role === "admin").map((m) => m.id));
  const pending = getPendingRequests(teamId);

  // 自己是否已有待审核的退队申请（按钮禁用依据）
  const myPendingLeave = !isAdmin
    ? pending.some((r) => r.userId === user.id && r.kind === "leave")
    : false;

  return (
    <div className="space-y-8">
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

      {/* 待审核申请：仅管理员 */}
      {isAdmin && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-slate-100">
            待审核申请
            {pending.length > 0 && (
              <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white">
                {pending.length}
              </span>
            )}
          </h2>
          {pending.length === 0 ? (
            <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-400 dark:bg-slate-800/60 dark:text-slate-500">
              没有待审核的入队/退队申请
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {pending.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-100 font-medium text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
                      {r.requesterName.slice(0, 1)}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                        {r.requesterName}
                        <span
                          className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            r.kind === "join"
                              ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300"
                              : "bg-orange-50 text-orange-600 dark:bg-orange-900/40 dark:text-orange-300"
                          }`}
                        >
                          {r.kind === "join" ? "申请加入" : "申请退出"}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                        {formatDateTime(r.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <form action={reviewRequestAction}>
                      <input type="hidden" name="requestId" value={r.id} />
                      <input type="hidden" name="decision" value="approve" />
                      <button
                        type="submit"
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-700"
                      >
                        通过
                      </button>
                    </form>
                    <form action={reviewRequestAction}>
                      <input type="hidden" name="requestId" value={r.id} />
                      <input type="hidden" name="decision" value="reject" />
                      <button
                        type="submit"
                        className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-red-50 hover:text-red-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-red-900/30"
                      >
                        拒绝
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">
          团队成员（{members.length}）
        </h2>
        <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {members.map((m) => (
            <li key={m.id} className="flex items-center justify-between py-3">
              <div className="flex items-center gap-3">
                <UserAvatar userId={m.id} name={m.name} size={36} />
                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{m.name}</p>
                  <p className="text-xs text-slate-400 dark:text-slate-500">{m.email}</p>
                </div>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  m.role === "admin"
                    ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {m.role === "admin" ? "管理员" : "成员"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* 申请退出：成员与管理员都可申请（唯一管理员除外，服务端兜底） */}
      {!isAdmin || adminIds.size > 1 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">退出团队</h2>
          <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
            提交退出申请后由管理员审核，通过后才会退出团队（你在团队内的任务会变为未指派，历史文件与聊天记录保留）
          </p>
          {myPendingLeave ? (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
              已提交退出申请，等待管理员审核
            </p>
          ) : (
            <form action={applyLeaveAction} className="mt-3">
              <input type="hidden" name="teamId" value={teamId} />
              <button
                type="submit"
                className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-900/30"
              >
                申请退出团队
              </button>
            </form>
          )}
        </section>
      ) : null}

      {/* 团队设置：仅管理员（改名 / 解散） */}
      {isAdmin && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">团队设置</h2>

          <form action={renameTeamAction} className="mt-4 flex flex-wrap items-center gap-3">
            <input type="hidden" name="teamId" value={teamId} />
            <input
              name="name"
              required
              minLength={2}
              maxLength={20}
              defaultValue={membership.teamName}
              placeholder="团队名称（2~20 字）"
              className="min-w-56 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-blue-900"
            />
            <button
              type="submit"
              className="rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-card transition hover:from-blue-700 hover:to-indigo-700"
            >
              保存名称
            </button>
          </form>

          <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-red-600 dark:text-red-400">危险操作</h3>
            <details className="mt-3">
              <summary className="inline-block cursor-pointer list-none rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-900/30">
                解散团队…
              </summary>
              <div className="mt-3 max-w-md rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-900/20">
                <p className="text-sm text-slate-700 dark:text-slate-200">
                  解散「{membership.teamName}」？将永久删除该团队的
                  <b>全部项目、任务、文件与聊天记录</b>（磁盘文件一并清理），不可恢复。
                </p>
                <form action={disbandTeamAction} className="mt-3">
                  <input type="hidden" name="teamId" value={teamId} />
                  <button
                    type="submit"
                    className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700"
                  >
                    确认解散团队
                  </button>
                </form>
              </div>
            </details>
          </div>
        </section>
      )}
    </div>
  );
}
