import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(path.join(root, "data", "app.db"));

const team = db.prepare("SELECT * FROM teams WHERE id = ?").get("8c1a142b-d1a4-4312-b967-71db954eb8a8");
const proj = db.prepare("SELECT * FROM projects WHERE id = ?").get("56b6cc3c-b7b1-4dc6-b40c-0d3620d892d3");
console.log("团队:", team.name, "邀请码:", team.invite_code);
console.log("项目:", proj.name, "周期:", proj.start_date, "~", proj.end_date);

const tasks = db.prepare(`SELECT t.*, GROUP_CONCAT(ta.user_id) AS uidlist FROM tasks t
  LEFT JOIN task_assignees ta ON ta.task_id=t.id WHERE t.project_id=? GROUP BY t.id`).all(proj.id);

const byStatus = { todo: 0, doing: 0, review: 0, done: 0 };
let totalW = 0, doneW = 0;
const memberIds = db.prepare("SELECT user_id AS uid, role FROM team_members WHERE team_id=?").all(team.id);
const memberSet = new Set(memberIds.map(m => m.uid));

for (const t of tasks) {
  byStatus[t.status]++;
  const w = t.difficulty + t.urgency;
  totalW += w;
  if (t.status === "done") doneW += w;
  for (const uid of (t.uidlist ? t.uidlist.split(",") : [])) {
    if (!memberSet.has(uid)) console.log("⚠️ 负责人不在团队:", t.title, uid);
  }
}
console.log("\n看板列分布:", byStatus, "任务总数:", tasks.length);
console.log(`总权重: ${totalW}，已完成权重: ${doneW}，加权完成度: ${Math.round(doneW/totalW*100)}%`);

// 依赖环检测
const links = db.prepare("SELECT from_task_id AS f, to_task_id AS t FROM task_links WHERE project_id=?").all(proj.id);
const adj = new Map();
for (const l of links) { adj.set(l.f, [...(adj.get(l.f) ?? []), l.t]); }
const state = new Map();
let cycle = null;
function dfs(n) {
  state.set(n, 1);
  for (const m of adj.get(n) ?? []) {
    if (state.get(m) === 1) { cycle = [n, m]; return true; }
    if (!state.has(m) && dfs(m)) return true;
  }
  state.set(n, 2); return false;
}
for (const t of tasks) if (!state.has(t.id) && dfs(t.id)) break;
console.log("\n依赖边数:", links.length, "，循环依赖:", cycle ? `存在 ${cycle}` : "无");

// 成员分工与贡献度
const contrib = new Map();
for (const m of memberIds) {
  const u = db.prepare("SELECT name FROM users WHERE id=?").get(m.uid);
  contrib.set(m.uid, { name: u.name, role: m.role, assigned: 0, done: 0, doneW: 0 });
}
for (const t of tasks) {
  const ids = t.uidlist ? t.uidlist.split(",") : [];
  for (const uid of ids) {
    const c = contrib.get(uid); if (!c) continue;
    c.assigned++;
    if (t.status === "done") { c.done++; c.doneW += t.difficulty + t.urgency; }
  }
}
const doneTotal = [...contrib.values()].reduce((s, c) => s + c.doneW, 0);
console.log("\n成员分工与贡献度:");
for (const c of contrib.values()) {
  const pct = doneTotal > 0 ? Math.round(c.doneW / doneTotal * 100) : 0;
  console.log(`  ${c.name}（${c.role}）负责 ${c.assigned} 项，完成 ${c.done} 项，贡献度 ${pct}%`);
}

console.log("\n任务清单:");
for (const t of tasks) {
  const u = db.prepare(`SELECT GROUP_CONCAT(u.name,',') n FROM task_assignees ta JOIN users u ON u.id=ta.user_id WHERE ta.task_id=?`).get(t.id);
  console.log(`  [${t.status}] ${t.title}｜${u.n || "未指派"}｜难度${t.difficulty} 紧急${t.urgency}｜截止 ${t.due_date}`);
}
