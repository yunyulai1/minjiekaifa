import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(path.join(root, "data", "app.db"));
const pid = "56b6cc3c-b7b1-4dc6-b40c-0d3620d892d3";
const rows = db.prepare(`SELECT f.name, f.stored_name, f.size, f.mime, u.name uname
  FROM files f LEFT JOIN users u ON u.id=f.uploader_id WHERE f.project_id=?`).all(pid);
for (const r of rows) {
  const fp = path.join(root, "data", "uploads", r.stored_name);
  const exists = fs.existsSync(fp);
  const real = exists ? fs.statSync(fp).size : 0;
  console.log(`${r.name} | 记录size ${r.size} | 磁盘 ${real} | ${exists ? "OK" : "缺失"} | ${r.uname}`);
}
