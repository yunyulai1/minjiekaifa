import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(path.join(root, "data", "app.db"));

const teams = db.prepare("SELECT id, name, invite_code FROM teams ORDER BY created_at").all();
console.log("=== 全部团队 ===");
for (const t of teams) console.log(t);

const team = teams[teams.length - 1];
console.log("\n=== 演示团队成员", team.name, team.invite_code, "===");
for (const m of db.prepare(`SELECT u.name, u.email, m.role FROM team_members m JOIN users u ON u.id=m.user_id WHERE m.team_id=?`).all(team.id))
  console.log(m);

console.log("\n=== 项目 ===");
for (const p of db.prepare("SELECT id, name, start_date, end_date FROM projects WHERE team_id=?").all(team.id)) console.log(p);

const proj = db.prepare("SELECT id, name FROM projects WHERE team_id=?").get(team.id);
console.log("\n=== 任务（演示项目） ===");
for (const t of db.prepare(`SELECT t.title, t.status, t.difficulty d, t.urgency u, t.due_date,
  GROUP_CONCAT(u2.name,',') assignees,
  (SELECT COUNT(*) FROM task_links l WHERE l.to_task_id=t.id) prereq
  FROM tasks t LEFT JOIN task_assignees ta ON ta.task_id=t.id LEFT JOIN users u2 ON u2.id=ta.user_id
  WHERE t.project_id=? GROUP BY t.id ORDER BY t.created_at`).all(proj.id))
  console.log(t);

console.log("\n=== 状态日志条数 ===", db.prepare("SELECT COUNT(*) n FROM task_status_logs WHERE task_id IN (SELECT id FROM tasks WHERE project_id=?)").get(proj.id).n);
console.log("=== 评论条数 ===", db.prepare("SELECT COUNT(*) n FROM comments c JOIN tasks t ON t.id=c.task_id WHERE t.project_id=?").get(proj.id).n);
console.log("=== 群消息条数 ===", db.prepare("SELECT COUNT(*) n FROM team_messages WHERE team_id=?").get(team.id).n);
console.log("=== 入队申请 ===");
for (const r of db.prepare("SELECT u.name, r.kind, r.status FROM join_requests r JOIN users u ON u.id=r.user_id WHERE r.team_id=?").all(team.id)) console.log(r);
