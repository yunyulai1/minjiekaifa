// V8：聊天历史分页 API：GET ?before=<当前最早消息时间> 返回更早的 50 条
// 多查 1 条判断是否还有更早的（hasMore）；鉴权同聊天室（必须是团队成员）
import { getTeamMessages } from "@/lib/queries";
import { getCurrentUser } from "@/lib/auth";
import { isTeamMember } from "@/lib/permissions";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

export async function GET(
  req: Request,
  ctx: { params: Promise<{ teamId: string }> }
) {
  const { teamId } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isTeamMember(teamId, user.id)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const params = new URL(req.url).searchParams;
  const before = params.get("before");
  const beforeId = params.get("beforeId");
  if (!before) {
    return Response.json({ error: "missing before cursor" }, { status: 400 });
  }

  const rows = getTeamMessages(teamId, {
    limit: PAGE_SIZE + 1,
    before,
    beforeId,
    userId: user.id,
  });
  const hasMore = rows.length > PAGE_SIZE;
  return Response.json({ messages: rows.slice(0, PAGE_SIZE), hasMore });
}
