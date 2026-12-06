"use server";

// 用户头像（V16）：上传 / 删除。权限校验与表单错误在这里，落盘细节在 avatarStore。
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "./auth";
import { clearAvatar, saveAvatar } from "./avatarStore";

const MAX_SIZE = 2 * 1024 * 1024; // 2MB，头像不需要更大
const MIME_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

export type AvatarResult = { ok: true } | { ok: false; error: string };

export async function uploadAvatarAction(formData: FormData): Promise<AvatarResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "登录已过期，请刷新页面重试" };

  const file = formData.get("avatar");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "没有选到图片" };
  }
  if (file.size > MAX_SIZE) {
    return { ok: false, error: "图片超过 2MB，压一下再传" };
  }

  // 必须用 hasOwn：否则 Content-Type 传 "constructor" / "__proto__" 会命中
  // 对象原型链上的属性，绕过图片白名单。
  const ext = Object.hasOwn(MIME_EXT, file.type) ? MIME_EXT[file.type] : undefined;
  if (!ext) {
    return { ok: false, error: "只支持 PNG / JPG / WebP / GIF" };
  }

  try {
    saveAvatar(user.id, Buffer.from(await file.arrayBuffer()), ext);
  } catch {
    return { ok: false, error: "保存失败，检查 data 目录是否可写" };
  }

  // 让所有页面的头像（侧栏、成员、讨论区、任务卡）都重新渲染
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removeAvatarAction(): Promise<AvatarResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "登录已过期，请刷新页面重试" };

  try {
    clearAvatar(user.id);
  } catch {
    return { ok: false, error: "删除失败，稍后再试" };
  }

  revalidatePath("/", "layout");
  return { ok: true };
}
