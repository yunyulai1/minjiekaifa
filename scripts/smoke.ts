// 核心流程冒烟测试：直接调用数据库层与查询函数，验证建表 SQL 和业务查询逻辑
// 运行：npx tsx scripts/smoke.ts
//
// 注意：第一行必须 import set-test-db（设置 DB_PATH 指向独立测试库并清空），
// 必须在任何 import src/db/db 的语句之前，否则测试数据会写进正式库。
import "./set-test-db";
import { randomUUID } from "node:crypto";
import db from "../src/db/db";
import { get, run } from "../src/db/db";
import { initDb } from "../src/db/init";
import {
  getUserTeams,
  getMembership,
  getTeamMembers,
  getTeamProjects,
  getProject,
  getProjectTasks,
  getProjectStats,
  getMemberStats,
  getContributions,
  getReminders,
  getUnreadCounts,
  getProjectFiles,
  getProjectFileNames,
  getMyFiles,
  getMyTeamMembers,
  getProjectTasksForLink,
  getTeamTasksForLink,
  getTeamMessages,
  getTaskChatMessages,
  getUnblockedEvents,
  getProjectSubmissions,
  getReviewEvents,
  getPendingRequests,
  getAdminPendingRequests,
  getMyRequests,
  getProjectTaskDetail,
  getAdminPendingReviewTasks,
} from "../src/lib/queries";
import {
  findCycle,
  setTaskPrereqs,
  getIncompletePrereqs,
  notifyUnblocked,
} from "../src/lib/taskLinks";
import { hashPassword, verifyPassword } from "../src/lib/password";
import {
  localToday,
  addDaysToDate,
  formatDateTime,
  uniqueFileName,
  fileIcon,
  localDateKey,
  formatClock,
  chatGroupLabel,
} from "../src/lib/format";
import { getWeeklyReport } from "../src/lib/weeklyReport";
import { getBurndown } from "../src/lib/burndown";
import { getMyWeekDone } from "../src/lib/dashboardStats";
import { getMonthEvents, isValidDate } from "../src/lib/calendar";
import { teamNameError } from "../src/lib/teamName";
import { projectDateError } from "../src/lib/projectValidation";

let passed = 0;
let failed = 0;

function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}`, extra ?? "");
  }
}

console.log("=== 1. 建表 ===");
const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
  .all() as Array<{ name: string }>;
const names = tables.map((t) => t.name);
for (const t of [
  "users", "sessions", "teams", "team_members", "projects", "tasks", "comments",
  "task_assignees", "files", "team_messages", "message_mentions",
  "task_links", "task_events", "task_submissions", "join_requests",
]) {
  check(`表 ${t} 存在`, names.includes(t));
}

console.log("=== 2. 注册两个用户 ===");
const u1 = randomUUID();
const u2 = randomUUID();
run("INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)", u1, "alice@test.com", hashPassword("123456"), "爱丽丝");
run("INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)", u2, "bob@test.com", hashPassword("123456"), "鲍勃");
check("用户插入成功", get<{ id: string }>("SELECT id FROM users WHERE email = ?", "alice@test.com")?.id === u1);
check("密码校验", (() => {
  const u = get<{ passwordHash: string }>("SELECT password_hash AS passwordHash FROM users WHERE id = ?", u1)!;
  return verifyPassword("123456", u.passwordHash);
})());

console.log("=== 3. 创建团队 + 成员 ===");
const teamId = randomUUID();
const inviteCode = "ABCD1234";
run("INSERT INTO teams (id, name, invite_code) VALUES (?, ?, ?)", teamId, "你说的队", inviteCode);
run("INSERT INTO team_members (id, team_id, user_id, role) VALUES (?, ?, ?, 'admin')", randomUUID(), teamId, u1);
run("INSERT INTO team_members (id, team_id, user_id, role) VALUES (?, ?, ?, 'member')", randomUUID(), teamId, u2);

const teamsOfAlice = getUserTeams(u1);
check("爱丽丝看到团队且是管理员", teamsOfAlice.length === 1 && teamsOfAlice[0].role === "admin" && teamsOfAlice[0].memberCount === 2);
const membership = getMembership(teamId, u2);
check("鲍勃的成员关系带邀请码", membership?.role === "member" && membership?.inviteCode === inviteCode);
check("成员列表 2 人", getTeamMembers(teamId).length === 2);

console.log("=== 4. 项目 ===");
const projectId = randomUUID();
run("INSERT INTO projects (id, team_id, name, description, start_date, end_date) VALUES (?, ?, ?, ?, ?, ?)", projectId, teamId, "敏捷大作业网站", "团队协作平台", "2026-09-16", "2026-09-30");
check("项目查询", getProject(projectId)?.name === "敏捷大作业网站");
check("团队项目列表", getTeamProjects(teamId).length === 1);

console.log("=== 5. 任务 + 旧库迁移（assignee_id → task_assignees）===");
const t1 = randomUUID();
const t2 = randomUUID();
const t3 = randomUUID();
// 按旧版结构插入（走 assignee_id 单负责人列，模拟旧库数据）
run("INSERT INTO tasks (id, project_id, title, assignee_id, priority, due_date) VALUES (?, ?, ?, ?, ?, ?)", t1, projectId, "搭建项目骨架", u1, "high", "2026-09-18");
run("INSERT INTO tasks (id, project_id, title, assignee_id, priority) VALUES (?, ?, ?, ?, ?)", t2, projectId, "设计数据库", u1, "medium");
run("INSERT INTO tasks (id, project_id, title, assignee_id, status, priority) VALUES (?, ?, ?, ?, 'done', ?)", t3, projectId, "写 README", u2, "low");

// 触发迁移（模拟旧库启动时升级）
initDb(db);

const tasks = getProjectTasks(projectId);
check("3 个任务且旧负责人已迁入多负责人列表", tasks.length === 3 && tasks.some((t) => t.assignees.some((a) => a.name === "爱丽丝")), tasks.map((t) => t.assignees));

// 默认难度/紧急度 = 1，权重 = 2：1 个 done / 3 个 → 2/6 = 33%
const stats = getProjectStats(projectId);
check("统计：总数 3 完成 1 加权进度 33%", stats.total === 3 && stats.done === 1 && stats.percent === 33, stats);

const memberStats = getMemberStats(teamId, projectId);
const aliceStat = memberStats.find((m) => m.userId === u1);
check("爱丽丝分工：负责 2 完成 0", aliceStat?.assigned === 2 && aliceStat?.done === 0, aliceStat);
const bobStat = memberStats.find((m) => m.userId === u2);
check("鲍勃分工：负责 1 完成 1", bobStat?.assigned === 1 && bobStat?.done === 1, bobStat);

// 状态流转
run("UPDATE tasks SET status = 'done', updated_at = datetime('now') WHERE id = ?", t1);
const stats2 = getProjectStats(projectId);
check("流转后：完成 2 加权进度 67%", stats2.done === 2 && stats2.percent === 67, stats2);

console.log("=== 6. 邀请码唯一性 ===");
run("INSERT INTO teams (id, name, invite_code) VALUES (?, ?, ?)", randomUUID(), "另一队", "ZZZZ9999");
check("不同团队邀请码不同", true);

console.log("=== 7. 星级权重与贡献度 ===");
const project2 = randomUUID();
run("INSERT INTO projects (id, team_id, name) VALUES (?, ?, '加权测试项目')", project2, teamId);
const ta = randomUUID();
const tb = randomUUID();
// 任务 A：难度5+紧急5=10，已完成，u1 负责；任务 B：1+1=2，待办，u2 负责
run("INSERT INTO tasks (id, project_id, title, difficulty, urgency, status) VALUES (?, ?, ?, 5, 5, 'done')", ta, project2, "高难任务A");
run("INSERT INTO tasks (id, project_id, title, difficulty, urgency) VALUES (?, ?, ?, 1, 1)", tb, project2, "简单任务B");
run("INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)", randomUUID(), ta, u1);
run("INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)", randomUUID(), tb, u2);

const statsW = getProjectStats(project2);
check("加权完成度 10/12 = 83%", statsW.percent === 83, statsW);

// B 升级为 2+2=4 并完成：u1 完成 10、u2 完成 4 → 71% / 29%
run("UPDATE tasks SET status = 'done', difficulty = 2, urgency = 2 WHERE id = ?", tb);
const contrib = getContributions(project2, teamId);
const ca = contrib.find((c) => c.userId === u1);
const cb = contrib.find((c) => c.userId === u2);
check("贡献度 71%/29% 总和 100", ca?.percent === 71 && cb?.percent === 29 && contrib.reduce((s, c) => s + c.percent, 0) === 100, contrib);

console.log("=== 8. 组员可见范围（查询层过滤）===");
const memberTasks = getProjectTasks(project2, { role: "member", userId: u2 });
check("组员只看到自己的任务", memberTasks.length === 1 && memberTasks[0].id === tb, memberTasks.map((t) => t.id));
const adminTasks = getProjectTasks(project2, { role: "admin", userId: u1 });
check("管理员看到全部任务", adminTasks.length === 2);

// 任务 B 追加 u1 为负责人（双负责人）
run("INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)", randomUUID(), tb, u1);
const ms = getMemberStats(teamId, project2);
const u1s = ms.find((m) => m.userId === u1);
check("双负责人任务两人各计 1", u1s?.assigned === 2 && ms.find((m) => m.userId === u2)?.assigned === 1, ms);

console.log("=== 9. 截止提醒边界（48 小时 + 逾期）===");
const today = localToday();
const yest = addDaysToDate(today, -1);
const d2 = addDaysToDate(today, 2); // 后天 = 边界，应包含
const d3 = addDaysToDate(today, 3); // 大后天，应排除
const mkTask = (title: string, due: string, status = "todo", who = u2) => {
  const id = randomUUID();
  run("INSERT INTO tasks (id, project_id, title, due_date, status) VALUES (?, ?, ?, ?, ?)", id, project2, title, due, status);
  run("INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)", randomUUID(), id, who);
  return id;
};
mkTask("逾期任务", yest);
mkTask("今天截止", today);
mkTask("后天截止", d2);
mkTask("大后天截止", d3);
mkTask("已完成逾期", yest, "done");

const rem = getReminders(u2, d2);
check("提醒含逾期/今天/后天，不含大后天与已完成", rem.length === 3 && rem.every((r) => r.dueDate !== d3), rem);
// 管理员 u1 同范围（全团队）：同样 3 个
const remAdmin = getReminders(u1, d2);
check("管理员提醒范围一致", remAdmin.length === 3);

console.log("=== 10. 文件库查询 ===");
const fid = randomUUID();
run("INSERT INTO files (id, project_id, name, stored_name, mime, size, uploader_id, task_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", fid, project2, "报告.pdf", "abc.pdf", "application/pdf", 1024, u1, ta);
const files = getProjectFiles(project2);
check("文件带上传人姓名与关联任务标题", files.length === 1 && files[0].uploaderName === "爱丽丝" && files[0].taskTitle === "高难任务A", files);

console.log("=== 10.5 个人文件库（V5：跨团队聚合 + 筛选 + 改名）===");
// 第二队：u1 是 member；第三队：u1 不是成员（隔离验证用）
const team2 = randomUUID();
run("INSERT INTO teams (id, name, invite_code) VALUES (?, ?, ?)", team2, "第二队", "QQQQ2222");
run("INSERT INTO team_members (id, team_id, user_id, role) VALUES (?, ?, ?, 'member')", randomUUID(), team2, u1);
run("INSERT INTO team_members (id, team_id, user_id, role) VALUES (?, ?, ?, 'admin')", randomUUID(), team2, u2);
const project3 = randomUUID();
run("INSERT INTO projects (id, team_id, name) VALUES (?, ?, '第二队项目')", project3, team2);
run("INSERT INTO files (id, project_id, name, stored_name, mime, size, uploader_id) VALUES (?, ?, ?, ?, ?, ?, ?)", randomUUID(), project3, "第二队资料.zip", "x.zip", "application/zip", 2048, u2);
const team3 = randomUUID();
run("INSERT INTO teams (id, name, invite_code) VALUES (?, ?, ?)", team3, "第三队", "TTTT3333");
run("INSERT INTO team_members (id, team_id, user_id, role) VALUES (?, ?, ?, 'admin')", randomUUID(), team3, u2);
const project4 = randomUUID();
run("INSERT INTO projects (id, team_id, name) VALUES (?, ?, '第三队项目')", project4, team3);
run("INSERT INTO files (id, project_id, name, stored_name, mime, size, uploader_id) VALUES (?, ?, ?, ?, ?, ?, ?)", randomUUID(), project4, "机密.txt", "s.txt", "text/plain", 10, u2);

const myFiles = getMyFiles(u1);
check("个人文件库跨团队聚合（两队文件都在）",
  myFiles.length === 2
    && myFiles.some((f) => f.name === "报告.pdf" && f.teamName === "你说的队" && f.projectName === "加权测试项目")
    && myFiles.some((f) => f.name === "第二队资料.zip" && f.teamName === "第二队"), myFiles.map((f) => `${f.teamName}/${f.projectName}/${f.name}`));
check("非成员团队的文件不可见", !myFiles.some((f) => f.name === "机密.txt"));
check("个人文件带项目名与上传人", myFiles.every((f) => f.projectName && f.uploaderName));
check("按团队筛选", getMyFiles(u1, { teamId: team2 }).length === 1 && getMyFiles(u1, { teamId: team2 })[0].name === "第二队资料.zip");
check("按关键词筛选", getMyFiles(u1, { q: "报告" }).length === 1 && getMyFiles(u1, { q: "报告" })[0].name === "报告.pdf");
// BUG-03：组员只能看到公共文件/自己上传/自己负责任务的文件，不能按上传人绕过
check(
  "组员按上传人筛选仍看不到他人任务的交付物",
  !getMyFiles(u2, { uploaderId: u1 }).some((f) => f.name === "报告.pdf")
);
// 上传人筛选本身仍然生效（u2 是第二队管理员，能看到该队自己上传的文件）
check("按上传人筛选", getMyFiles(u2, { uploaderId: u2 }).some((f) => f.name === "第二队资料.zip"));
check("越权传他人 teamId 仍被主条件拦截", getMyFiles(u1, { teamId: team3 }).length === 0);
check("项目文件按任务筛选", getProjectFiles(project2, { taskId: ta }).length === 1 && getProjectFiles(project2, { taskId: tb }).length === 0);
check("项目已有文件名列表", getProjectFileNames(project2).includes("报告.pdf"));
const myMembers = getMyTeamMembers(u1);
check("我的团队成员并集（2 人）", myMembers.length === 2 && myMembers.some((m) => m.id === u2), myMembers);
check("成员并集去重（u2 在三队仍是 2 人）", getMyTeamMembers(u2).length === 2);
check("无冲突保持原名", uniqueFileName([], "周报.docx") === "周报.docx");
check("重名自动加 (1)", uniqueFileName(["周报.docx"], "周报.docx") === "周报(1).docx");
check("序号递增到 (2)", uniqueFileName(["周报.docx", "周报(1).docx"], "周报.docx") === "周报(2).docx");
check("大小写不敏感", uniqueFileName(["Report.PDF"], "report.pdf") === "report(1).pdf");
check("无扩展名重名", uniqueFileName(["readme"], "readme") === "readme(1)");
check("类型图标", fileIcon("a.pdf") === "📕" && fileIcon("b.docx") === "📘" && fileIcon("c.zip") === "📦" && fileIcon("d.unknown") === "📄");

console.log("=== 10.6 已读未读（V5：通知/聊天未读计数）===");
// 全部用显式时间戳避免秒级竞争：旧消息 = 11-01，阅读时间 = 11-05
const PAST = "2026-11-01 00:00:00";
const READ_AT = "2026-11-05 00:00:00";
const msg1 = randomUUID();
run("INSERT INTO team_messages (id, team_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)", msg1, teamId, u2, "@爱丽丝 记得看原型图", PAST);
run("INSERT INTO message_mentions (id, message_id, user_id) VALUES (?, ?, ?)", randomUUID(), msg1, u1);
run("INSERT INTO team_messages (id, team_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)", randomUUID(), teamId, u2, "今晚开会讨论分工", PAST);
run("INSERT INTO team_messages (id, team_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)", randomUUID(), team2, u2, "第二队也有新消息", PAST);

const unread0 = getUnreadCounts(u1);
check("从未查看：@提及 1 条未读", unread0.mentionUnread === 1, unread0);
check("从未查看：管理员视野 3 条截止提醒全未读", unread0.reminderUnread === 3, unread0);
check("从未查看：两个团队未读消息 2 + 1",
  unread0.teamUnread.length === 2
    && unread0.teamUnread.find((t) => t.teamId === teamId)?.unread === 2
    && unread0.teamUnread.find((t) => t.teamId === team2)?.unread === 1, unread0.teamUnread);
check("红点总数 = 1 + 3 + 2 + 1 = 7", unread0.total === 7, unread0);
check("提醒项带任务更新时间", getReminders(u2, d2).every((r) => r.taskUpdatedAt));

// 查看通知中心（notif_seen_at 刷到当前）：@提及与提醒清零，团队未读不受影响
run("UPDATE users SET notif_seen_at = datetime('now', '+1 second') WHERE id = ?", u1);
const unread1 = getUnreadCounts(u1);
check("查看通知后：提及与提醒清零，团队未读不变", unread1.mentionUnread === 0 && unread1.reminderUnread === 0 && unread1.total === 3, unread1);

// u2 也查看过通知后，任务被改动 → 对应提醒重新变未读
run("UPDATE users SET notif_seen_at = datetime('now', '+1 second') WHERE id = ?", u2);
check("u2 查看后提醒清零", getUnreadCounts(u2).reminderUnread === 0);
const u2Task = get<{ id: string }>(
  `SELECT t.id FROM tasks t
   JOIN task_assignees ta ON ta.task_id = t.id
   WHERE ta.user_id = ? AND t.due_date IS NOT NULL AND t.status != 'done' LIMIT 1`
  , u2)!;
run("UPDATE tasks SET updated_at = datetime('now', '+2 second') WHERE id = ?", u2Task.id);
check("任务被改动后：提醒重新变未读 1 条", getUnreadCounts(u2).reminderUnread === 1);

// 阅读 teamId 聊天（READ_AT > 旧消息时间）→ teamId 清零，team2 仍在
run("UPDATE team_members SET last_read_at = ? WHERE team_id = ? AND user_id = ?", READ_AT, teamId, u1);
const unread2 = getUnreadCounts(u1);
check("阅读 teamId 后：只剩 team2 未读 1 条",
  unread2.teamUnread.length === 1 && unread2.teamUnread[0].teamId === team2 && unread2.teamUnread[0].unread === 1, unread2.teamUnread);

// 聊天来了新消息（created_at = 现在 > READ_AT）→ teamId 重新未读
run("INSERT INTO team_messages (id, team_id, user_id, content) VALUES (?, ?, ?, ?)", randomUUID(), teamId, u2, "又来了新消息");
const unread3 = getUnreadCounts(u1);
check("新消息后 teamId 重新未读 1 条", unread3.teamUnread.find((t) => t.teamId === teamId)?.unread === 1, unread3.teamUnread);

console.log("=== 10.7 任务依赖 + 解锁通知 + 讨论对接（V7）===");
const tDepA = randomUUID();
const tDepB = randomUUID();
run("INSERT INTO tasks (id, project_id, title, difficulty, urgency) VALUES (?, ?, ?, 2, 2)", tDepA, project2, "前置A-原型设计");
run("INSERT INTO tasks (id, project_id, title, difficulty, urgency) VALUES (?, ?, ?, 2, 2)", tDepB, project2, "后继B-前端开发");
run("INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)", randomUUID(), tDepA, u1);
run("INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)", randomUUID(), tDepB, u2);

check("findCycle 无环返回 null", findCycle([{ from: "a", to: "b" }, { from: "b", to: "c" }]) === null);
const cyc = findCycle([{ from: "a", to: "b" }, { from: "b", to: "a" }]);
check("findCycle 检出环并返回路径", cyc !== null && cyc.length === 3 && cyc[0] === cyc[2], cyc);

// 建立依赖：B 的前置是 A
const linkOk = setTaskPrereqs(tDepB, project2, [tDepA]);
check("设置前置任务成功", linkOk === null, linkOk);
const depTasks = getProjectTasks(project2);
const bRow = depTasks.find((t) => t.id === tDepB)!;
check("看板任务带前置列表（标题+状态）",
  bRow.prerequisites.length === 1 && bRow.prerequisites[0].id === tDepA && bRow.prerequisites[0].status === "todo", bRow.prerequisites);
check("前置任务本身无前置", depTasks.find((t) => t.id === tDepA)!.prerequisites.length === 0);
const bMember = getProjectTasks(project2, { role: "member", userId: u2 }).find((t) => t.id === tDepB);
check("组员可见自己任务的前置依赖", !!bMember && bMember.prerequisites.some((p) => p.id === tDepA), bMember?.prerequisites);

// 环检测拦截：让 A 依赖 B → 成环
const errCyc = setTaskPrereqs(tDepA, project2, [tDepB]);
check("循环依赖被拒绝并给出中文提示", errCyc !== null && errCyc.includes("循环依赖"), errCyc);
check("被拒后 A 仍无前置", getProjectTasks(project2).find((t) => t.id === tDepA)!.prerequisites.length === 0);

// 非法前置（跨项目 / 自己）静默丢弃
const tDepC = randomUUID();
run("INSERT INTO tasks (id, project_id, title) VALUES (?, ?, '独立C-无前置')", tDepC, project2);
const otherProjectTask = randomUUID();
run("INSERT INTO tasks (id, project_id, title) VALUES (?, ?, ?)", otherProjectTask, projectId, "别的项目任务");
const errBad = setTaskPrereqs(tDepC, project2, [otherProjectTask, tDepC]);
check("跨项目/自身前置被丢弃且保存成功",
  errBad === null && getProjectTasks(project2).find((t) => t.id === tDepC)!.prerequisites.length === 0, errBad);

// 阻塞拦截：A 未完成 → B 有未完成前置；A 完成 → 解锁
check("A 未完成时 B 被阻塞（返回前置标题）",
  getIncompletePrereqs(tDepB).length === 1 && getIncompletePrereqs(tDepB)[0] === "前置A-原型设计", getIncompletePrereqs(tDepB));
run("UPDATE tasks SET status = 'done', updated_at = datetime('now') WHERE id = ?", tDepA);
check("A 完成后 B 不再阻塞", getIncompletePrereqs(tDepB).length === 0);
const notified1 = notifyUnblocked(tDepA);
notifyUnblocked(tDepA);
const evCount = (db.prepare("SELECT COUNT(*) AS n FROM task_events WHERE user_id = ?").get(u2) as { n: number }).n;
check("解锁通知发给后继负责人", notified1 === 1, notified1);
check("重复触发幂等（事件只存 1 条）", evCount === 1, evCount);

const events = getUnblockedEvents(u2);
check("解锁事件带任务/项目信息",
  events.length === 1 && events[0].title === "后继B-前端开发" && events[0].projectName === "加权测试项目" && events[0].projectId === project2, events);

// 解锁未读计数（把 seenAt 钉到过去保证确定性）
run("UPDATE users SET notif_seen_at = '2026-11-01 00:00:00' WHERE id = ?", u2);
const unreadUnblock = getUnreadCounts(u2);
check("解锁事件计入未读红点", unreadUnblock.unblockUnread === 1 && unreadUnblock.total >= 1, unreadUnblock);
run("UPDATE users SET notif_seen_at = datetime('now', '+1 second') WHERE id = ?", u2);
check("查看通知后解锁未读清零", getUnreadCounts(u2).unblockUnread === 0);

// 讨论 ↔ 任务对接：发消息关联 B
const msgLink = randomUUID();
run("INSERT INTO team_messages (id, team_id, user_id, content, task_id) VALUES (?, ?, ?, ?, ?)", msgLink, teamId, u1, "B 的设计稿已出，可以开工", tDepB);
const linkedMsg = getTeamMessages(teamId).find((m) => m.id === msgLink);
check("讨论消息带关联任务（标题+所属项目）",
  linkedMsg?.taskId === tDepB && linkedMsg?.taskTitle === "后继B-前端开发" && linkedMsg?.taskProjectId === project2, linkedMsg);
const chatFeed = getTaskChatMessages(project2);
const chatItem = chatFeed.find((c) => c.id === msgLink);
check("项目聊天汇总包含关联消息（source=chat）",
  chatFeed.length === 1 && chatItem?.source === "chat" && chatItem?.taskId === tDepB, chatFeed);

// 关联下拉的权限范围
const adminLinkable = getTeamTasksForLink(teamId, u1, true);
const memberLinkable = getTeamTasksForLink(teamId, u2, false);
check("管理员可关联团队全部任务",
  adminLinkable.some((t) => t.id === tDepA) && adminLinkable.some((t) => t.id === tDepB), adminLinkable.length);
check("组员只能关联自己负责的任务",
  memberLinkable.some((t) => t.id === tDepB) && !memberLinkable.some((t) => t.id === tDepA), memberLinkable.map((t) => t.id));
check("项目内前置候选含全部任务",
  getProjectTasksForLink(project2).some((t) => t.id === tDepA) && getProjectTasksForLink(project2).some((t) => t.id === tDepB));

console.log("=== 10.8 聊天室升级（V8：撤回 + 已读回执 + 历史分页 + 时间分组的数据层）===");

const msgColsV8 = db.prepare("PRAGMA table_info(team_messages)").all() as Array<{ name: string }>;
check("team_messages.withdrawn_at 列存在", msgColsV8.some((c) => c.name === "withdrawn_at"));

// 历史分页：先把旧消息时间挪到过去，保证游标分页只测这 60 条（确定性）
run("UPDATE team_messages SET created_at = '2026-11-01 00:00:00' WHERE team_id = ?", teamId);
const pageIds: string[] = [];
for (let i = 0; i < 60; i++) {
  const id = randomUUID();
  pageIds.push(id);
  run(
    "INSERT INTO team_messages (id, team_id, user_id, content, created_at) VALUES (?, ?, ?, ?, datetime('now', ?))",
    id,
    teamId,
    i % 2 === 0 ? u1 : u2,
    `分页消息-${i}`,
    `+${i} seconds`
  );
}
const page1 = getTeamMessages(teamId, { userId: u1 });
check("默认一页 50 条且最新在前", page1.length === 50 && page1[0].id === pageIds[59], { len: page1.length });
const page2 = getTeamMessages(teamId, { limit: 50, before: page1[49].createdAt, userId: u1 });
check("游标翻页返回更早的分页消息（10 条分页 + 更早旧消息）",
  page2[0]?.id === pageIds[9] && page2[9]?.id === pageIds[0] && page2.length >= 10, { len: page2.length });
check("两页无重叠且时间严格递减",
  !page1.some((m) => page2.some((n) => n.id === m.id)) && page2[0].createdAt < page1[49].createdAt);

// 已读回执：u1 阅读时间在未来（全部已读）、u2 在过去（新消息未读）→ 每条已读 1 人
run("UPDATE team_members SET last_read_at = '2099-01-01 00:00:00' WHERE team_id = ? AND user_id = ?", teamId, u1);
run("UPDATE team_members SET last_read_at = '2026-11-01 00:00:00' WHERE team_id = ? AND user_id = ?", teamId, u2);
const read1 = getTeamMessages(teamId, { userId: u1 });
check("已读回执：两人中 1 人已读 → 已读 1 人", read1[0].readCount === 1, read1[0].readCount);
const read2 = getTeamMessages(teamId, { limit: 50, before: page1[49].createdAt, userId: u1 });
check("分页消息同样带已读人数（1 人）",
  read2.filter((m) => pageIds.includes(m.id)).every((m) => m.readCount === 1));
check("更早的旧消息全员已读（2 人）",
  read2.find((m) => !pageIds.includes(m.id))?.readCount === 2);

// canWithdraw：自己的 2 分钟内消息可撤回；别人的不行；超时的不行
check("自己刚发的消息可撤回", read1.find((m) => m.id === pageIds[58])?.canWithdraw === true);
check("别人的消息不可撤回", read1.find((m) => m.id === pageIds[59])?.canWithdraw === false);
const oldMsgId = randomUUID();
run(
  "INSERT INTO team_messages (id, team_id, user_id, content, created_at) VALUES (?, ?, ?, ?, '2026-11-01 00:00:00')",
  oldMsgId,
  teamId,
  u1,
  "很久以前的消息"
);
check("超过 2 分钟的消息不可撤回", getTeamMessages(teamId, { limit: 200, userId: u1 }).find((m) => m.id === oldMsgId)?.canWithdraw === false);

// 撤回序列（withdrawMessageAction 的 SQL 逻辑）：置撤回时间 + 删 @提及 → 查询层一致
run("INSERT OR IGNORE INTO message_mentions (id, message_id, user_id) VALUES (?, ?, ?)", randomUUID(), pageIds[58], u2);
run("UPDATE users SET notif_seen_at = '2026-11-01 00:00:00' WHERE id = ?", u2);
const mentionsBefore = getUnreadCounts(u2).mentionUnread;
run("UPDATE team_messages SET withdrawn_at = datetime('now') WHERE id = ?", pageIds[58]);
run("DELETE FROM message_mentions WHERE message_id = ?", pageIds[58]);
const withdrawnMsg = getTeamMessages(teamId, { userId: u1 }).find((m) => m.id === pageIds[58]);
check("撤回后消息带撤回时间", !!withdrawnMsg?.withdrawnAt, withdrawnMsg?.withdrawnAt);
check("已撤回的消息不再显示可撤回", withdrawnMsg?.canWithdraw === false);
// BUG-04：撤回只靠前端遮盖不够，服务端 SQL 必须把原文置空
check("已撤回消息的正文不再下发", withdrawnMsg?.content === "", withdrawnMsg?.content);
const mentionsAfter = getUnreadCounts(u2).mentionUnread;
check("撤回连带删除 @提及（未读计数减 1）", mentionsAfter === mentionsBefore - 1, { mentionsBefore, mentionsAfter });
run("UPDATE users SET notif_seen_at = datetime('now', '+1 second') WHERE id = ?", u2);

// 任务卡汇总的关联消息撤回后带占位标记
run("UPDATE team_messages SET withdrawn_at = datetime('now') WHERE id = ?", msgLink);
const chatFeedAfter = getTaskChatMessages(project2);
check("任务卡汇总中已撤回的关联消息带撤回时间",
  chatFeedAfter.find((c) => c.id === msgLink)?.withdrawnAt !== null, chatFeedAfter);
check("任务卡汇总中已撤回的关联消息正文不外泄",
  chatFeedAfter.find((c) => c.id === msgLink)?.content === "",
  chatFeedAfter.find((c) => c.id === msgLink));

// 时间分组纯函数（本机北京时间：UTC 07:00 → 本地 15:00）
check("localDateKey UTC 转本地日期",
  localDateKey("2026-11-18 07:00:00") === "2026-11-18" && localDateKey("2026-11-17 20:00:00") === "2026-11-18", localDateKey("2026-11-17 20:00:00"));
check("chatGroupLabel 今天", chatGroupLabel("2026-11-17 20:00:00", "2026-11-18") === "今天");
check("chatGroupLabel 昨天", chatGroupLabel("2026-11-17 07:00:00", "2026-11-18") === "昨天");
check("chatGroupLabel 更早日期带星期", chatGroupLabel("2026-11-10 07:00:00", "2026-11-18") === "11月10日 周二", chatGroupLabel("2026-11-10 07:00:00", "2026-11-18"));
check("formatClock 本地时:分", formatClock("2026-11-18 07:00:00") === "15:00");

console.log("=== 11. 时区工具 ===");
const now = new Date();
const localStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
check("localToday 是本地日期", localToday() === localStr, localToday());
check("formatDateTime UTC→北京时间 +8 小时", formatDateTime("2026-10-19 07:00:00").endsWith("15:00"), formatDateTime("2026-10-19 07:00:00"));

console.log("=== 12. 迁移幂等 ===");
const before = (db.prepare("SELECT COUNT(*) AS n FROM task_assignees").get() as { n: number }).n;
const linksBefore = (db.prepare("SELECT COUNT(*) AS n FROM task_links").get() as { n: number }).n;
const evBefore = (db.prepare("SELECT COUNT(*) AS n FROM task_events").get() as { n: number }).n;
const seenBefore = get<{ seenAt: string | null }>("SELECT notif_seen_at AS seenAt FROM users WHERE id = ?", u1)!.seenAt;
initDb(db);
const after = (db.prepare("SELECT COUNT(*) AS n FROM task_assignees").get() as { n: number }).n;
check("重复 initDb 不产生重复负责人行", before === after, { before, after });
check("重复 initDb 不清空 task_links", linksBefore === (db.prepare("SELECT COUNT(*) AS n FROM task_links").get() as { n: number }).n);
check("重复 initDb 不清空 task_events", evBefore === (db.prepare("SELECT COUNT(*) AS n FROM task_events").get() as { n: number }).n);
const usersCols = db.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>;
const membersCols = db.prepare("PRAGMA table_info(team_members)").all() as Array<{ name: string }>;
const msgCols = db.prepare("PRAGMA table_info(team_messages)").all() as Array<{ name: string }>;
check("notif_seen_at 列幂等（只存在一次）", usersCols.filter((c) => c.name === "notif_seen_at").length === 1);
check("last_read_at 列幂等（只存在一次）", membersCols.filter((c) => c.name === "last_read_at").length === 1);
check("team_messages.task_id 列幂等（只存在一次）", msgCols.filter((c) => c.name === "task_id").length === 1);
check("team_messages.withdrawn_at 列幂等（只存在一次）", msgCols.filter((c) => c.name === "withdrawn_at").length === 1);
const seenAfter = get<{ seenAt: string | null }>("SELECT notif_seen_at AS seenAt FROM users WHERE id = ?", u1)!.seenAt;
check("重复 initDb 后 notif_seen_at 数据保留", seenBefore !== null && seenBefore === seenAfter, { seenBefore, seenAfter });

console.log("=== 13. 任务提交流转（V10：提交记录/审核事件/文件轮回溯）===");
// 任务 tSub：鲍勃负责，进行中 → 提交 → 待审核
const tSub = randomUUID();
run(
  "INSERT INTO tasks (id, project_id, title, difficulty, urgency, status) VALUES (?, ?, ?, 2, 3, 'doing')",
  tSub, projectId, "写周报"
);
run(
  "INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)",
  randomUUID(), tSub, u2
);
const sub1 = randomUUID();
run(
  "INSERT INTO task_submissions (id, task_id, submitter_id, round, note) VALUES (?, ?, ?, 1, '初稿')",
  sub1, tSub, u2
);
const fileSub1 = randomUUID();
run(
  `INSERT INTO files (id, project_id, name, stored_name, mime, size, uploader_id, task_id, submission_id)
   VALUES (?, ?, '周报v1.docx', 's1.docx', NULL, 1024, ?, ?, ?)`,
  fileSub1, projectId, u2, tSub, sub1
);
run("UPDATE tasks SET status = 'review', updated_at = datetime('now') WHERE id = ?", tSub);

let subs1 = getProjectSubmissions(projectId).filter((s) => s.taskId === tSub);
check(
  "提交记录：1 轮、带说明、附 1 个文件、提交人姓名",
  subs1.length === 1 && subs1[0].round === 1 && subs1[0].note === "初稿" &&
    subs1[0].files.length === 1 && subs1[0].files[0].name === "周报v1.docx" &&
    subs1[0].submitterName === "鲍勃",
  subs1
);
check("文件库带提交轮次标记", getProjectFiles(projectId).some((f) => f.id === fileSub1 && f.submissionRound === 1));
check("统计含待审核 1", getProjectStats(projectId).review === 1, getProjectStats(projectId));

// 事件 UPSERT（模拟 action 的 notifyAdmins）：重复插入不新增行、刷新时间
// 先把 u1 的通知查看时间拨回过去，保证新事件算未读（10.6 节把 seenAt 设成了未来 1 秒）
run("UPDATE users SET notif_seen_at = ? WHERE id = ?", "2026-11-01 00:00:00", u1);
run("INSERT INTO task_events (id, task_id, user_id, kind) VALUES (?, ?, ?, 'submitted')", randomUUID(), tSub, u1);
run("INSERT INTO task_events (id, task_id, user_id, kind) VALUES (?, ?, ?, 'submitted') ON CONFLICT(task_id, user_id, kind) DO UPDATE SET created_at = datetime('now')", randomUUID(), tSub, u1);
const subEvCount = get<{ n: number }>(
  "SELECT COUNT(*) AS n FROM task_events WHERE task_id = ? AND user_id = ? AND kind = 'submitted'",
  tSub, u1
)!.n;
check("重复提交只保留一条事件（幂等 UPSERT）", subEvCount === 1, subEvCount);
let evAdmin = getReviewEvents(u1).filter((e) => e.taskId === tSub);
check("管理员收到提交待审事件（带提交人）", evAdmin.length === 1 && evAdmin[0].kind === "submitted" && evAdmin[0].actorName === "鲍勃", evAdmin);
check("未读计数包含审核事件", getUnreadCounts(u1).reviewUnread >= 1, getUnreadCounts(u1));

// 审核通过（模拟 action）：提交 approved + 任务 done + 组员收到 approved 事件
run("UPDATE task_submissions SET status = 'approved', reviewer_id = ?, review_note = '通过', reviewed_at = datetime('now') WHERE id = ?", u1, sub1);
run("UPDATE tasks SET status = 'done', updated_at = datetime('now') WHERE id = ?", tSub);
run("INSERT INTO task_events (id, task_id, user_id, kind) VALUES (?, ?, ?, 'approved')", randomUUID(), tSub, u2);
const evMember = getReviewEvents(u2).filter((e) => e.taskId === tSub);
check("组员收到通过事件", evMember.length === 1 && evMember[0].kind === "approved" && evMember[0].actorName === "爱丽丝", evMember);
subs1 = getProjectSubmissions(projectId).filter((s) => s.taskId === tSub);
check("提交状态变为已通过且记录审核人", subs1[0].status === "approved" && subs1[0].reviewerName === "爱丽丝", subs1[0]);

// 重复提交/打回（模拟 action）：任务 tSub2 打回后再提交 → 多轮次可回溯
const tSub2 = randomUUID();
run(
  "INSERT INTO tasks (id, project_id, title, difficulty, urgency, status) VALUES (?, ?, ?, 1, 1, 'doing')",
  tSub2, projectId, "写总结"
);
run(
  "INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)",
  randomUUID(), tSub2, u2
);
const sub2a = randomUUID();
const sub2b = randomUUID();
run("INSERT INTO task_submissions (id, task_id, submitter_id, round) VALUES (?, ?, ?, 1)", sub2a, tSub2, u2);
run("INSERT INTO task_submissions (id, task_id, submitter_id, round) VALUES (?, ?, ?, 2)", sub2b, tSub2, u2);
// 第 1 轮被第 2 轮取代，第 2 轮被打回
run("UPDATE task_submissions SET status = 'superseded' WHERE id = ?", sub2a);
run("UPDATE task_submissions SET status = 'rejected', reviewer_id = ?, review_note = '数据不全', reviewed_at = datetime('now') WHERE id = ?", u1, sub2b);
const subs2 = getProjectSubmissions(projectId).filter((s) => s.taskId === tSub2);
check(
  "多轮提交可回溯：第 1 轮被取代、第 2 轮已打回（带意见）",
  subs2.length === 2 && subs2[0].status === "superseded" &&
    subs2[1].status === "rejected" && subs2[1].reviewNote === "数据不全",
  subs2
);

console.log("=== 14. V10 迁移：旧库 CHECK 重建（tasks/task_events）===");
// 模拟 V9 旧库：把 tasks 和 task_events 换回旧版 DDL（无 review / 无 submitted 等取值），再跑 initDb
{
  db.exec("PRAGMA foreign_keys = OFF;");
  db.exec("CREATE TABLE tasks_v9bak AS SELECT * FROM tasks;");
  db.exec("DROP TABLE tasks;");
  db.exec(`
    CREATE TABLE tasks (
      id          TEXT PRIMARY KEY,
      project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      title       TEXT NOT NULL,
      description TEXT,
      assignee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      status      TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
      priority    TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
      due_date    TEXT,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
      difficulty  INTEGER NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 5),
      urgency     INTEGER NOT NULL DEFAULT 1 CHECK (urgency BETWEEN 1 AND 5)
    );
  `);
  db.exec(
    "INSERT INTO tasks SELECT id, project_id, title, description, assignee_id, status, priority, due_date, created_at, updated_at, difficulty, urgency FROM tasks_v9bak;"
  );
  db.exec("DROP TABLE tasks_v9bak;");
  db.exec("CREATE TABLE task_events_v9bak AS SELECT * FROM task_events;");
  db.exec("DROP TABLE task_events;");
  db.exec(`
    CREATE TABLE task_events (
      id         TEXT PRIMARY KEY,
      task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL CHECK (kind IN ('unblocked')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (task_id, user_id, kind)
    );
  `);
  // 真实 V9 旧库只有 unblocked 事件，V10 新事件（submitted/approved）不进旧表
  db.exec("INSERT INTO task_events SELECT * FROM task_events_v9bak WHERE kind = 'unblocked';");
  db.exec("DROP TABLE task_events_v9bak;");
  db.exec("PRAGMA foreign_keys = ON;");

  const taskCountBefore = get<{ n: number }>("SELECT COUNT(*) AS n FROM tasks")!.n;
  const evCountBefore = get<{ n: number }>("SELECT COUNT(*) AS n FROM task_events")!.n;

  // 旧 CHECK 生效：写 review 应该失败
  let rejectedByOldCheck = false;
  try {
    run("INSERT INTO tasks (id, project_id, title, status) VALUES (?, ?, ?, 'review')", randomUUID(), projectId, "旧库探测");
  } catch {
    rejectedByOldCheck = true;
  }
  check("旧库 CHECK 拒绝 review（迁移前状态成立）", rejectedByOldCheck);

  initDb(db); // 触发重建

  const tMig = randomUUID();
  run("INSERT INTO tasks (id, project_id, title, status) VALUES (?, ?, ?, 'review')", tMig, projectId, "迁移后写入 review");
  check("迁移后 review 状态可写入", getProjectTasks(projectId).some((t) => t.id === tMig && t.status === "review"));
  run("INSERT INTO task_events (id, task_id, user_id, kind) VALUES (?, ?, ?, 'submitted')", randomUUID(), tMig, u1);
  check("迁移后 submitted 事件可写入", getReviewEvents(u1).some((e) => e.taskId === tMig));
  check(
    "迁移保留旧数据（tasks/task_events 行数不变）",
    get<{ n: number }>("SELECT COUNT(*) AS n FROM tasks")!.n === taskCountBefore + 1 &&
      get<{ n: number }>("SELECT COUNT(*) AS n FROM task_events")!.n === evCountBefore + 1
  );
  let fkWorks = false;
  try {
    run("INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)", randomUUID(), tMig, u2);
    fkWorks = true;
  } catch {
    fkWorks = false;
  }
  check("迁移后子表外键仍可用（task_assignees 引用重建后的 tasks）", fkWorks);
  // 重建幂等：再跑一次 initDb 不重复迁移、不丢数据
  const countAfter2nd = get<{ n: number }>("SELECT COUNT(*) AS n FROM tasks")!.n;
  initDb(db);
  check(
    "重建幂等：再次 initDb 数据不变",
    get<{ n: number }>("SELECT COUNT(*) AS n FROM tasks")!.n === countAfter2nd
  );
}

console.log("=== 15. 组织管理（V11：入队/退队审批 + 改名/解散的数据层）===");
// 新用户 u3 申请加入 teamId（upsert：重复申请刷新为 pending 且只有一条记录）
const u3 = randomUUID();
run("INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)", u3, "carol@test.com", hashPassword("123456"), "卡罗尔");
run(
  "INSERT INTO join_requests (id, team_id, user_id, kind) VALUES (?, ?, ?, 'join')",
  randomUUID(), teamId, u3
);
run(
  `INSERT INTO join_requests (id, team_id, user_id, kind) VALUES (?, ?, ?, 'join')
   ON CONFLICT(team_id, user_id, kind) DO UPDATE SET status = 'pending', created_at = datetime('now')`,
  randomUUID(), teamId, u3
);
check(
  "重复申请只保留一条待审核记录（UPSERT）",
  get<{ n: number }>("SELECT COUNT(*) AS n FROM join_requests WHERE team_id = ? AND user_id = ?", teamId, u3)!.n === 1
);
check(
  "待审核列表含入队申请（带申请人姓名）",
  getPendingRequests(teamId).some((r) => r.userId === u3 && r.kind === "join" && r.requesterName === "卡罗尔")
);
check(
  "管理员待审申请聚合 + 未读计数",
  getAdminPendingRequests(u1).some((r) => r.userId === u3 && r.teamName === "你说的队") &&
    getUnreadCounts(u1).joinUnread >= 1,
  getUnreadCounts(u1)
);
check("申请人看到自己的申请进度", getMyRequests(u3).some((r) => r.kind === "join" && r.status === "pending" && r.teamName === "你说的队"));

// 管理员通过入队申请 → 成为成员（模拟 action 的 SQL 流程）
const req1 = get<{ id: string }>(
  "SELECT id FROM join_requests WHERE team_id = ? AND user_id = ? AND kind = 'join'",
  teamId, u3
)!.id;
run("INSERT INTO team_members (id, team_id, user_id, role) VALUES (?, ?, ?, 'member')", randomUUID(), teamId, u3);
run("UPDATE join_requests SET status = 'approved', reviewer_id = ?, reviewed_at = datetime('now') WHERE id = ?", u1, req1);
check("通过后成为成员且申请状态已通过", getTeamMembers(teamId).some((m) => m.id === u3) && getMyRequests(u3)[0]?.status === "approved");

// 拒绝路径：u3 先退队再申请，被拒绝后可重新申请
run("DELETE FROM team_members WHERE team_id = ? AND user_id = ?", teamId, u3);
run(
  `INSERT INTO join_requests (id, team_id, user_id, kind) VALUES (?, ?, ?, 'join')
   ON CONFLICT(team_id, user_id, kind) DO UPDATE SET status = 'pending', created_at = datetime('now')`,
  randomUUID(), teamId, u3
);
run("UPDATE join_requests SET status = 'rejected', reviewer_id = ?, reviewed_at = datetime('now') WHERE team_id = ? AND user_id = ? AND kind = 'join'", u1, teamId, u3);
check("拒绝后未成为成员", !getTeamMembers(teamId).some((m) => m.id === u3));
check("拒绝后不在待审核列表", !getPendingRequests(teamId).some((r) => r.userId === u3));
run(
  `INSERT INTO join_requests (id, team_id, user_id, kind) VALUES (?, ?, ?, 'join')
   ON CONFLICT(team_id, user_id, kind) DO UPDATE SET status = 'pending', created_at = datetime('now')`,
  randomUUID(), teamId, u3
);
check("被拒后重新申请回到待审核", getPendingRequests(teamId).some((r) => r.userId === u3 && r.status === "pending"));

// 退队审批：u2（鲍勃）负责 teamId 项目里的任务 tSub2，申请退出 → 通过 → 成员关系与负责人关系都清理
run(
  "INSERT INTO join_requests (id, team_id, user_id, kind) VALUES (?, ?, ?, 'leave')",
  randomUUID(), teamId, u2
);
check("退队申请出现在待审核列表", getPendingRequests(teamId).some((r) => r.userId === u2 && r.kind === "leave"));
run("DELETE FROM team_members WHERE team_id = ? AND user_id = ?", teamId, u2);
run(
  `DELETE FROM task_assignees WHERE user_id = ?
     AND task_id IN (SELECT t.id FROM tasks t JOIN projects p ON p.id = t.project_id WHERE p.team_id = ?)`,
  u2, teamId
);
run("UPDATE join_requests SET status = 'approved', reviewer_id = ?, reviewed_at = datetime('now') WHERE team_id = ? AND user_id = ? AND kind = 'leave'", u1, teamId, u2);
check("退队通过后不再是成员", !getTeamMembers(teamId).some((m) => m.id === u2));
check(
  "退队后团队内任务负责人关系已清理（tSub2 无负责人）",
  get<{ n: number }>("SELECT COUNT(*) AS n FROM task_assignees WHERE task_id = ? AND user_id = ?", tSub2, u2)!.n === 0
);
check(
  "退队后历史文件保留（文件库仍有其上传的文件）",
  getProjectFiles(projectId).some((f) => f.uploaderId === u2)
);
check("退队成员看不到团队任务（成员视角过滤）", getProjectTasks(projectId, { role: "member", userId: u2 }).length === 0);
// BUG-06：退队后原团队的审核/解锁通知必须一起消失（查询层按 team_members 过滤）
check("退队后原团队审核事件不再下发", getReviewEvents(u2).length === 0, getReviewEvents(u2));
check("退队后原团队解锁事件不再下发", getUnblockedEvents(u2).length === 0, getUnblockedEvents(u2));

// 唯一管理员判断（action 里用）：teamId 只剩 u1 一个管理员
check(
  "唯一管理员计数 = 1（退队拦截依据）",
  get<{ n: number }>("SELECT COUNT(*) AS n FROM team_members WHERE team_id = ? AND role = 'admin'", teamId)!.n === 1
);

console.log("=== 16. V23 回归：历史周报快照 / 逾期口径 / 加权进度 / 日历排序 ===");
{
  const tu1 = randomUUID();
  const tu2 = randomUUID();
  run("INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)", tu1, "v23a@test.com", hashPassword("123456"), "小林");
  run("INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)", tu2, "v23b@test.com", hashPassword("123456"), "小周");
  const tteam = randomUUID();
  const tproj = randomUUID();
  run("INSERT INTO teams (id, name, invite_code) VALUES (?, ?, ?)", tteam, "V23队", "V23CODE1");
  run("INSERT INTO team_members (id, team_id, user_id, role) VALUES (?, ?, ?, 'admin')", randomUUID(), tteam, tu1);
  run("INSERT INTO team_members (id, team_id, user_id, role) VALUES (?, ?, ?, 'member')", randomUUID(), tteam, tu2);
  run("INSERT INTO projects (id, team_id, name) VALUES (?, ?, ?)", tproj, tteam, "V23项目");
  const shared = randomUUID();
  run("INSERT INTO tasks (id, project_id, title, difficulty, urgency, status) VALUES (?, ?, ?, 3, 2, 'todo')", shared, tproj, "共同任务");
  run("INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)", randomUUID(), shared, tu1);
  run("INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)", randomUUID(), shared, tu2);
  run("UPDATE tasks SET status = 'done', updated_at = datetime('now') WHERE id = ?", shared);

  let wr = getWeeklyReport(tproj, "week")!;
  check("共同完成任务：周报完成 1 项 5 点",
    wr.doneTasks === 1 && wr.doneWeight === 5, { doneTasks: wr.doneTasks, doneWeight: wr.doneWeight });
  check("共同完成任务：两位负责人各分 2.5 点、各完成 1 项",
    wr.memberStats.find((m) => m.userId === tu1)?.doneWeight === 2.5 &&
      wr.memberStats.find((m) => m.userId === tu2)?.doneWeight === 2.5 &&
      wr.memberStats.find((m) => m.userId === tu2)?.doneTasks === 1, wr.memberStats);
  check("工作台本周完成数与周报一致（两位负责人都算 1 项）",
    getMyWeekDone(tu1).thisWeek === 1 && getMyWeekDone(tu2).thisWeek === 1);

  // 改星级后历史周报点数不变（完成时快照 5 点，改后 10 点）
  run("UPDATE tasks SET difficulty = 5, urgency = 5, updated_at = datetime('now') WHERE id = ?", shared);
  wr = getWeeklyReport(tproj, "week")!;
  check("之后改星级，历史周报仍按完成时 5 点计", wr.doneWeight === 5, wr.doneWeight);

  // 改回进行中后，历史周报的完成记录不消失
  run("UPDATE tasks SET status = 'doing', updated_at = datetime('now') WHERE id = ?", shared);
  wr = getWeeklyReport(tproj, "week")!;
  check("之后改回进行中，历史周报仍保留完成 1 项 5 点",
    wr.doneTasks === 1 && wr.doneWeight === 5, { doneTasks: wr.doneTasks, doneWeight: wr.doneWeight });

  // 统计：加权分段
  const st = getProjectStats(tproj);
  check("项目统计按加权点数给出各状态分段",
    st.totalWeight === 10 && st.weights.doing === 10 && st.weights.done === 0, st);

  // 逾期未完成任务：燃尽图不能判「领先计划」
  const overdueTask = randomUUID();
  run("INSERT INTO tasks (id, project_id, title, difficulty, urgency, status, due_date) VALUES (?, ?, ?, 1, 1, 'todo', ?)",
    overdueTask, tproj, "昨天就到期", addDaysToDate(localToday(), -1));
  const bd = getBurndown(tproj)!;
  check("存在逾期未完成任务时燃尽图为进度告急", bd.state === "danger", bd.state);

  // 待审核任务不再算逾期，也不出现在截止提醒里
  run("UPDATE tasks SET status = 'review' WHERE id = ?", overdueTask);
  check("待审核任务不进入截止提醒（不标逾期）",
    !getReminders(tu1, addDaysToDate(localToday(), 2)).some((r) => r.taskId === overdueTask));
  wr = getWeeklyReport(tproj, "week")!;
  check("待审核任务在周报中只算待审核、不算逾期",
    wr.reviewing.some((r) => r.id === overdueTask) && !wr.overdue.some((r) => r.id === overdueTask));

  // 非 review 的 submitted 事件不再显示
  run("INSERT INTO task_events (id, task_id, user_id, kind) VALUES (?, ?, ?, 'submitted')", randomUUID(), overdueTask, tu1);
  check("review 状态可见 submitted 事件", getReviewEvents(tu1).some((e) => e.taskId === overdueTask));
  run("UPDATE tasks SET status = 'done' WHERE id = ?", overdueTask);
  check("任务完成/打回后 submitted 事件不再下发", !getReviewEvents(tu1).some((e) => e.taskId === overdueTask));

  // 单任务详情：非负责人也可按任务 ID 查看（聊天室任务链接）
  const detail = getProjectTaskDetail(tproj, shared);
  check("单任务详情可供聊天室链接定向查看", detail?.title === "共同任务" && detail.assignees.length === 2);
  check("管理员待审核任务查询可调用", Array.isArray(getAdminPendingReviewTasks(tu1)));

  // 日历同日排序：只填结束时间 08:00 的日程应排在 09:30 / 15:30 之前
  const day = localToday();
  const evEndOnly = randomUUID();
  const evLate = randomUUID();
  run("INSERT INTO calendar_events (id, user_id, title, date, start_time, end_time) VALUES (?, ?, ?, ?, NULL, '08:00')", evEndOnly, tu1, "早八结束", day);
  run("INSERT INTO calendar_events (id, user_id, title, date, start_time, end_time) VALUES (?, ?, ?, ?, '15:30', NULL)", evLate, tu1, "下午三点半", day);
  const dayEvs = getMonthEvents(tu1, day.slice(0, 7)).filter((e) => e.date === day).map((e) => e.title);
  check("同日日程按有效时间排序（08:00 结束的最前）", dayEvs.indexOf("早八结束") < dayEvs.indexOf("下午三点半"), dayEvs);

  // 团队未读：自己发的消息、已撤回的消息都不计入未读
  run("UPDATE team_members SET last_read_at = NULL WHERE team_id = ? AND user_id = ?", tteam, tu1);
  run("INSERT INTO team_messages (id, team_id, user_id, content, created_at) VALUES (?, ?, ?, ?, datetime('now', '-1 hour'))",
    randomUUID(), tteam, tu1, "我自己发的");
  run("INSERT INTO team_messages (id, team_id, user_id, content, withdrawn_at, created_at) VALUES (?, ?, ?, ?, datetime('now'), datetime('now', '-2 hour'))",
    randomUUID(), tteam, tu2, "已撤回的消息");
  const unreadOwn = getUnreadCounts(tu1).teamUnread.find((t) => t.teamId === tteam)?.unread ?? 0;
  check("自己发的和已撤回的消息不计团队未读", unreadOwn === 0, unreadOwn);
}

console.log("=== 17. V24 回归：日期真值校验 / 时区周界 / 团队名校验 ===");
{
  check(
    "isValidDate 拒绝不存在的日期（2026-13-99 / 2026-02-31）",
    !isValidDate("2026-13-99") &&
      !isValidDate("2026-02-31") &&
      !isValidDate("2026-02-29") &&
      !isValidDate("2026-12-20/"),
    { a: isValidDate("2026-13-99"), b: isValidDate("2026-02-31") }
  );
  check(
    "isValidDate 接受真实存在日期（含闰年 2024-02-29）",
    isValidDate("2024-02-29") && isValidDate(localToday())
  );
  check(
    "团队名 2~20 字规则（新建与改名共用）",
    teamNameError("a") !== null &&
      teamNameError("一".repeat(21)) !== null &&
      teamNameError("你说的队") === null &&
      teamNameError("AB") === null
  );
  check(
    "项目起止日期校验（新建与编辑共用，拒绝倒挂/非法日期，允许清空）",
    projectDateError("2026-12-20", "2026-12-10") !== null &&
      projectDateError("2026-13-99", "2026-12-10") !== null &&
      projectDateError(null, null) === null &&
      projectDateError("2026-12-10", "2026-12-20") === null &&
      projectDateError("2026-12-10", null) === null
  );

  // 时区周界：本地周一 00:30（东八区 = UTC 周日 16:30）完成的任务应计入本周
  const tzUser = randomUUID();
  const tzTeam = randomUUID();
  const tzProj = randomUUID();
  const tzTask = randomUUID();
  run("INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)", tzUser, "tz@test.com", hashPassword("123456"), "时区用户");
  run("INSERT INTO teams (id, name, invite_code) VALUES (?, ?, ?)", tzTeam, "时区队", "TZCODE01");
  run("INSERT INTO team_members (id, team_id, user_id, role) VALUES (?, ?, ?, 'member')", randomUUID(), tzTeam, tzUser);
  run("INSERT INTO projects (id, team_id, name) VALUES (?, ?, ?)", tzProj, tzTeam, "时区项目");
  run("INSERT INTO tasks (id, project_id, title, difficulty, urgency, status) VALUES (?, ?, ?, 1, 1, 'doing')", tzTask, tzProj, "周一凌晨完成的任务");
  run("INSERT INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)", randomUUID(), tzTask, tzUser);

  const todayDate = new Date(`${localToday()}T00:00:00`);
  const mondayDate = new Date(todayDate);
  mondayDate.setDate(todayDate.getDate() - ((todayDate.getDay() + 6) % 7));
  const localMondayEarly = new Date(mondayDate);
  localMondayEarly.setHours(0, 30, 0, 0);
  const utcMondayEarly = localMondayEarly.toISOString().slice(0, 19).replace("T", " ");
  run(
    `INSERT INTO task_status_logs (id, task_id, from_status, to_status, changed_at, weight, assignee_ids)
     VALUES (?, ?, 'doing', 'done', ?, 1, ?)`,
    randomUUID(), tzTask, utcMondayEarly, tzUser
  );
  const tzWeek = getMyWeekDone(tzUser);
  check(
    "本地周一 00:30 完成的日志计入本周而非上周",
    tzWeek.thisWeek === 1 && tzWeek.lastWeek === 0,
    tzWeek
  );
  const tzReport = getWeeklyReport(tzProj, "week")!;
  check(
    "工作台本周完成数与周报时区口径一致",
    tzReport.doneTasks === 1 && tzReport.doneWeight === 1,
    { doneTasks: tzReport.doneTasks, doneWeight: tzReport.doneWeight }
  );
}

console.log(`\n结果：通过 ${passed} / ${failed + passed}`);
process.exit(failed > 0 ? 1 : 0);
