import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(path.join(root, "data", "app.db"));
const r = db.prepare(`DELETE FROM sessions WHERE user_id IN
  (SELECT id FROM users WHERE email IN ('leader@demo.com','member@demo.com'))`).run();
console.log("清理演示账号临时会话行数:", r.changes);
