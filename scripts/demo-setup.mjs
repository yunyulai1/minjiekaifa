// 演示环境初始化（幂等）：演示组长 / 演示组员 + 演示团队 + 演示项目 + 看板数据
// 直接操作 SQLite，密码用 bcryptjs 哈希，与登录校验口径一致。
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(path.join(root, "data", "app.db"));
db.exec("PRAGMA foreign_keys = ON;");

const TEAM_NAME = "你说的队演示团队";
const PROJECT_NAME = "敏捷开发平台的设计与宣讲";
const PASSWORD = "demo123";

function inviteCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let c = "";
  for (let i = 0; i < 8; i++) c += chars[Math.floor(Math.random() * chars.length)];
  return c;
}

function upsertUser(email, name) {
  const exist = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (exist) return exist.id;
  const id = randomUUID();
  db.prepare("INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)")
    .run(id, email, bcrypt.hashSync(PASSWORD, 10), name);
  return id;
}

const leaderId = upsertUser("leader@demo.com", "演示组长");
const memberId = upsertUser("member@demo.com", "演示组员");

// 团队：只复用「演示组长已是成员」的团队；不按名字去蹭旧测试团队，避免混入旧项目/旧成员。
let team = db.prepare(`SELECT t.id, t.invite_code AS code FROM teams t
  JOIN team_members m ON m.team_id = t.id WHERE m.user_id = ? LIMIT 1`).get(leaderId);
if (!team) {
  const teamId = randomUUID();
  db.prepare("INSERT INTO teams (id, name, invite_code) VALUES (?, ?, ?)")
    .run(teamId, TEAM_NAME, inviteCode());
  team = { id: teamId, code: null };
}

// 成员关系：组长 admin，组员 member（不存在才插）
function ensureMember(userId, role) {
  const m = db.prepare("SELECT id FROM team_members WHERE team_id = ? AND user_id = ?").get(team.id, userId);
  if (!m) {
    db.prepare("INSERT INTO team_members (id, team_id, user_id, role) VALUES (?, ?, ?, ?)")
      .run(randomUUID(), team.id, userId, role);
  } else {
    db.prepare("UPDATE team_members SET role = ? WHERE team_id = ? AND user_id = ?").run(role, team.id, userId);
  }
}
ensureMember(leaderId, "admin");
ensureMember(memberId, "member");

// 入队申请记录（已通过），保证通知/成员页口径自洽
function ensureJoinRequest(userId) {
  const r = db.prepare("SELECT id FROM join_requests WHERE team_id = ? AND user_id = ? AND kind = 'join'").get(team.id, userId);
  if (!r) {
    db.prepare(`INSERT INTO join_requests (id, team_id, user_id, kind, status, reviewer_id, reviewed_at)
      VALUES (?, ?, ?, 'join', 'approved', ?, datetime('now'))`)
      .run(randomUUID(), team.id, userId, leaderId);
  }
}
ensureJoinRequest(leaderId);
ensureJoinRequest(memberId);

// 项目：同团队同名则复用
let project = db.prepare("SELECT id FROM projects WHERE team_id = ? AND name = ?").get(team.id, PROJECT_NAME);
if (!project) {
  const projectId = randomUUID();
  db.prepare(`INSERT INTO projects (id, team_id, name, description, start_date, end_date)
    VALUES (?, ?, ?, ?, ?, ?)`)
    .run(projectId, team.id, PROJECT_NAME,
      "围绕《敏捷开发赋能项目式教学》课程，用敏捷思路完成本协作平台的设计、任务拆解与现场宣讲演示。",
      "2026-11-23", "2026-12-05");
  project = { id: projectId };
}

// ---------- 任务定义 ----------
// assignee: 'leader' | 'member' | 'both'
// doneAt(UTC) 用于状态日志与燃尽/热力/周报；date 为纯截止日期
const tasks = [
  {
    key: "t1", title: "需求调研：梳理课程要求与平台定位", assignee: "leader",
    difficulty: 2, urgency: 3, due: "2026-11-24", status: "done",
    created: "2026-11-22 20:10:00",
    logs: [["todo", "doing", "2026-11-23 01:20:00"], ["doing", "done", "2026-11-23 06:40:00"]],
    prereq: [],
  },
  {
    key: "t2", title: "平台信息架构与页面框架设计", assignee: "member",
    difficulty: 3, urgency: 3, due: "2026-11-25", status: "done",
    created: "2026-11-23 01:00:00",
    logs: [["todo", "doing", "2026-11-23 03:10:00"], ["doing", "done", "2026-11-24 07:20:00"]],
    prereq: ["t1"],
  },
  {
    key: "t3", title: "看板四列流转与任务拆解方案", assignee: "member",
    difficulty: 4, urgency: 4, due: "2026-11-27", status: "doing",
    created: "2026-11-23 02:00:00",
    logs: [["todo", "doing", "2026-11-24 05:30:00"]],
    prereq: ["t2"],
  },
  {
    key: "t4", title: "数据模型与角色权限方案设计", assignee: "leader",
    difficulty: 3, urgency: 2, due: "2026-11-26", status: "doing",
    created: "2026-11-23 03:00:00",
    logs: [["todo", "doing", "2026-11-25 02:10:00"]],
    prereq: ["t1"],
  },
  {
    key: "t5", title: "演示项目任务拆解与分工排期", assignee: "member",
    difficulty: 2, urgency: 4, due: "2026-11-25", status: "review",
    created: "2026-11-24 01:30:00",
    logs: [["todo", "doing", "2026-11-24 04:00:00"], ["doing", "review", "2026-11-25 03:40:00"]],
    prereq: ["t1", "t2"],
  },
  {
    key: "t6", title: "宣讲 PPT 与演示脚本撰写", assignee: "leader",
    difficulty: 3, urgency: 5, due: "2026-11-30", status: "todo",
    created: "2026-11-25 01:00:00",
    logs: [],
    prereq: ["t3", "t4"],
  },
  {
    key: "t7", title: "现场演示联调与演示账号准备", assignee: "member",
    difficulty: 2, urgency: 3, due: "2026-12-02", status: "todo",
    created: "2026-11-25 01:30:00",
    logs: [],
    prereq: ["t5"],
  },
  {
    key: "t8", title: "汇报材料收尾与项目复盘文档", assignee: "member",
    difficulty: 2, urgency: 2, due: "2026-12-05", status: "todo",
    created: "2026-11-25 02:00:00",
    logs: [],
    prereq: ["t6"],
  },
];

const taskIdByKey = {};
for (const t of tasks) {
  let row = db.prepare("SELECT id FROM tasks WHERE project_id = ? AND title = ?").get(project.id, t.title);
  if (!row) {
    const id = randomUUID();
    db.prepare(`INSERT INTO tasks (id, project_id, title, description, difficulty, urgency, due_date, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, project.id, t.title, null, t.difficulty, t.urgency, t.due, t.status, t.created, t.created);
    row = { id };
  } else {
    db.prepare(`UPDATE tasks SET difficulty = ?, urgency = ?, due_date = ?, status = ?, updated_at = ? WHERE id = ?`)
      .run(t.difficulty, t.urgency, t.due, t.status, t.created, row.id);
  }
  taskIdByKey[t.key] = row.id;

  // 负责人
  db.prepare("DELETE FROM task_assignees WHERE task_id = ?").run(row.id);
  const assignees = t.assignee === "both" ? [leaderId, memberId] : t.assignee === "leader" ? [leaderId] : [memberId];
  for (const uid of assignees) {
    db.prepare("INSERT OR IGNORE INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)")
      .run(randomUUID(), row.id, uid);
  }

  // 前置依赖
  db.prepare("DELETE FROM task_links WHERE to_task_id = ?").run(row.id);
  for (const pk of t.prereq) {
    db.prepare("INSERT OR IGNORE INTO task_links (id, project_id, from_task_id, to_task_id) VALUES (?, ?, ?, ?)")
      .run(randomUUID(), project.id, taskIdByKey[pk], row.id);
  }

  // 状态日志（清空后按定义重建，保证燃尽曲线一致）
  db.prepare("DELETE FROM task_status_logs WHERE task_id = ?").run(row.id);
  for (const [from, to, at] of t.logs) {
    db.prepare("INSERT INTO task_status_logs (id, task_id, from_status, to_status, changed_at) VALUES (?, ?, ?, ?, ?)")
      .run(randomUUID(), row.id, from, to, at);
  }
}

// ---------- 任务评论 ----------
const comments = [
  { task: "t3", user: "member", content: "四列流转：待办 → 进行中 → 待审核 → 已完成，组员可自己开始任务，提交后等组长审核。", at: "2026-11-24 06:10:00" },
  { task: "t3", user: "leader", content: "看板卡片上把难度/紧急度星级和截止日期标清楚，方便分工。", at: "2026-11-24 07:00:00" },
  { task: "t5", user: "member", content: "已按需求拆成 8 条子任务，负责人和截止日期都排好了，请组长审核。", at: "2026-11-25 03:50:00" },
];
for (const c of comments) {
  const exists = db.prepare("SELECT id FROM comments WHERE task_id = ? AND content = ?").get(taskIdByKey[c.task], c.content);
  if (!exists) {
    db.prepare("INSERT INTO comments (id, task_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(randomUUID(), taskIdByKey[c.task], c.user === "leader" ? leaderId : memberId, c.content, c.at);
  }
}

// ---------- 团队聊天室消息 ----------
const messages = [
  { user: "leader", content: "大家好，这个项目用来演示敏捷协作平台：建团队、拆任务、看板流转、看进度。", at: "2026-11-23 02:20:00" },
  { user: "member", content: "收到，我先把信息架构和看板方案理出来。@演示组长 需求调研那块你这边有结论了吗？", at: "2026-11-23 03:00:00", mention: "leader" },
  { user: "leader", content: "需求调研已完成，平台定位就是面向高校小组作业的轻量敏捷协作工具。", at: "2026-11-23 06:50:00" },
  { user: "member", content: "任务拆解和分工排期已提交，等审核通过后就可以进入联调准备。", at: "2026-11-25 04:00:00" },
];
for (const m of messages) {
  const exists = db.prepare("SELECT id FROM team_messages WHERE team_id = ? AND content = ?").get(team.id, m.content);
  if (!exists) {
    const mid = randomUUID();
    const uid = m.user === "leader" ? leaderId : memberId;
    db.prepare("INSERT INTO team_messages (id, team_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(mid, team.id, uid, m.content, m.at);
    if (m.mention) {
      const target = m.mention === "leader" ? leaderId : memberId;
      db.prepare("INSERT OR IGNORE INTO message_mentions (id, message_id, user_id) VALUES (?, ?, ?)")
        .run(randomUUID(), mid, target);
    }
  }
}

// ---------- 汇总输出 ----------
const summary = {
  team: TEAM_NAME,
  inviteCode: team.code,
  project: PROJECT_NAME,
  accounts: [
    { role: "组长（管理员）", email: "leader@demo.com", password: PASSWORD, name: "演示组长" },
    { role: "组员", email: "member@demo.com", password: PASSWORD, name: "演示组员" },
  ],
  projectId: project.id,
  teamId: team.id,
};
console.log(JSON.stringify(summary, null, 2));
