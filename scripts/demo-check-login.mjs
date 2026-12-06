import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(path.join(root, "data", "app.db"));
for (const email of ["leader@demo.com", "member@demo.com"]) {
  const u = db.prepare("SELECT id, email, name, password_hash AS hash FROM users WHERE email = ?").get(email);
  if (!u) { console.log(email, "不存在"); continue; }
  const ok = bcrypt.compareSync("demo123", u.hash);
  const member = db.prepare(`SELECT t.name, m.role FROM team_members m JOIN teams t ON t.id=m.team_id WHERE m.user_id=?`).all(u.id);
  console.log({ email: u.email, name: u.name, 密码匹配: ok, 团队: member });
}
