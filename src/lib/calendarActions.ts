// V20 个人日历：写操作（新建 / 删除日程）
// 日历是「个人」数据：一人一份，不跨用户共享；任务截止条目只读、由看板维护。
"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { get, run } from "@/db/db";
import { requireUser } from "./auth";
import { EVENT_COLORS, isValidDate } from "./calendar";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 回到日历页：保留当前月份与选中日期，顺便带上提示 */
function back(month: string, date: string, error?: string, ok?: string): never {
  const qs = new URLSearchParams({ m: month, d: date });
  if (error) qs.set("error", error);
  if (ok) qs.set("ok", ok);
  redirect(`/calendar?${qs.toString()}`);
}

export async function createCalendarEvent(formData: FormData) {
  const user = await requireUser();

  const title = String(formData.get("title") ?? "").trim();
  const date = String(formData.get("date") ?? "").trim();
  const startTime = String(formData.get("startTime") ?? "").trim();
  const endTime = String(formData.get("endTime") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  const color = String(formData.get("color") ?? "blue");

  const month = date.slice(0, 7);
  if (!isValidDate(date)) back(month, date, "日程日期不正确");
  if (!title) back(month, date, "请填写日程标题");
  if (title.length > 60) back(month, date, "标题最多 60 个字");
  if (startTime && !TIME_RE.test(startTime)) back(month, date, "开始时间格式不对");
  if (endTime && !TIME_RE.test(endTime)) back(month, date, "结束时间格式不对");
  if (startTime && endTime && endTime <= startTime) {
    back(month, date, "结束时间要晚于开始时间");
  }
  // 只允许约定的四个色标，脏值一律回落蓝色（防止前端被改写后写进奇怪的值）
  const safeColor = EVENT_COLORS.some((c) => c.key === color) ? color : "blue";

  run(
    `INSERT INTO calendar_events (id, user_id, title, note, date, start_time, end_time, color)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    randomUUID(),
    user.id,
    title,
    note || null,
    date,
    startTime || null,
    endTime || null,
    safeColor
  );

  revalidatePath("/calendar");
  back(month, date, undefined, `已加入「${title}」`);
}

export async function deleteCalendarEvent(formData: FormData) {
  const user = await requireUser();

  const id = String(formData.get("id") ?? "");
  const date = String(formData.get("date") ?? "");
  const month = date.slice(0, 7);

  // 只删自己的：WHERE 里带 user_id，借别人的 id 删不掉
  const row = get<{ id: string }>(
    "SELECT id FROM calendar_events WHERE id = ? AND user_id = ?",
    id,
    user.id
  );
  if (!row) back(month, date, "这条日程不存在或已删除");

  run("DELETE FROM calendar_events WHERE id = ? AND user_id = ?", id, user.id);

  revalidatePath("/calendar");
  back(month, date, undefined, "已删除该日程");
}
