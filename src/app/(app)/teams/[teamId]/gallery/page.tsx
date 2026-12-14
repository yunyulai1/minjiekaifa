import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMembership } from "@/lib/queries";
import { listTeamPhotos } from "@/lib/gallery";
import GalleryBoard from "@/components/team/GalleryBoard";

/** 团队·相册页（V18）：团队成员共用的照片墙。
 *  上传与删除的权限校验在 Server Actions 里；这里只负责渲染与角色标记。 */
export default async function TeamGalleryPage({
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

  const photos = listTeamPhotos(teamId);

  return (
    <div className="space-y-5">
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

      <GalleryBoard
        teamId={teamId}
        userId={user.id}
        isAdmin={membership.role === "admin"}
        photos={photos}
        teamName={membership.teamName}
      />
    </div>
  );
}
