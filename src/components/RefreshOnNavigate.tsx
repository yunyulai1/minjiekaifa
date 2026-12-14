"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

/** 站内路由切换后刷新一次服务端布局：侧边栏团队列表、通知铃铛未读数
 *  都在共享 layout 里，客户端导航默认复用旧 layout，导致审批通过/新消息后
 *  必须手动刷新整页才更新。这里在路径变化时主动 router.refresh() 重取布局。 */
export default function RefreshOnNavigate() {
  const pathname = usePathname();
  const router = useRouter();
  const prevRef = useRef(pathname);

  useEffect(() => {
    if (prevRef.current === pathname) return;
    prevRef.current = pathname;
    // 通知中心由 MarkNotificationsRead 在标记已读完成后 refresh，
    // 这里跳过避免两个 refresh 竞态把旧未读数盖回来。
    if (pathname === "/notifications") return;
    router.refresh();
  }, [pathname, router]);

  return null;
}
