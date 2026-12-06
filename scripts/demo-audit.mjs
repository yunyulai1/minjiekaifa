import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(path.join(root, "data", "app.db"));

const team = db.prepare("SELECT * FROM teams WHERE invite_code IS NOT NULL ORDER BY created_at DESC LIMIT 3").all();
const proj = db.prepare("SELECT * FROM projects ORDER BY created_at DESC").all();

for (const p of proj) {
  console.log("\n=== 项目:", p.name, "|", p.id, "===");
  const tasks = db.prepare("SELECT id, title, status, difficulty, urgency, due_date FROM tasks WHERE project_id=?").all(p.id);
  console.log("任务数:", tasks.length);
  const byStatus = {};
  for (const t of tasks) byStatus[t.status] = (byStatus[t.status] || 0) + 1;
  console.log("状态分布:", byStatus);
  for (const t of tasks) {
    const ass = db.prepare("SELECT u.name FROM task_assignees a JOIN users u ON u.id=a.user_id WHERE a.task_id=?").all(t.id).map(r => r.name);
    const subs = db.prepare("SELECT status, round, note FROM task_submissions WHERE task_id=?").all(t.id);
    const logs = db.prepare("SELECT COUNT(*) c FROM task_status_logs WHERE task_id=?").get(t.id).c;
    const files = db.prepare("SELECT COUNT(*) c FROM files WHERE task_id=?").get(t.id).c;
    console.log(`  [${t.status}] ${t.title} | 负责人:${ass.join(",")} | 提交:${subs.length} | 日志:${logs} | 文件:${files}`);
    for (const s of subs) console.log("       提交轮次", s.round, s.status, s.note || "");
  }
  const files = db.prepare("SELECT name, size, uploader_id FROM files WHERE project_id=?").all(p.id);
  console.log("项目文件数:", files.length);
  const comments = db.prepare("SELECT COUNT(*) c FROM comments c JOIN tasks t ON t.id=c.task_id WHERE t.project_id=?").get(p.id).c;
  console.log("任务评论数:", comments);
}

for (const tm of team) {
  console.log("\n=== 团队:", tm.name, "| 邀请码:", tm.invite_code, "===");
  const msgs = db.prepare("SELECT COUNT(*) c FROM team_messages WHERE team_id=?").get(tm.id).c;
  const mentions = db.prepare("SELECT COUNT(*) c FROM message_mentions m JOIN team_messages t ON t.id=m.message_id WHERE t.team_id=?").get(tm.id).c;
  const photos = db.prepare("SELECT COUNT(*) c FROM team_photos WHERE team_id=?").get(tm.id).c;
  console.log("聊天消息:", msgs, "| @提及:", mentions, "| 相册照片:", photos);
}

const cal = db.prepare("SELECT u.name, COUNT(*) c FROM calendar_events e JOIN users u ON u.id=e.user_id GROUP BY e.user_id").all();
console.log("\n=== 日历日程 ===", cal);
