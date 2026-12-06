// V8：聊天室实时推送（SSE 服务端推送事件）
// 服务端每 1.5 秒查一次团队消息，有新消息立刻推给浏览器（携带新增条数）；
// 客户端 EventSource 连接，断线浏览器自动重连；页面加载瞬间的漏推窗口由
// 15 秒轮询（AutoRefresh）兜底。不引 WebSocket，零依赖实现"准实时"。
//
// V23：修复定时器泄漏与权限失效后的持续推送：
//  - 客户端断开 / 流取消 / 用户退出 / 被移出团队时，一定清理 setInterval；
//  - 轮询使用 SQLite rowid 作为游标，同一秒内连续消息也不会漏推；
//  - 每轮重新校验登录会话和团队成员资格，失效立刻关闭连接。
import { cookies } from "next/headers";
import { get } from "@/db/db";
import { getCurrentUser, SESSION_COOKIE } from "@/lib/auth";
import { isTeamMember } from "@/lib/permissions";

export const dynamic = "force-dynamic";

/** 会话 token 是否仍然有效（用户主动退出/过期后及时断开 SSE） */
function sessionValid(token: string | undefined): boolean {
  if (!token) return false;
  const row = get<{ expiresAt: string }>(
    "SELECT expires_at AS expiresAt FROM sessions WHERE id = ?",
    token
  );
  return !!row && new Date(row.expiresAt).getTime() >= Date.now();
}

export async function GET(
  req: Request,
  ctx: { params: Promise<{ teamId: string }> }
) {
  const { teamId } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return new Response("未登录", { status: 401 });
  if (!isTeamMember(teamId, user.id)) {
    return new Response("无权访问", { status: 403 });
  }

  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const userId = user.id;

  // 连接时刻的最大 rowid 作为基线：此前的消息页面初始渲染已有，只推之后的新消息。
  // rowid 单调递增，比 created_at 的秒级精度更适合做游标。
  const baseline = get<{ rid: number | null }>(
    "SELECT MAX(rowid) AS rid FROM team_messages WHERE team_id = ?",
    teamId
  );
  let lastRowId = baseline?.rid ?? 0;

  const encoder = new TextEncoder();
  let closed = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const cleanup = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  const closeStream = (controller: ReadableStreamDefaultController) => {
    if (closed) return;
    closed = true;
    cleanup();
    try {
      controller.close();
    } catch {
      /* 已经关闭则忽略 */
    }
  };

  const stream = new ReadableStream({
    start(controller) {
      timer = setInterval(() => {
        if (closed) return;
        // 长时间连接必须重新校验：退出登录/被移出团队后不能继续收消息
        if (!sessionValid(token) || !isTeamMember(teamId, userId)) {
          closeStream(controller);
          return;
        }
        try {
          const row = get<{ n: number; rid: number | null }>(
            `SELECT COUNT(*) AS n, MAX(rowid) AS rid
             FROM team_messages WHERE team_id = ? AND rowid > ?`,
            teamId,
            lastRowId
          );
          if (row && row.n > 0 && row.rid !== null) {
            lastRowId = row.rid;
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ n: row.n })}\n\n`)
            );
          }
        } catch {
          // enqueue 失败通常意味着连接已关闭：清理定时器，不再空转
          closeStream(controller);
        }
      }, 1500);
      req.signal.addEventListener("abort", () => closeStream(controller));
    },
    cancel() {
      closed = true;
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
