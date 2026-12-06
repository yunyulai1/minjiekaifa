// 演示数据补齐（幂等）：在 setup 脚本已埋好的任务/评论/聊天基础上，补齐
// 提交轮次 + 交付文件、项目文件库、团队相册、个人日历、审核通知事件、团队头像。
// 只动干净演示团队（leader@demo.com / member@demo.com），不碰旧测试数据。
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(path.join(root, "data", "app.db"));
db.exec("PRAGMA foreign_keys = ON;");

const UP = path.join(root, "data", "uploads");
const GALLERY = path.join(root, "data", "gallery");
const TEAM_AV = path.join(root, "data", "team-avatars");
for (const d of [UP, GALLERY, TEAM_AV]) fs.mkdirSync(d, { recursive: true });

// ---------- 定位演示账号 / 团队 / 项目 ----------
const leader = db.prepare("SELECT id FROM users WHERE email = ?").get("leader@demo.com");
const member = db.prepare("SELECT id FROM users WHERE email = ?").get("member@demo.com");
if (!leader || !member) {
  console.error("未找到演示账号，请先运行 node scripts/demo-setup.mjs");
  process.exit(1);
}

const team = db.prepare(
  `SELECT t.id FROM teams t JOIN team_members m ON m.team_id=t.id
   WHERE m.user_id=? AND m.role='admin' LIMIT 1`
).get(leader.id);
if (!team) { console.error("未找到演示团队"); process.exit(1); }

const project = db.prepare(
  "SELECT id FROM projects WHERE team_id=? AND name=?"
).get(team.id, "敏捷开发平台的设计与宣讲");
if (!project) { console.error("未找到演示项目"); process.exit(1); }

const taskByTitle = {};
for (const t of db.prepare("SELECT id, title FROM tasks WHERE project_id=?").all(project.id)) {
  taskByTitle[t.title] = t.id;
}
const T = (title) => {
  if (!taskByTitle[title]) throw new Error("缺任务: " + title);
  return taskByTitle[title];
};

// ---------- 幂等清理上一轮补齐的数据（不删 setup 的任务/评论/聊天/依赖/日志） ----------
db.prepare("DELETE FROM files WHERE project_id=?").run(project.id);
db.prepare("DELETE FROM task_submissions WHERE task_id IN (SELECT id FROM tasks WHERE project_id=?)").run(project.id);
db.prepare("DELETE FROM team_photos WHERE team_id=?").run(team.id);
db.prepare("DELETE FROM calendar_events WHERE user_id IN (?, ?)").run(leader.id, member.id);
db.prepare("DELETE FROM task_events WHERE user_id IN (?, ?) AND kind IN ('submitted','approved','rejected')").run(leader.id, member.id);

// ---------- 素材复用工具 ----------
function findUpload(ext, minSize = 0) {
  const files = fs.readdirSync(UP)
    .filter((f) => f.toLowerCase().endsWith(ext))
    .filter((f) => fs.statSync(path.join(UP, f)).size >= minSize);
  return files.length ? path.join(UP, files[0]) : null;
}
function copyBuffer(src) { return fs.readFileSync(src); }
function writeStored(dir, storedName, buf) {
  fs.writeFileSync(path.join(dir, storedName), buf);
  return buf.length;
}

const MD = {
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

// 落一个交付/资料文件，返回 files 表行 id
function saveFile({ name, buf, uploaderId, taskId, submissionId }) {
  const ext = path.extname(name).toLowerCase();
  const stored = `${randomUUID()}${ext}`;
  const size = writeStored(UP, stored, buf);
  const id = randomUUID();
  db.prepare(`INSERT INTO files (id, project_id, name, stored_name, mime, size, uploader_id, task_id, submission_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, project.id, name, stored, MD[ext] ?? "application/octet-stream", size, uploaderId, taskId ?? null, submissionId ?? null);
  return id;
}

// ---------- 任务提交轮次 + 交付文件 ----------
// 1) t1 需求调研（组长，已完成 → 第1轮通过）
{
  const tid = T("需求调研：梳理课程要求与平台定位");
  const sid = randomUUID();
  db.prepare(`INSERT INTO task_submissions (id, task_id, submitter_id, round, note, status, reviewer_id, review_note, created_at, reviewed_at)
    VALUES (?, ?, ?, 1, ?, 'approved', ?, NULL, '2026-11-23 01:30:00', '2026-11-23 06:50:00')`)
    .run(sid, tid, leader.id, "课程要求与平台定位已梳理完成，附上调研小结。", leader.id);
  saveFile({
    name: "需求调研小结.txt",
    buf: Buffer.from("需求调研小结\n\n1. 面向高校小组作业 / 团队项目的轻量敏捷协作工具。\n2. 核心链路：建团队 → 建项目 → 派任务 → 看板流转 → 交付审核 → 进度可视化。\n3. 参考：敏捷开发赋能项目式教学、AgileCampus 敏捷校园。\n", "utf8"),
    uploaderId: leader.id, taskId: tid, submissionId: sid,
  });
}

// 2) t2 信息架构（组员，已完成 → 第1轮通过）
{
  const tid = T("平台信息架构与页面框架设计");
  const sid = randomUUID();
  db.prepare(`INSERT INTO task_submissions (id, task_id, submitter_id, round, note, status, reviewer_id, review_note, created_at, reviewed_at)
    VALUES (?, ?, ?, 1, ?, 'approved', ?, NULL, '2026-11-23 03:30:00', '2026-11-24 07:30:00')`)
    .run(sid, tid, member.id, "页面结构与导航框架已整理，请审核。", leader.id);
  saveFile({
    name: "信息架构与页面框架说明.txt",
    buf: Buffer.from("信息架构与页面框架\n\n- 个人侧：工作台 / 我的任务 / 文件库 / 通知中心 / 日历\n- 团队侧：项目列表 / 聊天室 / 成员 / 相册\n- 项目侧：看板 / 进度概览 / 周报 / 文件库\n- 左侧边栏：个人导航 + 团队项目树 + 用户卡片\n", "utf8"),
    uploaderId: member.id, taskId: tid, submissionId: sid,
  });
}

// 3) t3 看板四列流转（组员，进行中 → 第1轮被打回，旧轮次永久保留）
{
  const tid = T("看板四列流转与任务拆解方案");
  const sid = randomUUID();
  db.prepare(`INSERT INTO task_submissions (id, task_id, submitter_id, round, note, status, reviewer_id, review_note, created_at, reviewed_at)
    VALUES (?, ?, ?, 1, ?, 'rejected', ?, ?, '2026-11-24 05:50:00', '2026-11-24 07:20:00')`)
    .run(sid, tid, member.id, "看板四列流转初稿，请组长过目。", leader.id, "四列流转里组员与管理员的权限边界还没写清楚，补充后再重新提交。");
  saveFile({
    name: "看板流转方案-初稿.txt",
    buf: Buffer.from("看板四列流转（初稿）\n\n待办 → 进行中 → 待审核 → 已完成\n（权限边界待补充）\n", "utf8"),
    uploaderId: member.id, taskId: tid, submissionId: sid,
  });
}

// 4) t5 任务拆解分工（组员，待审核 → 第1轮待审，现场可演示管理员审核）
{
  const tid = T("演示项目任务拆解与分工排期");
  const sid = randomUUID();
  db.prepare(`INSERT INTO task_submissions (id, task_id, submitter_id, round, note, status, reviewer_id, review_note, created_at, reviewed_at)
    VALUES (?, ?, ?, 1, ?, 'pending', NULL, NULL, '2026-11-25 03:40:00', NULL)`)
    .run(sid, tid, member.id, "已按需求拆成 8 条子任务，负责人和截止日期都排好，请组长审核。");
  saveFile({
    name: "任务拆解与分工排期表.txt",
    buf: Buffer.from("任务拆解与分工排期\n\n- 需求调研（组长，已完成）\n- 信息架构（组员，已完成）\n- 看板流转方案（组员，进行中）\n- 数据模型与权限（组长，进行中）\n- 任务拆解与分工（组员，待审核）\n- 宣讲 PPT 与脚本（组长，待办）\n- 演示联调与账号准备（组员，待办）\n- 复盘文档（组员，待办）\n", "utf8"),
    uploaderId: member.id, taskId: tid, submissionId: sid,
  });
}

// ---------- 项目文件库：不挂提交的项目资料 ----------
saveFile({
  name: "平台需求说明.md",
  buf: Buffer.from("# 平台需求说明\n\n面向高校小组作业的轻量敏捷协作平台。\n\n## 核心功能\n- 团队 / 项目 / 任务三级组织\n- 看板四列流转与提交审核\n- 文件库、聊天室、通知中心、日历、相册\n- 燃尽图、活动热力图、项目周报、AI 任务拆解\n", "utf8"),
  uploaderId: leader.id, taskId: null, submissionId: null,
});

const docxSrc = findUpload(".docx", 10000);
if (docxSrc) {
  saveFile({ name: "课程大作业要求.docx", buf: copyBuffer(docxSrc), uploaderId: leader.id, taskId: null, submissionId: null });
}
const pngSrc = findUpload(".png", 1000);
if (pngSrc) {
  saveFile({ name: "界面草图.png", buf: copyBuffer(pngSrc), uploaderId: member.id, taskId: taskByTitle["平台信息架构与页面框架设计"], submissionId: null });
}

// ---------- 团队相册 ----------
{
  const oldJpg = fs.readdirSync(GALLERY).find((f) => f.toLowerCase().endsWith(".jpg") || f.toLowerCase().endsWith(".jpeg"));
  if (oldJpg) {
    const buf = copyBuffer(path.join(GALLERY, oldJpg));
    const stored = `${randomUUID()}.jpg`;
    writeStored(GALLERY, stored, buf);
    db.prepare(`INSERT INTO team_photos (id, team_id, uploader_id, caption, stored_name, mime, size)
      VALUES (?, ?, ?, ?, ?, 'image/jpeg', ?)`)
      .run(randomUUID(), team.id, member.id, "第一次线下碰方案，定下看板四列流转", stored, buf.length);
  }
  const naibao = path.join(root, "public", "naibao.png");
  if (fs.existsSync(naibao)) {
    const buf = copyBuffer(naibao);
    const stored = `${randomUUID()}.png`;
    writeStored(GALLERY, stored, buf);
    db.prepare(`INSERT INTO team_photos (id, team_id, uploader_id, caption, stored_name, mime, size)
      VALUES (?, ?, ?, ?, ?, 'image/png', ?)`)
      .run(randomUUID(), team.id, leader.id, "奶包进场助威，本周任务加油推进", stored, buf.length);
  }
}

// ---------- 团队头像 ----------
{
  const naibao = path.join(root, "public", "naibao.png");
  if (fs.existsSync(naibao)) {
    const buf = copyBuffer(naibao);
    const stored = `team-${team.id}.png`;
    writeStored(TEAM_AV, stored, buf);
    db.prepare("UPDATE teams SET avatar_path=?, avatar_version=? WHERE id=?")
      .run(stored, String(Date.now()), team.id);
  }
}

// ---------- 个人日历 ----------
const events = [
  { user: leader.id, date: "2026-11-26", start: "10:00", end: "11:00", title: "小组组会：过一遍看板进度", note: "对照看板四列，确认本周完成与卡点。", color: "blue" },
  { user: leader.id, date: "2026-11-28", start: "14:00", end: "15:30", title: "答辩 PPT 彩排", note: "带上演示账号和脚本，走一遍完整流程。", color: "violet" },
  { user: leader.id, date: "2026-12-05", start: null, end: null, title: "项目复盘与材料提交", note: "全天：汇总复盘文档并提交。", color: "emerald" },
  { user: member.id, date: "2026-11-27", start: "09:30", end: "10:30", title: "联调演示环境", note: "确认两个演示账号可正常登录、各页面数据齐全。", color: "amber" },
  { user: member.id, date: "2026-11-30", start: "15:00", end: "16:00", title: "补齐看板流转文档", note: "把打回的权限边界部分补完再提交。", color: "blue" },
  { user: member.id, date: "2026-12-03", start: null, end: null, title: "复盘文档收尾", note: "全天：整理任务记录与交付物。", color: "emerald" },
];
for (const e of events) {
  db.prepare(`INSERT INTO calendar_events (id, user_id, title, note, date, start_time, end_time, color)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(randomUUID(), e.user, e.title, e.note, e.date, e.start, e.end, e.color);
}

// ---------- 审核 / 提交通知事件 ----------
function event(userId, taskTitle, kind, at) {
  db.prepare(`INSERT OR IGNORE INTO task_events (id, task_id, user_id, kind, created_at)
    VALUES (?, ?, ?, ?, ?)`).run(randomUUID(), T(taskTitle), userId, kind, at);
}
event(leader.id, "演示项目任务拆解与分工排期", "submitted", "2026-11-25 03:40:00");
event(member.id, "平台信息架构与页面框架设计", "approved", "2026-11-24 07:30:00");
event(member.id, "看板四列流转与任务拆解方案", "rejected", "2026-11-24 07:20:00");
event(leader.id, "需求调研：梳理课程要求与平台定位", "approved", "2026-11-23 06:50:00");

// ---------- 汇总 ----------
const code = db.prepare("SELECT invite_code FROM teams WHERE id=?").get(team.id).invite_code;
console.log(JSON.stringify({
  teamId: team.id, projectId: project.id, inviteCode: code,
  accounts: [
    { role: "管理员（组长）", email: "leader@demo.com", password: "demo123", name: "演示组长" },
    { role: "组员", email: "member@demo.com", password: "demo123", name: "演示组员" },
  ],
  counts: {
    submissions: db.prepare("SELECT COUNT(*) c FROM task_submissions WHERE task_id IN (SELECT id FROM tasks WHERE project_id=?)").get(project.id).c,
    files: db.prepare("SELECT COUNT(*) c FROM files WHERE project_id=?").get(project.id).c,
    photos: db.prepare("SELECT COUNT(*) c FROM team_photos WHERE team_id=?").get(team.id).c,
    calendar: db.prepare("SELECT COUNT(*) c FROM calendar_events WHERE user_id IN (?,?)").get(leader.id, member.id).c,
  },
}, null, 2));
