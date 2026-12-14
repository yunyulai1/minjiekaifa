import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMembership, getTeamMembers } from "@/lib/queries";
import TabNav from "@/components/TabNav";
import TeamAvatar from "@/components/TeamAvatar";

/** 团队区共享布局：鉴权挡人 + 团队头部（含邀请码）+ 子页面标签栏 */
export default async function TeamLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ teamId: string }>;
}) {
  const user = await requireUser();
  const { teamId } = await params;

  const membership = getMembership(teamId, user.id);
  if (!membership) redirect("/teams?error=" + encodeURIComponent("团队不存在或你无权访问"));
  const memberCount = getTeamMembers(teamId).length;

  return (
    <div className="space-y-6">
      {/* 团队头部（V3：返回链接由左侧边栏承担，这里只留标题与信息；
          V19：左侧加团队头像，管理员点一下就能换） */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <TeamAvatar
            teamId={teamId}
            name={membership.teamName}
            size={48}
            canEdit={membership.role === "admin"}
            hasAvatar={!!membership.avatarPath}
          />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold text-slate-800 dark:text-slate-100">
              {membership.teamName}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {memberCount} 位成员
              {membership.role === "admin" && (
                <span className="ml-2 text-xs text-slate-400 dark:text-slate-500">
                  · 点头像可换团队头像
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-400 dark:text-slate-500">邀请码（发给成员，申请后经管理员审核加入）</p>
          <p className="mt-1 font-mono text-lg font-bold tracking-widest text-blue-700 dark:text-blue-400">
            {membership.inviteCode}
          </p>
        </div>
      </div>

      <TabNav
        base={`/teams/${teamId}`}
        tabs={[
          { href: `/teams/${teamId}`, label: "项目" },
          { href: `/teams/${teamId}/discussion`, label: "聊天室" },
          { href: `/teams/${teamId}/members`, label: "成员" },
          { href: `/teams/${teamId}/gallery`, label: "相册" },
        ]}
      />

      {children}
    </div>
  );
}
