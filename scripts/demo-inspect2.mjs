import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dbPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "app.db");
const db = new DatabaseSync(dbPath);

for (const p of db.prepare("SELECT id, name FROM projects").all()) {
  console.log("\n=== project", p.name, "===");
  const tasks = db.prepare(`SELECT t.id, t.title, t.status, t.difficulty, t.urgency, t.due_date,
    GROUP_CONCAT(u.name, ',') AS assignees
    FROM tasks t LEFT JOIN task_assignees ta ON ta.task_id=t.id LEFT JOIN users u ON u.id=ta.user_id
    WHERE t.project_id=? GROUP BY t.id`).all(p.id);
  for (const t of tasks) console.log(t);
  console.log("status_logs count:", db.prepare("SELECT COUNT(*) n FROM task_status_logs WHERE task_id IN (SELECT id FROM tasks WHERE project_id=?)").get(p.id).n);
}
