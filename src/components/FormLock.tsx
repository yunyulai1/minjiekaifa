"use client";

import { useEffect } from "react";
import { useFormStatus } from "react-dom";

/** 放在表单内部的辅助组件：提交结束后释放外层的防连点锁。 */
export default function FormLock({ lockRef }: { lockRef: { current: boolean } }) {
  const { pending } = useFormStatus();
  useEffect(() => {
    if (!pending) lockRef.current = false;
  }, [pending, lockRef]);
  return null;
}
