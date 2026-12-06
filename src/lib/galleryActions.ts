// 团队相册写操作（Server Actions，V18）
// 权限：上传=团队成员；删除=管理员任意 / 上传者本人
"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isTeamMember, isTeamAdmin } from "@/lib/permissions";
import { getPhoto, removePhoto, saveTeamPhotos } from "./gallery";

function fail(teamId: string, message: string): never {
  redirect(`/teams/${teamId}/gallery?error=${encodeURIComponent(message)}`);
}

/** 上传照片：支持一次多选（最多 9 张），说明文字可选 */
export async function uploadPhotosAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const teamId = String(formData.get("teamId") ?? "");
  if (!teamId || !isTeamMember(teamId, user.id)) redirect("/teams");

  const captionRaw = String(formData.get("caption") ?? "").trim();
  const caption = captionRaw ? captionRaw.slice(0, 100) : null;

  const files = formData.getAll("photos").filter((f): f is File => f instanceof File);

  const { saved, errors } = await saveTeamPhotos({
    teamId,
    userId: user.id,
    caption,
    files,
  });

  const page = `/teams/${teamId}/gallery`;
  if (saved === 0) fail(teamId, errors.join("；") || "上传失败");

  const okMsg =
    errors.length > 0
      ? `已上传 ${saved} 张；${errors.length} 张没成功：${errors.join("；")}`
      : `已上传 ${saved} 张照片`;
  redirect(`${page}?ok=${encodeURIComponent(okMsg)}`);
}

/** 删除照片：上传者本人或团队管理员 */
export async function deletePhotoAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const photoId = String(formData.get("photoId") ?? "");
  const photo = getPhoto(photoId);
  if (!photo) redirect("/teams");

  const teamId = photo.teamId;
  // 已退队成员即使曾是上传者，也不能再删除原团队相册照片
  if (!isTeamMember(teamId, user.id)) {
    fail(teamId, "你已不在该团队中，无法删除照片");
  }
  if (photo.uploaderId !== user.id && !isTeamAdmin(teamId, user.id)) {
    fail(teamId, "只能删除自己上传的照片");
  }

  removePhoto(photo);
  redirect(`/teams/${teamId}/gallery?ok=${encodeURIComponent("已删除 1 张照片")}`);
}
