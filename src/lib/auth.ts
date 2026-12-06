// 会话管理：登录后写入 httpOnly Cookie，用 sessions 表记录有效会话
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { get, run } from "@/db/db";
import type { UserRow } from "@/db/types";

export const SESSION_COOKIE = "team_session";
const SESSION_DAYS = 30;

/** 用户登录时创建会话，写入 Cookie。
 *  直接切号（未点退出）时，旧 Cookie 对应的 sessions 行要一并作废，
 *  否则旧账号的 30 天 Token 仍留在数据库里可用。 */
export async function createSession(userId: string) {
  const cookieStore = await cookies();
  const previousToken = cookieStore.get(SESSION_COOKIE)?.value;
  if (previousToken) {
    run("DELETE FROM sessions WHERE id = ?", previousToken);
  }

  const token = randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000)
    .toISOString();

  run(
    "INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)",
    token,
    userId,
    expiresAt
  );


  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
}

/** 销毁当前会话并清空 Cookie */
export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    run("DELETE FROM sessions WHERE id = ?", token);
  }
  cookieStore.delete(SESSION_COOKIE);
}

/** 读取当前登录用户（不含密码），未登录返回 null */
export async function getCurrentUser(): Promise<Omit<UserRow, "passwordHash"> | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = get<{ userId: string; expiresAt: string }>(
    `SELECT s.user_id AS userId, s.expires_at AS expiresAt
     FROM sessions s WHERE s.id = ?`,
    token
  );

  if (!session) return null;
  if (new Date(session.expiresAt).getTime() < Date.now()) {
    run("DELETE FROM sessions WHERE id = ?", token);
    return null;
  }

  const user = get<Omit<UserRow, "passwordHash">>(
    `SELECT id, email, name, created_at AS createdAt, notif_seen_at AS notifSeenAt
     FROM users WHERE id = ?`,
    session.userId
  );

  return user ?? null;
}

/** 需要登录的页面：未登录直接跳转登录页 */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
