"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { markNotificationsReadAction } from "@/lib/notificationActions";

/** 进入通知中心即标记全部通知已读，并 refresh 一次清除铃铛红点 */
export default function MarkNotificationsRead() {
  const router = useRouter();

  useEffect(() => {
    markNotificationsReadAction().then(() => router.refresh());
  }, [router]);

  return null;
}
