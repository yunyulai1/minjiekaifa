// 清理演示账号与演示项目（仅清理 leader@demo.com / member@demo.com 及其演示项目），供 setup 全新重建。
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(path.join(root, "data", "app.db"));
db.exec("PRAGMA foreign_keys = ON;");

const PROJECT_NAME = "敏捷开发平台的设计与宣讲";
const users = db.prepare("SELECT id, email FROM users WHERE email IN ('leader@demo.com','member@demo.com')").all();
const ids = users.map((u) => u.id);
console.log("演示账号:", users);

if (ids.length) {
  db.prepare("DELETE FROM team_members WHERE user_id IN (?, ?)").run(ids[0], ids[1]);
  db.prepare("DELETE FROM join_requests WHERE user_id IN (?, ?)").run(ids[0], ids[1]);
  db.prepare("DELETE FROM team_messages WHERE user_id IN (?, ?)").run(ids[0], ids[1]);
}

// 演示项目（级联删除任务/负责人/评论/依赖/日志/提交记录）
const proj = db.prepare("SELECT id, name FROM projects WHERE name = ?").get(PROJECT_NAME);
if (proj) {
  db.prepare("DELETE FROM projects WHERE id = ?").run(proj.id);
  console.log("已删除演示项目:", proj.name);
} else {
  console.log("无既有演示项目");
}
console.log("清理完成");
