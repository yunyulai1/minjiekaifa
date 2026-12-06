"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** 轮询刷新包裹器：每 15 秒 router.refresh() 重新拉取服务端渲染内容。
 *  用于把团队讨论大厅升级为"实时聊天室"（页面可见时才刷新，切到后台就停）。 */
export default function AutoRefresh({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 15000);
    return () => clearInterval(timer);
  }, [router]);

  return <>{children}</>;
}
