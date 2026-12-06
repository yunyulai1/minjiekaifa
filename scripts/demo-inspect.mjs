import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dbPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "app.db");
const db = new DatabaseSync(dbPath);

console.log("=== users ===");
for (const r of db.prepare("SELECT id, email, name, created_at FROM users").all()) console.log(r);

console.log("=== teams ===");
for (const r of db.prepare("SELECT id, name, invite_code, created_at FROM teams").all()) console.log(r);

console.log("=== members ===");
for (const r of db.prepare(`SELECT tm.team_id, t.name AS team_name, tm.user_id, u.name AS uname, tm.role
  FROM team_members tm LEFT JOIN teams t ON t.id = tm.team_id LEFT JOIN users u ON u.id = tm.user_id`).all())
  console.log(r);

console.log("=== projects ===");
for (const r of db.prepare("SELECT id, team_id, name, start_date, end_date FROM projects").all()) console.log(r);

console.log("=== join_requests ===");
for (const r of db.prepare("SELECT * FROM join_requests").all()) console.log(r);
