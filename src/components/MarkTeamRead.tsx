"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { markTeamReadAction } from "@/lib/notificationActions";

/** 进入团队聊天室即标记该团队消息已读，并 refresh 一次清除侧边栏红点 */
export default function MarkTeamRead({ teamId }: { teamId: string }) {
  const router = useRouter();

  useEffect(() => {
    // 进入页面、以及从后台切回来时都刷新已读时间。
    // 只靠挂载时执行一次的话，停留在聊天室期间收到的新消息会一直算未读。
    const mark = () => {
      if (document.visibilityState !== "visible") return;
      void markTeamReadAction(teamId)
        .then(() => router.refresh())
        .catch(() => {});
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [teamId, router]);

  return null;
}
