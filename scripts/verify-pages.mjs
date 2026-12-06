// 只读校验：为演示账号建临时会话，逐路由请求本地服务，检查状态码与关键渲染内容。
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(path.join(root, "data", "app.db"));

const TEAM = "8c1a142b-d1a4-4312-b967-71db954eb8a8";
const PROJ = "56b6cc3c-b7b1-4dc6-b40c-0d3620d892d3";
const BASE = "http://localhost:3000";

function sessionFor(email) {
  const u = db.prepare("SELECT id FROM users WHERE email=?").get(email);
  const token = randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
  const exp = new Date(Date.now() + 3600_000).toISOString();
  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?,?,?)").run(token, u.id, exp);
  return token;
}

const routes = [
  ["/dashboard", "演示组长"],
  ["/my-tasks", "任务"],
  ["/files", "文件"],
  ["/notifications", "通知"],
  ["/calendar", "日历"],
  ["/teams", "你说的队演示团队"],
  [`/teams/${TEAM}`, "你说的队演示团队"],
  [`/teams/${TEAM}/discussion`, "大家好"],
  [`/teams/${TEAM}/members`, "演示组员"],
  [`/teams/${TEAM}/gallery`, "奶包"],
  [`/projects/${PROJ}`, "需求调研"],
  [`/projects/${PROJ}/progress`, "燃尽"],
  [`/projects/${PROJ}/report`, "周报"],
  [`/projects/${PROJ}/files`, "需求调研小结"],
];

async function hit(token, route, keyword) {
  const res = await fetch(BASE + route, {
    headers: { Cookie: `team_session=${token}` },
    redirect: "manual",
  });
  let body = "";
  if (res.status === 200) body = await res.text();
  const ok = res.status === 200 && (!keyword || body.includes(keyword));
  console.log(`${ok ? "✓" : "✗"} ${res.status} ${route}${keyword ? ` 含[${keyword}]:${body.includes(keyword)}` : ""}`);
  if (res.status !== 200) console.log("   跳转:", res.headers.get("location"));
  return ok;
}

const leaderToken = sessionFor("leader@demo.com");
let allOk = true;
console.log("=== 管理员（演示组长）视角 ===");
for (const [r, k] of routes) allOk &= await hit(leaderToken, r, k);

const memberToken = sessionFor("member@demo.com");
console.log("=== 组员（演示组员）视角 ===");
for (const [r, k] of [["/dashboard", "演示组员"], [`/projects/${PROJ}`, "看板"], ["/my-tasks", "任务"]]) {
  allOk &= await hit(memberToken, r, k);
}

console.log(allOk ? "\n全部页面正常渲染" : "\n存在异常页面，需排查");
process.exit(allOk ? 0 : 2);
