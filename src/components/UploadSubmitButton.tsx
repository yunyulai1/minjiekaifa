"use client";

import { useFormStatus } from "react-dom";

/** 上传提交按钮（方案 A：上传中状态，无真实进度条）：
 *  表单提交期间显示"上传中…"并禁用，避免重复提交 */
export default function UploadSubmitButton({
  label = "上传文件",
}: {
  label?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-card transition hover:from-blue-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? "上传中…" : label}
    </button>
  );
}
