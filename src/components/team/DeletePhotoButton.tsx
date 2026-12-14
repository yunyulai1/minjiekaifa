"use client";

import { deletePhotoAction } from "@/lib/galleryActions";

/** 删除照片按钮（客户端小组件）：先弹确认框，避免误删 */
export default function DeletePhotoButton({
  photoId,
  label,
}: {
  photoId: string;
  label: string;
}) {
  return (
    <form
      action={deletePhotoAction}
      className="shrink-0"
      onSubmit={(e) => {
        if (!window.confirm("确认从相册里删掉这张照片？删除后无法恢复")) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="photoId" value={photoId} />
      <button
        type="submit"
        aria-label={`删除 ${label}`}
        className="shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:text-slate-500 dark:hover:bg-red-900/30 dark:hover:text-red-400"
      >
        删除
      </button>
    </form>
  );
}
