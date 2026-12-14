"use client";

import { useFormStatus } from "react-dom";

/** 通用提交按钮：提交期间显示处理中并禁用，防止手快连点提交两次。 */
export default function FormSubmitButton({
  children,
  pendingText = "提交中…",
  className = "",
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className={`${className} disabled:cursor-not-allowed disabled:opacity-60`}
    >
      {pending ? pendingText : children}
    </button>
  );
}
